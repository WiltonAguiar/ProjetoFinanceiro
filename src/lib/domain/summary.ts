// ============================================================================
// DOMÍNIO PURO: RESUMOS DE SALDO PESSOAL, COMPARTILHADO, CARTÃO X PESSOA E GRÁFICOS
// Regras críticas garantidas:
// 1. Compras de terceiros (ex: Mãe) NUNCA entram no gasto pessoal nem descontam do salário.
// 2. Aportes em cofrinhos reduzem Saldo Livre, mas NUNCA inflam Despesas de consumo.
// 3. Transferências nunca distorcem Entradas ou Saídas.
// ============================================================================

import type {
  CardInvoiceSummary,
  Category,
  CategorySpendItem,
  CreditCard,
  FutureInvoicePoint,
  GoalContribution,
  MonthlyEvolutionPoint,
  Person,
  PersonCardBreakdownItem,
  PersonInvoiceSummary,
  RecurringChecklistItem,
  ScopeType,
  Transaction,
} from '@/types/finance';
import { addMonthsToYearMonth, formatYearMonthLabel } from './billing';
import { formatBRL, splitCents } from './money';

export interface PersonalFinancialSummary {
  myPersonalIncomeCents: number;
  mySharedIncomeShareCents: number;
  totalIncomeCents: number;
  myPersonalExpenseCents: number;
  mySharedExpenseShareCents: number;
  totalExpenseCents: number;
  netGoalSavedMonthCents: number;
  pendingFixedExpenseCents: number;
  pendingFixedIncomeCents: number;
  currentBalanceCents: number;
  projectedFreeBalanceCents: number;
  savingsRatePercent: number;
  txCount: number;
}

export interface SharedFinancialSummary {
  sharedIncomeCents: number;
  coupleSharedExpenseCents: number;
  externalThirdPartyCents: number;
  netSharedBalanceCents: number;
  pendingSharedFixedExpenseCents: number;
  sharedGoalSavedMonthCents: number;
  txCount: number;
}

export interface SettlementSummary {
  coupleNetText: string;
  coupleNetAmountCents: number;
  creditorPerson: Person | null;
  debtorPerson: Person | null;
  externalDebts: Array<{
    person: Person;
    unsettledCents: number;
    totalMonthCents: number;
  }>;
}

/**
 * Obtém a cota em centavos de uma pessoa específica em uma transação.
 */
export function getPersonShareInTransaction(
  tx: Transaction,
  personId: string | null,
  couplePeople: Person[]
): number {
  if (!personId) return 0;

  if (tx.splits && tx.splits.length > 0) {
    const found = tx.splits.find((s) => s.person_id === personId);
    return found ? found.share_cents : 0;
  }

  // Fallback caso uma transação SHARED antiga não tenha splits gravados: divide entre membros não-externos
  if (tx.scope === 'SHARED') {
    const internal = couplePeople.filter((p) => !p.is_external);
    if (internal.some((p) => p.id === personId)) {
      const fallback = splitCents(
        tx.amount_cents,
        'EQUAL',
        internal.map((p) => ({ person_id: p.id }))
      );
      return fallback.find((s) => s.person_id === personId)?.share_cents ?? 0;
    }
  }

  return 0;
}

/**
 * Calcula o resumo financeiro estrito da aba [ 👤 Meu Perfil ].
 */
