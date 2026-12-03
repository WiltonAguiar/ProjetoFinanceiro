// ============================================================================
// DOMÍNIO PURO: MOTOR DE REGRAS SEM IA (SMART ADVISOR CAMADA 1 - 0 TOKENS)
// Safe-to-Spend diário em DINHEIRO (já descontando cota nos fixos e sem abater vales separados!)
// ============================================================================

import type {
  BenefitBalanceSummary,
  CategorySpendItem,
  FutureInvoicePoint,
  Person,
  ScopeType,
  Transaction,
} from '@/types/finance';
import { addMonthsToYearMonth, getCurrentYearMonth } from './billing';
import { formatBRL } from './money';
import { getPersonShareInTransaction } from './summary';

export interface AdvisorRuleAlert {
  id: string;
  severity: 'INFO' | 'WARN' | 'ALERT';
  emoji: string;
  title: string;
  description: string;
}

export interface SmartAdvisorComputed {
  dailySafeToSpendCents: number;
  freeAfterGoalCents: number;
  daysRemainingInMonth: number;
  monthElapsedPercent: number;
  alerts: AdvisorRuleAlert[];
}

export interface PurchaseSimulationVerdict {
  level: 'SAFE' | 'CAUTION' | 'RISKY';
  badgeText: string;
  installmentCents: number;
  newDailySafeToSpendCents: number;
  explanation: string;
}

export function getMonthTiming(selectedMonth: string, now: Date = new Date()): {
  daysInMonth: number;
  daysRemaining: number;
  elapsedPercent: number;
} {
  const [yStr, mStr] = selectedMonth.split('-');
  const year = Number(yStr);
  const month = Number(mStr);
  const daysInMonth = new Date(year, month, 0).getDate();
  const currentYm = getCurrentYearMonth(now);

  if (selectedMonth < currentYm) {
    return { daysInMonth, daysRemaining: 1, elapsedPercent: 100 };
  }
  if (selectedMonth > currentYm) {
    return { daysInMonth, daysRemaining: daysInMonth, elapsedPercent: 0 };
  }

  const today = now.getDate();
  const daysRemaining = Math.max(1, daysInMonth - today + 1);
  const elapsedPercent = Math.min(100, Math.round((today / daysInMonth) * 100));
  return { daysInMonth, daysRemaining, elapsedPercent };
}

/**
 * Motor instantâneo (0 tokens de IA) para recomendações de ritmo e limite diário seguro em dinheiro.
 */
