// ============================================================================
// DOMÍNIO PURO: GASTOS E RECEITAS FIXAS (RECORRENTES)
// Cruza `recurring_items` ativos com `transactions` do mês sem duplicar
// ============================================================================

import type {
  Person,
  RecurringChecklistItem,
  RecurringItem,
  ScopeType,
  Transaction,
} from '@/types/finance';
import { getCurrentYearMonth } from './billing';
import { splitCents } from './money';

/**
 * Calcula os splits reais em centavos de um item recorrente para um determinado valor.
 */
export function computeRecurringSplits(
  item: RecurringItem,
  amountCents: number,
  couplePeople: Person[]
): Array<{ person_id: string; share_cents: number; is_settled: boolean }> {
  if (item.scope === 'PERSONAL') {
    return [];
  }

  if (item.default_splits && item.default_splits.length > 0) {
    if (item.split_type === 'EXACT') {
      return splitCents(
        amountCents,
        'EXACT',
        item.default_splits.map((s) => ({
          person_id: s.person_id,
          exact_cents: s.share_cents ?? 0,
        }))
      );
    }
    if (item.split_type === 'PERCENTAGE') {
      return splitCents(
        amountCents,
        'PERCENTAGE',
        item.default_splits.map((s) => ({
          person_id: s.person_id,
          weight: s.percent ?? 50,
        }))
      );
    }
    return splitCents(
      amountCents,
      item.split_type,
      item.default_splits.map((s) => ({ person_id: s.person_id }))
    );
  }

  // Fallback padrão: divide igualmente entre os membros do casal (não externos)
  const internalMembers = couplePeople.filter((p) => !p.is_external);
  if (internalMembers.length === 0) return [];

  return splitCents(
    amountCents,
    'EQUAL',
    internalMembers.map((p) => ({ person_id: p.id }))
  );
}

/**
 * Calcula a cota (em centavos) que cabe ao usuário logado em um item fixo.
 */
export function getMyShareInRecurringItem(params: {
  item: RecurringItem;
  amountCents: number;
  myUserId: string;
  myPersonId: string | null;
  couplePeople: Person[];
}): number {
  const { item, amountCents, myUserId, myPersonId, couplePeople } = params;

  if (item.scope === 'PERSONAL') {
    return item.owner_id === myUserId ? amountCents : 0;
  }

  if (!myPersonId) return 0;

  const splits = computeRecurringSplits(item, amountCents, couplePeople);
  const mine = splits.find((s) => s.person_id === myPersonId);
  return mine ? mine.share_cents : 0;
}

/**
 * Gera a checklist mensal de contas e receitas fixas cruzando com lançamentos já realizados.
 */
export function buildRecurringChecklist(params: {
  recurringItems: RecurringItem[];
  monthTransactions: Transaction[];
  selectedMonth: string; // YYYY-MM
  scopeFilter: ScopeType | 'ALL';
  myUserId: string;
  myPersonId: string | null;
  couplePeople: Person[];
  now?: Date;
}): RecurringChecklistItem[] {
  const {
    recurringItems,
    monthTransactions,
    selectedMonth,
    scopeFilter,
    myUserId,
    myPersonId,
    couplePeople,
    now = new Date(),
  } = params;

  const currentMonth = getCurrentYearMonth(now);
  const todayDay = now.getDate();

  const filteredItems = recurringItems.filter((item) => {
    if (!item.is_active) return false;
    if (scopeFilter === 'PERSONAL') {
      // Na visão Meu Perfil mostra fixos pessoais + fixos compartilhados em que tenho participação
      if (item.scope === 'PERSONAL') return item.owner_id === myUserId;
      const myShare = getMyShareInRecurringItem({
        item,
        amountCents: item.amount_cents,
        myUserId,
        myPersonId,
        couplePeople,
      });
      return myShare > 0;
    }
    if (scopeFilter === 'SHARED') {
      return item.scope === 'SHARED';
    }
    return true;
  });

  const checklist: RecurringChecklistItem[] = filteredItems.map((item) => {
    const matchedTx =
      monthTransactions.find(
        (tx) =>
          tx.recurring_item_id === item.id &&
          (tx.billing_month === selectedMonth || tx.date.startsWith(selectedMonth))
      ) ?? null;

    const effectiveAmountCents = matchedTx ? matchedTx.amount_cents : item.amount_cents;

    let myShareCents = 0;
    if (matchedTx) {
      if (matchedTx.scope === 'PERSONAL') {
        myShareCents = matchedTx.owner_id === myUserId ? matchedTx.amount_cents : 0;
      } else if (myPersonId && matchedTx.splits && matchedTx.splits.length > 0) {
        myShareCents =
          matchedTx.splits.find((s) => s.person_id === myPersonId)?.share_cents ?? 0;
      } else {
        myShareCents = getMyShareInRecurringItem({
          item,
          amountCents: effectiveAmountCents,
          myUserId,
          myPersonId,
          couplePeople,
        });
      }
    } else {
      myShareCents = getMyShareInRecurringItem({
        item,
        amountCents: effectiveAmountCents,
        myUserId,
        myPersonId,
        couplePeople,
      });
    }

    let status: 'PAID' | 'PENDING' | 'OVERDUE' = 'PENDING';
    let daysUntilDue = item.due_day - todayDay;

    if (matchedTx) {
      status = 'PAID';
      daysUntilDue = 0;
    } else if (selectedMonth < currentMonth) {
      status = 'OVERDUE';
      daysUntilDue = -1;
    } else if (selectedMonth === currentMonth && todayDay > item.due_day) {
      status = 'OVERDUE';
    } else if (selectedMonth > currentMonth) {
      status = 'PENDING';
      daysUntilDue = item.due_day;
    }

    return {
      item,
      status,
      matchedTransaction: matchedTx,
      effectiveAmountCents,
      myShareCents,
      daysUntilDue,
    };
  });

  // Ordena: atrasados primeiro -> pendentes por dia de vencimento -> pagos por dia de vencimento
  const rank = { OVERDUE: 0, PENDING: 1, PAID: 2 };
  return checklist.sort((a, b) => {
    if (rank[a.status] !== rank[b.status]) {
      return rank[a.status] - rank[b.status];
    }
    return a.item.due_day - b.item.due_day;
  });
}

/**
 * Monta a data `YYYY-MM-DD` segura para confirmar um item recorrente dentro de `selectedMonth`.
 */
export function buildConfirmationDateForMonth(selectedMonth: string, dueDay: number): string {
  const [yStr, mStr] = selectedMonth.split('-');
  const year = Number(yStr);
  const month = Number(mStr);
  const maxDayInMonth = new Date(year, month, 0).getDate();
  const clampedDay = Math.max(1, Math.min(maxDayInMonth, dueDay));
  return `${year}-${String(month).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
}