export function computePersonalSummary(params: {
  monthTransactions: Transaction[];
  recurringChecklist: RecurringChecklistItem[];
  goalContributions: GoalContribution[];
  selectedMonth: string;
  myUserId: string;
  myPersonId: string | null;
  couplePeople: Person[];
}): PersonalFinancialSummary {
  const {
    monthTransactions,
    recurringChecklist,
    goalContributions,
    selectedMonth,
    myUserId,
    myPersonId,
    couplePeople,
  } = params;

  let myPersonalIncomeCents = 0;
  let mySharedIncomeShareCents = 0;
  let myPersonalExpenseCents = 0;
  let mySharedExpenseShareCents = 0;
  let txCount = 0;

  for (const tx of monthTransactions) {
    if (tx.type === 'TRANSFERENCIA') continue;

    if (tx.scope === 'PERSONAL' && tx.owner_id === myUserId) {
      txCount++;
      if (tx.type === 'RECEITA') myPersonalIncomeCents += tx.amount_cents;
      if (tx.type === 'DESPESA') myPersonalExpenseCents += tx.amount_cents;
    } else if (tx.scope === 'SHARED') {
      const myShare = getPersonShareInTransaction(tx, myPersonId, couplePeople);
      if (myShare > 0) {
        txCount++;
        if (tx.type === 'RECEITA') mySharedIncomeShareCents += myShare;
        if (tx.type === 'DESPESA') mySharedExpenseShareCents += myShare;
      }
    }
  }

  const totalIncomeCents = myPersonalIncomeCents + mySharedIncomeShareCents;
  const totalExpenseCents = myPersonalExpenseCents + mySharedExpenseShareCents;

  // Aportes líquidos do usuário em cofrinhos no mês selecionado
  let deposits = 0;
  let withdrawals = 0;
  for (const gc of goalContributions) {
    if (gc.user_id === myUserId && gc.date.startsWith(selectedMonth)) {
      if (gc.type === 'DEPOSIT') deposits += gc.amount_cents;
      else withdrawals += gc.amount_cents;
    }
  }
  const netGoalSavedMonthCents = deposits - withdrawals;

  // Fixos pendentes no mês (apenas a minha parte!)
  let pendingFixedExpenseCents = 0;
  let pendingFixedIncomeCents = 0;
  for (const rc of recurringChecklist) {
    if (rc.status !== 'PAID') {
      if (rc.item.type === 'DESPESA') pendingFixedExpenseCents += rc.myShareCents;
      else pendingFixedIncomeCents += rc.myShareCents;
    }
  }

  const currentBalanceCents =
    totalIncomeCents -
    myPersonalExpenseCents -
    mySharedExpenseShareCents -
    netGoalSavedMonthCents;

  const projectedFreeBalanceCents = currentBalanceCents - pendingFixedExpenseCents;

  const freePlusGoals = currentBalanceCents + Math.max(0, netGoalSavedMonthCents);
  const savingsRatePercent =
    totalIncomeCents > 0
      ? Math.max(0, Math.min(100, Math.round((freePlusGoals / totalIncomeCents) * 100)))
      : 0;

  return {
    myPersonalIncomeCents,
    mySharedIncomeShareCents,
    totalIncomeCents,
    myPersonalExpenseCents,
    mySharedExpenseShareCents,
    totalExpenseCents,
    netGoalSavedMonthCents,
    pendingFixedExpenseCents,
    pendingFixedIncomeCents,
    currentBalanceCents,
    projectedFreeBalanceCents,
    savingsRatePercent,
    txCount,
  };
}

/**
 * Calcula o resumo financeiro da aba [ 💑 Compartilhado ].
 */
export function computeSharedSummary(params: {
  monthTransactions: Transaction[];
  recurringChecklist: RecurringChecklistItem[];
  goalContributions: GoalContribution[];
  selectedMonth: string;
  people: Person[];
}): SharedFinancialSummary {
  const { monthTransactions, recurringChecklist, goalContributions, selectedMonth, people } =
    params;

  const externalIds = new Set(people.filter((p) => p.is_external).map((p) => p.id));

  let sharedIncomeCents = 0;
  let coupleSharedExpenseCents = 0;
  let externalThirdPartyCents = 0;
  let txCount = 0;

  for (const tx of monthTransactions) {
    if (tx.scope !== 'SHARED' || tx.type === 'TRANSFERENCIA') continue;
    txCount++;

    if (tx.type === 'RECEITA') {
      sharedIncomeCents += tx.amount_cents;
    } else if (tx.type === 'DESPESA') {
      if (tx.splits && tx.splits.length > 0) {
        for (const sp of tx.splits) {
          if (externalIds.has(sp.person_id)) {
            externalThirdPartyCents += sp.share_cents;
          } else {
            coupleSharedExpenseCents += sp.share_cents;
          }
        }
      } else {
        coupleSharedExpenseCents += tx.amount_cents;
      }
    }
  }

  let pendingSharedFixedExpenseCents = 0;
  for (const rc of recurringChecklist) {
    if (rc.status !== 'PAID' && rc.item.scope === 'SHARED' && rc.item.type === 'DESPESA') {
      pendingSharedFixedExpenseCents += rc.effectiveAmountCents;
    }
  }

  let sharedGoalSavedMonthCents = 0;
  for (const gc of goalContributions) {
    if (gc.date.startsWith(selectedMonth)) {
      sharedGoalSavedMonthCents +=
        gc.type === 'DEPOSIT' ? gc.amount_cents : -gc.amount_cents;
    }
  }

  const netSharedBalanceCents = sharedIncomeCents - coupleSharedExpenseCents;

  return {
    sharedIncomeCents,
    coupleSharedExpenseCents,
    externalThirdPartyCents,
    netSharedBalanceCents,
    pendingSharedFixedExpenseCents,
    sharedGoalSavedMonthCents,
    txCount,
  };
}

