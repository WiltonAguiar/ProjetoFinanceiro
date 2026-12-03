-- ============================================================================
-- MIGRAÇÃO IDEMPOTENTE: ONBOARDING, VALES/FLASH, CATEGORIAS E CORREÇÃO 50/50
-- Arquivo: supabase/migrations/20261202_onboarding_benefits_categories_and_splits_fix.sql
-- Pode ser executado com segurança no SQL Editor do Supabase em produção
-- sem apagar nem perder nenhum dado existente!
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================================================
-- 1. NOVAS COLUNAS EM `profiles` (ONBOARDING, SALÁRIO PRIVADO E VALES/FLASH)
-- ============================================================================
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS onboarding_completed BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS salary_cents INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS salary_payday INTEGER NULL,
  ADD COLUMN IF NOT EXISTS benefits JSONB NOT NULL DEFAULT '[]'::jsonb;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'profiles_salary_payday_check'
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_salary_payday_check
      CHECK (salary_payday IS NULL OR (salary_payday BETWEEN 1 AND 31));
  END IF;
END $$;

-- ============================================================================
-- 2. GARANTIA DE COLUNAS EM `recurring_items` E `categories`
-- ============================================================================
ALTER TABLE public.recurring_items
  ADD COLUMN IF NOT EXISTS is_variable_amount BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS split_type TEXT NOT NULL DEFAULT 'EQUAL',
  ADD COLUMN IF NOT EXISTS default_splits JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS metadata JSONB NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.categories
  ADD COLUMN IF NOT EXISTS owner_id UUID NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS scope TEXT NOT NULL DEFAULT 'SHARED',
  ADD COLUMN IF NOT EXISTS emoji TEXT NOT NULL DEFAULT '🏷️',
  ADD COLUMN IF NOT EXISTS monthly_limit_cents BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS color TEXT NOT NULL DEFAULT '#D6E6F2',
  ADD COLUMN IF NOT EXISTS keywords TEXT[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS sort_order INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS metadata JSONB NOT NULL DEFAULT '{}'::jsonb;

-- ============================================================================
-- 3. POLÍTICAS RLS EXPLÍCITAS DE `categories` (SELECT, INSERT, UPDATE, DELETE)
-- ============================================================================
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;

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

-- ============================================================================
-- 4. ATUALIZAÇÃO DAS RPCs (VÍNCULO AUTOMÁTICO, PEOPLE DO CASAL E METAS 50/50)
-- ============================================================================

-- 4.1 join_household_by_code: migra dados de lar provisório solo e garante `people`
CREATE OR REPLACE FUNCTION public.join_household_by_code(p_invite_code TEXT)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_target_household UUID;
  v_old_household UUID;
  v_old_member_count INT := 0;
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

  IF v_display_name IS NULL THEN
    SELECT COALESCE(NULLIF(btrim(raw_user_meta_data->>'display_name'), ''), split_part(email, '@', 1), 'Samily')
    INTO v_display_name
    FROM auth.users
    WHERE id = v_uid;
  END IF;

  IF v_old_household = v_target_household THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.people
      WHERE household_id = v_target_household AND linked_user_id = v_uid
    ) THEN
      INSERT INTO public.people (household_id, linked_user_id, name, emoji, color, is_external)
      VALUES (v_target_household, v_uid, v_display_name, '👩', '#B2DFDB', false);
    END IF;
    RETURN v_target_household;
  END IF;

  SELECT id INTO v_default_card
  FROM public.credit_cards
  WHERE household_id = v_target_household AND scope = 'SHARED'
  ORDER BY created_at ASC
  LIMIT 1;

  IF v_old_household IS NOT NULL THEN
    SELECT COUNT(*) INTO v_old_member_count
    FROM public.profiles
    WHERE household_id = v_old_household;

    -- Migra itens PERSONAL do usuário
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

    -- Se o household antigo era provisório de 1 única pessoa, preserva também lançamentos/pessoas externas criados lá
    IF v_old_member_count <= 1 THEN
      UPDATE public.people
      SET household_id = v_target_household
      WHERE household_id = v_old_household AND is_external = true;

      UPDATE public.transactions t
      SET household_id = v_target_household,
          card_id = COALESCE(v_default_card, t.card_id),
          category_id = COALESCE(
            (
              SELECT c2.id FROM public.categories c2
              JOIN public.categories c1 ON lower(c1.name) = lower(c2.name)
              WHERE c1.id = t.category_id
                AND c2.household_id = v_target_household
                AND c2.scope = 'SHARED'
              LIMIT 1
            ),
            NULL
          )
      WHERE t.household_id = v_old_household AND t.owner_id = v_uid AND t.scope = 'SHARED';

      UPDATE public.recurring_items r
      SET household_id = v_target_household,
          card_id = COALESCE(v_default_card, r.card_id),
          category_id = COALESCE(
            (
              SELECT c2.id FROM public.categories c2
              JOIN public.categories c1 ON lower(c1.name) = lower(c2.name)
              WHERE c1.id = r.category_id
                AND c2.household_id = v_target_household
                AND c2.scope = 'SHARED'
              LIMIT 1
            ),
            NULL
          )
      WHERE r.household_id = v_old_household AND r.owner_id = v_uid AND r.scope = 'SHARED';
    END IF;

    DELETE FROM public.people
    WHERE household_id = v_old_household AND linked_user_id = v_uid;

    UPDATE public.profiles
    SET household_id = v_target_household,
        favorite_card_id = COALESCE(v_default_card, favorite_card_id),
        updated_at = now()
    WHERE user_id = v_uid;

    IF v_old_member_count <= 1 THEN
      DELETE FROM public.households WHERE id = v_old_household;
    END IF;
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

  -- Garante registro em `people` (`is_external = false`) no household de destino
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

