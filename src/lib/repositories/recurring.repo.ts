// ============================================================================
// REPOSITÓRIO: GASTOS & RECEITAS FIXAS (RECORRENTES) + CONFIRMAÇÃO EM 1 CLIQUE
// Ao confirmar conta `SHARED`, busca os membros reais do casal e grava os 2 splits!
// ============================================================================

import type { SupabaseClient } from '@supabase/supabase-js';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import {
  buildConfirmationDateForMonth,
  computeRecurringSplits,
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
    metadata?: Record<string, unknown>;
  },
  client: SupabaseClient = createSupabaseBrowserClient()
): Promise<RecurringItem> {
  const { data, error } = await client
    .from('recurring_items')
    .insert({
      ...input,
      description: input.description.trim(),
      amount_cents: Math.max(1, Math.round(input.amount_cents)),
      due_day: Math.max(1, Math.min(31, Math.round(input.due_day))),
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
      | 'is_active'
      | 'metadata'
    >
  >,
  client: SupabaseClient = createSupabaseBrowserClient()
): Promise<RecurringItem> {
  const { data, error } = await client
    .from('recurring_items')
    .update(updates)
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
  const { error } = await client.from('recurring_items').delete().eq('id', id);
  if (error) throw new Error(error.message);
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
      installment_total: 1,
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
