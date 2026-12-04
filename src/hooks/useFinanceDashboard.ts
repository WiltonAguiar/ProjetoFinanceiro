'use client';

// ============================================================================
// HOOK CENTRAL DO DASHBOARD: ESTADO, CÁLCULOS DE DOMÍNIO, CRUD E REALTIME
// Nenhum componente React chama Supabase diretamente; tudo passa pelos repos.
// ============================================================================

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { APP_CONFIG } from '@/config/app.config';
import { createSupabaseBrowserClient, isSupabaseConfigured } from '@/lib/supabase/client';
import {
  addMonthsToYearMonth,
  buildSelectableMonths,
  getCurrentYearMonth,
} from '@/lib/domain/billing';
import { buildRecurringChecklist } from '@/lib/domain/recurring';
import {
  calculateBenefitBalances,
  computeCardAndPersonInvoices,
  computeCategoryBreakdown,
  computeFuture6MonthsInvoices,
  computeLast6MonthsEvolution,
  computePersonalSummary,
  computeSettlementSummary,
  computeSharedSummary,
} from '@/lib/domain/summary';
import { computeGoalSummary } from '@/lib/domain/goals';
import { computeSmartAdvisorMetrics } from '@/lib/domain/advisor';
import {
  getInsightsCacheRepo,
  getProfileAndHouseholdRepo,
  getSessionUser,
  joinHouseholdByCodeRepo,
  saveOnboardingSetupRepo,
  signOutRepo,
  subscribeToHouseholdRealtimeRepo,
  updateHouseholdRepo,
  updateProfileRepo,
  type OnboardingSubmissionPayload,
} from '@/lib/repositories/profile.repo';
import {
  createPersonRepo,
  deletePersonRepo,
  listPeopleRepo,
} from '@/lib/repositories/people.repo';
import {
  createCardRepo,
  deleteCardRepo,
  listCardsRepo,
} from '@/lib/repositories/cards.repo';
import {
  countCategoryTransactionsRepo,
  createCategoryRepo,
  deleteCategoryRepo,
  listCategoriesRepo,
  updateCategoryRepo,
} from '@/lib/repositories/categories.repo';
import {
  createTransactionWithInstallmentsRepo,
  deleteTransactionRepo,
  importTransactionsDeduplicatedRepo,
  listTransactionsRangeRepo,
  setSplitsSettledRepo,
  updateTransactionCategoryRepo,
} from '@/lib/repositories/transactions.repo';
import {
  confirmRecurringItemRepo,
  createRecurringItemRepo,
  deleteRecurringItemRepo,
  listRecurringItemsRepo,
  syncRecurringCardInstallmentsRepo,
  updateRecurringItemRepo,
} from '@/lib/repositories/recurring.repo';
import {
  addGoalContributionRepo,
  createGoalRepo,
  deleteGoalRepo,
  getHouseholdGoalCapacityRepo,
  listGoalsAndContributionsRepo,
  updateGoalRepo,
} from '@/lib/repositories/goals.repo';
import type {
  BenefitWalletItem,
  Category,
  ContributionType,
  CreateTransactionInput,
  CreditCard,
  DashboardViewTab,
  DefaultSplitRule,
  GoalContribution,
  Household,
  InsightsCachePayload,
  MemberGoalCapacity,
  Person,
  RecurringItem,
  RecurringType,
  SavingsGoal,
  ScopeType,
  SplitType,
  Transaction,
  UserProfile,
} from '@/types/finance';

export type ActiveModalType =
  | null
  | 'TRANSACTION'
  | 'RECURRING'
  | 'CARD'
  | 'PERSON'
  | 'CATEGORY_MANAGER'
  | 'GOAL'
  | 'GOAL_CONTRIBUTION'
  | 'IMPORT'
  | 'SETTINGS'
  | 'ONBOARDING';

export interface QuickCategoryPromptState {
  defaultScope: ScopeType;
  editingCategory?: Category | null;
  onCreated?: (cat: Category) => void;
}

export interface QuickPersonPromptState {
  onCreated?: (person: Person) => void;
}

