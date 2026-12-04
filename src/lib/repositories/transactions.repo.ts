// ============================================================================
// REPOSITÓRIO: TRANSAÇÕES, PARCELAS, SPLITS POR PESSOA E IMPORTAÇÃO
// ============================================================================

import type { SupabaseClient } from '@supabase/supabase-js';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import { generateInstallmentsPlan } from '@/lib/domain/billing';
import type {
  CreateTransactionInput,
  CreditCard,
  Transaction,
  TransactionSplit,
} from '@/types/finance';

export async function listTransactionsRangeRepo(
  params: {
    householdId: string;
    fromMonth: string; // YYYY-MM
    toMonth: string; // YYYY-MM
  },
  client: SupabaseClient = createSupabaseBrowserClient()
): Promise<Transaction[]> {
  const { data: txRows, error: txErr } = await client
    .from('transactions')
    .select('*, splits:transaction_splits(*)')
    .eq('household_id', params.householdId)
    .gte('billing_month', params.fromMonth)
    .lte('billing_month', params.toMonth)
    .order('date', { ascending: false })
    .order('created_at', { ascending: false });

  if (txErr) throw new Error(txErr.message);

  return ((txRows ?? []) as Array<Transaction & { splits?: TransactionSplit[] }>).map(
    (row) => ({
      ...row,
      splits: row.splits ?? [],
    })
  );
}

export async function createTransactionWithInstallmentsRepo(
  input: CreateTransactionInput,
  card: Pick<CreditCard, 'closing_day'> | null,
  client: SupabaseClient = createSupabaseBrowserClient()
): Promise<Transaction[]> {
  const isSingleExplicitMonth = Boolean(input.explicit_billing_month);

  const plan = generateInstallmentsPlan({
    totalAmountCents: input.amount_cents,
    installmentTotal: isSingleExplicitMonth ? 1 : input.installment_total ?? 1,
    purchaseDateISO: input.date,
    card: isSingleExplicitMonth ? null : card,
    splitType: input.split_type,
    baseSplits: input.splits,
  });

  const rowsToInsert = plan.map((entry, idx) => ({
    household_id: input.household_id,
    owner_id: input.owner_id,
    scope: input.scope,
    paid_by_user_id: input.paid_by_user_id,
    card_id: input.card_id ?? null,
    recurring_item_id: input.recurring_item_id ?? null,
    status: input.status ?? 'PAGO',
    billing_month:
      isSingleExplicitMonth && input.explicit_billing_month
        ? input.explicit_billing_month
        : entry.billing_month,
    installment_group_id: entry.installment_group_id,
    installment_number:
      isSingleExplicitMonth && input.installment_number !== undefined
        ? input.installment_number
        : entry.installment_number,
    installment_total: isSingleExplicitMonth
      ? input.installment_total && input.installment_total > 1
        ? input.installment_total
        : null
      : entry.installment_total,
    split_type: input.split_type,
    date: entry.date,
    type: input.type,
    category_id: input.category_id,
    description: input.description.trim(),
    amount_cents: entry.amount_cents,
    payment_method: input.payment_method,
    source: input.source ?? 'MANUAL',
    dedup_hash:
      input.dedup_hash && plan.length > 1
        ? `${input.dedup_hash}_P${idx + 1}`
        : input.dedup_hash ?? null,
    category_locked: Boolean(input.category_locked),
    metadata: input.metadata ?? {},
  }));

  const { data: insertedTxs, error: txErr } = await client
    .from('transactions')
    .insert(rowsToInsert)
    .select('*');

  if (txErr) throw new Error(txErr.message);

  const createdList = (insertedTxs ?? []) as Transaction[];

  // Insere os splits (divisões por pessoa) correspondentes a cada parcela
  const splitRows: Array<{
    transaction_id: string;
    person_id: string;
    share_cents: number;
    is_settled: boolean;
  }> = [];

  createdList.forEach((tx, idx) => {
    const plannedSplits = plan[idx]?.splits ?? [];
    for (const sp of plannedSplits) {
      if (sp.share_cents >= 0) {
        splitRows.push({
          transaction_id: tx.id,
          person_id: sp.person_id,
          share_cents: sp.share_cents,
          is_settled: sp.is_settled,
        });
      }
    }
  });

  if (splitRows.length > 0) {
    const { error: spErr } = await client
      .from('transaction_splits')
      .insert(splitRows);
    if (spErr) throw new Error(spErr.message);
  }

  return createdList;
}

export async function updateTransactionCategoryRepo(
  txId: string,
  categoryId: string,
  client: SupabaseClient = createSupabaseBrowserClient()
): Promise<void> {
  const { error } = await client
    .from('transactions')
    .update({ category_id: categoryId, category_locked: true })
    .eq('id', txId);

  if (error) throw new Error(error.message);
}

export async function deleteTransactionRepo(
  params: {
    txId: string;
    installmentGroupId?: string | null;
    deleteAllInstallments?: boolean;
  },
  client: SupabaseClient = createSupabaseBrowserClient()
): Promise<void> {
  if (params.deleteAllInstallments && params.installmentGroupId) {
    const { error } = await client
      .from('transactions')
      .delete()
      .eq('installment_group_id', params.installmentGroupId);
    if (error) throw new Error(error.message);
    return;
  }

  const { error } = await client
    .from('transactions')
    .delete()
    .eq('id', params.txId);
  if (error) throw new Error(error.message);
}

export async function setSplitsSettledRepo(
  splitIds: string[],
  isSettled: boolean,
  client: SupabaseClient = createSupabaseBrowserClient()
): Promise<void> {
  if (splitIds.length === 0) return;

  const { error } = await client
    .from('transaction_splits')
    .update({
      is_settled: isSettled,
      settled_at: isSettled ? new Date().toISOString() : null,
    })
    .in('id', splitIds);

  if (error) throw new Error(error.message);
}

export async function importTransactionsDeduplicatedRepo(
  items: CreateTransactionInput[],
  client: SupabaseClient = createSupabaseBrowserClient()
): Promise<{ imported: number; skipped: number }> {
  if (items.length === 0) return { imported: 0, skipped: 0 };

  const hashes = items
    .map((i) => i.dedup_hash)
    .filter((h): h is string => Boolean(h));

  const existingSet = new Set<string>();
  if (hashes.length > 0) {
    const { data: existingRows } = await client
      .from('transactions')
      .select('dedup_hash')
      .in('dedup_hash', hashes);

    for (const row of existingRows ?? []) {
      if (row.dedup_hash) existingSet.add(row.dedup_hash as string);
    }
  }

  let imported = 0;
  let skipped = 0;

  for (const item of items) {
    if (item.dedup_hash && existingSet.has(item.dedup_hash)) {
      skipped++;
      continue;
    }
    if (item.dedup_hash) existingSet.add(item.dedup_hash);

    await createTransactionWithInstallmentsRepo(item, null, client);
    imported++;
  }

  return { imported, skipped };
}