export function computeSmartAdvisorMetrics(params: {
  projectedFreeBalanceCents: number;
  monthlyGoalCents: number;
  categoryBreakdown: CategorySpendItem[];
  allTransactions: Transaction[];
  selectedMonth: string;
  viewScope: ScopeType;
  myUserId: string;
  myPersonId: string | null;
  couplePeople: Person[];
  benefitBalances?: BenefitBalanceSummary[];
  now?: Date;
}): SmartAdvisorComputed {
  const {
    projectedFreeBalanceCents,
    monthlyGoalCents,
    categoryBreakdown,
    allTransactions,
    selectedMonth,
    viewScope,
    myUserId,
    myPersonId,
    couplePeople,
    benefitBalances = [],
    now = new Date(),
  } = params;

  const { daysRemaining, elapsedPercent } = getMonthTiming(selectedMonth, now);
  const freeAfterGoalCents = projectedFreeBalanceCents - monthlyGoalCents;
  const dailySafeToSpendCents = Math.max(
    0,
    Math.floor(freeAfterGoalCents / daysRemaining)
  );

  const alerts: AdvisorRuleAlert[] = [];

  if (projectedFreeBalanceCents < 0) {
    alerts.push({
      id: 'negative-projected',
      severity: 'ALERT',
      emoji: '🚨',
      title: 'Atenção às contas fixas pendentes',
      description: `Descontando sua cota nos fixos que ainda vencem neste mês, o saldo livre em dinheiro ficaria negativo em ${formatBRL(
        Math.abs(projectedFreeBalanceCents)
      )}. Segure gastos variáveis!`,
    });
  } else if (freeAfterGoalCents < 0) {
    alerts.push({
      id: 'below-goal',
      severity: 'WARN',
      emoji: '🎯',
      title: 'Meta mensal apertada',
      description: `Faltam ${formatBRL(
        Math.abs(freeAfterGoalCents)
      )} de folga para atingir 100% da meta de economia deste mês já descontando os fixos.`,
    });
  }

  // Alerta opcional de carteira de vale/Flash próxima do fim
  if (viewScope === 'PERSONAL') {
    for (const bb of benefitBalances) {
      if (bb.remainingCents < 0) {
        alerts.push({
          id: `ben-over-${bb.benefit.id}`,
          severity: 'WARN',
          emoji: bb.benefit.emoji || '⚡',
          title: `Saldo de ${bb.benefit.name} esgotado`,
          description: `Os gastos no ${bb.benefit.name} superaram o saldo disponível em ${formatBRL(
            Math.abs(bb.remainingCents)
          )}.`,
        });
      }
    }
  }

  for (const cat of categoryBreakdown) {
    if (cat.limitCents <= 0 || cat.spentCents < 3000) continue;

    if (cat.percentOfLimit >= 100) {
      alerts.push({
        id: `burn-over-${cat.categoryId}`,
        severity: 'ALERT',
        emoji: cat.emoji,
        title: `${cat.name} estourou o limite (${cat.percentOfLimit}%)`,
        description: `Já foram ${formatBRL(cat.spentCents)} de ${formatBRL(
          cat.limitCents
        )} planejados.`,
      });
    } else if (cat.percentOfLimit >= elapsedPercent + 22 && elapsedPercent < 90) {
      alerts.push({
        id: `burn-fast-${cat.categoryId}`,
        severity: 'WARN',
        emoji: '⚡',
        title: `Ritmo acelerado em ${cat.name}`,
        description: `${cat.percentOfLimit}% do limite usado com apenas ${elapsedPercent}% do mês decorrido.`,
      });
    }
  }

  const closedMonths = [
    addMonthsToYearMonth(selectedMonth, -3),
    addMonthsToYearMonth(selectedMonth, -2),
    addMonthsToYearMonth(selectedMonth, -1),
  ];

  const closedSet = new Set(closedMonths);
  const histByCat = new Map<string, number>();
  const activeHistMonths = new Set<string>();
  const externalIds = new Set(couplePeople.filter((p) => p.is_external).map((p) => p.id));

  for (const tx of allTransactions) {
    if (!closedSet.has(tx.billing_month) || tx.type !== 'DESPESA') continue;
    let val = 0;
    if (viewScope === 'PERSONAL') {
      if (tx.scope === 'PERSONAL' && tx.owner_id === myUserId) val = tx.amount_cents;
      else if (tx.scope === 'SHARED')
        val = getPersonShareInTransaction(tx, myPersonId, couplePeople);
    } else if (tx.scope === 'SHARED') {
      val =
        tx.splits && tx.splits.length > 0
          ? tx.splits
              .filter((s) => !externalIds.has(s.person_id))
              .reduce((a, s) => a + s.share_cents, 0)
          : tx.amount_cents;
    }
    if (val > 0 && tx.category_id) {
      activeHistMonths.add(tx.billing_month);
      histByCat.set(tx.category_id, (histByCat.get(tx.category_id) ?? 0) + val);
    }
  }

  const denomMonths = Math.max(1, activeHistMonths.size);
  if (activeHistMonths.size >= 1) {
    for (const cat of categoryBreakdown) {
      const histTotal = histByCat.get(cat.categoryId) ?? 0;
      const avg3m = Math.round(histTotal / denomMonths);
      if (avg3m >= 8000 && cat.spentCents > Math.round(avg3m * 1.35)) {
        const diffPct = Math.round(((cat.spentCents - avg3m) / avg3m) * 100);
        alerts.push({
          id: `hist-${cat.categoryId}`,
          severity: 'INFO',
          emoji: '📈',
          title: `${cat.name} +${diffPct}% acima da média`,
          description: `Média dos últimos meses: ${formatBRL(avg3m)} • Atual: ${formatBRL(
            cat.spentCents
          )}.`,
        });
      }
    }
  }

  if (alerts.length === 0) {
    alerts.push({
      id: 'all-good',
      severity: 'INFO',
      emoji: '🐾',
      title: 'Ritmo sob controle!',
      description: `Seu gasto seguro em dinheiro hoje é de até ${formatBRL(
        dailySafeToSpendCents
      )}/dia preservando sua cota nos fixos pendentes e sua meta mensal.`,
    });
  }

  return {
    dailySafeToSpendCents,
    freeAfterGoalCents,
    daysRemainingInMonth: daysRemaining,
    monthElapsedPercent: elapsedPercent,
    alerts: alerts.slice(0, 4),
  };
}

