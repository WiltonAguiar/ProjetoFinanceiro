// ============================================================================
// REPOSITÓRIO: PERFIL, HOUSEHOLD, ONBOARDING, AUTENTICAÇÃO, CACHE IA E REALTIME
// ============================================================================

import type { SupabaseClient, User } from '@supabase/supabase-js';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import type {
  BenefitWalletItem,
  DefaultSplitRule,
  Household,
  InsightsCachePayload,
  InsightsCacheRow,
  RecurringType,
  ScopeType,
  SplitType,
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
  inviteCode?: string;
}) {
  const client = createSupabaseBrowserClient();
  const { data, error } = await client.auth.signUp({
    email: params.email.trim(),
    password: params.password,
    options: {
      data: {
        display_name: params.displayName.trim(),
        invite_code: params.inviteCode?.trim().toUpperCase() || undefined,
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

function normalizeProfileRow(raw: Record<string, unknown>): UserProfile {
  return {
    ...(raw as unknown as UserProfile),
    onboarding_completed: Boolean(raw.onboarding_completed),
    salary_cents: Number(raw.salary_cents ?? 0),
    salary_payday:
      typeof raw.salary_payday === 'number' ? raw.salary_payday : null,
    benefits: Array.isArray(raw.benefits)
      ? (raw.benefits as BenefitWalletItem[])
      : [],
    payment_methods: Array.isArray(raw.payment_methods)
      ? (raw.payment_methods as string[])
      : ['Pix', 'Crédito', 'Débito', 'Dinheiro'],
  };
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

  const normalizedProfile = normalizeProfileRow(
    profile as Record<string, unknown>
  );

  // Garante que o registro vinculado em `people` exista para o usuário atual
  const { data: existingPerson } = await client
    .from('people')
    .select('id')
    .eq('household_id', normalizedProfile.household_id)
    .eq('linked_user_id', userId)
    .maybeSingle();

  if (!existingPerson) {
    await client.from('people').insert({
      household_id: normalizedProfile.household_id,
      linked_user_id: userId,
      name: normalizedProfile.display_name,
      emoji: /samily/i.test(normalizedProfile.display_name) ? '👩' : '🧑',
      color: /samily/i.test(normalizedProfile.display_name)
        ? '#B2DFDB'
        : '#F8BBD0',
      is_external: false,
    });
  }

  const { data: household, error: hhErr } = await client
    .from('households')
    .select('*')
    .eq('id', normalizedProfile.household_id)
    .single();

  if (hhErr) throw new Error(hhErr.message);

  return {
    profile: normalizedProfile,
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
      | 'onboarding_completed'
      | 'salary_cents'
      | 'salary_payday'
      | 'benefits'
      | 'payment_methods'
      | 'metadata'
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
  return normalizeProfileRow(data as Record<string, unknown>);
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

export interface OnboardingSubmissionPayload {
  userId: string;
  householdId: string;
  displayName: string;
  salaryCents: number;
  salaryPayday: number;
  splitSalaryInTwo: boolean;
  salaryAdvanceDay?: number;
  salaryAdvancePercent?: number;
  extraIncomes?: Array<{
    description: string;
    amountCents: number;
    dueDay: number;
  }>;
  benefits: BenefitWalletItem[];
  favoriteCardId: string | null;
  monthlyGoalCents: number;
  shareCapacityForGoals: boolean;
  initialFixedBills: Array<{
    description: string;
    amount_cents: number;
    due_day: number;
    is_variable_amount: boolean;
    scope: ScopeType;
    category_id: string | null;
    payment_method: string;
    card_id: string | null;
    split_type: SplitType;
    default_splits: DefaultSplitRule[];
  }>;
  incomeCategoryId: string | null;
}

/**
 * Salva todo o planejamento inicial (Onboarding) sem duplicar receitas de salário/vales quando reaberto!
 */
export async function saveOnboardingSetupRepo(
  payload: OnboardingSubmissionPayload,
  client: SupabaseClient = createSupabaseBrowserClient()
): Promise<void> {
  const cleanName = payload.displayName.trim() || 'Meu Perfil';
  const baseMethods = ['Pix', 'Crédito', 'Débito', 'Dinheiro'];
  const benefitMethodNames = payload.benefits
    .map((b) => b.name.trim())
    .filter(Boolean);
  const mergedPaymentMethods = Array.from(
    new Set([...baseMethods, ...benefitMethodNames])
  );

  // 1. Atualiza `profiles`
  await updateProfileRepo(
    payload.userId,
    {
      display_name: cleanName,
      avatar_initial: cleanName.slice(0, 1).toUpperCase(),
      onboarding_completed: true,
      salary_cents: Math.max(0, Math.round(payload.salaryCents)),
      salary_payday: Math.max(1, Math.min(31, Math.round(payload.salaryPayday || 5))),
      benefits: payload.benefits,
      favorite_card_id: payload.favoriteCardId,
      monthly_goal_cents: Math.max(0, Math.round(payload.monthlyGoalCents)),
      share_capacity_for_goals: payload.shareCapacityForGoals,
      payment_methods: mergedPaymentMethods,
    },
    client
  );

  // Sincroniza nome na tabela `people`
  await client
    .from('people')
    .update({ name: cleanName })
    .eq('household_id', payload.householdId)
    .eq('linked_user_id', payload.userId);

  // 2. Remove itens automáticos anteriores gerados pelo próprio Onboarding deste usuário para recriar limpo sem duplicar
  const { data: myExistingRec } = await client
    .from('recurring_items')
    .select('id, metadata')
    .eq('household_id', payload.householdId)
    .eq('owner_id', payload.userId);

  const autoIdsToRemove = (myExistingRec ?? [])
    .filter((r) => {
      const meta = (r.metadata ?? {}) as Record<string, unknown>;
      return Boolean(meta.onboarding_managed || meta.is_benefit);
    })
    .map((r) => r.id as string);

  if (autoIdsToRemove.length > 0) {
    await client.from('recurring_items').delete().in('id', autoIdsToRemove);
  }

  const rowsToInsert: Array<{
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
    is_active: boolean;
    metadata: Record<string, unknown>;
  }> = [];

  // 3. Receita fixa do Salário (1 parcela ou 2 parcelas: adiantamento + pagamento)
  const totalSalary = Math.max(0, Math.round(payload.salaryCents));
  if (totalSalary > 0) {
    if (payload.splitSalaryInTwo) {
      const advPct = Math.max(
        10,
        Math.min(90, Math.round(payload.salaryAdvancePercent ?? 40))
      );
      const advCents = Math.round((totalSalary * advPct) / 100);
      const restCents = Math.max(1, totalSalary - advCents);

      if (advCents > 0) {
        rowsToInsert.push({
          household_id: payload.householdId,
          owner_id: payload.userId,
          scope: 'PERSONAL',
          type: 'RECEITA',
          description: `Adiantamento Salarial (${cleanName})`,
          amount_cents: advCents,
          is_variable_amount: false,
          due_day: Math.max(1, Math.min(31, payload.salaryAdvanceDay ?? 15)),
          category_id: payload.incomeCategoryId,
          card_id: null,
          payment_method: 'Pix',
          split_type: 'SINGLE_PERSON',
          default_splits: [],
          is_active: true,
          metadata: { onboarding_managed: true, salary_part: 1 },
        });
      }

      rowsToInsert.push({
        household_id: payload.householdId,
        owner_id: payload.userId,
        scope: 'PERSONAL',
        type: 'RECEITA',
        description: `Salário Mensal (${cleanName})`,
        amount_cents: restCents,
        is_variable_amount: false,
        due_day: Math.max(1, Math.min(31, payload.salaryPayday || 30)),
        category_id: payload.incomeCategoryId,
        card_id: null,
        payment_method: 'Pix',
        split_type: 'SINGLE_PERSON',
        default_splits: [],
        is_active: true,
        metadata: { onboarding_managed: true, salary_part: 2 },
      });
    } else {
      rowsToInsert.push({
        household_id: payload.householdId,
        owner_id: payload.userId,
        scope: 'PERSONAL',
        type: 'RECEITA',
        description: `Salário (${cleanName})`,
        amount_cents: totalSalary,
        is_variable_amount: false,
        due_day: Math.max(1, Math.min(31, payload.salaryPayday || 5)),
        category_id: payload.incomeCategoryId,
        card_id: null,
        payment_method: 'Pix',
        split_type: 'SINGLE_PERSON',
        default_splits: [],
        is_active: true,
        metadata: { onboarding_managed: true, salary_part: 1 },
      });
    }
  }

  // Rendas extras opcionais
  for (const extra of payload.extraIncomes ?? []) {
    if (extra.description.trim() && extra.amountCents > 0) {
      rowsToInsert.push({
        household_id: payload.householdId,
        owner_id: payload.userId,
        scope: 'PERSONAL',
        type: 'RECEITA',
        description: extra.description.trim(),
        amount_cents: Math.round(extra.amountCents),
        is_variable_amount: false,
        due_day: Math.max(1, Math.min(31, extra.dueDay || 10)),
        category_id: payload.incomeCategoryId,
        card_id: null,
        payment_method: 'Pix',
        split_type: 'SINGLE_PERSON',
        default_splits: [],
        is_active: true,
        metadata: { onboarding_managed: true },
      });
    }
  }

  // 4. Vales / Benefícios (ex: Cartão Flash, VA, VR)
  for (const ben of payload.benefits) {
    if (ben.name.trim() && ben.monthly_amount_cents > 0) {
      rowsToInsert.push({
        household_id: payload.householdId,
        owner_id: payload.userId,
        scope: 'PERSONAL',
        type: 'RECEITA',
        description: `Recarga ${ben.name.trim()}`,
        amount_cents: Math.round(ben.monthly_amount_cents),
        is_variable_amount: false,
        due_day: Math.max(1, Math.min(31, ben.recharge_day || 1)),
        category_id: payload.incomeCategoryId,
        card_id: null,
        payment_method: ben.name.trim(),
        split_type: 'SINGLE_PERSON',
        default_splits: [],
        is_active: true,
        metadata: {
          onboarding_managed: true,
          is_benefit: true,
          benefit_id: ben.id,
          separate_from_cash: ben.separate_from_cash !== false,
        },
      });
    }
  }

  // 5. Contas fixas adicionadas no Passo 3 (novas)
  for (const bill of payload.initialFixedBills) {
    if (bill.description.trim() && bill.amount_cents > 0) {
      rowsToInsert.push({
        household_id: payload.householdId,
        owner_id: payload.userId,
        scope: bill.scope,
        type: 'DESPESA',
        description: bill.description.trim(),
        amount_cents: Math.round(bill.amount_cents),
        is_variable_amount: bill.is_variable_amount,
        due_day: Math.max(1, Math.min(31, bill.due_day || 10)),
        category_id: bill.category_id,
        card_id: bill.card_id,
        payment_method: bill.payment_method || 'Pix',
        split_type: bill.split_type,
        default_splits: bill.default_splits,
        is_active: true,
        metadata: { created_via: 'onboarding' },
      });
    }
  }

  if (rowsToInsert.length > 0) {
    const { error } = await client.from('recurring_items').insert(rowsToInsert);
    if (error) throw new Error(error.message);
  }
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
      { event: '*', schema: 'public', table: 'categories' },
      () => onChange()
    )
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
