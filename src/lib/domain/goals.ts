// ============================================================================
// DOMÍNIO PURO: METAS & COFRINHOS INTELIGENTES + SIMULADOR DE PROJEÇÃO
// ============================================================================

import { APP_CONFIG } from '@/config/app.config';
import type {
  ComfortProfile,
  GoalContribution,
  MemberGoalCapacity,
  Person,
  SavingsGoal,
} from '@/types/finance';
import { addMonthsToYearMonth, formatYearMonthLabel, getCurrentYearMonth } from './billing';

export interface GoalMemberLeaderboardItem {
  user_id: string;
  name: string;
  emoji: string;
  color: string;
  netCents: number;
  depositCents: number;
  withdrawalCents: number;
}

export interface GoalComputedSummary {
  goal: SavingsGoal;
  accumulatedCents: number;
  remainingCents: number;
  progressPercent: number;
  monthsRemaining: number | null;
  requiredMonthlyCents: number | null;
  targetMonthLabel: string | null;
  leaderboard: GoalMemberLeaderboardItem[];
}

export function computeMonthsUntilDate(
  targetDateISO: string | null,
  now: Date = new Date()
): number | null {
  if (!targetDateISO) return null;
  const parts = targetDateISO.split('-').map(Number);
  if (parts.length < 2 || parts.some((n) => Number.isNaN(n))) return null;
  const [targetYear, targetMonth] = parts;
  const diff =
    (targetYear - now.getFullYear()) * 12 + (targetMonth - (now.getMonth() + 1));
  return Math.max(0, diff);
}

/**
 * Calcula progresso, placar por pessoa e ritmo mensal necessário para um cofrinho.
 */
export function computeGoalSummary(params: {
  goal: SavingsGoal;
  contributions: GoalContribution[];
  people: Person[];
  currentUserId: string;
  currentUserName: string;
  now?: Date;
}): GoalComputedSummary {
  const { goal, contributions, people, currentUserId, currentUserName, now = new Date() } =
    params;

  const goalContribs = contributions.filter((c) => c.goal_id === goal.id);

  let totalDeposits = 0;
  let totalWithdrawals = 0;
  const byUser = new Map<
    string,
    { depositCents: number; withdrawalCents: number }
  >();

  for (const c of goalContribs) {
    const entry = byUser.get(c.user_id) ?? { depositCents: 0, withdrawalCents: 0 };
    if (c.type === 'DEPOSIT') {
      totalDeposits += c.amount_cents;
      entry.depositCents += c.amount_cents;
    } else {
      totalWithdrawals += c.amount_cents;
      entry.withdrawalCents += c.amount_cents;
    }
    byUser.set(c.user_id, entry);
  }

  const accumulatedCents = Math.max(0, totalDeposits - totalWithdrawals);
  const remainingCents = Math.max(0, goal.target_cents - accumulatedCents);
  const progressPercent =
    goal.target_cents > 0
      ? Math.min(100, Math.max(0, Math.round((accumulatedCents / goal.target_cents) * 100)))
      : 0;

  const monthsRemaining = computeMonthsUntilDate(goal.target_date, now);
  const requiredMonthlyCents =
    monthsRemaining !== null
      ? monthsRemaining > 0
        ? Math.ceil(remainingCents / monthsRemaining)
        : remainingCents
      : null;

  const targetMonthLabel = goal.target_date
    ? formatYearMonthLabel(goal.target_date.slice(0, 7), false)
    : null;

  const leaderboard: GoalMemberLeaderboardItem[] = Array.from(byUser.entries())
    .map(([uid, totals]) => {
      const linkedPerson = people.find((p) => p.linked_user_id === uid);
      const name =
        linkedPerson?.name ?? (uid === currentUserId ? currentUserName : 'Parceiro(a)');
      return {
        user_id: uid,
        name,
        emoji: linkedPerson?.emoji ?? '🧑',
        color: linkedPerson?.color ?? '#B2DFDB',
        netCents: Math.max(0, totals.depositCents - totals.withdrawalCents),
        depositCents: totals.depositCents,
        withdrawalCents: totals.withdrawalCents,
      };
    })
    .sort((a, b) => b.netCents - a.netCents);

  return {
    goal,
    accumulatedCents,
    remainingCents,
    progressPercent,
    monthsRemaining,
    requiredMonthlyCents,
    targetMonthLabel,
    leaderboard,
  };
}

export interface SuggestedMemberContribution {
  user_id: string;
  display_name: string;
  avatar_initial: string;
  estimated_surplus_cents: number;
  suggested_monthly_cents: number;
}

/**
 * Aplica o perfil de conforto (40% / 60% / 80%) sobre a sobra mensal estimada pela RPC segura.
 */
export function computeSuggestedContributionsByProfile(
  capacities: MemberGoalCapacity[],
  comfortProfile: ComfortProfile
): {
  members: SuggestedMemberContribution[];
  totalSuggestedMonthlyCents: number;
} {
  const multiplier = APP_CONFIG.comfortProfiles[comfortProfile].multiplier;

  const members = capacities.map((cap) => {
    const raw = Math.round(cap.estimated_monthly_surplus_cents * multiplier);
    // Arredonda suavemente para múltiplos de R$ 5,00 (500 centavos) quando maior que R$ 20
    const suggested =
      raw >= 2000 ? Math.round(raw / 500) * 500 : Math.max(0, raw);

    return {
      user_id: cap.user_id,
      display_name: cap.display_name,
      avatar_initial: cap.avatar_initial,
      estimated_surplus_cents: cap.estimated_monthly_surplus_cents,
      suggested_monthly_cents: suggested,
    };
  });

  const totalSuggestedMonthlyCents = members.reduce(
    (acc, m) => acc + m.suggested_monthly_cents,
    0
  );

  return { members, totalSuggestedMonthlyCents };
}

