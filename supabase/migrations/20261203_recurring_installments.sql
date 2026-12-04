-- ============================================================================
-- MIGRAÇÃO IDEMPOTENTE: SUPORTE A CONTAS FIXAS PARCELADAS (`installment_total` & `start_month`)
-- Arquivo: supabase/migrations/20261203_recurring_installments.sql
-- ============================================================================

-- 1. Novas colunas opcionais em `recurring_items`
ALTER TABLE public.recurring_items
  ADD COLUMN IF NOT EXISTS installment_total INTEGER NULL,
  ADD COLUMN IF NOT EXISTS start_month TEXT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'recurring_items_installment_total_check'
  ) THEN
    ALTER TABLE public.recurring_items
      ADD CONSTRAINT recurring_items_installment_total_check
      CHECK (installment_total IS NULL OR installment_total >= 1);
  END IF;
END $$;

-- 2. Função auxiliar pura em SQL para saber se um item fixo está vigente em determinado YYYY-MM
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

-- 3. Atualiza `get_household_goal_capacity` para considerar apenas fixos vigentes no mês atual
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
        AND COALESCE((r.metadata->>'separate_from_cash')::boolean, false) = false
        AND public.is_recurring_active_in_month(r.installment_total, r.start_month, v_current_month);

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
        AND r.type = 'DESPESA'
        AND public.is_recurring_active_in_month(r.installment_total, r.start_month, v_current_month);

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

GRANT EXECUTE ON FUNCTION public.is_recurring_active_in_month(INTEGER, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_household_goal_capacity() TO authenticated;