/**
 * Calcula acerto entre o casal + quanto terceiros (ex: Mãe) devem no mês.
 */
export function computeSettlementSummary(params: {
  monthTransactions: Transaction[];
  people: Person[];
}): SettlementSummary {
  const { monthTransactions, people } = params;
  const coupleMembers = people.filter((p) => !p.is_external);
  const externalPeople = people.filter((p) => p.is_external);

  // Mapa: personA -> quanto deve para personB
  const personByUserId = new Map<string, Person>();
  for (const p of coupleMembers) {
    if (p.linked_user_id) personByUserId.set(p.linked_user_id, p);
  }

  let p0OwesP1 = 0;
  let p1OwesP0 = 0;
  const [p0, p1] = coupleMembers;

  const externalTotals = new Map<string, { unsettled: number; total: number }>();
  for (const ext of externalPeople) {
    externalTotals.set(ext.id, { unsettled: 0, total: 0 });
  }

  for (const tx of monthTransactions) {
    if (tx.scope !== 'SHARED' || tx.type !== 'DESPESA' || !tx.splits) continue;

    const payerPerson = tx.paid_by_user_id
      ? personByUserId.get(tx.paid_by_user_id) ?? null
      : null;

    for (const sp of tx.splits) {
      if (externalTotals.has(sp.person_id)) {
        const cur = externalTotals.get(sp.person_id)!;
        cur.total += sp.share_cents;
        if (!sp.is_settled) cur.unsettled += sp.share_cents;
      } else if (p0 && p1 && payerPerson && !sp.is_settled) {
        if (payerPerson.id === p0.id && sp.person_id === p1.id) {
          p1OwesP0 += sp.share_cents;
        } else if (payerPerson.id === p1.id && sp.person_id === p0.id) {
          p0OwesP1 += sp.share_cents;
        }
      }
    }
  }

  let coupleNetAmountCents = 0;
  let creditorPerson: Person | null = null;
  let debtorPerson: Person | null = null;
  let coupleNetText = 'Tudo quitado entre o casal neste mês! 💚';

  if (p0 && p1) {
    const diff = p1OwesP0 - p0OwesP1;
    if (diff > 0) {
      coupleNetAmountCents = diff;
      creditorPerson = p0;
      debtorPerson = p1;
      coupleNetText = `${p1.name} deve ${formatBRL(diff)} para ${p0.name}`;
    } else if (diff < 0) {
      coupleNetAmountCents = Math.abs(diff);
      creditorPerson = p1;
      debtorPerson = p0;
      coupleNetText = `${p0.name} deve ${formatBRL(Math.abs(diff))} para ${p1.name}`;
    }
  }

  const externalDebts = externalPeople
    .map((person) => {
      const rec = externalTotals.get(person.id) ?? { unsettled: 0, total: 0 };
      return {
        person,
        unsettledCents: rec.unsettled,
        totalMonthCents: rec.total,
      };
    })
    .filter((d) => d.totalMonthCents > 0)
    .sort((a, b) => b.unsettledCents - a.unsettledCents);

  return {
    coupleNetText,
    coupleNetAmountCents,
    creditorPerson,
    debtorPerson,
    externalDebts,
  };
}

/**
 * Gastos por categoria para gráficos (Barras + Rosca) e barras de limite.
 * Na visão PERSONAL soma apenas os gastos pessoais + minha cota nas compartilhadas!
 */
