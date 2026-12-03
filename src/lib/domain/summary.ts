// ============================================================================
// DOMÍNIO PURO: RESUMOS DE SALDO PESSOAL, COMPARTILHADO, CARTEIRAS DE VALES (FLASH)
// E FATURAS CARTÃO X PESSOA
// Regras críticas garantidas:
// 1. Contas SHARED descontam APENAS a cota do usuário (nunca 100% de um só salário).
// 2. Compras de terceiros (ex: Mãe) NUNCA entram no gasto pessoal nem descontam do salário.
// 3. Vales separados (ex: Cartão Flash) abatem de sua própria carteira, aparecem nos
//    gráficos de consumo por categoria, mas NUNCA descontam do Saldo Livre em Dinheiro!
// 4. Aportes em cofrinhos reduzem Saldo Livre, mas NUNCA inflam Despesas de consumo.
// ============================================================================

import type {
  BenefitBalanceSummary,
  BenefitWalletItem,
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
  RecurringItem,
  ScopeType,
  Transaction,
} from '@/types/finance';
import { addMonthsToYearMonth, formatYearMonthLabel } from './billing';
import { formatBRL, splitCents } from './money';
import {
  computeRecurringSplits,
  isSeparateBenefitRecurringItem,
} from './recurring';
import { normalizeText } from './rules';

export interface PersonalFinancialSummary {
  myPersonalIncomeCents: number;
  mySharedIncomeShareCents: number;
  totalIncomeCents: number;
  myPersonalExpenseCents: number;
  mySharedExpenseShareCents: number;
  totalExpenseCents: number; // Consumo em dinheiro (afeta saldo livre)
  benefitSpentMonthCents: number; // Consumo pago com vales separados (ex: Flash)
  netGoalSavedMonthCents: number;
  pendingFixedExpenseCents: number;
  pendingFixedIncomeCents: number;
  currentBalanceCents: number;
  projectedFreeBalanceCents: number;
  savingsRatePercent: number;
  txCount: number;
}

export interface CoupleMemberShareItem {
  person: Person;
  confirmedShareCents: number;
  pendingFixedShareCents: number;
  totalMonthShareCents: number;
  sharePercent: number;
}

