// ============================================================================
// REPOSITÓRIO: GASTOS & RECEITAS FIXAS (CONTÍNUAS + PARCELADAS + SINCRONIA CARTÃO)
// Ao confirmar ou gerar parcelas `SHARED`, garante busca dos membros reais do casal!
// ============================================================================

import type { SupabaseClient } from '@supabase/supabase-js';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import { addMonthsToYearMonth, getCurrentYearMonth } from '@/lib/domain/billing';
import {
  buildConfirmationDateForMonth,
  computeRecurringSplits,
  diffYearMonths,
  getRecurringInstallmentInfo,
} from '@/lib/domain/recurring';
import { createTransactionWithInstallmentsRepo } from './transactions.repo';
import type {
  CreditCard,
  DefaultSplitRule,
  Person,
  RecurringItem,
  RecurringType,
  ScopeType,
  SplitType,
  Transaction,
} from '@/types/finance';

export async function listRecurringItemsRepo(
  householdId: string,
  client: SupabaseClient = createSupabaseBrowserClient()
): Promise<RecurringItem[]> {
  const { data, error } = await client
    .from('recurring_items')
    .select('*')
    .eq('household_id', householdId)
    .order('due_day', { ascending: true });

  if (error) throw new Error(error.message);
  return (data ?? []) as RecurringItem[];
}

export async function createRecurringItemRepo(
  input: {
    household_id: string;
    owner_id: string;
    scope: ScopeType;
    type: RecurringType;
    description: string;
    amount_cents: number;
    is_variable_amount: boolean;
    due_day: number;
    category_id: string | null;
    card_id: string | null;
    payment_method: string;
    split_type: SplitType;
    default_splits: DefaultSplitRule[];
    installment_total?: number | null;
    start_month?: string | null;
    metadata?: Record<string, unknown>;
  },
  client: SupabaseClient = createSupabaseBrowserClient()
): Promise<RecurringItem> {
  const cleanInstallmentTotal =
    input.installment_total && input.installment_total > 1
      ? Math.min(72, Math.round(input.installment_total))
      : null;

  const cleanStartMonth =
    cleanInstallmentTotal && input.start_month && /^\d{4}-\d{2}$/.test(input.start_month)
      ? input.start_month
      : cleanInstallmentTotal
      ? getCurrentYearMonth()
      : null;

  const { data, error } = await client
    .from('recurring_items')
    .insert({
      household_id: input.household_id,
      owner_id: input.owner_id,
      scope: input.scope,
      type: input.type,
      description: input.description.trim(),
      amount_cents: Math.max(1, Math.round(input.amount_cents)),
      is_variable_amount: input.is_variable_amount,
      due_day: Math.max(1, Math.min(31, Math.round(input.due_day))),
      category_id: input.category_id,
      card_id: input.card_id,
      payment_method: input.payment_method,
      split_type: input.split_type,
      default_splits: input.default_splits,
      installment_total: cleanInstallmentTotal,
      start_month: cleanStartMonth,
      metadata: input.metadata ?? {},
      is_active: true,
    })
    .select('*')
    .single();

  if (error) throw new Error(error.message);
  return data as RecurringItem;
}

export async function updateRecurringItemRepo(
  id: string,
  updates: Partial<
    Pick<
      RecurringItem,
      | 'description'
      | 'amount_cents'
      | 'is_variable_amount'
      | 'due_day'
      | 'category_id'
      | 'card_id'
      | 'payment_method'
      | 'scope'
      | 'type'
      | 'split_type'
      | 'default_splits'
      | 'installment_total'
      | 'start_month'
      | 'is_active'
      | 'metadata'
    >
  >,
  client: SupabaseClient = createSupabaseBrowserClient()
): Promise<RecurringItem> {
  const normalizedUpdates = { ...updates };
  if ('installment_total' in normalizedUpdates) {
    const rawTotal = normalizedUpdates.installment_total;
    normalizedUpdates.installment_total =
      rawTotal && rawTotal > 1 ? Math.min(72, Math.round(rawTotal)) : null;
    if (!normalizedUpdates.installment_total) {
      normalizedUpdates.start_month = null;
    }
  }

  const { data, error } = await client
    .from('recurring_items')
    .update(normalizedUpdates)
    .eq('id', id)
    .select('*')
    .single();

  if (error) throw new Error(error.message);
  return data as RecurringItem;
}