export function computeCategoryBreakdown(params: {
  monthTransactions: Transaction[];
  categories: Category[];
  viewScope: ScopeType;
  myUserId: string;
  myPersonId: string | null;
  couplePeople: Person[];
}): CategorySpendItem[] {
  const {
    monthTransactions,
    categories,
    viewScope,
    myUserId,
    myPersonId,
    couplePeople,
  } = params;

  const externalIds = new Set(couplePeople.filter((p) => p.is_external).map((p) => p.id));
  const catMap = new Map<string, Category>();
  for (const c of categories) catMap.set(c.id, c);

  const spentByCat = new Map<string, number>();

  for (const tx of monthTransactions) {
    if (tx.type !== 'DESPESA') continue;

    let effectiveCents = 0;
    if (viewScope === 'PERSONAL') {
      if (tx.scope === 'PERSONAL' && tx.owner_id === myUserId) {
        effectiveCents = tx.amount_cents;
      } else if (tx.scope === 'SHARED') {
        effectiveCents = getPersonShareInTransaction(tx, myPersonId, couplePeople);
      }
    } else {
      // SHARED: soma cotas do casal (exclui compras 100% de terceiros externos para não distorcer consumo do casal)
      if (tx.scope === 'SHARED') {
        if (tx.splits && tx.splits.length > 0) {
          effectiveCents = tx.splits
            .filter((s) => !externalIds.has(s.person_id))
            .reduce((acc, s) => acc + s.share_cents, 0);
        } else {
          effectiveCents = tx.amount_cents;
        }
      }
    }

    if (effectiveCents <= 0) continue;
    const catId = tx.category_id ?? 'uncategorized';
    spentByCat.set(catId, (spentByCat.get(catId) ?? 0) + effectiveCents);
  }

  const totalSpentAll = Array.from(spentByCat.values()).reduce((a, b) => a + b, 0);

  // Inclui categorias com limite configurado ou com gasto > 0 no escopo
  const relevantIds = new Set<string>([
    ...Array.from(spentByCat.keys()),
    ...categories
      .filter((c) => c.scope === viewScope && c.monthly_limit_cents > 0)
      .map((c) => c.id),
  ]);

  const items: CategorySpendItem[] = Array.from(relevantIds).map((catId) => {
    const cat = catMap.get(catId);
    const spentCents = spentByCat.get(catId) ?? 0;
    const limitCents = cat?.monthly_limit_cents ?? 0;
    const percentOfLimit =
      limitCents > 0 ? Math.round((spentCents / limitCents) * 100) : 0;
    const percentOfTotal =
      totalSpentAll > 0 ? Math.round((spentCents / totalSpentAll) * 100) : 0;

    return {
      categoryId: catId,
      name: cat?.name ?? 'Outros',
      emoji: cat?.emoji ?? '🏷️',
      color: cat?.color ?? '#D6E6F2',
      spentCents,
      limitCents,
      percentOfLimit,
      percentOfTotal,
    };
  });

  return items.sort((a, b) => b.spentCents - a.spentCents);
}

/**
 * Evolução dos últimos 6 meses (Entradas vs Saídas) para o Gráfico 3.
 */
export function computeLast6MonthsEvolution(params: {
  allTransactions: Transaction[];
  selectedMonth: string;
  viewScope: ScopeType;
  myUserId: string;
  myPersonId: string | null;
  couplePeople: Person[];
}): MonthlyEvolutionPoint[] {
  const {
    allTransactions,
    selectedMonth,
    viewScope,
    myUserId,
    myPersonId,
    couplePeople,
  } = params;
  const externalIds = new Set(couplePeople.filter((p) => p.is_external).map((p) => p.id));

  const points: MonthlyEvolutionPoint[] = [];

  for (let delta = -5; delta <= 0; delta++) {
    const ym = addMonthsToYearMonth(selectedMonth, delta);
    let incomeCents = 0;
    let expenseCents = 0;

    for (const tx of allTransactions) {
      if (tx.billing_month !== ym || tx.type === 'TRANSFERENCIA') continue;

      if (viewScope === 'PERSONAL') {
        if (tx.scope === 'PERSONAL' && tx.owner_id === myUserId) {
          if (tx.type === 'RECEITA') incomeCents += tx.amount_cents;
          if (tx.type === 'DESPESA') expenseCents += tx.amount_cents;
        } else if (tx.scope === 'SHARED') {
          const share = getPersonShareInTransaction(tx, myPersonId, couplePeople);
          if (tx.type === 'RECEITA') incomeCents += share;
          if (tx.type === 'DESPESA') expenseCents += share;
        }
      } else if (tx.scope === 'SHARED') {
        if (tx.type === 'RECEITA') {
          incomeCents += tx.amount_cents;
        } else if (tx.type === 'DESPESA') {
          if (tx.splits && tx.splits.length > 0) {
            expenseCents += tx.splits
              .filter((s) => !externalIds.has(s.person_id))
              .reduce((a, s) => a + s.share_cents, 0);
          } else {
            expenseCents += tx.amount_cents;
          }
        }
      }
    }

    points.push({
      month: ym,
      label: formatYearMonthLabel(ym, true),
      incomeCents,
      expenseCents,
    });
  }

  return points;
}

