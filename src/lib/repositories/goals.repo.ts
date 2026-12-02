// ============================================================================
// REPOSITÓRIO: METAS & COFRINHOS INTELIGENTES + CAPACIDADE POR PERFIL (RPC)
// ============================================================================

import type { SupabaseClient } from '@supabase/supabase-js';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import type {
  ContributionType,
  GoalContribution,
  MemberGoalCapacity,
  SavingsGoal,
  ScopeType,
} from '@/types/finance';

export async function listGoalsAndContributionsRepo(
  householdId: string,
  client: SupabaseClient = createSupabaseBrowserClient()
): Promise<{ goals: SavingsGoal[]; contributions: GoalContribution[] }> {
  const [goalsRes, contribRes] = await Promise.all([
    client
      .from('savings_goals')
      .select('*')
      .eq('household_id', householdId)
      .order('is_pinned', { ascending: false })
      .order('created_at', { ascending: true }),
    client
      .from('goal_contributions')
      .select('*')
      .eq('household_id', householdId)
      .order('date', { ascending: false })
      .order('created_at', { ascending: false }),
  ]);

  if (goalsRes.error) throw new Error(goalsRes.error.message);
  if (contribRes.error) throw new Error(contribRes.error.message);

  return {
    goals: (goalsRes.data ?? []) as SavingsGoal[],
    contributions: (contribRes.data ?? []) as GoalContribution[],
  };
}

export async function createGoalRepo(
  input: {
    household_id: string;
    owner_id: string | null;
    scope: ScopeType;
    name: string;
    emoji: string;
    color: string;
    target_cents: number;
    target_date: string | null;
    is_pinned: boolean;
  },
  client: SupabaseClient = createSupabaseBrowserClient()
): Promise<SavingsGoal> {
  if (input.is_pinned) {
    await client
      .from('savings_goals')
      .update({ is_pinned: false })
      .eq('household_id', input.household_id)
      .eq('scope', input.scope);
  }

  const { data, error } = await client
    .from('savings_goals')
    .insert({
      household_id: input.household_id,
      owner_id: input.scope === 'PERSONAL' ? input.owner_id : null,
      scope: input.scope,
      name: input.name.trim(),
      emoji: input.emoji.trim() || '🐷',
      color: input.color || '#B2DFDB',
      target_cents: Math.max(100, Math.round(input.target_cents)),
      target_date: input.target_date || null,
      is_pinned: input.is_pinned,
    })
    .select('*')
    .single();

  if (error) throw new Error(error.message);
  return data as SavingsGoal;
}

export async function updateGoalRepo(
  goalId: string,
  householdId: string,
  updates: Partial<
    Pick<
      SavingsGoal,
      | 'name'
      | 'emoji'
      | 'color'
      | 'target_cents'
      | 'target_date'
      | 'is_pinned'
      | 'scope'
    >
  >,
  client: SupabaseClient = createSupabaseBrowserClient()
): Promise<SavingsGoal> {
  if (updates.is_pinned) {
    await client
      .from('savings_goals')
      .update({ is_pinned: false })
      .eq('household_id', householdId);
  }

  const { data, error } = await client
    .from('savings_goals')
    .update(updates)
    .eq('id', goalId)
    .select('*')
    .single();

  if (error) throw new Error(error.message);
  return data as SavingsGoal;
}

export async function deleteGoalRepo(
  goalId: string,
  client: SupabaseClient = createSupabaseBrowserClient()
): Promise<void> {
  const { error } = await client
    .from('savings_goals')
    .delete()
    .eq('id', goalId);
  if (error) throw new Error(error.message);
}

export async function addGoalContributionRepo(
  input: {
    goal_id: string;
    household_id: string;
    user_id: string;
    type: ContributionType;
    amount_cents: number;
    date: string;
    note?: string;
  },
  client: SupabaseClient = createSupabaseBrowserClient()
): Promise<GoalContribution> {
  const { data, error } = await client
    .from('goal_contributions')
    .insert({
      goal_id: input.goal_id,
      household_id: input.household_id,
      user_id: input.user_id,
      type: input.type,
      amount_cents: Math.max(1, Math.round(input.amount_cents)),
      date: input.date,
      note: input.note?.trim() || null,
    })
    .select('*')
    .single();

  if (error) throw new Error(error.message);
  return data as GoalContribution;
}

/**
 * Busca a sobra mensal estimada de cada perfil sem expor salário nem gastos privados.
 */
export async function getHouseholdGoalCapacityRepo(
  client: SupabaseClient = createSupabaseBrowserClient()
): Promise<MemberGoalCapacity[]> {
  const { data, error } = await client.rpc('get_household_goal_capacity');
  if (error) {
    console.warn('Aviso ao consultar get_household_goal_capacity:', error.message);
    return [];
  }
  return ((data ?? []) as Array<MemberGoalCapacity>).map((row) => ({
    user_id: row.user_id,
    display_name: row.display_name,
    avatar_initial: row.avatar_initial,
    estimated_monthly_surplus_cents: Number(row.estimated_monthly_surplus_cents ?? 0),
  }));
}
