// ============================================================================
// INTERFACE GENÉRICA DO PROVEDOR DE IA (DESACOPLADO DO GEMINI)
// ============================================================================

import type {
  AIAdvisorTip,
  DashboardViewTab,
  ScopeType,
  TransactionType,
} from '@/types/finance';

export interface AICommandContext {
  todayISO: string;
  activeView: DashboardViewTab;
  currentUserName: string;
  favoriteCardName: string;
  categories: Array<{ name: string; scope: ScopeType; keywords: string[] }>;
  cards: string[];
  benefitNames: string[];
  people: Array<{ name: string; isExternal: boolean }>;
  pendingRecurringNames: string[];
  goalNames: string[];
}

export interface AIParsedAssignedPerson {
  name: string;
  percent?: number;
  exact_reais?: number;
}

export interface AIParsedTransactionItem {
  scope: ScopeType;
  type: TransactionType;
  description: string;
  amount_reais: number;
  category_name?: string;
  date?: string; // YYYY-MM-DD
  installment_total?: number;
  card_name?: string;
  payment_method?: string;
  split_mode?: 'EQUAL' | 'PERCENTAGE' | 'EXACT' | 'SINGLE_PERSON';
  assigned_people?: AIParsedAssignedPerson[];
}

export interface AICommandStructuredOutput {
  transcript: string;
  intent:
    | 'CREATE_TRANSACTIONS'
    | 'CREATE_RECURRING'
    | 'CONFIRM_RECURRING'
    | 'GOAL_CONTRIBUTION'
    | 'CREATE_CATEGORY'
    | 'ANSWER_QUERY';
  transactions?: AIParsedTransactionItem[];
  recurring_to_create?: {
    scope: ScopeType;
    type: 'DESPESA' | 'RECEITA';
    description: string;
    amount_reais: number;
    due_day: number;
    installment_total?: number;
    is_variable_amount?: boolean;
    category_name?: string;
    card_name?: string;
    payment_method?: string;
  };
  recurring_to_confirm?: {
    recurring_description: string;
    amount_reais?: number;
  };
  goal_contribution?: {
    goal_name: string;
    contribution_type: 'DEPOSIT' | 'WITHDRAWAL';
    amount_reais: number;
    note?: string;
  };
  category_to_create?: {
    name: string;
    scope: ScopeType;
    emoji?: string;
    monthly_limit_reais?: number;
    keywords?: string[];
  };
  query_filter?: {
    topic:
      | 'GENERAL_OVERVIEW'
      | 'CATEGORY_SPEND'
      | 'PERSON_CARD_DEBT'
      | 'PENDING_RECURRING'
      | 'GOAL_STATUS'
      | 'BENEFIT_BALANCE';
    target_name?: string;
    card_name?: string;
  };
}

export interface AIAdvisorCompactSummary {
  scope: ScopeType;
  monthLabel: string;
  userName: string;
  incomeBRL: string;
  expensesBRL: string;
  projectedFreeBalanceBRL: string;
  dailySafeToSpendBRL: string;
  pendingFixedBRL: string;
  benefitWallets?: Array<{
    name: string;
    remainingBRL: string;
    spentBRL: string;
  }>;
  topCategories: Array<{ name: string; spentBRL: string; limitPct: number }>;
  futureInvoicesBRL: Array<{ month: string; totalBRL: string }>;
  pinnedGoal?: {
    name: string;
    accumulatedBRL: string;
    targetBRL: string;
    progressPct: number;
  } | null;
}

export interface AIAdvisorStructuredOutput {
  summary: string;
  tips: AIAdvisorTip[];
}

export interface AIProvider {
  interpretCommand(params: {
    text?: string;
    audioBase64?: string;
    audioMimeType?: string;
    context: AICommandContext;
  }): Promise<AICommandStructuredOutput>;

  generateAdvisorInsights(
    summary: AIAdvisorCompactSummary
  ): Promise<AIAdvisorStructuredOutput>;
}