export function simulatePurchaseViability(params: {
  amountCents: number;
  installments: number;
  projectedFreeBalanceCents: number;
  monthlyGoalCents: number;
  daysRemainingInMonth: number;
  futureInvoices: FutureInvoicePoint[];
}): PurchaseSimulationVerdict {
  const {
    amountCents,
    installments,
    projectedFreeBalanceCents,
    monthlyGoalCents,
    daysRemainingInMonth,
    futureInvoices,
  } = params;

  const safeCount = Math.max(1, Math.min(24, Math.round(installments)));
  const installmentCents = Math.ceil(amountCents / safeCount);
  const freeAfterGoal = projectedFreeBalanceCents - monthlyGoalCents;
  const remainingAfterPurchase = freeAfterGoal - installmentCents;
  const newDailySafeToSpendCents = Math.max(
    0,
    Math.floor(remainingAfterPurchase / Math.max(1, daysRemainingInMonth))
  );

  const futurePeakCents = futureInvoices
    .slice(1, Math.min(6, safeCount))
    .reduce((max, f) => Math.max(max, f.myShareCents + installmentCents), 0);

  if (remainingAfterPurchase >= 0) {
    return {
      level: 'SAFE',
      badgeText: '✅ Cabe com folga no orçamento!',
      installmentCents,
      newDailySafeToSpendCents,
      explanation:
        safeCount > 1
          ? `A parcela de ${formatBRL(
              installmentCents
            )}/mês (${safeCount}x) preserva seus fixos e sua meta mensal. Seu ritmo seguro passa para ${formatBRL(
              newDailySafeToSpendCents
            )}/dia${
              futurePeakCents > 0
                ? ` (pico nas próximas faturas: ${formatBRL(futurePeakCents)}).`
                : '.'
            }`
          : `Comprar à vista por ${formatBRL(
              amountCents
            )} mantém sua meta mensal intacta e deixa ${formatBRL(
              newDailySafeToSpendCents
            )}/dia livres até o fim do mês.`,
    };
  }

  if (projectedFreeBalanceCents - installmentCents >= 0) {
    return {
      level: 'CAUTION',
      badgeText: '⚠️ Cabe no saldo, mas reduz a meta do mês',
      installmentCents,
      newDailySafeToSpendCents: 0,
      explanation: `Você tem saldo livre para cobrir ${formatBRL(
        installmentCents
      )}, porém vai consumir ${formatBRL(
        Math.abs(remainingAfterPurchase)
      )} da sua reserva/meta mensal. Que tal esperar o próximo fechamento ou parcelar maior?`,
    };
  }

  return {
    level: 'RISKY',
    badgeText: '🛑 Melhor adiar: compromete contas fixas',
    installmentCents,
    newDailySafeToSpendCents: 0,
    explanation: `O impacto de ${formatBRL(
      installmentCents
    )} neste mês deixaria o saldo projetado negativo em ${formatBRL(
      Math.abs(projectedFreeBalanceCents - installmentCents)
    )} após pagar todas as contas fixas pendentes.`,
  };
}
