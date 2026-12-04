// ============================================================================
// ROUTE HANDLER: POST /api/ai/advisor
// Envia resumo numérico compacto já calculado em TypeScript (incluindo vales/Flash
// separados do caixa em dinheiro!) para o Gemini gerar 3 dicas práticas com cache!
// ============================================================================

import { NextResponse } from 'next/server';

export const maxDuration = 30;
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { aiProvider } from '@/lib/ai/gemini.provider';
import {
  addMonthsToYearMonth,
  formatYearMonthLabel,
  getCurrentYearMonth,
} from '@/lib/domain/billing';
import { formatBRL } from '@/lib/domain/money';
import { buildRecurringChecklist } from '@/lib/domain/recurring';
import {
  calculateBenefitBalances,
  computeCategoryBreakdown,
  computeFuture6MonthsInvoices,
  computePersonalSummary,
  computeSharedSummary,
} from '@/lib/domain/summary';
import { computeGoalSummary } from '@/lib/domain/goals';
import { computeSmartAdvisorMetrics } from '@/lib/domain/advisor';
import {
  getProfileAndHouseholdRepo,
  getSessionUser,
  saveInsightsCacheRepo,
} from '@/lib/repositories/profile.repo';
import { listCategoriesRepo } from '@/lib/repositories/categories.repo';
import { listPeopleRepo } from '@/lib/repositories/people.repo';
import { listRecurringItemsRepo } from '@/lib/repositories/recurring.repo';
import { listTransactionsRangeRepo } from '@/lib/repositories/transactions.repo';
import { listGoalsAndContributionsRepo } from '@/lib/repositories/goals.repo';
import type { InsightsCachePayload, ScopeType } from '@/types/finance';

