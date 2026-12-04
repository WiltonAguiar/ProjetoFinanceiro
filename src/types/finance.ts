// ============================================================================
// TIPOS E INTERFACES CENTRALIZADOS DO DOMÍNIO FINANCEIRO
// Todos os valores monetários em *_cents são INTEIROS (ex: R$ 25,50 = 2550)
// ============================================================================

export type ScopeType = 'PERSONAL' | 'SHARED';

export type TransactionType = 'DESPESA' | 'RECEITA' | 'TRANSFERENCIA';

export type RecurringType = 'DESPESA' | 'RECEITA';

export type TransactionStatus = 'PAGO' | 'PENDENTE';

export type SplitType = 'EQUAL' | 'PERCENTAGE' | 'EXACT' | 'SINGLE_PERSON';

export type ContributionType = 'DEPOSIT' | 'WITHDRAWAL';

export type DashboardViewTab =
  | 'PERSONAL'
  | 'SHARED'
  | 'CARDS_PEOPLE'
  | 'GOALS';

export type ComfortProfile = 'CONSERVATIVE' | 'BALANCED' | 'FOCUSED';

export type BenefitType = 'VA' | 'VR' | 'VT' | 'FLEX' | 'OUTRO';

export interface BenefitWalletItem {
  id: string;
  name: string; // Ex: "Flash", "Vale Alimentação", "iFood Benefícios"
  type: BenefitType;
  monthly_amount_cents: number;
  recharge_day: number; // 1..31
  separate_from_cash: boolean;
  initial_balance_cents: number;
  rollover: boolean;
  emoji?: string;
  color?: string;
}

export interface BenefitBalanceSummary {
  benefit: BenefitWalletItem;
  initialOrRolloverCents: number;
  monthRechargeCents: number;
  totalAvailableCents: number;
  spentMonthCents: number;
  remainingCents: number;
  usedPercent: number;
}