export async function deleteRecurringItemRepo(
  id: string,
  client: SupabaseClient = createSupabaseBrowserClient()
): Promise<void> {
  // Se houver parcelas geradas automaticamente nas faturas para este item parcelado, limpa junto
  await client
    .from('transactions')
    .delete()
    .eq('recurring_item_id', id)
    .eq('source', 'RECURRING_INSTALLMENT');

  const { error } = await client.from('recurring_items').delete().eq('id', id);
  if (error) throw new Error(error.message);
}

/**
 * Sincroniza as parcelas na fatura do cartão (`transactions`) para uma conta fixa parcelada
 * paga no Crédito (`card_id !== null`), sem jamais duplicar meses já confirmados.
 */
export async function syncRecurringCardInstallmentsRepo(
  params: {
    item: RecurringItem;
    fromMonth: string; // YYYY-MM (ex: selectedMonth)
    paidByUserId: string;
    couplePeople: Person[];
    firstInstallmentRemainderCents?: number;
    enableCardSync: boolean;
  },
  client: SupabaseClient = createSupabaseBrowserClient()
): Promise<void> {
  const { item, fromMonth, paidByUserId } = params;

  // Limpa parcelas automáticas anteriores a partir de `fromMonth` para evitar duplicatas ao editar
  await client
    .from('transactions')
    .delete()
    .eq('recurring_item_id', item.id)
    .eq('source', 'RECURRING_INSTALLMENT')
    .gte('billing_month', fromMonth);

  if (
    !params.enableCardSync ||
    !item.installment_total ||
    item.installment_total <= 1 ||
    !item.card_id ||
    item.payment_method !== 'Crédito'
  ) {
    return;
  }

  let effectivePeople = params.couplePeople;
  if (
    item.scope === 'SHARED' &&
    effectivePeople.filter((p) => !p.is_external).length < 2
  ) {
    const { data: freshPeople } = await client
      .from('people')
      .select('*')
      .eq('household_id', item.household_id)
      .order('is_external', { ascending: true })
      .order('created_at', { ascending: true });
    if (freshPeople && freshPeople.length > 0) {
      effectivePeople = freshPeople as Person[];
    }
  }

  const startMonth =
    item.start_month && /^\d{4}-\d{2}$/.test(item.start_month)
      ? item.start_month
      : fromMonth;
  const total = item.installment_total;

  // Verifica se algum mês já possui transação manual/confirmada vinculada a este item
  const { data: existingRows } = await client
    .from('transactions')
    .select('billing_month')
    .eq('recurring_item_id', item.id);
  const existingMonths = new Set(
    (existingRows ?? []).map((r) => String(r.billing_month))
  );

  const groupId =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : `rec-grp-${Date.now()}`;

  let appliedRemainder = false;

  for (let i = 0; i < total; i++) {
    const ym = addMonthsToYearMonth(startMonth, i);
    if (ym < fromMonth) continue;
    if (existingMonths.has(ym)) continue;

    const installmentNum = diffYearMonths(startMonth, ym) + 1;
    const extraRemainder =
      !appliedRemainder && params.firstInstallmentRemainderCents
        ? params.firstInstallmentRemainderCents
        : 0;
    appliedRemainder = true;

    const monthAmountCents = Math.max(1, item.amount_cents + extraRemainder);
    const dateISO = buildConfirmationDateForMonth(ym, item.due_day);
    const splits =
      item.scope === 'SHARED'
        ? computeRecurringSplits(item, monthAmountCents, effectivePeople)
        : [];

    const { data: insertedTx, error: txErr } = await client
      .from('transactions')
      .insert({
        household_id: item.household_id,
        owner_id: item.owner_id,
        scope: item.scope,
        paid_by_user_id: paidByUserId,
        card_id: item.card_id,
        recurring_item_id: item.id,
        status: 'PAGO',
        billing_month: ym,
        installment_group_id: groupId,
        installment_number: installmentNum,
        installment_total: total,
        split_type: item.split_type,
        date: dateISO,
        type: item.type,
        category_id: item.category_id,
        description: item.description,
        amount_cents: monthAmountCents,
        payment_method: item.payment_method,
        source: 'RECURRING_INSTALLMENT',
        dedup_hash: `REC_${item.id}_${ym}`,
        category_locked: true,
        metadata: item.metadata ?? {},
      })
      .select('id')
      .single();

    if (txErr) throw new Error(txErr.message);

    if (insertedTx && splits.length > 0) {
      const { error: spErr } = await client.from('transaction_splits').insert(
        splits.map((sp) => ({
          transaction_id: insertedTx.id,
          person_id: sp.person_id,
          share_cents: sp.share_cents,
          is_settled: sp.is_settled,
        }))
      );
      if (spErr) throw new Error(spErr.message);
    }
  }
}

