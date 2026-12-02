// ============================================================================
// REPOSITÓRIO: CATEGORIAS PESSOAIS E COMPARTILHADAS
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
  updates: Partial<
    Pick<
      Category,
      'name' | 'emoji' | 'monthly_limit_cents' | 'color' | 'keywords' | 'scope'
    >
  >,
  client: SupabaseClient = createSupabaseBrowserClient()
): Promise<Category> {
  const { data, error } = await client
    .from('categories')
    .update(updates)
    .eq('id', categoryId)
    .select('*')
    .single();

  if (error) throw new Error(error.message);
  return data as Category;
}

export async function deleteCategoryRepo(
  categoryId: string,
  client: SupabaseClient = createSupabaseBrowserClient()
): Promise<void> {
  const { error } = await client.from('categories').delete().eq('id', categoryId);
  if (error) throw new Error(error.message);
}