export interface Household {
  id: string;
  name: string;
  invite_code: string;
  default_split_mode: 'EQUAL' | 'PERCENTAGE';
  shared_monthly_goal_cents: number;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface UserProfile {
  user_id: string;
  household_id: string;
  display_name: string;
  avatar_initial: string;
  favorite_card_id: string | null;
  monthly_goal_cents: number;
  default_split_percent: number;
  share_capacity_for_goals: boolean;
  onboarding_completed: boolean;
  salary_cents: number;
  salary_payday: number | null;
  benefits: BenefitWalletItem[];
  payment_methods: string[];
  metadata: Record<string, unknown>;
  updated_at: string;
}

export interface Person {
  id: string;
  household_id: string;
  linked_user_id: string | null;
  name: string;
  emoji: string;
  color: string;
  is_external: boolean;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface CreditCard {
  id: string;
  household_id: string;
  owner_user_id: string;
  scope: ScopeType;
  name: string;
  color: string;
  closing_day: number;
  due_day: number;
  limit_cents: number;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface Category {
  id: string;
  household_id: string;
  owner_id: string | null;
  scope: ScopeType;
  name: string;
  emoji: string;
  monthly_limit_cents: number;
  color: string;
  keywords: string[];
  sort_order: number;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface DefaultSplitRule {
  person_id: string;
  user_id?: string | null;
  percent?: number;
  share_cents?: number;
}

export interface RecurringItem {
  id: string;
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
  installment_total?: number | null;
  start_month?: string | null;
  is_active: boolean;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface TransactionSplit {
  id: string;
  transaction_id: string;
  person_id: string;
  share_cents: number;
  is_settled: boolean;
  settled_at: string | null;
}

export interface Transaction {
  id: string;
  household_id: string;
  owner_id: string;
  scope: ScopeType;
  paid_by_user_id: string | null;
  card_id: string | null;
  recurring_item_id: string | null;
  status: TransactionStatus;
  billing_month: string; // YYYY-MM
  installment_group_id: string | null;
  installment_number: number | null;
  installment_total: number | null;
  split_type: SplitType;
  date: string; // YYYY-MM-DD
  type: TransactionType;
  category_id: string | null;
  description: string;
  amount_cents: number;
  payment_method: string;
  source: string;
  dedup_hash: string | null;
  category_locked: boolean;
  metadata: Record<string, unknown>;
  created_at: string;
  splits?: TransactionSplit[];
}

export interface SavingsGoal {
  id: string;
  household_id: string;
  owner_id: string | null;
  scope: ScopeType;
  name: string;
  emoji: string;
  color: string;
  target_cents: number;
  target_date: string | null; // YYYY-MM-DD
  is_pinned: boolean;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface GoalContribution {
  id: string;
  goal_id: string;
  household_id: string;
  user_id: string;
  type: ContributionType;
  amount_cents: number;
  date: string; // YYYY-MM-DD
  note: string | null;
  created_at: string;
}

export interface MemberGoalCapacity {
  user_id: string;
  display_name: string;
  avatar_initial: string;
  estimated_monthly_surplus_cents: number;
}

export interface AIAdvisorTip {
  emoji: string;
  title: string;
  body: string;
  tag: string;
}

export interface InsightsCachePayload {
  summary: string;
  tips: AIAdvisorTip[];
  generatedAt: string;
}

export interface InsightsCacheRow {
  id: string;
  household_id: string;
  user_id: string;
  scope: ScopeType;
  month: string;
  content_json: InsightsCachePayload;
  updated_at: string;
}

export interface SplitInputItem {
  person_id: string;
  weight?: number;
  exact_cents?: number;
  is_settled?: boolean;
}

export interface CreateTransactionInput {
  household_id: string;
  owner_id: string;
  scope: ScopeType;
  paid_by_user_id: string | null;
  card_id?: string | null;
  recurring_item_id?: string | null;
  status?: TransactionStatus;
  split_type: SplitType;
  date: string; // YYYY-MM-DD
  type: TransactionType;
  category_id: string | null;
  description: string;
  amount_cents: number;
  installment_number?: number | null;
  installment_total?: number;
  explicit_billing_month?: string;
  payment_method: string;
  source?: string;
  dedup_hash?: string | null;
  category_locked?: boolean;
  metadata?: Record<string, unknown>;
  splits?: Array<{
    person_id: string;
    share_cents: number;
    is_settled?: boolean;
  }>;
}

export interface RecurringChecklistItem {
  item: RecurringItem;
  status: 'PAID' | 'PENDING' | 'OVERDUE';
  matchedTransaction: Transaction | null;
  effectiveAmountCents: number;
  myShareCents: number;
  myPercent: number;
  splitsPreview: Array<{
    personId: string;
    personName: string;
    shareCents: number;
  }>;
  daysUntilDue: number;
  installmentNumber: number | null;
  installmentTotal: number | null;
  isStandaloneCardInstallment?: boolean;
}

export interface CategorySpendItem {
  categoryId: string;
  name: string;
  emoji: string;
  color: string;
  spentCents: number;
  limitCents: number;
  percentOfLimit: number;
  percentOfTotal: number;
}

export interface MonthlyEvolutionPoint {
  month: string;
  label: string;
  incomeCents: number;
  expenseCents: number;
}

export interface FutureInvoicePoint {
  month: string;
  label: string;
  myShareCents: number;
  partnerShareCents: number;
  externalShareCents: number;
  totalCents: number;
}

export interface PersonCardBreakdownItem {
  transactionId: string;
  splitId: string | null;
  date: string;
  description: string;
  installmentLabel: string | null;
  shareCents: number;
  totalTxCents: number;
  isSettled: boolean;
  cardId: string;
  cardName: string;
  personId: string;
  personName: string;
}

export interface CardInvoiceSummary {
  card: CreditCard;
  month: string;
  totalInvoiceCents: number;
  byPerson: Array<{
    person: Person;
    totalCents: number;
    unsettledCents: number;
    allSettled: boolean;
    items: PersonCardBreakdownItem[];
  }>;
}

export interface PersonInvoiceSummary {
  person: Person;
  month: string;
  totalCents: number;
  unsettledCents: number;
  byCard: Array<{
    card: CreditCard;
    totalCents: number;
    unsettledCents: number;
    items: PersonCardBreakdownItem[];
  }>;
}

export interface ManualCommandOverrides {
  cardId?: string | null;
  paymentMethod?: string | null;
  categoryId?: string | null;
  scope?: ScopeType | null;
  splitMode?: SplitType | null;
  personIds?: string[];
  exactSharesCents?: Record<string, number>;
}

export interface SmartCommandMiniBar {
  label: string;
  emoji: string;
  valueCents: number;
  percent: number;
  color: string;
}

export interface SmartCommandResponse {
  ok: boolean;
  intent:
    | 'CREATE_TRANSACTIONS'
    | 'CREATE_RECURRING'
    | 'CONFIRM_RECURRING'
    | 'GOAL_CONTRIBUTION'
    | 'CREATE_CATEGORY'
    | 'ANSWER_QUERY';
  transcript: string;
  title: string;
  message: string;
  warnings?: string[];
  miniBars?: SmartCommandMiniBar[];
}