/**
 * Confirma o pagamento ou recebimento de um item fixo em 1 clique no mês selecionado.
 * Para contas `SHARED`, garante busca dos membros reais do casal (`is_external = false`)
 * e gera os `transaction_splits` somando exatamente `finalAmountCents`.
 */
export async function confirmRecurringItemRepo(
  params: {
    item: RecurringItem;
    selectedMonth: string; // YYYY-MM
    paidByUserId: string;
    overrideAmountCents?: number;
    couplePeople: Person[];
    cards: CreditCard[];
  },
  client: SupabaseClient = createSupabaseBrowserClient()
): Promise<Transaction[]> {
  const finalAmountCents = Math.max(
    1,
    Math.round(params.overrideAmountCents ?? params.item.amount_cents)
  );
  const dateISO = buildConfirmationDateForMonth(
    params.selectedMonth,
    params.item.due_day
  );

  const card = params.item.card_id
    ? params.cards.find((c) => c.id === params.item.card_id) ?? null
    : null;

  let effectivePeople = params.couplePeople;
  if (
    params.item.scope === 'SHARED' &&
    effectivePeople.filter((p) => !p.is_external).length < 2
  ) {
    const { data: freshPeople } = await client
      .from('people')
      .select('*')
      .eq('household_id', params.item.household_id)
      .order('is_external', { ascending: true })
      .order('created_at', { ascending: true });
    if (freshPeople && freshPeople.length > 0) {
      effectivePeople = freshPeople as Person[];
    }
  }

  const splits =
    params.item.scope === 'SHARED'
      ? computeRecurringSplits(params.item, finalAmountCents, effectivePeople)
      : [];

  const instInfo = getRecurringInstallmentInfo(params.item, params.selectedMonth);

  return createTransactionWithInstallmentsRepo(
    {
      household_id: params.item.household_id,
      owner_id: params.item.owner_id,
      scope: params.item.scope,
      paid_by_user_id: params.paidByUserId,
      card_id: params.item.card_id,
      recurring_item_id: params.item.id,
      status: 'PAGO',
      split_type: params.item.split_type,
      date: dateISO,
      type: params.item.type,
      category_id: params.item.category_id,
      description: params.item.description,
      amount_cents: finalAmountCents,
      installment_number: instInfo?.installmentNumber ?? null,
      installment_total: instInfo?.installmentTotal ?? 1,
      explicit_billing_month: params.selectedMonth,
      payment_method: params.item.payment_method,
      source: 'RECURRING_CHECKLIST',
      dedup_hash: `REC_${params.item.id}_${params.selectedMonth}`,
      metadata: params.item.metadata ?? {},
      splits,
    },
    card,
    client
  );
}
