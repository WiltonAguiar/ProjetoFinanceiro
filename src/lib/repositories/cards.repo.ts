// ============================================================================
// REPOSITÓRIO: CARTÕES DE CRÉDITO
// ============================================================================

import type { SupabaseClient } from '@supabase/supabase-js';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import type { CreditCard, ScopeType } from '@/types/finance';

export async function listCardsRepo(
  householdId: string,
  client: SupabaseClient = createSupabaseBrowserClient()
): Promise<CreditCard[]> {
  const { data, error } = await client
    .from('credit_cards')
    .select('*')
    .eq('household_id', householdId)
    .order('created_at', { ascending: true });

  if (error) throw new Error(error.message);
  return (data ?? []) as CreditCard[];
}

export async function createCardRepo(
  input: {
    household_id: string;
    owner_user_id: string;
    scope: ScopeType;
    name: string;
    color: string;
    closing_day: number;
    due_day: number;
    limit_cents: number;
  },
  client: SupabaseClient = createSupabaseBrowserClient()
): Promise<CreditCard> {
  const { data, error } = await client
    .from('credit_cards')
    .insert({
      ...input,
      name: input.name.trim(),
      closing_day: Math.max(1, Math.min(31, Math.round(input.closing_day))),
      due_day: Math.max(1, Math.min(31, Math.round(input.due_day))),
      limit_cents: Math.max(0, Math.round(input.limit_cents)),
    })
    .select('*')
    .single();

  if (error) throw new Error(error.message);
  return data as CreditCard;
}

export async function updateCardRepo(
  cardId: string,
  updates: Partial<
    Pick<
      CreditCard,
      'name' | 'color' | 'scope' | 'closing_day' | 'due_day' | 'limit_cents'
    >
  >,
  client: SupabaseClient = createSupabaseBrowserClient()
): Promise<CreditCard> {
  const { data, error } = await client
    .from('credit_cards')
    .update(updates)
    .eq('id', cardId)
    .select('*')
    .single();

  if (error) throw new Error(error.message);
  return data as CreditCard;
}

export async function deleteCardRepo(
  cardId: string,
  client: SupabaseClient = createSupabaseBrowserClient()
): Promise<void> {
  const { error } = await client.from('credit_cards').delete().eq('id', cardId);
  if (error) throw new Error(error.message);
}