/**
 * Comprometimento de Faturas Futuras (próximos 6 meses empilhados por Minha parte / Parceiro / Terceiros).
 */
export function computeFuture6MonthsInvoices(params: {
  allTransactions: Transaction[];
  selectedMonth: string;
  myUserId: string;
  myPersonId: string | null;
  people: Person[];
}): FutureInvoicePoint[] {
  const { allTransactions, selectedMonth, myUserId, myPersonId, people } = params;
  const externalIds = new Set(people.filter((p) => p.is_external).map((p) => p.id));

  const points: FutureInvoicePoint[] = [];

  for (let delta = 0; delta < 6; delta++) {
    const ym = addMonthsToYearMonth(selectedMonth, delta);
    let myShareCents = 0;
    let partnerShareCents = 0;
    let externalShareCents = 0;

    for (const tx of allTransactions) {
      if (!tx.card_id || tx.type !== 'DESPESA' || tx.billing_month !== ym) continue;

      if (tx.scope === 'PERSONAL') {
        if (tx.owner_id === myUserId) {
          myShareCents += tx.amount_cents;
        } else {
          partnerShareCents += tx.amount_cents;
        }
      } else if (tx.splits && tx.splits.length > 0) {
        for (const sp of tx.splits) {
          if (myPersonId && sp.person_id === myPersonId) {
            myShareCents += sp.share_cents;
          } else if (externalIds.has(sp.person_id)) {
            externalShareCents += sp.share_cents;
          } else {
            partnerShareCents += sp.share_cents;
          }
        }
      } else {
        // Sem split explícito: divide 50/50 entre o casal
        const half = Math.round(tx.amount_cents / 2);
        myShareCents += half;
        partnerShareCents += tx.amount_cents - half;
      }
    }

    points.push({
      month: ym,
      label: formatYearMonthLabel(ym, true),
      myShareCents,
      partnerShareCents,
      externalShareCents,
      totalCents: myShareCents + partnerShareCents + externalShareCents,
    });
  }

  return points;
}

/**
 * Agrupa faturas do mês por Cartão -> por Pessoa, e por Pessoa -> por Cartão.
 */
