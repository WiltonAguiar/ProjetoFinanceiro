-- ============================================================================
-- NOSSO CONTROLE FINANCEIRO • CASAL & PETS 🐾
-- Schema Completo, Idempotente, com RLS Estrito, RPCs Seguras e Realtime
-- Execute este script inteiro no SQL Editor do Supabase.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================================================
-- 1. TABELAS PRINCIPAIS (TODAS COM METADATA JSONB PARA EXTENSIBILIDADE)
-- ============================================================================

-- 1.1 Households (Lar do Casal)
CREATE TABLE IF NOT EXISTS public.households (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL DEFAULT 'Eu & Samily',
  invite_code TEXT NOT NULL UNIQUE,
  default_split_mode TEXT NOT NULL DEFAULT 'EQUAL' CHECK (default_split_mode IN ('EQUAL', 'PERCENTAGE')),
  shared_monthly_goal_cents BIGINT NOT NULL DEFAULT 150000,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 1.2 Profiles (Perfil Privado de Cada Pessoa com Login)
CREATE TABLE IF NOT EXISTS public.profiles (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  household_id UUID NOT NULL REFERENCES public.households(id) ON DELETE CASCADE,
  display_name TEXT NOT NULL,
  avatar_initial TEXT NOT NULL DEFAULT 'U',
  favorite_card_id UUID NULL,
  monthly_goal_cents BIGINT NOT NULL DEFAULT 100000,
  default_split_percent INTEGER NOT NULL DEFAULT 50 CHECK (default_split_percent BETWEEN 0 AND 100),
  share_capacity_for_goals BOOLEAN NOT NULL DEFAULT true,
  onboarding_completed BOOLEAN NOT NULL DEFAULT false,
  salary_cents INTEGER NOT NULL DEFAULT 0,
  salary_payday INTEGER NULL CHECK (salary_payday BETWEEN 1 AND 31),
  benefits JSONB NOT NULL DEFAULT '[]'::jsonb,
  payment_methods TEXT[] NOT NULL DEFAULT ARRAY['Pix', 'Crédito', 'Débito', 'Dinheiro'],
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 1.3 People (Membros do Casal + Terceiros sem login: Mãe, Pai, Irmão...)
CREATE TABLE IF NOT EXISTS public.people (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id UUID NOT NULL REFERENCES public.households(id) ON DELETE CASCADE,
  linked_user_id UUID NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  emoji TEXT NOT NULL DEFAULT '👤',
  color TEXT NOT NULL DEFAULT '#F8BBD0',
  is_external BOOLEAN NOT NULL DEFAULT true,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 1.4 Credit Cards (Cartões de Crédito Pessoais ou Compartilhados)
CREATE TABLE IF NOT EXISTS public.credit_cards (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id UUID NOT NULL REFERENCES public.households(id) ON DELETE CASCADE,
  owner_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  scope TEXT NOT NULL DEFAULT 'SHARED' CHECK (scope IN ('PERSONAL', 'SHARED')),
  name TEXT NOT NULL,
  color TEXT NOT NULL DEFAULT '#E1D5E7',
  closing_day INTEGER NOT NULL DEFAULT 25 CHECK (closing_day BETWEEN 1 AND 31),
  due_day INTEGER NOT NULL DEFAULT 5 CHECK (due_day BETWEEN 1 AND 31),
  limit_cents BIGINT NOT NULL DEFAULT 500000,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- FK opcional de profiles.favorite_card_id -> credit_cards.id (idempotente)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'profiles_favorite_card_id_fkey'
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_favorite_card_id_fkey
      FOREIGN KEY (favorite_card_id) REFERENCES public.credit_cards(id) ON DELETE SET NULL;
  END IF;
END $$;

-- 1.5 Categories (Categorias Pessoais e Compartilhadas com Palavras-chave)
CREATE TABLE IF NOT EXISTS public.categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id UUID NOT NULL REFERENCES public.households(id) ON DELETE CASCADE,
  owner_id UUID NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  scope TEXT NOT NULL DEFAULT 'SHARED' CHECK (scope IN ('PERSONAL', 'SHARED')),
  name TEXT NOT NULL,
  emoji TEXT NOT NULL DEFAULT '🏷️',
  monthly_limit_cents BIGINT NOT NULL DEFAULT 0,
  color TEXT NOT NULL DEFAULT '#D6E6F2',
  keywords TEXT[] NOT NULL DEFAULT '{}',
  sort_order INTEGER NOT NULL DEFAULT 0,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 1.6 Recurring Items (Gastos e Receitas Fixas Mensais)
CREATE TABLE IF NOT EXISTS public.recurring_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id UUID NOT NULL REFERENCES public.households(id) ON DELETE CASCADE,
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  scope TEXT NOT NULL DEFAULT 'PERSONAL' CHECK (scope IN ('PERSONAL', 'SHARED')),
  type TEXT NOT NULL CHECK (type IN ('DESPESA', 'RECEITA')),
  description TEXT NOT NULL,
  amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
  is_variable_amount BOOLEAN NOT NULL DEFAULT false,
  due_day INTEGER NOT NULL CHECK (due_day BETWEEN 1 AND 31),
  category_id UUID NULL REFERENCES public.categories(id) ON DELETE SET NULL,
  card_id UUID NULL REFERENCES public.credit_cards(id) ON DELETE SET NULL,
  payment_method TEXT NOT NULL DEFAULT 'Pix',
  split_type TEXT NOT NULL DEFAULT 'EQUAL' CHECK (split_type IN ('EQUAL', 'PERCENTAGE', 'EXACT', 'SINGLE_PERSON')),
  default_splits JSONB NOT NULL DEFAULT '[]'::jsonb,
  installment_total INTEGER NULL CHECK (installment_total IS NULL OR installment_total >= 1),
  start_month TEXT NULL,
  is_active BOOLEAN NOT NULL DEFAULT true,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 1.7 Transactions (Lançamentos Reais em Centavos Inteiros)
CREATE TABLE IF NOT EXISTS public.transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id UUID NOT NULL REFERENCES public.households(id) ON DELETE CASCADE,
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  scope TEXT NOT NULL DEFAULT 'PERSONAL' CHECK (scope IN ('PERSONAL', 'SHARED')),
  paid_by_user_id UUID NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  card_id UUID NULL REFERENCES public.credit_cards(id) ON DELETE SET NULL,
  recurring_item_id UUID NULL REFERENCES public.recurring_items(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'PAGO' CHECK (status IN ('PAGO', 'PENDENTE')),
  billing_month TEXT NOT NULL,
  installment_group_id UUID NULL,
  installment_number INTEGER NULL,
  installment_total INTEGER NULL,
  split_type TEXT NOT NULL DEFAULT 'SINGLE_PERSON' CHECK (split_type IN ('EQUAL', 'PERCENTAGE', 'EXACT', 'SINGLE_PERSON')),
  date DATE NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('DESPESA', 'RECEITA', 'TRANSFERENCIA')),
  category_id UUID NULL REFERENCES public.categories(id) ON DELETE SET NULL,
  description TEXT NOT NULL,
  amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
  payment_method TEXT NOT NULL DEFAULT 'Pix',
  source TEXT NOT NULL DEFAULT 'MANUAL',
  dedup_hash TEXT NULL UNIQUE,
  category_locked BOOLEAN NOT NULL DEFAULT false,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 1.8 Transaction Splits (Divisão por Pessoa em Transações Compartilhadas / Terceiros)
CREATE TABLE IF NOT EXISTS public.transaction_splits (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  transaction_id UUID NOT NULL REFERENCES public.transactions(id) ON DELETE CASCADE,
  person_id UUID NOT NULL REFERENCES public.people(id) ON DELETE CASCADE,
  share_cents INTEGER NOT NULL CHECK (share_cents >= 0),
  is_settled BOOLEAN NOT NULL DEFAULT false,
  settled_at TIMESTAMPTZ NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  UNIQUE (transaction_id, person_id)
);

-- 1.9 Savings Goals (Metas & Cofrinhos Inteligentes: ex. Eurotrip 2028)
CREATE TABLE IF NOT EXISTS public.savings_goals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id UUID NOT NULL REFERENCES public.households(id) ON DELETE CASCADE,
  owner_id UUID NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  scope TEXT NOT NULL DEFAULT 'SHARED' CHECK (scope IN ('PERSONAL', 'SHARED')),
  name TEXT NOT NULL,
  emoji TEXT NOT NULL DEFAULT '🐷',
  color TEXT NOT NULL DEFAULT '#B2DFDB',
  target_cents BIGINT NOT NULL CHECK (target_cents > 0),
  target_date DATE NULL,
  is_pinned BOOLEAN NOT NULL DEFAULT false,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 1.10 Goal Contributions (Aportes e Resgates nos Cofrinhos)
CREATE TABLE IF NOT EXISTS public.goal_contributions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  goal_id UUID NOT NULL REFERENCES public.savings_goals(id) ON DELETE CASCADE,
  household_id UUID NOT NULL REFERENCES public.households(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN ('DEPOSIT', 'WITHDRAWAL')),
  amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
  date DATE NOT NULL DEFAULT CURRENT_DATE,
  note TEXT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 1.11 Insights Cache (Cache sob demanda de sugestões da IA)
CREATE TABLE IF NOT EXISTS public.insights_cache (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id UUID NOT NULL REFERENCES public.households(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  scope TEXT NOT NULL CHECK (scope IN ('PERSONAL', 'SHARED')),
  month TEXT NOT NULL,
  content_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, scope, month)
);

-- Índices para performance
CREATE INDEX IF NOT EXISTS idx_transactions_household_month ON public.transactions (household_id, billing_month);
CREATE INDEX IF NOT EXISTS idx_transactions_owner_date ON public.transactions (owner_id, date);
CREATE INDEX IF NOT EXISTS idx_tx_splits_tx_id ON public.transaction_splits (transaction_id);
CREATE INDEX IF NOT EXISTS idx_tx_splits_person_id ON public.transaction_splits (person_id);
CREATE INDEX IF NOT EXISTS idx_recurring_household ON public.recurring_items (household_id, is_active);
CREATE INDEX IF NOT EXISTS idx_goal_contrib_goal_id ON public.goal_contributions (goal_id, date);

-- ============================================================================
-- 2. FUNÇÃO AUXILIAR PARA RLS SEM RECURSÃO
-- ============================================================================

CREATE OR REPLACE FUNCTION public.my_household_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT household_id FROM public.profiles WHERE user_id = auth.uid() LIMIT 1;
$$;

-- ============================================================================
-- 3. ROW LEVEL SECURITY (RLS ESTRITO: PRIVACIDADE PESSOAL + VISÃO DO CASAL)
-- ============================================================================

ALTER TABLE public.households ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.people ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.credit_cards ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recurring_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transaction_splits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.savings_goals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.goal_contributions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.insights_cache ENABLE ROW LEVEL SECURITY;

-- Households
DROP POLICY IF EXISTS "households_select" ON public.households;
CREATE POLICY "households_select" ON public.households
  FOR SELECT USING (id = public.my_household_id());

DROP POLICY IF EXISTS "households_update" ON public.households;
CREATE POLICY "households_update" ON public.households
  FOR UPDATE USING (id = public.my_household_id())
  WITH CHECK (id = public.my_household_id());

-- Profiles (100% privado de cada usuário; dados públicos do casal vivem em `people`)
DROP POLICY IF EXISTS "profiles_own_all" ON public.profiles;
CREATE POLICY "profiles_own_all" ON public.profiles
  FOR ALL USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- People (Membros do casal e terceiros visíveis no household)
DROP POLICY IF EXISTS "people_household_all" ON public.people;
CREATE POLICY "people_household_all" ON public.people
  FOR ALL USING (household_id = public.my_household_id())
  WITH CHECK (household_id = public.my_household_id());

-- Credit Cards (SHARED para o casal; PERSONAL apenas para owner_user_id)
DROP POLICY IF EXISTS "cards_access" ON public.credit_cards;
CREATE POLICY "cards_access" ON public.credit_cards
  FOR ALL
  USING (
    household_id = public.my_household_id()
    AND (scope = 'SHARED' OR owner_user_id = auth.uid())
  )
  WITH CHECK (
    household_id = public.my_household_id()
    AND (scope = 'SHARED' OR owner_user_id = auth.uid())
  );

-- Categories (SHARED para o casal; PERSONAL apenas para owner_id)
DROP POLICY IF EXISTS "categories_access" ON public.categories;
DROP POLICY IF EXISTS "categories_select" ON public.categories;
DROP POLICY IF EXISTS "categories_insert" ON public.categories;
DROP POLICY IF EXISTS "categories_update" ON public.categories;
DROP POLICY IF EXISTS "categories_delete" ON public.categories;

CREATE POLICY "categories_select" ON public.categories
  FOR SELECT
  USING (
    household_id = public.my_household_id()
    AND (scope = 'SHARED' OR owner_id = auth.uid())
  );

CREATE POLICY "categories_insert" ON public.categories
  FOR INSERT
  WITH CHECK (
    household_id = public.my_household_id()
    AND (
      (scope = 'SHARED' AND owner_id IS NULL)
      OR (scope = 'PERSONAL' AND owner_id = auth.uid())
    )
  );

CREATE POLICY "categories_update" ON public.categories
  FOR UPDATE
  USING (
    household_id = public.my_household_id()
    AND (scope = 'SHARED' OR owner_id = auth.uid())
  )
  WITH CHECK (
    household_id = public.my_household_id()
    AND (
      (scope = 'SHARED' AND owner_id IS NULL)
      OR (scope = 'PERSONAL' AND owner_id = auth.uid())
    )
  );

CREATE POLICY "categories_delete" ON public.categories
  FOR DELETE
  USING (
    household_id = public.my_household_id()
    AND (scope = 'SHARED' OR owner_id = auth.uid())
  );

-- Recurring Items (SHARED para o casal; PERSONAL invisível ao parceiro)
DROP POLICY IF EXISTS "recurring_access" ON public.recurring_items;
CREATE POLICY "recurring_access" ON public.recurring_items
  FOR ALL
  USING (
    household_id = public.my_household_id()
    AND (scope = 'SHARED' OR owner_id = auth.uid())
  )
  WITH CHECK (
    household_id = public.my_household_id()
    AND (scope = 'SHARED' OR owner_id = auth.uid())
  );

-- Transactions (SHARED visível ao casal; PERSONAL estritamente visível apenas ao owner_id)
DROP POLICY IF EXISTS "transactions_access" ON public.transactions;
CREATE POLICY "transactions_access" ON public.transactions
  FOR ALL
  USING (
    household_id = public.my_household_id()
    AND (scope = 'SHARED' OR owner_id = auth.uid())
  )
  WITH CHECK (
    household_id = public.my_household_id()
    AND (scope = 'SHARED' OR owner_id = auth.uid())
  );

-- Transaction Splits (Herda visibilidade da transação pai)
DROP POLICY IF EXISTS "transaction_splits_access" ON public.transaction_splits;
CREATE POLICY "transaction_splits_access" ON public.transaction_splits
  FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.transactions t
      WHERE t.id = transaction_splits.transaction_id
        AND t.household_id = public.my_household_id()
        AND (t.scope = 'SHARED' OR t.owner_id = auth.uid())
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.transactions t
      WHERE t.id = transaction_splits.transaction_id
        AND t.household_id = public.my_household_id()
        AND (t.scope = 'SHARED' OR t.owner_id = auth.uid())
    )
  );

-- Savings Goals (SHARED visível ao casal; PERSONAL apenas owner_id)
DROP POLICY IF EXISTS "savings_goals_access" ON public.savings_goals;
CREATE POLICY "savings_goals_access" ON public.savings_goals
  FOR ALL
  USING (
    household_id = public.my_household_id()
    AND (scope = 'SHARED' OR owner_id = auth.uid())
  )
  WITH CHECK (
    household_id = public.my_household_id()
    AND (scope = 'SHARED' OR owner_id = auth.uid())
  );

-- Goal Contributions (Visível se a meta pai for visível)
DROP POLICY IF EXISTS "goal_contributions_access" ON public.goal_contributions;
CREATE POLICY "goal_contributions_access" ON public.goal_contributions
  FOR ALL
  USING (
    household_id = public.my_household_id()
    AND EXISTS (
      SELECT 1 FROM public.savings_goals g
      WHERE g.id = goal_contributions.goal_id
        AND g.household_id = public.my_household_id()
        AND (g.scope = 'SHARED' OR g.owner_id = auth.uid())
    )
  )
  WITH CHECK (
    household_id = public.my_household_id()
    AND EXISTS (
      SELECT 1 FROM public.savings_goals g
      WHERE g.id = goal_contributions.goal_id
        AND g.household_id = public.my_household_id()
        AND (g.scope = 'SHARED' OR g.owner_id = auth.uid())
    )
  );

-- Insights Cache
DROP POLICY IF EXISTS "insights_cache_access" ON public.insights_cache;
CREATE POLICY "insights_cache_access" ON public.insights_cache
  FOR ALL
  USING (
    user_id = auth.uid()
    OR (scope = 'SHARED' AND household_id = public.my_household_id())
  )
  WITH CHECK (
    household_id = public.my_household_id()
    AND user_id = auth.uid()
  );

-- ============================================================================
-- 4. RPCs: BOOTSTRAP, CONVITE DO CASAL E CAPACIDADE DE METAS (PRIVACY-SAFE)
-- ============================================================================

-- 4.1 Bootstrap no primeiro login
CREATE OR REPLACE FUNCTION public.bootstrap_user_workspace(p_display_name TEXT DEFAULT 'Wilton')
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_existing_household UUID;
  v_household_id UUID;
  v_card_id UUID;
  v_clean_name TEXT;
  v_initial TEXT;
  v_invite TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Usuário não autenticado.';
  END IF;

  SELECT household_id INTO v_existing_household
  FROM public.profiles
  WHERE user_id = v_uid;

  IF v_existing_household IS NOT NULL THEN
    RETURN v_existing_household;
  END IF;

  v_clean_name := COALESCE(NULLIF(btrim(p_display_name), ''), 'Meu Perfil');
  v_initial := upper(substr(v_clean_name, 1, 1));
  v_invite := 'CASAL-' || upper(substr(md5(random()::text || clock_timestamp()::text || v_uid::text), 1, 6));

  -- 1. Cria Household
  INSERT INTO public.households (name, invite_code, default_split_mode, shared_monthly_goal_cents)
  VALUES ('Eu & Samily', v_invite, 'EQUAL', 150000)
  RETURNING id INTO v_household_id;

  -- 2. Cria registro da pessoa (membro do casal)
  INSERT INTO public.people (household_id, linked_user_id, name, emoji, color, is_external)
  VALUES (v_household_id, v_uid, v_clean_name, '🧑', '#F8BBD0', false);

  -- 3. Cria Cartão Inicial "Nubank"
  INSERT INTO public.credit_cards (household_id, owner_user_id, scope, name, color, closing_day, due_day, limit_cents)
  VALUES (v_household_id, v_uid, 'SHARED', 'Nubank', '#E1D5E7', 25, 5, 600000)
  RETURNING id INTO v_card_id;

  -- 4. Cria Perfil Individual
  INSERT INTO public.profiles (
    user_id, household_id, display_name, avatar_initial,
    favorite_card_id, monthly_goal_cents, default_split_percent, share_capacity_for_goals
  )
  VALUES (
    v_uid, v_household_id, v_clean_name, v_initial,
    v_card_id, 100000, 50, true
  );

  -- 5. Categorias Compartilhadas Iniciais (com keywords)
  INSERT INTO public.categories (household_id, owner_id, scope, name, emoji, monthly_limit_cents, color, keywords, sort_order)
  VALUES
    (v_household_id, NULL, 'SHARED', 'Ração & Gatos', '🐱', 45000, '#F8BBD0', ARRAY['gato', 'gatos', 'racao', 'ração', 'pet', 'cobasi', 'petz', 'areia', 'veterinario', 'vet', 'sachê'], 1),
    (v_household_id, NULL, 'SHARED', 'Mercado', '🛒', 120000, '#B2DFDB', ARRAY['mercado', 'supermercado', 'feira', 'hortifruti', 'acougue', 'açougue', 'atacadao', 'assai', 'padaria'], 2),
    (v_household_id, NULL, 'SHARED', 'Alimentação & Delivery', '🍽️', 60000, '#FFD8BE', ARRAY['almoco', 'almoço', 'jantar', 'ifood', 'pizza', 'hamburguer', 'restaurante', 'lanche', 'cafe', 'café'], 3),
    (v_household_id, NULL, 'SHARED', 'Contas da Casa', '🏠', 220000, '#D6E6F2', ARRAY['aluguel', 'condominio', 'condomínio', 'luz', 'energia', 'agua', 'água', 'internet', 'gas', 'gás', 'iptu'], 4),
    (v_household_id, NULL, 'SHARED', 'Transporte & Gasolina', '🚗', 45000, '#E1D5E7', ARRAY['gasolina', 'posto', 'etanol', 'uber', '99', 'pedagio', 'pedágio', 'estacionamento'], 5),
    (v_household_id, NULL, 'SHARED', 'Lazer do Casal', '🎬', 50000, '#FFF5BA', ARRAY['cinema', 'viagem', 'passeio', 'show', 'barzinho', 'streaming', 'netflix', 'hotel'], 6),
    (v_household_id, NULL, 'SHARED', 'Compras Terceiros', '👨‍👩‍👧', 0, '#EDF4FA', ARRAY['mae', 'mãe', 'pai', 'irmao', 'irmão', 'familia', 'família', 'emprestado'], 7),
    (v_household_id, NULL, 'SHARED', 'Receitas Compartilhadas', '💰', 0, '#B2DFDB', ARRAY['reembolso', 'renda extra casal', 'aluguel recebido'], 8);

  -- 6. Categorias Pessoais Iniciais (privadas de quem criou)
  INSERT INTO public.categories (household_id, owner_id, scope, name, emoji, monthly_limit_cents, color, keywords, sort_order)
  VALUES
    (v_household_id, v_uid, 'PERSONAL', 'Salário & Receitas', '💰', 0, '#B2DFDB', ARRAY['salario', 'salário', 'freelance', 'pix recebido', 'adiantamento', '13o', 'ferias', 'férias', 'recebi'], 1),
    (v_household_id, v_uid, 'PERSONAL', 'Gastos Pessoais', '🛍️', 50000, '#F8BBD0', ARRAY['roupa', 'tenis', 'tênis', 'perfume', 'presente', 'barbearia', 'salao', 'salão', 'shopping'], 2),
    (v_household_id, v_uid, 'PERSONAL', 'Saúde & Bem-estar', '💊', 30000, '#D6E6F2', ARRAY['farmacia', 'farmácia', 'remedio', 'remédio', 'academia', 'consulta', 'exame', 'dentista'], 3),
    (v_household_id, v_uid, 'PERSONAL', 'Assinaturas & Estudos', '📚', 25000, '#FFF5BA', ARRAY['spotify', 'icloud', 'curso', 'livro', 'jogo', 'game', 'assinatura'], 4);

  -- 7. Meta Inicial Compartilhada "Eurotrip 2028" (fixada na Home!)
  INSERT INTO public.savings_goals (
    household_id, owner_id, scope, name, emoji, color, target_cents, target_date, is_pinned
  )
  VALUES (
    v_household_id, NULL, 'SHARED', 'Eurotrip 2028', '✈️', '#D6E6F2', 2500000, DATE '2028-07-01', true
  );

  RETURN v_household_id;
END;
$$;

-- 4.2 Vincular conta do parceiro(a) pelo Código de Convite preservando privacidade pessoal
CREATE OR REPLACE FUNCTION public.join_household_by_code(p_invite_code TEXT)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_target_household UUID;
  v_old_household UUID;
  v_display_name TEXT;
  v_default_card UUID;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Usuário não autenticado.';
  END IF;

  SELECT id INTO v_target_household
  FROM public.households
  WHERE upper(btrim(invite_code)) = upper(btrim(p_invite_code))
  LIMIT 1;

  IF v_target_household IS NULL THEN
    RAISE EXCEPTION 'Código de convite não encontrado. Confira o código nas Configurações do seu par.';
  END IF;

  SELECT household_id, display_name
  INTO v_old_household, v_display_name
  FROM public.profiles
  WHERE user_id = v_uid;

  IF v_old_household = v_target_household THEN
    RETURN v_target_household;
  END IF;

  IF v_display_name IS NULL THEN
    v_display_name := 'Samily';
  END IF;

  SELECT id INTO v_default_card
  FROM public.credit_cards
  WHERE household_id = v_target_household AND scope = 'SHARED'
  ORDER BY created_at ASC
  LIMIT 1;

  -- Se o usuário já tinha itens PERSONAL no household provisório, migra apenas os itens PERSONAL dele
  IF v_old_household IS NOT NULL THEN
    UPDATE public.categories
    SET household_id = v_target_household
    WHERE owner_id = v_uid AND scope = 'PERSONAL';

    UPDATE public.credit_cards
    SET household_id = v_target_household
    WHERE owner_user_id = v_uid AND scope = 'PERSONAL';

    UPDATE public.recurring_items
    SET household_id = v_target_household
    WHERE owner_id = v_uid AND scope = 'PERSONAL';

    UPDATE public.transactions
    SET household_id = v_target_household
    WHERE owner_id = v_uid AND scope = 'PERSONAL';

    UPDATE public.savings_goals
    SET household_id = v_target_household
    WHERE owner_id = v_uid AND scope = 'PERSONAL';

    UPDATE public.goal_contributions
    SET household_id = v_target_household
    WHERE user_id = v_uid AND goal_id IN (
      SELECT id FROM public.savings_goals WHERE owner_id = v_uid AND scope = 'PERSONAL'
    );

    DELETE FROM public.people
    WHERE household_id = v_old_household AND linked_user_id = v_uid;

    UPDATE public.profiles
    SET household_id = v_target_household,
        favorite_card_id = COALESCE(v_default_card, favorite_card_id),
        updated_at = now()
    WHERE user_id = v_uid;
  ELSE
    INSERT INTO public.profiles (
      user_id, household_id, display_name, avatar_initial, favorite_card_id, monthly_goal_cents
    )
    VALUES (
      v_uid, v_target_household, v_display_name, upper(substr(v_display_name, 1, 1)), v_default_card, 100000
    );

    INSERT INTO public.categories (household_id, owner_id, scope, name, emoji, monthly_limit_cents, color, keywords, sort_order)
    VALUES
      (v_target_household, v_uid, 'PERSONAL', 'Salário & Receitas', '💰', 0, '#B2DFDB', ARRAY['salario', 'salário', 'freelance', 'pix recebido', 'recebi'], 1),
      (v_target_household, v_uid, 'PERSONAL', 'Gastos Pessoais', '🛍️', 50000, '#F8BBD0', ARRAY['roupa', 'perfume', 'presente', 'salao', 'salão', 'shopping'], 2),
      (v_target_household, v_uid, 'PERSONAL', 'Saúde & Bem-estar', '💊', 30000, '#D6E6F2', ARRAY['farmacia', 'farmácia', 'remedio', 'academia', 'consulta'], 3);
  END IF;

  -- Garante que exista registro vinculado em `people` no household de destino
  IF NOT EXISTS (
    SELECT 1 FROM public.people
    WHERE household_id = v_target_household AND linked_user_id = v_uid
  ) THEN
    INSERT INTO public.people (household_id, linked_user_id, name, emoji, color, is_external)
    VALUES (v_target_household, v_uid, v_display_name, '👩', '#B2DFDB', false);
  END IF;

  RETURN v_target_household;
END;
$$;

-- 4.3 Capacidade Mensal Estimada para Metas (Privacy-Safe: NUNCA expõe salário ou gastos privados)
CREATE OR REPLACE FUNCTION public.is_recurring_active_in_month(
  p_installment_total INTEGER,
  p_start_month TEXT,
  p_target_month TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_sy INT;
  v_sm INT;
  v_ty INT;
  v_tm INT;
  v_inst_num INT;
BEGIN
  IF p_installment_total IS NULL OR p_installment_total <= 1 OR p_start_month IS NULL THEN
    RETURN true;
  END IF;

  v_sy := NULLIF(split_part(p_start_month, '-', 1), '')::INT;
  v_sm := NULLIF(split_part(p_start_month, '-', 2), '')::INT;
  v_ty := NULLIF(split_part(p_target_month, '-', 1), '')::INT;
  v_tm := NULLIF(split_part(p_target_month, '-', 2), '')::INT;

  IF v_sy IS NULL OR v_sm IS NULL OR v_ty IS NULL OR v_tm IS NULL THEN
    RETURN true;
  END IF;

  v_inst_num := ((v_ty - v_sy) * 12 + (v_tm - v_sm)) + 1;
  RETURN v_inst_num >= 1 AND v_inst_num <= p_installment_total;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_household_goal_capacity()
RETURNS TABLE (
  user_id UUID,
  display_name TEXT,
  avatar_initial TEXT,
  estimated_monthly_surplus_cents BIGINT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_household_id UUID;
  v_current_month TEXT := to_char(CURRENT_DATE, 'YYYY-MM');
  v_three_months_ago TEXT := to_char((CURRENT_DATE - INTERVAL '3 months'), 'YYYY-MM');
  rec RECORD;
  v_person_id UUID;
  v_closed_months INT;
  v_couple_count INT;
  v_hist_in BIGINT;
  v_hist_personal_out BIGINT;
  v_hist_shared_out BIGINT;
  v_rec_in BIGINT;
  v_rec_out BIGINT;
  v_curr_in BIGINT;
  v_curr_out BIGINT;
  v_surplus BIGINT;
BEGIN
  IF v_uid IS NULL THEN
    RETURN;
  END IF;

  SELECT p.household_id INTO v_household_id
  FROM public.profiles p
  WHERE p.user_id = v_uid;

  IF v_household_id IS NULL THEN
    RETURN;
  END IF;

  SELECT GREATEST(2, COUNT(*)) INTO v_couple_count
  FROM public.people pe
  WHERE pe.household_id = v_household_id AND pe.is_external = false;

  FOR rec IN
    SELECT p.user_id, p.display_name, p.avatar_initial, p.default_split_percent
    FROM public.profiles p
    WHERE p.household_id = v_household_id
      AND p.share_capacity_for_goals = true
    ORDER BY p.display_name ASC
  LOOP
    SELECT pe.id INTO v_person_id
    FROM public.people pe
    WHERE pe.household_id = v_household_id AND pe.linked_user_id = rec.user_id
    LIMIT 1;

    -- Conta quantos meses fechados recentes possuem movimentação desse perfil
    SELECT COUNT(DISTINCT t.billing_month) INTO v_closed_months
    FROM public.transactions t
    WHERE t.household_id = v_household_id
      AND t.billing_month >= v_three_months_ago
      AND t.billing_month < v_current_month
      AND (t.owner_id = rec.user_id OR t.scope = 'SHARED');

    IF v_closed_months >= 1 THEN
      -- Média histórica real dos meses fechados (últimos 3 meses)
      SELECT COALESCE(SUM(
        CASE
          WHEN t.scope = 'PERSONAL' AND t.owner_id = rec.user_id THEN t.amount_cents
          WHEN t.scope = 'SHARED' THEN COALESCE(
            (SELECT ts.share_cents FROM public.transaction_splits ts WHERE ts.transaction_id = t.id AND ts.person_id = v_person_id),
            ROUND(t.amount_cents::numeric / v_couple_count)::bigint
          )
          ELSE 0
        END
      ), 0) INTO v_hist_in
      FROM public.transactions t
      WHERE t.household_id = v_household_id
        AND t.type = 'RECEITA'
        AND t.billing_month >= v_three_months_ago
        AND t.billing_month < v_current_month;

      SELECT COALESCE(SUM(t.amount_cents), 0) INTO v_hist_personal_out
      FROM public.transactions t
      WHERE t.household_id = v_household_id
        AND t.scope = 'PERSONAL'
        AND t.owner_id = rec.user_id
        AND t.type = 'DESPESA'
        AND t.billing_month >= v_three_months_ago
        AND t.billing_month < v_current_month;

      SELECT COALESCE(SUM(ts.share_cents), 0) INTO v_hist_shared_out
      FROM public.transaction_splits ts
      JOIN public.transactions t ON t.id = ts.transaction_id
      WHERE t.household_id = v_household_id
        AND t.scope = 'SHARED'
        AND t.type = 'DESPESA'
        AND ts.person_id = v_person_id
        AND t.billing_month >= v_three_months_ago
        AND t.billing_month < v_current_month;

      v_surplus := GREATEST(0, ROUND((v_hist_in - v_hist_personal_out - v_hist_shared_out)::numeric / v_closed_months)::bigint);
    ELSE
      -- 1º Mês: Combina itens fixos ativos (recurring_items) e/ou movimentação atual do mês
      SELECT COALESCE(SUM(
        CASE
          WHEN r.scope = 'PERSONAL' AND r.owner_id = rec.user_id THEN r.amount_cents
          WHEN r.scope = 'SHARED' THEN ROUND(r.amount_cents::numeric / v_couple_count)::bigint
          ELSE 0
        END
      ), 0) INTO v_rec_in
      FROM public.recurring_items r
      WHERE r.household_id = v_household_id
        AND r.is_active = true
        AND r.type = 'RECEITA'
        AND public.is_recurring_active_in_month(r.installment_total, r.start_month, v_current_month);

      SELECT COALESCE(SUM(
        CASE
          WHEN r.scope = 'PERSONAL' AND r.owner_id = rec.user_id THEN r.amount_cents
          WHEN r.scope = 'SHARED' THEN ROUND(r.amount_cents::numeric / v_couple_count)::bigint
          ELSE 0
        END
      ), 0) INTO v_rec_out
      FROM public.recurring_items r
      WHERE r.household_id = v_household_id
        AND r.is_active = true
        AND r.type = 'DESPESA'
        AND public.is_recurring_active_in_month(r.installment_total, r.start_month, v_current_month);

      -- Saldo líquido já lançado no mês atual (caso ainda não tenha cadastrado salários em fixos)
      SELECT COALESCE(SUM(
        CASE
          WHEN t.scope = 'PERSONAL' AND t.owner_id = rec.user_id THEN t.amount_cents
          WHEN t.scope = 'SHARED' THEN COALESCE(
            (SELECT ts.share_cents FROM public.transaction_splits ts WHERE ts.transaction_id = t.id AND ts.person_id = v_person_id),
            ROUND(t.amount_cents::numeric / v_couple_count)::bigint
          )
          ELSE 0
        END
      ), 0) INTO v_curr_in
      FROM public.transactions t
      WHERE t.household_id = v_household_id
        AND t.type = 'RECEITA'
        AND t.billing_month = v_current_month;

      SELECT
        COALESCE((
          SELECT SUM(t.amount_cents)
          FROM public.transactions t
          WHERE t.household_id = v_household_id
            AND t.scope = 'PERSONAL'
            AND t.owner_id = rec.user_id
            AND t.type = 'DESPESA'
            AND t.billing_month = v_current_month
        ), 0)
        +
        COALESCE((
          SELECT SUM(ts.share_cents)
          FROM public.transaction_splits ts
          JOIN public.transactions t ON t.id = ts.transaction_id
          WHERE t.household_id = v_household_id
            AND t.scope = 'SHARED'
            AND t.type = 'DESPESA'
            AND ts.person_id = v_person_id
            AND t.billing_month = v_current_month
        ), 0)
      INTO v_curr_out;

      v_surplus := GREATEST(
        0,
        GREATEST(v_rec_in, v_curr_in) - GREATEST(v_rec_out, v_curr_out)
      );
    END IF;

    user_id := rec.user_id;
    display_name := rec.display_name;
    avatar_initial := rec.avatar_initial;
    estimated_monthly_surplus_cents := COALESCE(v_surplus, 0);
    RETURN NEXT;
  END LOOP;
END;
$$;

GRANT EXECUTE ON FUNCTION public.bootstrap_user_workspace(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.join_household_by_code(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_household_goal_capacity() TO authenticated;

-- ============================================================================
-- 5. REALTIME (ATUALIZAÇÃO AO VIVO ENTRE OS DOIS CELULARES DO CASAL)
-- ============================================================================

DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'categories',
    'transactions',
    'transaction_splits',
    'recurring_items',
    'credit_cards',
    'people',
    'savings_goals',
    'goal_contributions'
  ]
  LOOP
    IF NOT EXISTS (
      SELECT 1
      FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = tbl
    ) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', tbl);
    END IF;
  END LOOP;
END $$;
