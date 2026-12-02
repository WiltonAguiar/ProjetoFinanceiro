// ============================================================================
// ROUTE HANDLER: POST /api/ai/command
// Recebe texto (JSON) ou gravação de áudio real (FormData), interpreta via
// Gemini Structured Output e executa matemática/gravação determinística em TS!
// ============================================================================

import { NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { aiProvider } from '@/lib/ai/gemini.provider';
import { getCurrentYearMonth, getTodayISO } from '@/lib/domain/billing';
import { formatBRL, splitCents, toCents } from '@/lib/domain/money';
import { buildRecurringChecklist } from '@/lib/domain/recurring';
import { matchCategoryByRules, normalizeText } from '@/lib/domain/rules';
import {
  computeCardAndPersonInvoices,
  computeCategoryBreakdown,
} from '@/lib/domain/summary';
import { computeGoalSummary } from '@/lib/domain/goals';
import {
  getProfileAndHouseholdRepo,
  getSessionUser,
} from '@/lib/repositories/profile.repo';
import { listCategoriesRepo } from '@/lib/repositories/categories.repo';
import { listCardsRepo } from '@/lib/repositories/cards.repo';
import {
  findOrCreatePersonByNameRepo,
  listPeopleRepo,
} from '@/lib/repositories/people.repo';
import {
  confirmRecurringItemRepo,
  createRecurringItemRepo,
  listRecurringItemsRepo,
} from '@/lib/repositories/recurring.repo';
import {
  createTransactionWithInstallmentsRepo,
  listTransactionsRangeRepo,
} from '@/lib/repositories/transactions.repo';
import {
  addGoalContributionRepo,
  listGoalsAndContributionsRepo,
} from '@/lib/repositories/goals.repo';
import type {
  DashboardViewTab,
  SmartCommandMiniBar,
  SmartCommandResponse,
  SplitType,
} from '@/types/finance';

export async function POST(request: Request) {
  try {
    const supabase = await createSupabaseServerClient();
    const user = await getSessionUser(supabase);
    if (!user) {
      return NextResponse.json(
        { ok: false, error: 'Sessão expirada. Faça login novamente.' },
        { status: 401 }
      );
    }

    let textInput: string | undefined;
    let audioBase64: string | undefined;
    let audioMimeType: string | undefined;
    let activeView: DashboardViewTab = 'PERSONAL';
    let selectedMonth: string = getCurrentYearMonth();

    const contentType = request.headers.get('content-type') || '';

    if (contentType.includes('multipart/form-data')) {
      const form = await request.formData();
      const audioFile = form.get('audio');
      const mimeField = form.get('mimeType');
      const viewField = form.get('activeView');
      const monthField = form.get('selectedMonth');

      if (viewField) activeView = String(viewField) as DashboardViewTab;
      if (monthField) selectedMonth = String(monthField);

      if (audioFile && audioFile instanceof Blob) {
        const arrayBuf = await audioFile.arrayBuffer();
        audioBase64 = Buffer.from(arrayBuf).toString('base64');
        audioMimeType =
          (mimeField ? String(mimeField) : audioFile.type) || 'audio/webm';
      }
    } else {
      const body = (await request.json()) as {
        text?: string;
        activeView?: DashboardViewTab;
        selectedMonth?: string;
      };
      textInput = body.text?.trim();
      if (body.activeView) activeView = body.activeView;
      if (body.selectedMonth) selectedMonth = body.selectedMonth;
    }

    const { profile, household } = await getProfileAndHouseholdRepo(
      user.id,
      'Wilton',
      supabase
    );

    const [categories, cards, people, recurringItems, goalsData, monthTransactions] =
      await Promise.all([
        listCategoriesRepo(household.id, supabase),
        listCardsRepo(household.id, supabase),
        listPeopleRepo(household.id, supabase),
        listRecurringItemsRepo(household.id, supabase),
        listGoalsAndContributionsRepo(household.id, supabase),
        listTransactionsRangeRepo(
          {
            householdId: household.id,
            fromMonth: selectedMonth,
            toMonth: selectedMonth,
          },
          supabase
        ),
      ]);

    const myPerson =
      people.find((p) => p.linked_user_id === profile.user_id) ?? null;
    const favoriteCard =
      cards.find((c) => c.id === profile.favorite_card_id) ?? cards[0] ?? null;

    const checklist = buildRecurringChecklist({
      recurringItems,
      monthTransactions,
      selectedMonth,
      scopeFilter: 'ALL',
      myUserId: profile.user_id,
      myPersonId: myPerson?.id ?? null,
      couplePeople: people,
    });

    const pendingRecurring = checklist.filter((c) => c.status !== 'PAID');

    // 1. Chama o provedor de IA (apenas listas compactas no prompt!)
    const parsed = await aiProvider.interpretCommand({
      text: textInput,
      audioBase64,
      audioMimeType,
      context: {
        todayISO: getTodayISO(),
        activeView,
        currentUserName: profile.display_name,
        favoriteCardName: favoriteCard?.name ?? 'Nubank',
        categories: categories.map((c) => ({
          name: c.name,
          scope: c.scope,
          keywords: c.keywords ?? [],
        })),
        cards: cards.map((c) => c.name),
        people: people.map((p) => ({ name: p.name, isExternal: p.is_external })),
        pendingRecurringNames: pendingRecurring.map((r) => r.item.description),
        goalNames: goalsData.goals.map((g) => g.name),
      },
    });

    // ========================================================================
    // PÓS-PROCESSAMENTO DETERMINÍSTICO EM TYPESCRIPT (CENTAVOS INTEIROS)
    // ========================================================================

    // INTENÇÃO 1: CRIAR TRANSAÇÕES (1 OU VÁRIAS NA MESMA FRASE)
    if (parsed.intent === 'CREATE_TRANSACTIONS') {
      const items = parsed.transactions ?? [];
      if (items.length === 0) {
        return NextResponse.json(
          { ok: false, error: 'Não identifiquei os valores do lançamento.' },
          { status: 400 }
        );
      }

      const createdDescriptions: string[] = [];

      for (const txItem of items) {
        const amountCents = toCents(txItem.amount_reais);
        if (amountCents <= 0) continue;

        // Detecta cartão mencionado ou cartão favorito se forma de pagamento for crédito
        const normCardName = txItem.card_name ? normalizeText(txItem.card_name) : '';
        const matchedCard = normCardName
          ? cards.find((c) => normalizeText(c.name).includes(normCardName)) ??
            favoriteCard
          : /credito|crédito|cartao|cartão/i.test(txItem.payment_method ?? '') ||
            (txItem.installment_total && txItem.installment_total > 1)
          ? favoriteCard
          : null;

        const scope =
          txItem.assigned_people && txItem.assigned_people.length > 0
            ? 'SHARED'
            : txItem.scope;

        const matchedCat = matchCategoryByRules({
          description: txItem.description,
          suggestedCategoryName: txItem.category_name,
          type: txItem.type,
          scope,
          categories,
        });

        let splitMode: SplitType =
          scope === 'PERSONAL'
            ? 'SINGLE_PERSON'
            : txItem.split_mode ?? 'EQUAL';

        let splits: Array<{
          person_id: string;
          share_cents: number;
          is_settled: boolean;
        }> = [];

        if (scope === 'SHARED') {
          if (txItem.assigned_people && txItem.assigned_people.length > 0) {
            const resolvedPeople = [];
            for (const ap of txItem.assigned_people) {
              const person = await findOrCreatePersonByNameRepo(
                {
                  householdId: household.id,
                  rawName: ap.name,
                  existingPeople: people,
                  currentUserPerson: myPerson,
                },
                supabase
              );
              resolvedPeople.push({
                person_id: person.id,
                weight: ap.percent,
                exact_cents:
                  typeof ap.exact_reais === 'number'
                    ? toCents(ap.exact_reais)
                    : undefined,
              });
            }
            if (resolvedPeople.length === 1) splitMode = 'SINGLE_PERSON';
            splits = splitCents(amountCents, splitMode, resolvedPeople);
          } else {
            const coupleInternal = people.filter((p) => !p.is_external);
            splits = splitCents(
              amountCents,
              'EQUAL',
              coupleInternal.map((p) => ({ person_id: p.id }))
            );
          }
        }

        await createTransactionWithInstallmentsRepo(
          {
            household_id: household.id,
            owner_id: profile.user_id,
            scope,
            paid_by_user_id: profile.user_id,
            card_id: matchedCard?.id ?? null,
            split_type: splitMode,
            date: txItem.date || getTodayISO(),
            type: txItem.type,
            category_id: matchedCat?.id ?? null,
            description: txItem.description,
            amount_cents: amountCents,
            installment_total: txItem.installment_total ?? 1,
            payment_method: matchedCard
              ? 'Crédito'
              : txItem.payment_method || 'Pix',
            source: audioBase64 ? 'AI_VOICE' : 'AI_TEXT',
            splits,
          },
          matchedCard,
          supabase
        );

        createdDescriptions.push(
          `${txItem.description} (${formatBRL(amountCents)})`
        );
      }

      // Verifica alertas >= 80% do limite
      const refreshedTx = await listTransactionsRangeRepo(
        {
          householdId: household.id,
          fromMonth: selectedMonth,
          toMonth: selectedMonth,
        },
        supabase
      );
      const breakdown = computeCategoryBreakdown({
        monthTransactions: refreshedTx,
        categories,
        viewScope: activeView === 'PERSONAL' ? 'PERSONAL' : 'SHARED',
        myUserId: profile.user_id,
        myPersonId: myPerson?.id ?? null,
        couplePeople: people,
      });
      const warnings = breakdown
        .filter((b) => b.limitCents > 0 && b.percentOfLimit >= 80)
        .map(
          (b) =>
            `⚠️ Registrado! Atenção: ${b.emoji} ${b.name} chegou a ${b.percentOfLimit}% do limite.`
        );

      const response: SmartCommandResponse = {
        ok: true,
        intent: 'CREATE_TRANSACTIONS',
        transcript: parsed.transcript,
        title: `${createdDescriptions.length} lançamento(s) salvo(s)!`,
        message: `Registrei: ${createdDescriptions.join(' • ')}.`,
        warnings,
      };
      return NextResponse.json(response);
    }

    // INTENÇÃO 2: CRIAR CONTA/RECEITA FIXA MENSAL
    if (parsed.intent === 'CREATE_RECURRING' && parsed.recurring_to_create) {
      const rec = parsed.recurring_to_create;
      const amountCents = toCents(rec.amount_reais);
      const matchedCat = matchCategoryByRules({
        description: rec.description,
        suggestedCategoryName: rec.category_name,
        type: rec.type,
        scope: rec.scope,
        categories,
      });

      const created = await createRecurringItemRepo(
        {
          household_id: household.id,
          owner_id: profile.user_id,
          scope: rec.scope,
          type: rec.type,
          description: rec.description,
          amount_cents: amountCents,
          is_variable_amount: Boolean(rec.is_variable_amount),
          due_day: rec.due_day || 10,
          category_id: matchedCat?.id ?? null,
          card_id: null,
          payment_method: rec.payment_method || 'Pix',
          split_type: rec.scope === 'SHARED' ? 'EQUAL' : 'SINGLE_PERSON',
          default_splits: [],
        },
        supabase
      );

      return NextResponse.json({
        ok: true,
        intent: 'CREATE_RECURRING',
        transcript: parsed.transcript,
        title: 'Conta fixa mensal cadastrada!',
        message: `"${created.description}" (${formatBRL(
          created.amount_cents
        )} todo dia ${created.due_day}) foi adicionada à sua checklist mensal.`,
      } satisfies SmartCommandResponse);
    }

    // INTENÇÃO 3: CONFIRMAR / DAR BAIXA EM CONTA FIXA PENDENTE
    if (parsed.intent === 'CONFIRM_RECURRING' && parsed.recurring_to_confirm) {
      const targetNorm = normalizeText(
        parsed.recurring_to_confirm.recurring_description
      );
      const foundPending =
        pendingRecurring.find(
          (p) =>
            normalizeText(p.item.description).includes(targetNorm) ||
            targetNorm.includes(normalizeText(p.item.description))
        ) ?? pendingRecurring[0];

      if (!foundPending) {
        return NextResponse.json({
          ok: true,
          intent: 'CONFIRM_RECURRING',
          transcript: parsed.transcript,
          title: 'Nenhuma conta fixa pendente correspondente',
          message:
            'Todas as contas fixas com esse nome já estão pagas neste mês!',
        } satisfies SmartCommandResponse);
      }

      const overrideCents = parsed.recurring_to_confirm.amount_reais
        ? toCents(parsed.recurring_to_confirm.amount_reais)
        : undefined;

      await confirmRecurringItemRepo(
        {
          item: foundPending.item,
          selectedMonth,
          paidByUserId: profile.user_id,
          overrideAmountCents: overrideCents,
          couplePeople: people,
          cards,
        },
        supabase
      );

      return NextResponse.json({
        ok: true,
        intent: 'CONFIRM_RECURRING',
        transcript: parsed.transcript,
        title: 'Conta fixa confirmada!',
        message: `Dei baixa em "${foundPending.item.description}" no valor de ${formatBRL(
          overrideCents ?? foundPending.item.amount_cents
        )} sem duplicar.`,
      } satisfies SmartCommandResponse);
    }

    // INTENÇÃO 4: APORTE OU RESGATE EM META / COFRINHO
    if (parsed.intent === 'GOAL_CONTRIBUTION' && parsed.goal_contribution) {
      const gc = parsed.goal_contribution;
      const normGoal = normalizeText(gc.goal_name);
      const matchedGoal =
        goalsData.goals.find(
          (g) =>
            normalizeText(g.name).includes(normGoal) ||
            normGoal.includes(normalizeText(g.name))
        ) ??
        goalsData.goals.find((g) => g.is_pinned) ??
        goalsData.goals[0];

      if (!matchedGoal) {
        return NextResponse.json(
          { ok: false, error: 'Crie primeiro uma meta/cofrinho na aba Metas.' },
          { status: 400 }
        );
      }

      const amountCents = toCents(gc.amount_reais);
      await addGoalContributionRepo(
        {
          goal_id: matchedGoal.id,
          household_id: household.id,
          user_id: profile.user_id,
          type: gc.contribution_type,
          amount_cents: amountCents,
          date: getTodayISO(),
          note: gc.note || 'Lançado via comando inteligente',
        },
        supabase
      );

      return NextResponse.json({
        ok: true,
        intent: 'GOAL_CONTRIBUTION',
        transcript: parsed.transcript,
        title:
          gc.contribution_type === 'DEPOSIT'
            ? `Guardado em ${matchedGoal.emoji} ${matchedGoal.name}!`
            : `Resgate em ${matchedGoal.emoji} ${matchedGoal.name}`,
        message: `${
          gc.contribution_type === 'DEPOSIT' ? 'Aporte' : 'Resgate'
        } de ${formatBRL(amountCents)} registrado no cofrinho "${
          matchedGoal.name
        }".`,
      } satisfies SmartCommandResponse);
    }

    // INTENÇÃO 5: RESPONDER PERGUNTA COM DADOS REAIS DO DOMÍNIO
    const q = parsed.query_filter ?? { topic: 'GENERAL_OVERVIEW' };

    if (q.topic === 'PERSON_CARD_DEBT') {
      const inv = computeCardAndPersonInvoices({
        monthTransactions,
        cards,
        people,
        selectedMonth,
        myUserId: profile.user_id,
      });
      const normTarget = q.target_name ? normalizeText(q.target_name) : '';
      const targetSummary = normTarget
        ? inv.byPerson.find((p) =>
            normalizeText(p.person.name).includes(normTarget)
          )
        : inv.byPerson[0];

      if (!targetSummary || targetSummary.totalCents === 0) {
        return NextResponse.json({
          ok: true,
          intent: 'ANSWER_QUERY',
          transcript: parsed.transcript,
          title: 'Consulta de Fatura por Pessoa',
          message: `Não encontrei gastos em cartão para ${
            q.target_name || 'essa pessoa'
          } na fatura de ${selectedMonth}.`,
        } satisfies SmartCommandResponse);
      }

      const miniBars: SmartCommandMiniBar[] = targetSummary.byCard.map((bc) => ({
        label: bc.card.name,
        emoji: '💳',
        valueCents: bc.totalCents,
        percent:
          targetSummary.totalCents > 0
            ? Math.round((bc.totalCents / targetSummary.totalCents) * 100)
            : 0,
        color: bc.card.color,
      }));

      return NextResponse.json({
        ok: true,
        intent: 'ANSWER_QUERY',
        transcript: parsed.transcript,
        title: `${targetSummary.person.emoji} Fatura de ${targetSummary.person.name}`,
        message: `${targetSummary.person.name} acumula ${formatBRL(
          targetSummary.totalCents
        )} nos cartões neste mês (sendo ${formatBRL(
          targetSummary.unsettledCents
        )} pendentes de acerto).`,
        miniBars,
      } satisfies SmartCommandResponse);
    }

    if (q.topic === 'PENDING_RECURRING') {
      const totalPendingCents = pendingRecurring
        .filter((r) => r.item.type === 'DESPESA')
        .reduce((a, r) => a + r.effectiveAmountCents, 0);

      return NextResponse.json({
        ok: true,
        intent: 'ANSWER_QUERY',
        transcript: parsed.transcript,
        title: '📌 Contas Fixas Pendentes',
        message:
          pendingRecurring.length === 0
            ? 'Todas as contas fixas deste mês já estão pagas e confirmadas! 🎉'
            : `Ainda faltam ${
                pendingRecurring.length
              } item(ns) fixo(s) totalizando ${formatBRL(
                totalPendingCents
              )}: ${pendingRecurring
                .map((p) => `${p.item.description} (dia ${p.item.due_day})`)
                .join(', ')}.`,
      } satisfies SmartCommandResponse);
    }

    if (q.topic === 'GOAL_STATUS') {
      const normGoal = q.target_name ? normalizeText(q.target_name) : '';
      const targetGoal =
        (normGoal
          ? goalsData.goals.find((g) => normalizeText(g.name).includes(normGoal))
          : null) ??
        goalsData.goals.find((g) => g.is_pinned) ??
        goalsData.goals[0];

      if (!targetGoal) {
        return NextResponse.json({
          ok: true,
          intent: 'ANSWER_QUERY',
          transcript: parsed.transcript,
          title: '🐷 Status das Metas',
          message: 'Vocês ainda não cadastraram cofrinhos.',
        } satisfies SmartCommandResponse);
      }

      const gs = computeGoalSummary({
        goal: targetGoal,
        contributions: goalsData.contributions,
        people,
        currentUserId: profile.user_id,
        currentUserName: profile.display_name,
      });

      return NextResponse.json({
        ok: true,
        intent: 'ANSWER_QUERY',
        transcript: parsed.transcript,
        title: `${targetGoal.emoji} ${targetGoal.name}`,
        message: `Vocês já acumularam ${formatBRL(
          gs.accumulatedCents
        )} de ${formatBRL(targetGoal.target_cents)} (${
          gs.progressPercent
        }%). Faltam ${formatBRL(gs.remainingCents)}${
          gs.requiredMonthlyCents
            ? ` (~${formatBRL(gs.requiredMonthlyCents)}/mês até o prazo).`
            : '.'
        }`,
      } satisfies SmartCommandResponse);
    }

    // Visão geral / gastos por categoria
    const breakdown = computeCategoryBreakdown({
      monthTransactions,
      categories,
      viewScope: activeView === 'PERSONAL' ? 'PERSONAL' : 'SHARED',
      myUserId: profile.user_id,
      myPersonId: myPerson?.id ?? null,
      couplePeople: people,
    });
    const totalOut = breakdown.reduce((a, b) => a + b.spentCents, 0);

    if (q.topic === 'CATEGORY_SPEND' && q.target_name) {
      const normCat = normalizeText(q.target_name);
      const foundCat = breakdown.find((b) =>
        normalizeText(b.name).includes(normCat)
      );
      if (foundCat) {
        return NextResponse.json({
          ok: true,
          intent: 'ANSWER_QUERY',
          transcript: parsed.transcript,
          title: `${foundCat.emoji} Gastos em ${foundCat.name}`,
          message: `Neste mês foram gastos ${formatBRL(foundCat.spentCents)} em ${
            foundCat.name
          }${
            foundCat.limitCents > 0
              ? ` (${foundCat.percentOfLimit}% do limite de ${formatBRL(
                  foundCat.limitCents
                )}).`
              : '.'
          }`,
        } satisfies SmartCommandResponse);
      }
    }

    const topBars: SmartCommandMiniBar[] = breakdown
      .filter((b) => b.spentCents > 0)
      .slice(0, 4)
      .map((b) => ({
        label: b.name,
        emoji: b.emoji,
        valueCents: b.spentCents,
        percent: b.percentOfTotal,
        color: b.color,
      }));

    return NextResponse.json({
      ok: true,
      intent: 'ANSWER_QUERY',
      transcript: parsed.transcript,
      title: '🐾 Raio-X dos Gastos do Mês',
      message:
        topBars.length > 0
          ? `Total de saídas no escopo atual: ${formatBRL(
              totalOut
            )}. A maior fatia está em ${topBars[0].label} (${formatBRL(
              topBars[0].valueCents
            )}).`
          : 'Ainda não há despesas lançadas neste mês.',
      miniBars: topBars,
    } satisfies SmartCommandResponse);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Erro interno no comando de IA';
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