export async function POST(request: Request) {
  try {
    const supabase = await createSupabaseServerClient();
    const user = await getSessionUser(supabase);
    if (!user) {
      return NextResponse.json(
        { error: 'Sessão expirada. Faça login novamente.' },
        { status: 401 }
      );
    }

    const body = (await request.json()) as {
      scope?: ScopeType;
      selectedMonth?: string;
    };

    const scope: ScopeType = body.scope === 'SHARED' ? 'SHARED' : 'PERSONAL';
    const selectedMonth = body.selectedMonth || getCurrentYearMonth();

    const { profile, household } = await getProfileAndHouseholdRepo(
      user.id,
      'Wilton',
      supabase
    );

    const [categories, people, recurringItems, allTransactions, goalsData] =
      await Promise.all([
        listCategoriesRepo(household.id, supabase),
        listPeopleRepo(household.id, supabase),
        listRecurringItemsRepo(household.id, supabase),
        listTransactionsRangeRepo(
          {
            householdId: household.id,
            fromMonth: addMonthsToYearMonth(selectedMonth, -3),
            toMonth: addMonthsToYearMonth(selectedMonth, 6),
          },
          supabase
        ),
        listGoalsAndContributionsRepo(household.id, supabase),
      ]);

    const myPerson =
      people.find((p) => p.linked_user_id === profile.user_id) ?? null;
    const userBenefits = profile.benefits ?? [];
    const monthTransactions = allTransactions.filter(
      (t) => t.billing_month === selectedMonth
    );

    const checklist = buildRecurringChecklist({
      recurringItems,
      monthTransactions,
      selectedMonth,
      scopeFilter: scope,
      myUserId: profile.user_id,
      myPersonId: myPerson?.id ?? null,
      couplePeople: people,
    });

    const benefitBalances = calculateBenefitBalances({
      benefits: userBenefits,
      transactions: allTransactions,
      recurringItems,
      currentUserId: profile.user_id,
      currentMonth: selectedMonth,
    });

    const personalSummary = computePersonalSummary({
      monthTransactions,
      recurringChecklist: checklist,
      goalContributions: goalsData.contributions,
      selectedMonth,
      myUserId: profile.user_id,
      myPersonId: myPerson?.id ?? null,
      couplePeople: people,
      userBenefits,
    });

    const sharedSummary = computeSharedSummary({
      monthTransactions,
      recurringChecklist: checklist,
      goalContributions: goalsData.contributions,
      selectedMonth,
      people,
    });

    const breakdown = computeCategoryBreakdown({
      monthTransactions,
      categories,
      viewScope: scope,
      myUserId: profile.user_id,
      myPersonId: myPerson?.id ?? null,
      couplePeople: people,
    });

    const futureInvoices = computeFuture6MonthsInvoices({
      allTransactions,
      selectedMonth,
      viewScope: scope,
      myUserId: profile.user_id,
      myPersonId: myPerson?.id ?? null,
      people,
    });

    const projectedFreeCents =
      scope === 'PERSONAL'
        ? personalSummary.projectedFreeBalanceCents
        : sharedSummary.netSharedBalanceCents -
          sharedSummary.pendingSharedFixedExpenseCents;

    const monthlyGoalCents =
      scope === 'PERSONAL'
        ? profile.monthly_goal_cents
        : household.shared_monthly_goal_cents;

    const advisorMetrics = computeSmartAdvisorMetrics({
      projectedFreeBalanceCents: projectedFreeCents,
      monthlyGoalCents,
      categoryBreakdown: breakdown,
      allTransactions,
      selectedMonth,
      viewScope: scope,
      myUserId: profile.user_id,
      myPersonId: myPerson?.id ?? null,
      couplePeople: people,
      benefitBalances,
    });

    const pinnedGoalObj =
      goalsData.goals.find((g) => g.is_pinned) ?? goalsData.goals[0] ?? null;
    const pinnedGoalSummary = pinnedGoalObj
      ? computeGoalSummary({
          goal: pinnedGoalObj,
          contributions: goalsData.contributions,
          people,
          currentUserId: profile.user_id,
          currentUserName: profile.display_name,
        })
      : null;

    const aiResult = await aiProvider.generateAdvisorInsights({
      scope,
      monthLabel: formatYearMonthLabel(selectedMonth, false),
      userName: profile.display_name,
      incomeBRL: formatBRL(
        scope === 'PERSONAL'
          ? personalSummary.totalIncomeCents
          : sharedSummary.sharedIncomeCents
      ),
      expensesBRL: formatBRL(
        scope === 'PERSONAL'
          ? personalSummary.totalExpenseCents
          : sharedSummary.coupleSharedExpenseCents
      ),
      projectedFreeBalanceBRL: formatBRL(projectedFreeCents),
      dailySafeToSpendBRL: formatBRL(advisorMetrics.dailySafeToSpendCents),
      pendingFixedBRL: formatBRL(
        scope === 'PERSONAL'
          ? personalSummary.pendingFixedExpenseCents
          : sharedSummary.pendingSharedFixedExpenseCents
      ),
      benefitWallets:
        scope === 'PERSONAL'
          ? benefitBalances.map((bb) => ({
              name: bb.benefit.name,
              remainingBRL: formatBRL(bb.remainingCents),
              spentBRL: formatBRL(bb.spentMonthCents),
            }))
          : undefined,
      topCategories: breakdown.slice(0, 4).map((c) => ({
        name: c.name,
        spentBRL: formatBRL(c.spentCents),
        limitPct: c.percentOfLimit,
      })),
      futureInvoicesBRL: futureInvoices.slice(0, 4).map((f) => ({
        month: f.label,
        totalBRL: formatBRL(f.totalCents),
      })),
      pinnedGoal: pinnedGoalSummary
        ? {
            name: pinnedGoalSummary.goal.name,
            accumulatedBRL: formatBRL(pinnedGoalSummary.accumulatedCents),
            targetBRL: formatBRL(pinnedGoalSummary.goal.target_cents),
            progressPct: pinnedGoalSummary.progressPercent,
          }
        : null,
    });

    const payload: InsightsCachePayload = {
      summary: aiResult.summary,
      tips: aiResult.tips.slice(0, 3),
      generatedAt: new Date().toISOString(),
    };

    await saveInsightsCacheRepo(
      {
        householdId: household.id,
        userId: profile.user_id,
        scope,
        month: selectedMonth,
        payload,
      },
      supabase
    );

    return NextResponse.json({ ok: true, payload });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Erro ao gerar conselhos da IA';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