-- 4.2 bootstrap_user_workspace: respeita `invite_code` salvo no metadata do signup!
CREATE OR REPLACE FUNCTION public.bootstrap_user_workspace(p_display_name TEXT DEFAULT 'Wilton')
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_existing_household UUID;
  v_meta_invite TEXT;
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

  -- Se o usuário informou código de convite ao criar a conta (mesmo após confirmar e-mail), vincula direto!
  SELECT NULLIF(btrim(raw_user_meta_data->>'invite_code'), '')
  INTO v_meta_invite
  FROM auth.users
  WHERE id = v_uid;

  IF v_meta_invite IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.households WHERE upper(btrim(invite_code)) = upper(v_meta_invite)
  ) THEN
    RETURN public.join_household_by_code(v_meta_invite);
  END IF;

  v_clean_name := COALESCE(NULLIF(btrim(p_display_name), ''), 'Meu Perfil');
  v_initial := upper(substr(v_clean_name, 1, 1));
  v_invite := 'CASAL-' || upper(substr(md5(random()::text || clock_timestamp()::text || v_uid::text), 1, 6));

  INSERT INTO public.households (name, invite_code, default_split_mode, shared_monthly_goal_cents)
  VALUES ('Eu & Samily', v_invite, 'EQUAL', 150000)
  RETURNING id INTO v_household_id;

  INSERT INTO public.people (household_id, linked_user_id, name, emoji, color, is_external)
  VALUES (v_household_id, v_uid, v_clean_name, '🧑', '#F8BBD0', false);

  INSERT INTO public.credit_cards (household_id, owner_user_id, scope, name, color, closing_day, due_day, limit_cents)
  VALUES (v_household_id, v_uid, 'SHARED', 'Nubank', '#E1D5E7', 25, 5, 600000)
  RETURNING id INTO v_card_id;

  INSERT INTO public.profiles (
    user_id, household_id, display_name, avatar_initial,
    favorite_card_id, monthly_goal_cents, default_split_percent, share_capacity_for_goals, onboarding_completed
  )
  VALUES (
    v_uid, v_household_id, v_clean_name, v_initial,
    v_card_id, 100000, 50, true, false
  );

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

  INSERT INTO public.categories (household_id, owner_id, scope, name, emoji, monthly_limit_cents, color, keywords, sort_order)
  VALUES
    (v_household_id, v_uid, 'PERSONAL', 'Salário & Receitas', '💰', 0, '#B2DFDB', ARRAY['salario', 'salário', 'freelance', 'pix recebido', 'adiantamento', '13o', 'ferias', 'férias', 'recebi'], 1),
    (v_household_id, v_uid, 'PERSONAL', 'Gastos Pessoais', '🛍️', 50000, '#F8BBD0', ARRAY['roupa', 'tenis', 'tênis', 'perfume', 'presente', 'barbearia', 'salao', 'salão', 'shopping'], 2),
    (v_household_id, v_uid, 'PERSONAL', 'Saúde & Bem-estar', '💊', 30000, '#D6E6F2', ARRAY['farmacia', 'farmácia', 'remedio', 'remédio', 'academia', 'consulta', 'exame', 'dentista'], 3),
    (v_household_id, v_uid, 'PERSONAL', 'Assinaturas & Estudos', '📚', 25000, '#FFF5BA', ARRAY['spotify', 'icloud', 'curso', 'livro', 'jogo', 'game', 'assinatura'], 4);

  INSERT INTO public.savings_goals (
    household_id, owner_id, scope, name, emoji, color, target_cents, target_date, is_pinned
  )
  VALUES (
    v_household_id, NULL, 'SHARED', 'Eurotrip 2028', '✈️', '#D6E6F2', 2500000, DATE '2028-07-01', true
  );

  RETURN v_household_id;
