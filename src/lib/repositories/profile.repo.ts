// ============================================================================
// REPOSITÓRIO: PERFIL, HOUSEHOLD, AUTENTICAÇÃO, CACHE IA E REALTIME
// ============================================================================

import type { SupabaseClient, User } from '@supabase/supabase-js';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import type {
  Household,
  InsightsCachePayload,
  InsightsCacheRow,
  ScopeType,
  UserProfile,
} from '@/types/finance';

export async function getSessionUser(
  client: SupabaseClient = createSupabaseBrowserClient()
): Promise<User | null> {
  const { data, error } = await client.auth.getUser();
  if (error || !data.user) return null;
  return data.user;
}

export async function signInWithPasswordRepo(email: string, password: string) {
  const client = createSupabaseBrowserClient();
  const { data, error } = await client.auth.signInWithPassword({
    email: email.trim(),
    password,
  });
  if (error) throw new Error(error.message);
  return data.user;
}

export async function signUpWithPasswordRepo(params: {
  email: string;
  password: string;
  displayName: string;
}) {
  const client = createSupabaseBrowserClient();
  const { data, error } = await client.auth.signUp({
    email: params.email.trim(),
    password: params.password,
    options: {
      data: {
        display_name: params.displayName.trim(),
      },
    },
  });
  if (error) throw new Error(error.message);
  return data;
}

export async function signOutRepo() {
  const client = createSupabaseBrowserClient();
  await client.auth.signOut();
}

export function subscribeToAuthStateRepo(callback: () => void): () => void {
  const client = createSupabaseBrowserClient();
  const {
    data: { subscription },
  } = client.auth.onAuthStateChange(() => {
    callback();
  });
  return () => subscription.unsubscribe();
}

export async function bootstrapWorkspaceRepo(
  displayName: string,
  client: SupabaseClient = createSupabaseBrowserClient()
): Promise<string> {
  const { data, error } = await client.rpc('bootstrap_user_workspace', {
    p_display_name: displayName,
  });
  if (error) throw new Error(error.message);
  return data as string;
}

export async function joinHouseholdByCodeRepo(
  inviteCode: string,
  client: SupabaseClient = createSupabaseBrowserClient()
): Promise<string> {
  const { data, error } = await client.rpc('join_household_by_code', {
    p_invite_code: inviteCode.trim().toUpperCase(),
  });
  if (error) throw new Error(error.message);
  return data as string;
}

export async function getProfileAndHouseholdRepo(
  userId: string,
  fallbackDisplayName = 'Wilton',
  client: SupabaseClient = createSupabaseBrowserClient()
): Promise<{ profile: UserProfile; household: Household }> {
  let { data: profile, error: profErr } = await client
    .from('profiles')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle();

  if (profErr) throw new Error(profErr.message);

  // Primeiro login: roda bootstrap automaticamente!
  if (!profile) {
    await bootstrapWorkspaceRepo(fallbackDisplayName, client);
    const retry = await client
      .from('profiles')
      .select('*')
      .eq('user_id', userId)
      .single();
    if (retry.error) throw new Error(retry.error.message);
    profile = retry.data;
  }

  const { data: household, error: hhErr } = await client
    .from('households')
    .select('*')
    .eq('id', profile.household_id)
    .single();

  if (hhErr) throw new Error(hhErr.message);

  return {
    profile: profile as UserProfile,
    household: household as Household,
  };
}

export async function updateProfileRepo(
  userId: string,
  updates: Partial<
    Pick<
      UserProfile,
      | 'display_name'
      | 'avatar_initial'
      | 'favorite_card_id'
      | 'monthly_goal_cents'
      | 'default_split_percent'
      | 'share_capacity_for_goals'
    >
  >,
  client: SupabaseClient = createSupabaseBrowserClient()
): Promise<UserProfile> {
  const { data, error } = await client
    .from('profiles')
    .update({ ...updates, updated_at: new Date().toISOString() })
    .eq('user_id', userId)
    .select('*')
    .single();

  if (error) throw new Error(error.message);
  return data as UserProfile;
}

export async function updateHouseholdRepo(
  householdId: string,
  updates: Partial<
    Pick<Household, 'name' | 'default_split_mode' | 'shared_monthly_goal_cents'>
  >,
  client: SupabaseClient = createSupabaseBrowserClient()
): Promise<Household> {
  const { data, error } = await client
    .from('households')
    .update(updates)
    .eq('id', householdId)
    .select('*')
    .single();

  if (error) throw new Error(error.message);
  return data as Household;
}

export async function getInsightsCacheRepo(
  params: { userId: string; scope: ScopeType; month: string },
  client: SupabaseClient = createSupabaseBrowserClient()
): Promise<InsightsCacheRow | null> {
  const { data, error } = await client
    .from('insights_cache')
    .select('*')
    .eq('user_id', params.userId)
    .eq('scope', params.scope)
    .eq('month', params.month)
    .maybeSingle();

  if (error || !data) return null;
  return data as InsightsCacheRow;
}

export async function saveInsightsCacheRepo(
  params: {
    householdId: string;
    userId: string;
    scope: ScopeType;
    month: string;
    payload: InsightsCachePayload;
  },
  client: SupabaseClient = createSupabaseBrowserClient()
): Promise<InsightsCacheRow> {
  const { data, error } = await client
    .from('insights_cache')
    .upsert(
      {
        household_id: params.householdId,
        user_id: params.userId,
        scope: params.scope,
        month: params.month,
        content_json: params.payload,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id,scope,month' }
    )
    .select('*')
    .single();

  if (error) throw new Error(error.message);
  return data as InsightsCacheRow;
}

export function subscribeToHouseholdRealtimeRepo(
  householdId: string,
  onChange: () => void
): () => void {
  const client = createSupabaseBrowserClient();
  const channel = client
    .channel(`household-sync-${householdId}`)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'transactions' },
      () => onChange()
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'transaction_splits' },
      () => onChange()
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'recurring_items' },
      () => onChange()
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'credit_cards' },
      () => onChange()
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'people' },
      () => onChange()
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'savings_goals' },
      () => onChange()
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'goal_contributions' },
      () => onChange()
    )
    .subscribe();

  return () => {
    void client.removeChannel(channel);
  };
}
