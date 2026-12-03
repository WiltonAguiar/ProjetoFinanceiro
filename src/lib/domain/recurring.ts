// ============================================================================
// DOMÍNIO PURO: GASTOS E RECEITAS FIXAS (RECORRENTES)
// Garante que nenhuma conta `SHARED` desconte 100% de um único salário por erro!
// ============================================================================

import type {
  DefaultSplitRule,
  Person,
  RecurringChecklistItem,
  RecurringItem,
  ScopeType,
  Transaction,
} from '@/types/finance';
import { getCurrentYearMonth } from './billing';
import { splitCents } from './money';
import { normalizeText } from './rules';

/**
 * Identifica se um item recorrente representa recarga de benefício separado do dinheiro (ex: Flash / VA).
 */
export function isSeparateBenefitRecurringItem(
  item: RecurringItem,
  separateBenefitNames: Set<string>
): boolean {
  if (item.metadata && item.metadata.separate_from_cash === true) {
    return true;
  }
  if (separateBenefitNames.size === 0) return false;
  return separateBenefitNames.has(normalizeText(item.payment_method));
}

function matchRuleForUser(
  rules: DefaultSplitRule[],
  currentUserId: string,
  currentPersonId: string | null
): DefaultSplitRule | undefined {
  return rules.find(
    (r) =>
      (currentPersonId && r.person_id === currentPersonId) ||
      (r.user_id && r.user_id === currentUserId)
  );
}

/**
 * FUNÇÃO PURA CRÍTICA DE COTA EM ITEM FIXO (`getRecurringUserShareCents`):
 * - `PERSONAL`: 100% apenas se `owner_id === currentUserId`, senão `0`.
 * - `SHARED`:
 *   - `EXACT`: retorna `share_cents` configurado para o usuário (ou escalado se conta variável mudou de valor).
 *   - `PERCENTAGE`: retorna `Math.round((effectiveCents * myPercent) / 100)`.
 *   - `SINGLE_PERSON`: retorna 100% apenas se atribuído ao usuário, senão `0`.
 *   - `EQUAL` (ou `default_splits` vazio): divide por `Math.max(2, coupleMembersCount)` via `splitCents`,
 *     garantindo 50% por padrão e NUNCA descontando 100% de um único perfil!
 */
export function getRecurringUserShareCents(
  item: RecurringItem,
  currentUserId: string,
  currentPersonId: string | null,
  coupleMembersCount: number,
  overrideAmountCents?: number,
  isFirstCoupleMember = true
): number {
  const effectiveCents = Math.max(
    0,
    Math.round(overrideAmountCents ?? item.amount_cents)
  );
  if (effectiveCents === 0) return 0;

  if (item.scope === 'PERSONAL') {
    return item.owner_id === currentUserId ? effectiveCents : 0;
  }

  const rules = Array.isArray(item.default_splits) ? item.default_splits : [];

  if (item.split_type === 'SINGLE_PERSON' && rules.length > 0) {
    const target = rules[0];
    const isMine =
      (currentPersonId && target.person_id === currentPersonId) ||
      (target.user_id && target.user_id === currentUserId);
    return isMine ? effectiveCents : 0;
  }

  if (item.split_type === 'EXACT' && rules.length > 0) {
    const myRule = matchRuleForUser(rules, currentUserId, currentPersonId);
    const scaleFactor =
      item.amount_cents > 0 ? effectiveCents / item.amount_cents : 1;

    if (myRule && typeof myRule.share_cents === 'number') {
      const scaled = Math.round(myRule.share_cents * scaleFactor);
      return Math.min(effectiveCents, Math.max(0, scaled));
    }

    // Se apenas a regra do outro membro foi salva, minha parte é o complementar
    if (rules.length === 1 && typeof rules[0].share_cents === 'number') {
      const otherScaled = Math.min(
        effectiveCents,
        Math.max(0, Math.round(rules[0].share_cents * scaleFactor))
      );
      return Math.max(0, effectiveCents - otherScaled);
    }
  }

  if (item.split_type === 'PERCENTAGE' && rules.length > 0) {
    const myRule = matchRuleForUser(rules, currentUserId, currentPersonId);
    if (myRule && typeof myRule.percent === 'number') {
      const clampedPct = Math.max(0, Math.min(100, myRule.percent));
      return Math.round((effectiveCents * clampedPct) / 100);
    }
    if (rules.length === 1 && typeof rules[0].percent === 'number') {
      const otherPct = Math.max(0, Math.min(100, rules[0].percent));
      return Math.round((effectiveCents * (100 - otherPct)) / 100);
    }
  }

  // `EQUAL` ou `default_splits` vazio: SEMPRE divide por no mínimo 2 membros!
  const count = Math.max(2, coupleMembersCount);
  const virtualSlots = Array.from({ length: count }, (_, idx) => ({
    person_id: `slot-${idx}`,
  }));
  const equalShares = splitCents(effectiveCents, 'EQUAL', virtualSlots);
  return isFirstCoupleMember
    ? equalShares[0]?.share_cents ?? Math.round(effectiveCents / 2)
    : equalShares[1]?.share_cents ?? Math.floor(effectiveCents / 2);
}