export function useFinanceDashboard() {
  const router = useRouter();
  const supabaseReady = isSupabaseConfigured();

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [activeView, setActiveView] = useState<DashboardViewTab>('PERSONAL');
  const [selectedMonth, setSelectedMonth] = useState<string>(() =>
    getCurrentYearMonth()
  );
  const [categoryFilterId, setCategoryFilterId] = useState<string>('ALL');
  const [onboardingDismissed, setOnboardingDismissed] = useState(false);

  // Dados carregados dos repositórios
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [household, setHousehold] = useState<Household | null>(null);
  const [people, setPeople] = useState<Person[]>([]);
  const [cards, setCards] = useState<CreditCard[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [recurringItems, setRecurringItems] = useState<RecurringItem[]>([]);
  const [allTransactions, setAllTransactions] = useState<Transaction[]>([]);
  const [goals, setGoals] = useState<SavingsGoal[]>([]);
  const [goalContributions, setGoalContributions] = useState<GoalContribution[]>([]);
  const [goalCapacities, setGoalCapacities] = useState<MemberGoalCapacity[]>([]);
  const [aiAdvisorCache, setAiAdvisorCache] = useState<InsightsCachePayload | null>(
    null
  );
  const [advisorLoading, setAdvisorLoading] = useState(false);

  // Estado de Modais, Edição e Criação Rápida Inline (sem fechar o modal pai!)
  const [activeModal, setActiveModal] = useState<ActiveModalType>(null);
  const [editingGoal, setEditingGoal] = useState<SavingsGoal | null>(null);
  const [editingRecurring, setEditingRecurring] = useState<RecurringItem | null>(
    null
  );
  const [contributionGoal, setContributionGoal] = useState<{
    goal: SavingsGoal;
    defaultType: ContributionType;
  } | null>(null);
  const [quickCategoryPrompt, setQuickCategoryPrompt] =
    useState<QuickCategoryPromptState | null>(null);
  const [quickPersonPrompt, setQuickPersonPrompt] =
    useState<QuickPersonPromptState | null>(null);

  const [toast, setToast] = useState<{ message: string; isWarn?: boolean } | null>(
    null
  );
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((message: string, isWarn = false) => {
    setToast({ message, isWarn });
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 3800);
  }, []);

  const selectableMonths = useMemo(
    () => buildSelectableMonths(getCurrentYearMonth(), 6, 6),
    []
  );

  const viewScope: ScopeType = activeView === 'PERSONAL' ? 'PERSONAL' : 'SHARED';

  const loadWorkspaceData = useCallback(
    async (silent = false) => {
      if (!supabaseReady) {
        setLoading(false);
        return;
      }

      if (!silent) {
        setLoading(true);
        setLoadError(null);
      }
      try {
        if (typeof window !== 'undefined') {
          const urlParams = new URLSearchParams(window.location.search);
          const authCode = urlParams.get('code');
          if (authCode) {
            await createSupabaseBrowserClient().auth.exchangeCodeForSession(authCode);
            window.history.replaceState({}, '', window.location.pathname);
          }
        }

        const user = await getSessionUser();
        if (!user) {
          router.replace('/login');
          return;
        }

        const fallbackName =
          (user.user_metadata?.display_name as string | undefined) ||
          user.email?.split('@')[0] ||
          'Wilton';

        const { profile: prof, household: hh } = await getProfileAndHouseholdRepo(
          user.id,
          fallbackName
        );
        setProfile(prof);
        setHousehold(hh);

        const fromMonth = addMonthsToYearMonth(selectedMonth, -6);
        const toMonth = addMonthsToYearMonth(selectedMonth, 8);

        const [
          peopleList,
          cardList,
          catList,
          recList,
          txList,
          goalsData,
          capacities,
        ] = await Promise.all([
          listPeopleRepo(hh.id),
          listCardsRepo(hh.id),
          listCategoriesRepo(hh.id),
          listRecurringItemsRepo(hh.id),
          listTransactionsRangeRepo({
            householdId: hh.id,
            fromMonth,
            toMonth,
          }),
          listGoalsAndContributionsRepo(hh.id),
          getHouseholdGoalCapacityRepo(),
        ]);

        setPeople(peopleList);
        setCards(cardList);
        setCategories(catList);
        setRecurringItems(recList);
        setAllTransactions(txList);
        setGoals(goalsData.goals);
        setGoalContributions(goalsData.contributions);
        setGoalCapacities(capacities);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Erro ao carregar dados';
        setLoadError(msg);
        showToast(`⚠️ ${msg}`, true);
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [supabaseReady, router, selectedMonth, showToast]
  );

  useEffect(() => {
    void loadWorkspaceData(false);
  }, [loadWorkspaceData]);

  // Abre automaticamente o Wizard de Onboarding no 1º acesso se ainda não concluído
  useEffect(() => {
    if (
      !loading &&
      profile &&
      APP_CONFIG.features.enableOnboardingWizard &&
      !profile.onboarding_completed &&
      !onboardingDismissed &&
      activeModal === null
    ) {
      setActiveModal('ONBOARDING');
    }
  }, [loading, profile, onboardingDismissed, activeModal]);

  useEffect(() => {
    if (!supabaseReady || !profile) return;
    let active = true;
    getInsightsCacheRepo({
      userId: profile.user_id,
      scope: viewScope,
      month: selectedMonth,
    }).then((cached) => {
      if (active) {
        setAiAdvisorCache(cached?.content_json ?? null);
      }
    });
    return () => {
      active = false;
    };
  }, [supabaseReady, profile, viewScope, selectedMonth]);

  useEffect(() => {
    if (!supabaseReady || !household?.id) return;
    const unsubscribe = subscribeToHouseholdRealtimeRepo(household.id, () => {
      void loadWorkspaceData(true);
    });
    return unsubscribe;
  }, [supabaseReady, household?.id, loadWorkspaceData]);

  useEffect(() => {
    setCategoryFilterId('ALL');
  }, [activeView]);

  // ==========================================================================
  // DADOS DERIVADOS PUROS DE DOMÍNIO
  // ==========================================================================

  const myPerson = useMemo(
    () =>
      profile
        ? people.find((p) => p.linked_user_id === profile.user_id) ?? null
        : null,
    [people, profile]
  );

  const favoriteCard = useMemo(
    () =>
      cards.find((c) => c.id === profile?.favorite_card_id) ?? cards[0] ?? null,
    [cards, profile]
  );

  const userBenefits: BenefitWalletItem[] = useMemo(
    () => profile?.benefits ?? [],
    [profile]
  );

  const monthTransactions = useMemo(
    () => allTransactions.filter((t) => t.billing_month === selectedMonth),
    [allTransactions, selectedMonth]
  );

  const benefitBalances = useMemo(() => {
    if (!profile) return [];
    return calculateBenefitBalances({
      benefits: userBenefits,
      transactions: allTransactions,
      recurringItems,
      currentUserId: profile.user_id,
      currentMonth: selectedMonth,
    });
  }, [profile, userBenefits, allTransactions, recurringItems, selectedMonth]);

  const recurringChecklist = useMemo(() => {
    if (!profile) return [];
    return buildRecurringChecklist({
      recurringItems,
      monthTransactions,
      selectedMonth,
      scopeFilter: viewScope,
      myUserId: profile.user_id,
      myPersonId: myPerson?.id ?? null,
      couplePeople: people,
    });
  }, [
    profile,
    recurringItems,
    monthTransactions,
    selectedMonth,
    viewScope,
    myPerson,
    people,
  ]);

  const personalSummary = useMemo(() => {
    if (!profile) return null;
    return computePersonalSummary({
      monthTransactions,
      recurringChecklist,
      goalContributions,
      selectedMonth,
      myUserId: profile.user_id,
      myPersonId: myPerson?.id ?? null,
      couplePeople: people,
      userBenefits,
    });
  }, [
    profile,
    monthTransactions,
    recurringChecklist,
    goalContributions,
    selectedMonth,
    myPerson,
    people,
    userBenefits,
  ]);

  const sharedChecklist = useMemo(() => {
    if (!profile) return [];
    return buildRecurringChecklist({
      recurringItems,
      monthTransactions,
      selectedMonth,
      scopeFilter: 'SHARED',
      myUserId: profile.user_id,
      myPersonId: myPerson?.id ?? null,
      couplePeople: people,
    });
  }, [profile, recurringItems, monthTransactions, selectedMonth, myPerson, people]);

  const sharedSummary = useMemo(
    () =>
      computeSharedSummary({
        monthTransactions,
        recurringChecklist: sharedChecklist,
        goalContributions,
        selectedMonth,
        people,
      }),
    [monthTransactions, sharedChecklist, goalContributions, selectedMonth, people]
  );

  const settlementSummary = useMemo(
    () => computeSettlementSummary({ monthTransactions, people }),
    [monthTransactions, people]
  );

  const categoryBreakdown = useMemo(() => {
    if (!profile) return [];
    return computeCategoryBreakdown({
      monthTransactions,
      categories,
      viewScope,
      myUserId: profile.user_id,
      myPersonId: myPerson?.id ?? null,
      couplePeople: people,
    });
  }, [profile, monthTransactions, categories, viewScope, myPerson, people]);

  const evolution6Months = useMemo(() => {
    if (!profile) return [];
    return computeLast6MonthsEvolution({
      allTransactions,
      selectedMonth,
      viewScope,
      myUserId: profile.user_id,
      myPersonId: myPerson?.id ?? null,
      couplePeople: people,
    });
  }, [profile, allTransactions, selectedMonth, viewScope, myPerson, people]);

  const futureInvoices6Months = useMemo(() => {
    if (!profile) return [];
    return computeFuture6MonthsInvoices({
      allTransactions,
      selectedMonth,
      viewScope,
      myUserId: profile.user_id,
      myPersonId: myPerson?.id ?? null,
      people,
    });
  }, [profile, allTransactions, selectedMonth, viewScope, myPerson, people]);

  const invoices = useMemo(() => {
    if (!profile) return { byCard: [], byPerson: [] };
    return computeCardAndPersonInvoices({
      monthTransactions,
      cards,
      people,
      selectedMonth,
      myUserId: profile.user_id,
    });
  }, [profile, monthTransactions, cards, people, selectedMonth]);

  const goalSummaries = useMemo(() => {
    if (!profile) return [];
    return goals.map((goal) =>
      computeGoalSummary({
        goal,
        contributions: goalContributions,
        people,
        currentUserId: profile.user_id,
        currentUserName: profile.display_name,
      })
    );
  }, [goals, goalContributions, people, profile]);

  const pinnedGoalSummary = useMemo(
    () =>
      goalSummaries.find((g) => g.goal.is_pinned) ?? goalSummaries[0] ?? null,
    [goalSummaries]
  );

  const advisorMetrics = useMemo(() => {
    if (!profile || !personalSummary) return null;
    const projectedFree =
      viewScope === 'PERSONAL'
        ? personalSummary.projectedFreeBalanceCents
        : sharedSummary.netSharedBalanceCents -
          sharedSummary.pendingSharedFixedExpenseCents;
    const targetGoal =
      viewScope === 'PERSONAL'
        ? profile.monthly_goal_cents
        : household?.shared_monthly_goal_cents ?? 150000;

    return computeSmartAdvisorMetrics({
      projectedFreeBalanceCents: projectedFree,
      monthlyGoalCents: targetGoal,
      categoryBreakdown,
      allTransactions,
      selectedMonth,
      viewScope,
      myUserId: profile.user_id,
      myPersonId: myPerson?.id ?? null,
      couplePeople: people,
      benefitBalances,
    });
  }, [
    profile,
    personalSummary,
    sharedSummary,
    household,
    viewScope,
    categoryBreakdown,
    allTransactions,
    selectedMonth,
    myPerson,
    people,
    benefitBalances,
  ]);

  // ==========================================================================
  // AÇÕES CRUD CONECTADAS AOS REPOSITÓRIOS
  // ==========================================================================

  const openQuickCategoryCreator = useCallback(
    (
      defaultScope: ScopeType,
      onCreated?: (cat: Category) => void,
      editingCategory?: Category | null
    ) => {
      setQuickCategoryPrompt({ defaultScope, onCreated, editingCategory });
    },
    []
  );

  const openQuickPersonCreator = useCallback(
    (onCreated?: (person: Person) => void) => {
      setQuickPersonPrompt({ onCreated });
    },
    []
  );

  const handleCreateTransaction = async (
    input: Omit<CreateTransactionInput, 'household_id' | 'owner_id' | 'paid_by_user_id'> & {
      paid_by_user_id?: string | null;
    },
    customToastMsg?: string
  ) => {
    if (!profile || !household) return;
    const card = input.card_id
      ? cards.find((c) => c.id === input.card_id) ?? null
      : null;

    await createTransactionWithInstallmentsRepo(
      {
        ...input,
        household_id: household.id,
        owner_id: profile.user_id,
        paid_by_user_id: input.paid_by_user_id ?? profile.user_id,
      },
      card
    );
    await loadWorkspaceData(true);
    showToast(customToastMsg ?? `✅ "${input.description}" registrado com sucesso!`);
  };

  const handleQuickCategoryChange = async (txId: string, nextCategoryId: string) => {
    await updateTransactionCategoryRepo(txId, nextCategoryId);
    await loadWorkspaceData(true);
    const cat = categories.find((c) => c.id === nextCategoryId);
    showToast(`🏷️ Categoria alterada para ${cat?.name ?? 'nova categoria'}!`);
  };

  const handleDeleteTransaction = async (
    tx: Transaction,
    deleteAllInstallments = false
  ) => {
    await deleteTransactionRepo({
      txId: tx.id,
      installmentGroupId: tx.installment_group_id,
      deleteAllInstallments,
    });
    await loadWorkspaceData(true);
    showToast('🗑️ Lançamento removido.');
  };

  const handleSaveRecurring = async (input: {
    id?: string;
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
    first_active_month?: string | null;
    sync_card_installments?: boolean;
    first_installment_remainder_cents?: number;
  }) => {
    if (!profile || !household) return;
    const isInstallment = Boolean(
      input.installment_total && input.installment_total > 1
    );

    if (input.id) {
      const existing = recurringItems.find((r) => r.id === input.id);
      const nextMeta: Record<string, unknown> = {
        ...(existing?.metadata ?? {}),
      };
      if (isInstallment && input.first_active_month) {
        nextMeta.first_active_month = input.first_active_month;
      } else if (!isInstallment) {
        delete nextMeta.first_active_month;
      }

      const updated = await updateRecurringItemRepo(input.id, {
        scope: input.scope,
        type: input.type,
        description: input.description,
        amount_cents: input.amount_cents,
        is_variable_amount: input.is_variable_amount,
        due_day: input.due_day,
        category_id: input.category_id,
        card_id: input.card_id,
        payment_method: input.payment_method,
        split_type: input.split_type,
        default_splits: input.default_splits,
        installment_total: isInstallment ? input.installment_total ?? null : null,
        start_month: isInstallment ? input.start_month ?? selectedMonth : null,
        metadata: nextMeta,
      });

      await syncRecurringCardInstallmentsRepo({
        item: updated,
        fromMonth: input.first_active_month ?? selectedMonth,
        paidByUserId: profile.user_id,
        couplePeople: people,
        firstInstallmentRemainderCents: input.first_installment_remainder_cents,
        enableCardSync: Boolean(isInstallment && input.sync_card_installments),
      });

      showToast(
        isInstallment
          ? `🔢 "${input.description}" (${input.installment_total}x) atualizada!`
          : `📌 Conta fixa "${input.description}" atualizada!`
      );
    } else {
      const created = await createRecurringItemRepo({
        scope: input.scope,
        type: input.type,
        description: input.description,
        amount_cents: input.amount_cents,
        is_variable_amount: input.is_variable_amount,
        due_day: input.due_day,
        category_id: input.category_id,
        card_id: input.card_id,
        payment_method: input.payment_method,
        split_type: input.split_type,
        default_splits: input.default_splits,
        installment_total: isInstallment ? input.installment_total ?? null : null,
        start_month: isInstallment ? input.start_month ?? selectedMonth : null,
        metadata:
          isInstallment && input.first_active_month
            ? { first_active_month: input.first_active_month }
            : {},
        household_id: household.id,
        owner_id: profile.user_id,
      });

      if (isInstallment && input.sync_card_installments && created.card_id) {
        await syncRecurringCardInstallmentsRepo({
          item: created,
          fromMonth: input.first_active_month ?? selectedMonth,
          paidByUserId: profile.user_id,
          couplePeople: people,
          firstInstallmentRemainderCents: input.first_installment_remainder_cents,
          enableCardSync: true,
        });
      }

      showToast(
        isInstallment
          ? `🔢 "${input.description}" (${input.installment_total}x) adicionada aos fixos!`
          : `📌 Conta fixa "${input.description}" salva!`
      );
    }
    await loadWorkspaceData(true);
  };

  const handleConfirmRecurring = async (
    item: RecurringItem,
    overrideAmountCents?: number
  ) => {
    if (!profile) return;
    await confirmRecurringItemRepo({
      item,
      selectedMonth,
      paidByUserId: profile.user_id,
      overrideAmountCents,
      couplePeople: people,
      cards,
    });
    await loadWorkspaceData(true);
    showToast(`✅ "${item.description}" confirmado neste mês!`);
  };

  const handleDeleteRecurring = async (id: string) => {
    await deleteRecurringItemRepo(id);
    await loadWorkspaceData(true);
    showToast('🗑️ Conta fixa removida.');
  };

  const handleCreateCard = async (input: {
    scope: ScopeType;
    name: string;
    color: string;
    closing_day: number;
    due_day: number;
    limit_cents: number;
  }): Promise<CreditCard | null> => {
    if (!profile || !household) return null;
    const created = await createCardRepo({
      ...input,
      household_id: household.id,
      owner_user_id: profile.user_id,
    });
    await loadWorkspaceData(true);
    showToast(`💳 Cartão "${input.name}" adicionado!`);
    return created;
  };

  const handleDeleteCard = async (cardId: string) => {
    await deleteCardRepo(cardId);
    await loadWorkspaceData(true);
    showToast('🗑️ Cartão removido.');
  };

  const handleCreatePerson = async (input: {
    name: string;
    emoji: string;
    color: string;
  }): Promise<Person | null> => {
    if (!household) return null;
    const created = await createPersonRepo({
      household_id: household.id,
      name: input.name,
      emoji: input.emoji,
      color: input.color,
      is_external: true,
    });
    await loadWorkspaceData(true);
    showToast(`👤 "${input.name}" cadastrado(a) para faturas e divisões!`);
    return created;
  };

  const handleDeletePerson = async (personId: string) => {
    await deletePersonRepo(personId);
    await loadWorkspaceData(true);
    showToast('🗑️ Pessoa removida.');
  };

  const handleSaveCategory = async (input: {
    id?: string;
    scope: ScopeType;
    name: string;
    emoji: string;
    monthly_limit_cents: number;
    color: string;
    keywords: string[];
  }): Promise<Category | null> => {
    if (!profile || !household) return null;
    let saved: Category;
    if (input.id) {
      saved = await updateCategoryRepo(input.id, profile.user_id, {
        scope: input.scope,
        name: input.name,
        emoji: input.emoji,
        monthly_limit_cents: input.monthly_limit_cents,
        color: input.color,
        keywords: input.keywords,
      });
      showToast(`🏷️ Categoria "${input.name}" atualizada!`);
    } else {
      saved = await createCategoryRepo({
        ...input,
        household_id: household.id,
        owner_id: input.scope === 'PERSONAL' ? profile.user_id : null,
      });
      showToast(`🏷️ Categoria "${input.name}" criada!`);
    }
    await loadWorkspaceData(true);
    return saved;
  };

  const handleDeleteCategory = async (category: Category) => {
    const count = await countCategoryTransactionsRepo(category.id);
    const confirmMsg =
      count > 0
        ? `A categoria "${category.emoji} ${category.name}" possui ${count} lançamento(s) vinculado(s).\n\nDeseja excluí-la mesmo assim? (As transações NÃO serão apagadas; apenas ficarão "Sem categoria").`
        : `Deseja realmente excluir a categoria "${category.emoji} ${category.name}"?`;

    if (typeof window !== 'undefined' && !window.confirm(confirmMsg)) {
      return;
    }

    await deleteCategoryRepo(category.id);
    await loadWorkspaceData(true);
    showToast(`🗑️ Categoria "${category.name}" excluída.`);
  };

  const handleSaveGoal = async (input: {
    id?: string;
    scope: ScopeType;
    name: string;
    emoji: string;
    color: string;
    target_cents: number;
    target_date: string | null;
    is_pinned: boolean;
  }) => {
    if (!profile || !household) return;
    if (input.id) {
      await updateGoalRepo(input.id, household.id, {
        scope: input.scope,
        name: input.name,
        emoji: input.emoji,
        color: input.color,
        target_cents: input.target_cents,
        target_date: input.target_date,
        is_pinned: input.is_pinned,
      });
      showToast(`🐷 Meta "${input.name}" atualizada!`);
    } else {
      await createGoalRepo({
        household_id: household.id,
        owner_id: input.scope === 'PERSONAL' ? profile.user_id : null,
        scope: input.scope,
        name: input.name,
        emoji: input.emoji,
        color: input.color,
        target_cents: input.target_cents,
        target_date: input.target_date,
        is_pinned: input.is_pinned,
      });
      showToast(`🐷 Cofrinho "${input.name}" criado!`);
    }
    await loadWorkspaceData(true);
  };

  const handleDeleteGoal = async (goalId: string) => {
    await deleteGoalRepo(goalId);
    await loadWorkspaceData(true);
    showToast('🗑️ Cofrinho removido.');
  };

  const handleAddGoalContribution = async (input: {
    goal_id: string;
    type: ContributionType;
    amount_cents: number;
    date: string;
    note?: string;
  }) => {
    if (!profile || !household) return;
    await addGoalContributionRepo({
      ...input,
      household_id: household.id,
      user_id: profile.user_id,
    });
    await loadWorkspaceData(true);
    showToast(
      input.type === 'DEPOSIT'
        ? '🐷 Aporte guardado no cofrinho!'
        : '💸 Resgate registrado no cofrinho!'
    );
  };

  const handleSettleSplits = async (splitIds: string[], settled: boolean) => {
    await setSplitsSettledRepo(splitIds, settled);
    await loadWorkspaceData(true);
    showToast(settled ? '✅ Marcado como pago!' : '↩️ Reaberto como pendente.');
  };

  const handleImportStatement = async (items: CreateTransactionInput[]) => {
    const { imported, skipped } = await importTransactionsDeduplicatedRepo(items);
    await loadWorkspaceData(true);
    showToast(
      `✅ ${imported} lançamento(s) importado(s)! (${skipped} duplicado(s) bloqueado(s))`
    );
  };

  const handleSaveSettings = async (input: {
    displayName: string;
    favoriteCardId: string | null;
    personalMonthlyGoalCents: number;
    defaultSplitPercent: number;
    shareCapacityForGoals: boolean;
    benefits: BenefitWalletItem[];
    householdName: string;
    defaultSplitMode: 'EQUAL' | 'PERCENTAGE';
    sharedMonthlyGoalCents: number;
  }) => {
    if (!profile || !household) return;
    const baseMethods = ['Pix', 'Crédito', 'Débito', 'Dinheiro'];
    const benefitMethodNames = input.benefits
      .map((b) => b.name.trim())
      .filter(Boolean);
    const mergedMethods = Array.from(new Set([...baseMethods, ...benefitMethodNames]));

    await Promise.all([
      updateProfileRepo(profile.user_id, {
        display_name: input.displayName,
        avatar_initial: input.displayName.trim().slice(0, 1).toUpperCase() || 'U',
        favorite_card_id: input.favoriteCardId,
        monthly_goal_cents: input.personalMonthlyGoalCents,
        default_split_percent: input.defaultSplitPercent,
        share_capacity_for_goals: input.shareCapacityForGoals,
        benefits: input.benefits,
        payment_methods: mergedMethods,
      }),
      updateHouseholdRepo(household.id, {
        name: input.householdName,
        default_split_mode: input.defaultSplitMode,
        shared_monthly_goal_cents: input.sharedMonthlyGoalCents,
      }),
    ]);
    await loadWorkspaceData(true);
    showToast('⚙️ Configurações salvas com sucesso!');
  };

  const handleSaveOnboarding = async (
    payload: Omit<OnboardingSubmissionPayload, 'userId' | 'householdId'>
  ) => {
    if (!profile || !household) return;
    await saveOnboardingSetupRepo({
      ...payload,
      userId: profile.user_id,
      householdId: household.id,
    });
    setOnboardingDismissed(false);
    await loadWorkspaceData(false);
    showToast('🚀 Planejamento inicial salvo com sucesso!');
  };

  const handleSkipOnboarding = () => {
    setOnboardingDismissed(true);
    setActiveModal(null);
  };

  const handleJoinHouseholdByCode = async (inviteCode: string) => {
    await joinHouseholdByCodeRepo(inviteCode);
    await loadWorkspaceData(false);
    showToast('💑 Conta vinculada ao lar do casal com sucesso!');
  };

  const handleRequestAIAdvisor = async () => {
    if (!profile) return;
    setAdvisorLoading(true);
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), 26000);
    try {
      const res = await fetch('/api/ai/advisor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          scope: viewScope,
          selectedMonth,
        }),
        signal: ac.signal,
      });
      const rawText = await res.text();
      let json: { payload?: InsightsCachePayload; error?: string } | null = null;
      try {
        json = JSON.parse(rawText);
      } catch {
        throw new Error('A IA demorou para responder. Tente novamente em instantes.');
      }
      if (!res.ok || !json?.payload) {
        throw new Error(json?.error || 'Erro ao consultar IA');
      }
      setAiAdvisorCache(json.payload);
      showToast('✨ Dicas personalizadas atualizadas pela IA!');
    } catch (err) {
      const isAbort = err instanceof Error && err.name === 'AbortError';
      const msg = isAbort
        ? 'A consulta de dicas excedeu o tempo limite. Tente novamente!'
        : err instanceof Error
        ? err.message
        : 'Falha na consulta de IA';
      showToast(`⚠️ ${msg}`, true);
    } finally {
      clearTimeout(timer);
      setAdvisorLoading(false);
    }
  };

  const handleSignOut = async () => {
    await signOutRepo();
    router.replace('/login');
  };

  return {
    supabaseReady,
    loading,
    loadError,
    activeView,
    setActiveView,
    viewScope,
    selectedMonth,
    setSelectedMonth,
    selectableMonths,
    categoryFilterId,
    setCategoryFilterId,
    onboardingDismissed,
    profile,
    household,
    myPerson,
    favoriteCard,
    userBenefits,
    benefitBalances,
    people,
    cards,
    categories,
    recurringItems,
    recurringChecklist,
    monthTransactions,
    allTransactions,
    goals,
    goalContributions,
    goalCapacities,
    goalSummaries,
    pinnedGoalSummary,
    personalSummary,
    sharedSummary,
    settlementSummary,
    categoryBreakdown,
    evolution6Months,
    futureInvoices6Months,
    invoices,
    advisorMetrics,
    aiAdvisorCache,
    advisorLoading,
    activeModal,
    setActiveModal,
    editingGoal,
    setEditingGoal,
    editingRecurring,
    setEditingRecurring,
    contributionGoal,
    setContributionGoal,
    quickCategoryPrompt,
    setQuickCategoryPrompt,
    openQuickCategoryCreator,
    quickPersonPrompt,
    setQuickPersonPrompt,
    openQuickPersonCreator,
    toast,
    showToast,
    reloadWorkspace: () => loadWorkspaceData(true),
    handleCreateTransaction,
    handleQuickCategoryChange,
    handleDeleteTransaction,
    handleSaveRecurring,
    handleConfirmRecurring,
    handleDeleteRecurring,
    handleCreateCard,
    handleDeleteCard,
    handleCreatePerson,
    handleDeletePerson,
    handleSaveCategory,
    handleDeleteCategory,
    handleSaveGoal,
    handleDeleteGoal,
    handleAddGoalContribution,
    handleSettleSplits,
    handleImportStatement,
    handleSaveSettings,
    handleSaveOnboarding,
    handleSkipOnboarding,
    handleJoinHouseholdByCode,
    handleRequestAIAdvisor,
    handleSignOut,
  };
}