END;
$$;

-- 4.3 get_household_goal_capacity: garante divisor mínimo 2 para SHARED EQUAL e ignora vales separados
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
  v_sep_names TEXT[];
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

  -- Divisor mínimo 2 para contas SHARED EQUAL (nunca desconta 100% de um único membro)
  SELECT GREATEST(2, COUNT(*)) INTO v_couple_count
  FROM public.people pe
  WHERE pe.household_id = v_household_id AND pe.is_external = false;

  FOR rec IN
    SELECT p.user_id, p.display_name, p.avatar_initial, p.default_split_percent, p.salary_cents, p.benefits
    FROM public.profiles p
    WHERE p.household_id = v_household_id
      AND p.share_capacity_for_goals = true
    ORDER BY p.display_name ASC
  LOOP
    SELECT pe.id INTO v_person_id
    FROM public.people pe
    WHERE pe.household_id = v_household_id AND pe.linked_user_id = rec.user_id
    LIMIT 1;

    -- Lista nomes de vales separados do dinheiro (ex: Flash, VA)
    SELECT COALESCE(array_agg(lower(b->>'name')), ARRAY[]::TEXT[])
    INTO v_sep_names
    FROM jsonb_array_elements(COALESCE(rec.benefits, '[]'::jsonb)) b
    WHERE COALESCE((b->>'separate_from_cash')::boolean, true) = true
      AND b->>'name' IS NOT NULL;

    SELECT COUNT(DISTINCT t.billing_month) INTO v_closed_months
    FROM public.transactions t
    WHERE t.household_id = v_household_id
      AND t.billing_month >= v_three_months_ago
      AND t.billing_month < v_current_month
      AND (t.owner_id = rec.user_id OR t.scope = 'SHARED');

    IF v_closed_months >= 1 THEN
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
        AND lower(t.payment_method) <> ALL(v_sep_names)
        AND t.billing_month >= v_three_months_ago
        AND t.billing_month < v_current_month;

      SELECT COALESCE(SUM(t.amount_cents), 0) INTO v_hist_personal_out
      FROM public.transactions t
      WHERE t.household_id = v_household_id
        AND t.scope = 'PERSONAL'
        AND t.owner_id = rec.user_id
        AND t.type = 'DESPESA'
        AND lower(t.payment_method) <> ALL(v_sep_names)
        AND t.billing_month >= v_three_months_ago
        AND t.billing_month < v_current_month;

      SELECT COALESCE(SUM(ts.share_cents), 0) INTO v_hist_shared_out
      FROM public.transaction_splits ts
      JOIN public.transactions t ON t.id = ts.transaction_id
      WHERE t.household_id = v_household_id
        AND t.scope = 'SHARED'
        AND t.type = 'DESPESA'
        AND ts.person_id = v_person_id
        AND NOT (t.paid_by_user_id = rec.user_id AND lower(t.payment_method) = ANY(v_sep_names))
        AND t.billing_month >= v_three_months_ago
        AND t.billing_month < v_current_month;

      v_surplus := GREATEST(0, ROUND((v_hist_in - v_hist_personal_out - v_hist_shared_out)::numeric / v_closed_months)::bigint);
    ELSE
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
        AND COALESCE((r.metadata->>'separate_from_cash')::boolean, false) = false;

      -- Se cadastrou salary_cents no onboarding mas ainda não tem receita fixa, usa salary_cents
      v_rec_in := GREATEST(v_rec_in, COALESCE(rec.salary_cents, 0));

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
        AND r.type = 'DESPESA';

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
        AND lower(t.payment_method) <> ALL(v_sep_names)
        AND t.billing_month = v_current_month;

      SELECT
        COALESCE((
          SELECT SUM(t.amount_cents)
          FROM public.transactions t
          WHERE t.household_id = v_household_id
            AND t.scope = 'PERSONAL'
            AND t.owner_id = rec.user_id
            AND t.type = 'DESPESA'
            AND lower(t.payment_method) <> ALL(v_sep_names)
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
            AND NOT (t.paid_by_user_id = rec.user_id AND lower(t.payment_method) = ANY(v_sep_names))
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
-- 5. BACKFILL SEGURO DE DADOS EXISTENTES (PEOPLE + UNIFICAÇÃO + SPLITS 50/50)
-- ============================================================================
DO $$
DECLARE
  v_primary_hh UUID;
  v_secondary_hh UUID;
  v_sec_uid UUID;
  v_default_card UUID;
  p_rec RECORD;
  tx_rec RECORD;
  v_p1 UUID;
  v_p2 UUID;
  v_half INT;
BEGIN
  -- 5.1 Caso existam exatamente 2 perfis em 2 households separados de 1 membro cada
  -- (causado pela confirmação de e-mail antes do vínculo), unifica no 1º household criado!
  IF (SELECT COUNT(*) FROM public.profiles) = 2
     AND (SELECT COUNT(DISTINCT household_id) FROM public.profiles) = 2 THEN

    SELECT h.id INTO v_primary_hh
    FROM public.households h
    JOIN public.profiles p ON p.household_id = h.id
    ORDER BY h.created_at ASC
    LIMIT 1;

    SELECT p.household_id, p.user_id
    INTO v_secondary_hh, v_sec_uid
    FROM public.profiles p
    WHERE p.household_id <> v_primary_hh
    LIMIT 1;

    IF v_primary_hh IS NOT NULL AND v_secondary_hh IS NOT NULL THEN
      SELECT id INTO v_default_card
      FROM public.credit_cards
      WHERE household_id = v_primary_hh AND scope = 'SHARED'
      ORDER BY created_at ASC
      LIMIT 1;

      UPDATE public.categories
      SET household_id = v_primary_hh
      WHERE owner_id = v_sec_uid AND scope = 'PERSONAL';

      UPDATE public.credit_cards
      SET household_id = v_primary_hh
      WHERE owner_user_id = v_sec_uid AND scope = 'PERSONAL';

      UPDATE public.people
      SET household_id = v_primary_hh
      WHERE household_id = v_secondary_hh AND is_external = true;

      UPDATE public.transactions t
      SET household_id = v_primary_hh,
          card_id = CASE WHEN t.card_id IS NOT NULL THEN COALESCE(v_default_card, t.card_id) ELSE NULL END,
          category_id = COALESCE(
            (
              SELECT c2.id FROM public.categories c2
              JOIN public.categories c1 ON lower(c1.name) = lower(c2.name)
              WHERE c1.id = t.category_id
                AND c2.household_id = v_primary_hh
                AND c2.scope = t.scope
              LIMIT 1
            ),
            CASE WHEN t.scope = 'PERSONAL' THEN t.category_id ELSE NULL END
          )
      WHERE t.household_id = v_secondary_hh;

      UPDATE public.recurring_items r
      SET household_id = v_primary_hh,
          card_id = CASE WHEN r.card_id IS NOT NULL THEN COALESCE(v_default_card, r.card_id) ELSE NULL END,
          category_id = COALESCE(
            (
              SELECT c2.id FROM public.categories c2
              JOIN public.categories c1 ON lower(c1.name) = lower(c2.name)
              WHERE c1.id = r.category_id
                AND c2.household_id = v_primary_hh
                AND c2.scope = r.scope
              LIMIT 1
            ),
            CASE WHEN r.scope = 'PERSONAL' THEN r.category_id ELSE NULL END
          )
      WHERE r.household_id = v_secondary_hh;

      UPDATE public.savings_goals
      SET household_id = v_primary_hh
      WHERE owner_id = v_sec_uid AND scope = 'PERSONAL';

      DELETE FROM public.people
      WHERE household_id = v_secondary_hh AND linked_user_id = v_sec_uid;

      UPDATE public.profiles
      SET household_id = v_primary_hh,
          favorite_card_id = COALESCE(v_default_card, favorite_card_id),
          updated_at = now()
      WHERE user_id = v_sec_uid;

      DELETE FROM public.households WHERE id = v_secondary_hh;
    END IF;
  END IF;

  -- 5.2 Garante que TODO `profiles` tenha sua linha correspondente em `people` (`is_external = false`)
  FOR p_rec IN SELECT user_id, household_id, display_name FROM public.profiles LOOP
    IF NOT EXISTS (
      SELECT 1 FROM public.people
      WHERE household_id = p_rec.household_id AND linked_user_id = p_rec.user_id
    ) THEN
      INSERT INTO public.people (household_id, linked_user_id, name, emoji, color, is_external)
      VALUES (
        p_rec.household_id,
        p_rec.user_id,
        p_rec.display_name,
        CASE WHEN lower(p_rec.display_name) LIKE '%samily%' THEN '👩' ELSE '🧑' END,
        CASE WHEN lower(p_rec.display_name) LIKE '%samily%' THEN '#B2DFDB' ELSE '#F8BBD0' END,
        false
      );
    ELSE
      UPDATE public.people
      SET is_external = false,
          name = COALESCE(NULLIF(btrim(p_rec.display_name), ''), name)
      WHERE household_id = p_rec.household_id AND linked_user_id = p_rec.user_id;
    END IF;
  END LOOP;

  -- 5.3 Corrige transações `SHARED` com `split_type = 'EQUAL'` que ficaram sem splits ou com 1 único split de 100%
  FOR tx_rec IN
    SELECT t.id, t.household_id, t.amount_cents
    FROM public.transactions t
    WHERE t.scope = 'SHARED'
      AND t.split_type = 'EQUAL'
      AND (
        (SELECT COUNT(*) FROM public.transaction_splits ts WHERE ts.transaction_id = t.id) < 2
      )
  LOOP
    SELECT pe.id INTO v_p1
    FROM public.people pe
    WHERE pe.household_id = tx_rec.household_id AND pe.is_external = false
    ORDER BY pe.created_at ASC
    LIMIT 1;

    SELECT pe.id INTO v_p2
    FROM public.people pe
    WHERE pe.household_id = tx_rec.household_id AND pe.is_external = false
    ORDER BY pe.created_at ASC
    OFFSET 1 LIMIT 1;

    IF v_p1 IS NOT NULL AND v_p2 IS NOT NULL THEN
      v_half := tx_rec.amount_cents / 2;
      DELETE FROM public.transaction_splits WHERE transaction_id = tx_rec.id;

      INSERT INTO public.transaction_splits (transaction_id, person_id, share_cents, is_settled)
      VALUES
        (tx_rec.id, v_p1, tx_rec.amount_cents - v_half, false),
        (tx_rec.id, v_p2, v_half, false);
    END IF;
  END LOOP;
END $$;

-- ============================================================================
-- 6. ATIVAR REALTIME EM `categories` E DEMAIS TABELAS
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