/**
 * Calcula os `transaction_splits` reais entre os membros internos do casal (`people` onde `is_external = false`)
 * ao confirmar um item fixo ou exibir a prévia de divisão no card.
 */
export function computeRecurringSplits(
  item: RecurringItem,
  amountCents: number,
  couplePeople: Person[]
): Array<{ person_id: string; share_cents: number; is_settled: boolean }> {
  if (item.scope === 'PERSONAL') {
    return [];
  }

  const internalMembers = couplePeople.filter((p) => !p.is_external);
  const rules = Array.isArray(item.default_splits) ? item.default_splits : [];

  if (item.split_type === 'SINGLE_PERSON' && rules.length > 0) {
    const targetId = rules[0].person_id;
    if (targetId) {
      return [{ person_id: targetId, share_cents: amountCents, is_settled: false }];
    }
  }

  if (internalMembers.length >= 2) {
    if (item.split_type === 'EXACT' && rules.length > 0) {
      const isSameAmount = amountCents === item.amount_cents;
      if (isSameAmount) {
        return splitCents(
          amountCents,
          'EXACT',
          internalMembers.map((member) => {
            const found = rules.find(
              (r) =>
                r.person_id === member.id ||
                (member.linked_user_id && r.user_id === member.linked_user_id)
            );
            return {
              person_id: member.id,
              exact_cents: found?.share_cents ?? 0,
            };
          })
        );
      }
      // Conta variável com valor ajustado no mês: mantém a proporção exata!
      return splitCents(
        amountCents,
        'PERCENTAGE',
        internalMembers.map((member) => {
          const found = rules.find(
            (r) =>
              r.person_id === member.id ||
              (member.linked_user_id && r.user_id === member.linked_user_id)
          );
          return {
            person_id: member.id,
            weight: found?.share_cents ?? 50,
          };
        })
      );
    }

    if (item.split_type === 'PERCENTAGE' && rules.length > 0) {
      return splitCents(
        amountCents,
        'PERCENTAGE',
        internalMembers.map((member) => {
          const found = rules.find(
            (r) =>
              r.person_id === member.id ||
              (member.linked_user_id && r.user_id === member.linked_user_id)
          );
          return {
            person_id: member.id,
            weight: found?.percent ?? Math.round(100 / internalMembers.length),
          };
        })
      );
    }

    return splitCents(
      amountCents,
      'EQUAL',
      internalMembers.map((p) => ({ person_id: p.id }))
    );
  }

  // Caso de segurança extremo: apenas 1 pessoa interna cadastrada no household ainda
  if (internalMembers.length === 1) {
    const onlyMember = internalMembers[0];
    const myShare = getRecurringUserShareCents(
      item,
      onlyMember.linked_user_id ?? item.owner_id,
      onlyMember.id,
      2,
      amountCents,
      true
    );
    return [{ person_id: onlyMember.id, share_cents: myShare, is_settled: false }];
  }

  return [];
}

/**
 * Compatibilidade com chamadas legadas que consultam a cota do usuário.
 */
