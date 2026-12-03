// ============================================================================
// REPOSITÓRIO: CATEGORIAS PESSOAIS E COMPARTILHADAS (CRIAR, EDITAR, EXCLUIR)
// ============================================================================

import type { SupabaseClient } from '@supabase/supabase-js';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import type { Category, ScopeType } from '@/types/finance';

export async function listCategoriesRepo(
  householdId: string,
  client: SupabaseClient = createSupabaseBrowserClient()
): Promise<Category[]> {
  const { data, error } = await client
    .from('categories')
    .select('*')
    .eq('household_id', householdId)
    .order('scope', { ascending: false })
    .order('sort_order', { ascending: true })
    .order('created_at', { ascending: true });

  if (error) throw new Error(error.message);
  return (data ?? []) as Category[];
}

export async function createCategoryRepo(
  input: {
    household_id: string;
    owner_id: string | null;
    scope: ScopeType;
    name: string;
    emoji: string;
    monthly_limit_cents: number;
    color: string;
    keywords: string[];
  },
  client: SupabaseClient = createSupabaseBrowserClient()
): Promise<Category> {
  const { data, error } = await client
    .from('categories')
    .insert({
      household_id: input.household_id,
      owner_id: input.scope === 'PERSONAL' ? input.owner_id : null,
      scope: input.scope,
      name: input.name.trim(),
      emoji: input.emoji.trim() || '🏷️',
      monthly_limit_cents: Math.max(0, Math.round(input.monthly_limit_cents)),
      color: input.color || '#D6E6F2',
      keywords: input.keywords.map((k) => k.trim().toLowerCase()).filter(Boolean),
    })
    .select('*')
    .single();

  if (error) throw new Error(error.message);
  return data as Category;
}

export async function updateCategoryRepo(
  categoryId: string,
  currentUserId: string,
  updates: {
    name?: string;
    emoji?: string;
    monthly_limit_cents?: number;
    color?: string;
    keywords?: string[];
    scope?: ScopeType;
  },
  client: SupabaseClient = createSupabaseBrowserClient()
): Promise<Category> {
  const payload: Record<string, unknown> = {
    ...updates,
  };
  if (updates.name !== undefined) payload.name = updates.name.trim();
  if (updates.emoji !== undefined) payload.emoji = updates.emoji.trim() || '🏷️';
  if (updates.monthly_limit_cents !== undefined) {
    payload.monthly_limit_cents = Math.max(0, Math.round(updates.monthly_limit_cents));
  }
  if (updates.keywords !== undefined) {
    payload.keywords = updates.keywords
      .map((k) => k.trim().toLowerCase())
      .filter(Boolean);
  }
  if (updates.scope !== undefined) {
    payload.owner_id = updates.scope === 'PERSONAL' ? currentUserId : null;
  }

  const { data, error } = await client
    .from('categories')
    .update(payload)
    .eq('id', categoryId)
    .select('*')
    .single();

  if (error) throw new Error(error.message);
  return data as Category;
}

export async function countCategoryTransactionsRepo(
  categoryId: string,
  client: SupabaseClient = createSupabaseBrowserClient()
): Promise<number> {
  const { count, error } = await client
    .from('transactions')
    .select('id', { count: 'exact', head: true })
    .eq('category_id', categoryId);

  if (error) return 0;
  return count ?? 0;
}

export async function deleteCategoryRepo(
  categoryId: string,
  client: SupabaseClient = createSupabaseBrowserClient()
): Promise<void> {
  const { error } = await client.from('categories').delete().eq('id', categoryId);
  if (error) throw new Error(error.message);
}