export interface GoalProjectionPoint {
  month: string;
  label: string;
  projectedCents: number;
  principalCents: number;
  targetCents: number;
}

export interface GoalSimulationResult {
  horizonMonths: number;
  deadlineLabel: string;
  projectedAtDeadlineCents: number;
  totalPrincipalCents: number;
  totalYieldCents: number;
  willReachTarget: boolean;
  surplusOrDeficitCents: number; // positivo = sobra além da meta; negativo = falta
  extraMonthlyNeededCents: number;
  estimatedCompletionLabel: string | null;
  points: GoalProjectionPoint[];
}

/**
 * Simula mês a mês quanto o casal/usuário acumulará até `target_date`
 * com aportes mensais e taxa opcional de juros compostos (ex: CDI/Caixinha).
 */
export function simulateGoalProjection(params: {
  currentAccumulatedCents: number;
  targetCents: number;
  targetDateISO: string | null;
  monthlyContributionCents: number;
  annualYieldPercent: number;
  now?: Date;
}): GoalSimulationResult {
  const {
    currentAccumulatedCents,
    targetCents,
    targetDateISO,
    monthlyContributionCents,
    annualYieldPercent,
    now = new Date(),
  } = params;

  const startYm = getCurrentYearMonth(now);
  const rawMonths = computeMonthsUntilDate(targetDateISO, now);
  const horizonMonths = rawMonths !== null ? Math.max(1, rawMonths) : 24;
  const endYm = addMonthsToYearMonth(startYm, horizonMonths);
  const deadlineLabel = formatYearMonthLabel(endYm, false);

  const monthlyRate =
    annualYieldPercent > 0
      ? Math.pow(1 + annualYieldPercent / 100, 1 / 12) - 1
      : 0;

  const points: GoalProjectionPoint[] = [];
  let balance = Math.max(0, Math.round(currentAccumulatedCents));
  let principal = balance;

  points.push({
    month: startYm,
    label: formatYearMonthLabel(startYm, true),
    projectedCents: balance,
    principalCents: principal,
    targetCents,
  });

  for (let m = 1; m <= horizonMonths; m++) {
    const ym = addMonthsToYearMonth(startYm, m);
    const interest = Math.round(balance * monthlyRate);
    balance = balance + interest + Math.max(0, Math.round(monthlyContributionCents));
    principal += Math.max(0, Math.round(monthlyContributionCents));

    points.push({
      month: ym,
      label: formatYearMonthLabel(ym, true),
      projectedCents: balance,
      principalCents: principal,
      targetCents,
    });
  }

  const projectedAtDeadlineCents = balance;
  const totalPrincipalCents = principal;
  const totalYieldCents = Math.max(0, projectedAtDeadlineCents - totalPrincipalCents);
  const surplusOrDeficitCents = projectedAtDeadlineCents - targetCents;
  const willReachTarget = projectedAtDeadlineCents >= targetCents;

  // Calcula quanto faltaria guardar a mais por mês para cravar a meta no prazo
  let extraMonthlyNeededCents = 0;
  if (!willReachTarget && horizonMonths > 0) {
    if (monthlyRate <= 0) {
      extraMonthlyNeededCents = Math.ceil(Math.abs(surplusOrDeficitCents) / horizonMonths);
    } else {
      const compoundFactor = (Math.pow(1 + monthlyRate, horizonMonths) - 1) / monthlyRate;
      extraMonthlyNeededCents =
        compoundFactor > 0
          ? Math.ceil(Math.abs(surplusOrDeficitCents) / compoundFactor)
          : Math.ceil(Math.abs(surplusOrDeficitCents) / horizonMonths);
    }
  }

  // Estima em qual mês futuro atingiriam a meta mantendo esse aporte
  let estimatedCompletionLabel: string | null = null;
  if (currentAccumulatedCents >= targetCents) {
    estimatedCompletionLabel = formatYearMonthLabel(startYm, false);
  } else if (monthlyContributionCents > 0 || (monthlyRate > 0 && currentAccumulatedCents > 0)) {
    let simBal = Math.max(0, Math.round(currentAccumulatedCents));
    for (let m = 1; m <= 240; m++) {
      simBal =
        simBal +
        Math.round(simBal * monthlyRate) +
        Math.max(0, Math.round(monthlyContributionCents));
      if (simBal >= targetCents) {
        estimatedCompletionLabel = formatYearMonthLabel(
          addMonthsToYearMonth(startYm, m),
          false
        );
        break;
      }
    }
  }

  return {
    horizonMonths,
    deadlineLabel,
    projectedAtDeadlineCents,
    totalPrincipalCents,
    totalYieldCents,
    willReachTarget,
    surplusOrDeficitCents,
    extraMonthlyNeededCents,
    estimatedCompletionLabel,
    points,
  };
}