export function getMyShareInRecurringItem(params: {
  item: RecurringItem;
  amountCents: number;
  myUserId: string;
  myPersonId: string | null;
  couplePeople: Person[];
}): number {
  const internal = params.couplePeople.filter((p) => !p.is_external);
  const myIndex = params.myPersonId
    ? internal.findIndex((p) => p.id === params.myPersonId)
    : 0;

  return getRecurringUserShareCents(
    params.item,
    params.myUserId,
    params.myPersonId,
    internal.length,
    params.amountCents,
    myIndex <= 0
  );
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
  const internalMembers = couplePeople.filter((p) => !p.is_external);
  const myIndex = myPersonId
    ? internalMembers.findIndex((p) => p.id === myPersonId)
    : 0;
  const personMap = new Map(couplePeople.map((p) => [p.id, p]));

  const filteredItems = recurringItems.filter((item) => {
    if (!item.is_active) return false;
    if (scopeFilter === 'PERSONAL') {
      if (item.scope === 'PERSONAL') return item.owner_id === myUserId;
      const myShare = getRecurringUserShareCents(
        item,
        myUserId,
        myPersonId,
        internalMembers.length,
        item.amount_cents,
        myIndex <= 0
      );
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
    let splitsPreview: Array<{
      personId: string;
      personName: string;
      shareCents: number;
    }> = [];

    if (matchedTx) {
      if (matchedTx.scope === 'PERSONAL') {
        myShareCents = matchedTx.owner_id === myUserId ? matchedTx.amount_cents : 0;
      } else if (matchedTx.splits && matchedTx.splits.length > 0) {
        if (
          matchedTx.split_type === 'EQUAL' &&
          matchedTx.splits.length === 1 &&
          matchedTx.splits[0].share_cents === matchedTx.amount_cents
        ) {
          // Proteção extra caso exista algum split antigo ainda não migrado
          myShareCents = getRecurringUserShareCents(
            item,
            myUserId,
            myPersonId,
            internalMembers.length,
            effectiveAmountCents,
            myIndex <= 0
          );
        } else if (myPersonId) {
          myShareCents =
            matchedTx.splits.find((s) => s.person_id === myPersonId)?.share_cents ?? 0;
        }
        splitsPreview = matchedTx.splits.map((s) => ({
          personId: s.person_id,
          personName: personMap.get(s.person_id)?.name ?? 'Membro',
          shareCents: s.share_cents,
        }));
      } else {
        myShareCents = getRecurringUserShareCents(
          item,
          myUserId,
          myPersonId,
          internalMembers.length,
          effectiveAmountCents,
          myIndex <= 0
        );
      }
    } else {
      myShareCents = getRecurringUserShareCents(
        item,
        myUserId,
        myPersonId,
        internalMembers.length,
        effectiveAmountCents,
        myIndex <= 0
      );
    }

    if (item.scope === 'SHARED' && splitsPreview.length === 0) {
      const computed = computeRecurringSplits(item, effectiveAmountCents, couplePeople);
      splitsPreview = computed.map((s) => ({
        personId: s.person_id,
        personName: personMap.get(s.person_id)?.name ?? 'Parceiro(a)',
        shareCents: s.share_cents,
      }));
    }

    const myPercent =
      effectiveAmountCents > 0
        ? Math.round((myShareCents / effectiveAmountCents) * 100)
        : 50;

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
      myPercent,
      splitsPreview,
      daysUntilDue,
    };
  });

  const rank = { OVERDUE: 0, PENDING: 1, PAID: 2 };
  return checklist.sort((a, b) => {
    if (rank[a.status] !== rank[b.status]) {
      return rank[a.status] - rank[b.status];
    }
    return a.item.due_day - b.item.due_day;
  });
}

export function buildConfirmationDateForMonth(
  selectedMonth: string,
  dueDay: number
): string {
  const [yStr, mStr] = selectedMonth.split('-');
  const year = Number(yStr);
  const month = Number(mStr);
  const maxDayInMonth = new Date(year, month, 0).getDate();
  const clampedDay = Math.max(1, Math.min(maxDayInMonth, dueDay));
  return `${year}-${String(month).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
}