export interface SharedFinancialSummary {
  sharedIncomeCents: number;
  coupleSharedExpenseCents: number;
  pendingSharedFixedExpenseCents: number;
  totalProjectedCoupleExpenseCents: number;
  externalThirdPartyCents: number;
  netSharedBalanceCents: number;
  sharedGoalSavedMonthCents: number;
  memberShares: CoupleMemberShareItem[];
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
 * Constrói conjunto normalizado dos nomes de vales separados do caixa em dinheiro.
 */
export function getSeparateBenefitNameSet(
  benefits: BenefitWalletItem[] = []
): Set<string> {
  const set = new Set<string>();
  for (const b of benefits) {
    if (b.separate_from_cash !== false && b.name?.trim()) {
      set.add(normalizeText(b.name));
    }
  }
  return set;
}

/**
 * Calcula os saldos individuais de cada carteira de benefício (ex: Flash, VA, VR).
 */
export function calculateBenefitBalances(params: {
  benefits: BenefitWalletItem[];
  transactions: Transaction[];
  recurringItems: RecurringItem[];
  currentUserId: string;
  currentMonth: string; // YYYY-MM
}): BenefitBalanceSummary[] {
  const { benefits, transactions, recurringItems, currentUserId, currentMonth } =
    params;

  const separateBenefits = (benefits ?? []).filter(
    (b) => b.separate_from_cash !== false && b.name?.trim()
  );

  return separateBenefits.map((benefit) => {
    const normBenefitName = normalizeText(benefit.name);

    // Recarga do mês atual: se houver receita lançada com esse método/benefício usa ela, senão a recarga mensal prevista
    const monthRechargeTxs = transactions.filter(
      (tx) =>
        tx.billing_month === currentMonth &&
        tx.type === 'RECEITA' &&
        tx.owner_id === currentUserId &&
        (normalizeText(tx.payment_method) === normBenefitName ||
          tx.metadata?.benefit_id === benefit.id)
    );

    const linkedRecItem = recurringItems.find(
      (r) =>
        r.is_active &&
        r.owner_id === currentUserId &&
        r.type === 'RECEITA' &&
        (r.metadata?.benefit_id === benefit.id ||
          normalizeText(r.payment_method) === normBenefitName)
    );

    const monthRechargeCents =
      monthRechargeTxs.length > 0
        ? monthRechargeTxs.reduce((acc, t) => acc + t.amount_cents, 0)
        : linkedRecItem?.amount_cents ?? benefit.monthly_amount_cents ?? 0;

    // Rollover de meses anteriores fechados (quando rollover = true)
    let priorNetRollover = 0;
    if (benefit.rollover !== false) {
      const priorMonths = Array.from(
        new Set(
          transactions
            .filter(
              (tx) =>
                tx.billing_month < currentMonth &&
                (tx.paid_by_user_id === currentUserId || tx.owner_id === currentUserId) &&
                normalizeText(tx.payment_method) === normBenefitName
            )
            .map((tx) => tx.billing_month)
        )
      ).sort();

      for (const pm of priorMonths) {
        const pmRecharges = transactions
          .filter(
            (tx) =>
              tx.billing_month === pm &&
              tx.type === 'RECEITA' &&
              tx.owner_id === currentUserId &&
              normalizeText(tx.payment_method) === normBenefitName
          )
          .reduce((a, t) => a + t.amount_cents, 0);

        const effectivePmRecharge =
          pmRecharges > 0 ? pmRecharges : benefit.monthly_amount_cents ?? 0;

        const pmSpent = transactions
          .filter(
            (tx) =>
              tx.billing_month === pm &&
              tx.type === 'DESPESA' &&
              tx.paid_by_user_id === currentUserId &&
              normalizeText(tx.payment_method) === normBenefitName
          )
          .reduce((a, t) => a + t.amount_cents, 0);

        priorNetRollover += effectivePmRecharge - pmSpent;
      }
    }

    const initialOrRolloverCents = Math.max(
      0,
      (benefit.initial_balance_cents ?? 0) + priorNetRollover
    );
    const totalAvailableCents = initialOrRolloverCents + monthRechargeCents;

    // Gastos no mês pagos com este benefício pelo usuário (valor total passado no cartão Flash)
    const spentMonthCents = transactions
      .filter(
        (tx) =>
          tx.billing_month === currentMonth &&
          tx.type === 'DESPESA' &&
          (tx.paid_by_user_id === currentUserId ||
            (tx.scope === 'PERSONAL' && tx.owner_id === currentUserId)) &&
          normalizeText(tx.payment_method) === normBenefitName
      )
      .reduce((acc, tx) => acc + tx.amount_cents, 0);

    const remainingCents = totalAvailableCents - spentMonthCents;
    const usedPercent =
      totalAvailableCents > 0
        ? Math.min(100, Math.max(0, Math.round((spentMonthCents / totalAvailableCents) * 100)))
        : spentMonthCents > 0
        ? 100
        : 0;

    return {
      benefit,
      initialOrRolloverCents,
      monthRechargeCents,
      totalAvailableCents,
      spentMonthCents,
      remainingCents,
      usedPercent,
    };
  });
}

/**
 * Obtém a cota em centavos de uma pessoa específica em uma transação `SHARED`.
 * NUNCA retorna 100% em transações `EQUAL` caso falte o 2º split no banco!
 */
export function getPersonShareInTransaction(
  tx: Transaction,
  personId: string | null,
  couplePeople: Person[]
): number {
  if (!personId) return 0;

  if (tx.splits && tx.splits.length > 0) {
    // Proteção extra para transações EQUAL antigas com 1 único split de 100%
    if (
      tx.scope === 'SHARED' &&
      tx.split_type === 'EQUAL' &&
      tx.splits.length === 1 &&
      tx.splits[0].share_cents === tx.amount_cents
    ) {
      const internal = couplePeople.filter((p) => !p.is_external);
      if (internal.some((p) => p.id === personId)) {
        const idx = internal.findIndex((p) => p.id === personId);
        const virtual = splitCents(tx.amount_cents, 'EQUAL', [
          { person_id: '0' },
          { person_id: '1' },
        ]);
        return virtual[idx <= 0 ? 0 : 1].share_cents;
      }
      return 0;
    }

    const found = tx.splits.find((s) => s.person_id === personId);
    return found ? found.share_cents : 0;
  }

  // Fallback seguro 50/50 (mínimo 2 cotas) caso alguma transação SHARED antiga não tenha splits
  if (tx.scope === 'SHARED') {
    const internal = couplePeople.filter((p) => !p.is_external);
    if (internal.some((p) => p.id === personId)) {
      const slotsCount = Math.max(2, internal.length);
      const idx = internal.findIndex((p) => p.id === personId);
      const slots = Array.from({ length: slotsCount }, (_, i) => ({
        person_id: `slot-${i}`,
      }));
      const fallback = splitCents(tx.amount_cents, 'EQUAL', slots);
      return fallback[Math.max(0, idx)]?.share_cents ?? Math.round(tx.amount_cents / 2);
    }
  }

  return 0;
}

/**
 * Calcula o resumo financeiro estrito da aba [ 👤 Meu Perfil ].
 * Separa rigorosamente Dinheiro Livre (Salário/Conta) de Vales Separados (ex: Flash).
 */
export function computePersonalSummary(params: {
  monthTransactions: Transaction[];
  recurringChecklist: RecurringChecklistItem[];
  goalContributions: GoalContribution[];
  selectedMonth: string;
  myUserId: string;
  myPersonId: string | null;
  couplePeople: Person[];
  userBenefits?: BenefitWalletItem[];
}): PersonalFinancialSummary {
  const {
    monthTransactions,
    recurringChecklist,
    goalContributions,
    selectedMonth,
    myUserId,
    myPersonId,
    couplePeople,
    userBenefits = [],
  } = params;

  const separateBenefitNames = getSeparateBenefitNameSet(userBenefits);

  let myPersonalIncomeCents = 0;
  let mySharedIncomeShareCents = 0;
  let myPersonalExpenseCents = 0;
  let mySharedExpenseShareCents = 0;
  let benefitSpentMonthCents = 0;
  let txCount = 0;

  for (const tx of monthTransactions) {
    if (tx.type === 'TRANSFERENCIA') continue;

    const paidWithMySeparateBenefit =
      (tx.paid_by_user_id === myUserId || tx.owner_id === myUserId) &&
      separateBenefitNames.has(normalizeText(tx.payment_method));

    if (tx.scope === 'PERSONAL' && tx.owner_id === myUserId) {
      txCount++;
      if (tx.type === 'RECEITA') {
        if (!paidWithMySeparateBenefit && !tx.metadata?.separate_from_cash) {
          myPersonalIncomeCents += tx.amount_cents;
        }
      } else if (tx.type === 'DESPESA') {
        if (paidWithMySeparateBenefit) {
          benefitSpentMonthCents += tx.amount_cents;
        } else {
          myPersonalExpenseCents += tx.amount_cents;
        }
      }
    } else if (tx.scope === 'SHARED') {
      const myShare = getPersonShareInTransaction(tx, myPersonId, couplePeople);
      if (myShare > 0) {
        txCount++;
        if (tx.type === 'RECEITA') {
          mySharedIncomeShareCents += myShare;
        } else if (tx.type === 'DESPESA') {
          if (paidWithMySeparateBenefit) {
            benefitSpentMonthCents += myShare;
          } else {
            mySharedExpenseShareCents += myShare;
          }
        }
      }
    }
  }

  const totalIncomeCents = myPersonalIncomeCents + mySharedIncomeShareCents;
  const totalExpenseCents = myPersonalExpenseCents + mySharedExpenseShareCents;

  let deposits = 0;
  let withdrawals = 0;
  for (const gc of goalContributions) {
    if (gc.user_id === myUserId && gc.date.startsWith(selectedMonth)) {
      if (gc.type === 'DEPOSIT') deposits += gc.amount_cents;
      else withdrawals += gc.amount_cents;
    }
  }
  const netGoalSavedMonthCents = deposits - withdrawals;

  // Fixos pendentes no mês (apenas a minha parte e ignorando recargas de vales separados!)
  let pendingFixedExpenseCents = 0;
  let pendingFixedIncomeCents = 0;
  for (const rc of recurringChecklist) {
    if (rc.status !== 'PAID') {
      if (isSeparateBenefitRecurringItem(rc.item, separateBenefitNames)) {
        continue;
      }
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
    benefitSpentMonthCents,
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
 * Calcula o resumo completo da aba [ 💑 Compartilhado ] (Total Projetado + Divisão Wilton vs Samily).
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

  const internalCouple = people.filter((p) => !p.is_external);
  const externalIds = new Set(people.filter((p) => p.is_external).map((p) => p.id));

  let sharedIncomeCents = 0;
  let coupleSharedExpenseCents = 0;
  let externalThirdPartyCents = 0;
  let txCount = 0;

  const confirmedByMember = new Map<string, number>();
  const pendingByMember = new Map<string, number>();
  for (const m of internalCouple) {
    confirmedByMember.set(m.id, 0);
    pendingByMember.set(m.id, 0);
  }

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
            confirmedByMember.set(
              sp.person_id,
              (confirmedByMember.get(sp.person_id) ?? 0) + sp.share_cents
            );
          }
        }
      } else {
        coupleSharedExpenseCents += tx.amount_cents;
        if (internalCouple.length > 0) {
          const fallback = splitCents(
            tx.amount_cents,
            'EQUAL',
            internalCouple.map((m) => ({ person_id: m.id }))
          );
          for (const f of fallback) {
            confirmedByMember.set(
              f.person_id,
              (confirmedByMember.get(f.person_id) ?? 0) + f.share_cents
            );
          }
        }
      }
    }
  }

  let pendingSharedFixedExpenseCents = 0;
  for (const rc of recurringChecklist) {
    if (rc.status !== 'PAID' && rc.item.scope === 'SHARED' && rc.item.type === 'DESPESA') {
      pendingSharedFixedExpenseCents += rc.effectiveAmountCents;
      const previewSplits = computeRecurringSplits(
        rc.item,
        rc.effectiveAmountCents,
        people
      );
      for (const sp of previewSplits) {
        if (!externalIds.has(sp.person_id)) {
          pendingByMember.set(
            sp.person_id,
            (pendingByMember.get(sp.person_id) ?? 0) + sp.share_cents
          );
        }
      }
    }
  }

  const totalProjectedCoupleExpenseCents =
    coupleSharedExpenseCents + pendingSharedFixedExpenseCents;

  const memberShares: CoupleMemberShareItem[] = internalCouple.map((person) => {
    const confirmedShareCents = confirmedByMember.get(person.id) ?? 0;
    const pendingFixedShareCents = pendingByMember.get(person.id) ?? 0;
    const totalMonthShareCents = confirmedShareCents + pendingFixedShareCents;
    const sharePercent =
      totalProjectedCoupleExpenseCents > 0
        ? Math.round((totalMonthShareCents / totalProjectedCoupleExpenseCents) * 100)
        : Math.round(100 / Math.max(2, internalCouple.length));

    return {
      person,
      confirmedShareCents,
      pendingFixedShareCents,
      totalMonthShareCents,
      sharePercent,
    };
  });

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
    pendingSharedFixedExpenseCents,
    totalProjectedCoupleExpenseCents,
    externalThirdPartyCents,
    netSharedBalanceCents,
    sharedGoalSavedMonthCents,
    memberShares,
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
 * Inclui normalmente gastos pagos com Vales/Flash para refletir consumo real por categoria!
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
      name: cat?.name ?? 'Sem categoria',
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
 * Evolução dos últimos 6 meses (Entradas vs Saídas) filtrada estritamente pelo `viewScope`.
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
 * Comprometimento de Faturas Futuras (próximos 6 meses).
 * Quando `viewScope === 'SHARED'`, ignora faturas `PERSONAL` para preservar privacidade e foco no casal!
 */
export function computeFuture6MonthsInvoices(params: {
  allTransactions: Transaction[];
  selectedMonth: string;
  viewScope?: ScopeType;
  myUserId: string;
  myPersonId: string | null;
  people: Person[];
}): FutureInvoicePoint[] {
  const {
    allTransactions,
    selectedMonth,
    viewScope = 'PERSONAL',
    myUserId,
    myPersonId,
    people,
  } = params;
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
        if (viewScope === 'SHARED') continue;
        if (tx.owner_id === myUserId) {
          myShareCents += tx.amount_cents;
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