export function computeCardAndPersonInvoices(params: {
  monthTransactions: Transaction[];
  cards: CreditCard[];
  people: Person[];
  selectedMonth: string;
  myUserId: string;
}): {
  byCard: CardInvoiceSummary[];
  byPerson: PersonInvoiceSummary[];
} {
  const { monthTransactions, cards, people, selectedMonth, myUserId } = params;

  const cardMap = new Map(cards.map((c) => [c.id, c]));
  const personMap = new Map(people.map((p) => [p.id, p]));
  const personByUserId = new Map<string, Person>();
  for (const p of people) {
    if (p.linked_user_id) personByUserId.set(p.linked_user_id, p);
  }

  const allItems: PersonCardBreakdownItem[] = [];

  for (const tx of monthTransactions) {
    if (!tx.card_id || tx.type !== 'DESPESA' || tx.billing_month !== selectedMonth) {
      continue;
    }
    const card = cardMap.get(tx.card_id);
    if (!card) continue;

    const installmentLabel =
      tx.installment_total && tx.installment_total > 1
        ? `${tx.installment_number ?? 1}/${tx.installment_total}`
        : null;

    if (tx.scope === 'PERSONAL') {
      const ownerPerson =
        personByUserId.get(tx.owner_id) ??
        people.find((p) => p.linked_user_id === myUserId);
      if (!ownerPerson) continue;

      allItems.push({
        transactionId: tx.id,
        splitId: null,
        date: tx.date,
        description: tx.description,
        installmentLabel,
        shareCents: tx.amount_cents,
        totalTxCents: tx.amount_cents,
        isSettled: tx.status === 'PAGO',
        cardId: card.id,
        cardName: card.name,
        personId: ownerPerson.id,
        personName: ownerPerson.name,
      });
    } else if (tx.splits && tx.splits.length > 0) {
      for (const sp of tx.splits) {
        if (sp.share_cents <= 0) continue;
        const person = personMap.get(sp.person_id);
        if (!person) continue;

        allItems.push({
          transactionId: tx.id,
          splitId: sp.id,
          date: tx.date,
          description: tx.description,
          installmentLabel,
          shareCents: sp.share_cents,
          totalTxCents: tx.amount_cents,
          isSettled: sp.is_settled,
          cardId: card.id,
          cardName: card.name,
          personId: person.id,
          personName: person.name,
        });
      }
    } else {
      // Fallback igualitário entre membros internos do casal
      const internal = people.filter((p) => !p.is_external);
      const fallbackSplits = splitCents(
        tx.amount_cents,
        'EQUAL',
        internal.map((p) => ({ person_id: p.id }))
      );
      for (const fs of fallbackSplits) {
        const person = personMap.get(fs.person_id);
        if (!person) continue;
        allItems.push({
          transactionId: tx.id,
          splitId: null,
          date: tx.date,
          description: tx.description,
          installmentLabel,
          shareCents: fs.share_cents,
          totalTxCents: tx.amount_cents,
          isSettled: false,
          cardId: card.id,
          cardName: card.name,
          personId: person.id,
          personName: person.name,
        });
      }
    }
  }

  const byCard: CardInvoiceSummary[] = cards.map((card) => {
    const cardItems = allItems.filter((i) => i.cardId === card.id);
    const totalInvoiceCents = cardItems.reduce((a, i) => a + i.shareCents, 0);

    const personGroups = people
      .map((person) => {
        const pItems = cardItems.filter((i) => i.personId === person.id);
        const totalCents = pItems.reduce((a, i) => a + i.shareCents, 0);
        const unsettledCents = pItems
          .filter((i) => !i.isSettled)
          .reduce((a, i) => a + i.shareCents, 0);
        return {
          person,
          totalCents,
          unsettledCents,
          allSettled: pItems.length > 0 && unsettledCents === 0,
          items: pItems,
        };
      })
      .filter((g) => g.totalCents > 0)
      .sort((a, b) => b.totalCents - a.totalCents);

    return {
      card,
      month: selectedMonth,
      totalInvoiceCents,
      byPerson: personGroups,
    };
  });

  const byPerson: PersonInvoiceSummary[] = people.map((person) => {
    const personItems = allItems.filter((i) => i.personId === person.id);
    const totalCents = personItems.reduce((a, i) => a + i.shareCents, 0);
    const unsettledCents = personItems
      .filter((i) => !i.isSettled)
      .reduce((a, i) => a + i.shareCents, 0);

    const cardGroups = cards
      .map((card) => {
        const cItems = personItems.filter((i) => i.cardId === card.id);
        const cTotal = cItems.reduce((a, i) => a + i.shareCents, 0);
        const cUnsettled = cItems
          .filter((i) => !i.isSettled)
          .reduce((a, i) => a + i.shareCents, 0);
        return {
          card,
          totalCents: cTotal,
          unsettledCents: cUnsettled,
          items: cItems,
        };
      })
      .filter((g) => g.totalCents > 0)
      .sort((a, b) => b.totalCents - a.totalCents);

    return {
      person,
      month: selectedMonth,
      totalCents,
      unsettledCents,
      byCard: cardGroups,
    };
  });

  return { byCard, byPerson };
}

/**
 * Formata texto amigável pronto para colar no WhatsApp com o resumo da fatura de uma pessoa!
 */
export function formatWhatsAppInvoiceText(params: {
  personName: string;
  personEmoji: string;
  cardName: string;
  dueDay: number;
  selectedMonth: string;
  items: PersonCardBreakdownItem[];
  totalCents: number;
  unsettledCents: number;
}): string {
  const monthLabel = formatYearMonthLabel(params.selectedMonth, false);
  const lines = [
    `🐾 *Resumo da Fatura • ${params.cardName}* (${monthLabel})`,
    `👤 *${params.personEmoji} ${params.personName}* • Vencimento dia ${String(
      params.dueDay
    ).padStart(2, '0')}`,
    '',
  ];

  for (const item of params.items) {
    const dParts = item.date.split('-');
    const shortDate = dParts.length === 3 ? `${dParts[2]}/${dParts[1]}` : item.date;
    const inst = item.installmentLabel ? ` (${item.installmentLabel})` : '';
    const check = item.isSettled ? ' ✅' : '';
    lines.push(
      `• ${shortDate} - ${item.description}${inst}: *${formatBRL(item.shareCents)}*${check}`
    );
  }

  lines.push('');
  lines.push(`💰 *Total da parte de ${params.personName}:* ${formatBRL(params.totalCents)}`);
  if (params.unsettledCents < params.totalCents) {
    lines.push(`⏳ *Pendente de acerto:* ${formatBRL(params.unsettledCents)}`);
  }

  return lines.join('\n');
}
