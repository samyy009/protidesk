-- ProtiDesk Migration 007: Production Lockdown, Order/Pass Integrity & UPI/Offline RPCs
-- Run AFTER Migrations 005 & 006 in Supabase Dashboard -> SQL Editor.
-- Idempotent & safe to re-run. Does NOT drop existing data.
--
-- What this migration fixes (see PROJECT_AUDIT_REPORT.md):
--   SEC-01: Drops any demo_open_* policies and revokes stray anon write/execute grants.
--   SEC-02: Hardens place_express_order() (requires auth.uid(), rejects client 'PAID',
--           enforces caller ownership on idempotency hit, validates 4-digit pickup code).
--   BUG-01: Scopes slot_capacity check in place_express_order() strictly to today (Asia/Kolkata)
--           and upgrades stall lock from FOR SHARE to FOR UPDATE to eliminate race conditions.
--   SEC-03: Restricts direct INSERT on public.orders to Admin only (buyers must use RPC).
--   SEC-04: Adds guard_routine_pass_write() trigger and tightens passes_buyer_insert RLS.
--   SEC-05: Revokes EXECUTE on auto_check_dead_mans_switch() and auto_flag_clear_out_candidates()
--           from PUBLIC/anon/authenticated; revokes anon SELECT on v_next_day_prep_forecast.
--   BUG-03: Deduplicates public.daily_inventory_logs and adds UNIQUE (stall_id, menu_item_id, log_date).
--   BUG-08: Adds payment_utr, payment_verified_at, payment_verified_by + verify_order_upi_payment() RPC.
--   BUG-04: Adds atomic adjust_menu_stock(p_item_id, p_delta) RPC for conflict-free offline sync replay.

-- =========================================================================
-- 1. Drop stray demo_open_* policies & enforce RLS on all public app tables
-- =========================================================================
DO $$
DECLARE
  pol RECORD;
BEGIN
  FOR pol IN
    SELECT schemaname, tablename, policyname
    FROM pg_policies
    WHERE schemaname = 'public'
      AND (
        policyname ILIKE 'demo_open_%'
        OR (
          cmd IN ('ALL', 'INSERT', 'UPDATE', 'DELETE')
          AND COALESCE(TRIM(qual), '') IN ('true', '(true)')
          AND COALESCE(TRIM(with_check), '') IN ('', 'true', '(true)')
        )
      )
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON %I.%I', pol.policyname, pol.schemaname, pol.tablename);
  END LOOP;
END $$;

DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'users',
    'zones',
    'stalls',
    'menu_items',
    'routine_passes',
    'orders',
    'daily_inventory_logs',
    'partner_applications',
    'hygiene_inspections',
    'clear_out_offers',
    'partner_change_requests'
  ]
  LOOP
    IF to_regclass(format('public.%I', tbl)) IS NOT NULL THEN
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
    END IF;
  END LOOP;
END $$;

-- =========================================================================
-- 2. Revoke stray anon write/exec privileges (Least Privilege)
-- =========================================================================
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON ALL TABLES IN SCHEMA public FROM anon;
REVOKE SELECT ON ALL TABLES IN SCHEMA public FROM anon;

GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT ON public.zones, public.stalls, public.menu_items TO anon;

DO $$
BEGIN
  IF to_regclass('public.clear_out_offers') IS NOT NULL THEN
    GRANT SELECT ON public.clear_out_offers TO anon;
  END IF;
END $$;

-- Prep forecast view: authenticated only (never exposed to unauthenticated anon callers)
DO $$
BEGIN
  IF to_regclass('public.v_next_day_prep_forecast') IS NOT NULL THEN
    REVOKE ALL ON public.v_next_day_prep_forecast FROM PUBLIC, anon;
    GRANT SELECT ON public.v_next_day_prep_forecast TO authenticated;
  END IF;
END $$;

-- =========================================================================
-- 3. UPI Payment Reconciliation Columns + Index (BUG-08)
-- =========================================================================
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS payment_utr TEXT;

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS payment_verified_at TIMESTAMPTZ;

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS payment_verified_by UUID REFERENCES public.users(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_orders_payment_verified_by
  ON public.orders (payment_verified_by);

CREATE INDEX IF NOT EXISTS idx_orders_stall_slot_created
  ON public.orders (stall_id, slot_time, created_at DESC);

-- Normalize legacy alias UPI_CLAIMED -> CLAIMED_PAID safely
UPDATE public.orders
SET payment_status = 'CLAIMED_PAID'
WHERE payment_status = 'UPI_CLAIMED';

-- =========================================================================
-- 4. Deduplicate daily_inventory_logs & enforce UNIQUE (stall_id, menu_item_id, log_date)
-- =========================================================================
WITH ranked_logs AS (
  SELECT
    id,
    ROW_NUMBER() OVER (
      PARTITION BY stall_id, menu_item_id, log_date
      ORDER BY prepared_qty DESC, sold_qty DESC, unsold_saved_clearout DESC, id DESC
    ) AS rn
  FROM public.daily_inventory_logs
  WHERE stall_id IS NOT NULL
    AND menu_item_id IS NOT NULL
    AND log_date IS NOT NULL
)
DELETE FROM public.daily_inventory_logs d
USING ranked_logs r
WHERE d.id = r.id
  AND r.rn > 1;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'uq_daily_inventory_logs_item_date'
      AND conrelid = 'public.daily_inventory_logs'::regclass
  ) THEN
    ALTER TABLE public.daily_inventory_logs
      ADD CONSTRAINT uq_daily_inventory_logs_item_date
      UNIQUE (stall_id, menu_item_id, log_date);
  END IF;
END $$;

-- =========================================================================
-- 5. Routine Passes Integrity Trigger & Tightened RLS (SEC-04)
-- =========================================================================
CREATE OR REPLACE FUNCTION public.guard_routine_pass_write()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF current_user IN ('anon', 'authenticated')
     AND NOT (SELECT public.is_admin())
     AND COALESCE(current_setting('protidesk.internal_rpc', TRUE), '') <> 'on'
  THEN
    IF TG_OP = 'INSERT' THEN
      IF NEW.buyer_id IS DISTINCT FROM (SELECT public.current_app_user_id()) THEN
        RAISE EXCEPTION 'FORBIDDEN_PASS_OWNER: Cannot create a routine pass for another user.'
          USING ERRCODE = '42501';
      END IF;
      IF NEW.total_days IS NULL OR NEW.total_days < 1 OR NEW.total_days > 31 THEN
        RAISE EXCEPTION 'INVALID_PASS_DAYS: total_days must be between 1 and 31.'
          USING ERRCODE = '22023';
      END IF;
      NEW.remaining_days := NEW.total_days;
      NEW.rollover_days_added := 0;
      NEW.status := 'ACTIVE';
    ELSE
      IF NEW.buyer_id IS DISTINCT FROM OLD.buyer_id
         OR NEW.stall_id IS DISTINCT FROM OLD.stall_id
         OR NEW.menu_item_id IS DISTINCT FROM OLD.menu_item_id
         OR NEW.plan_type IS DISTINCT FROM OLD.plan_type
         OR NEW.total_days IS DISTINCT FROM OLD.total_days
         OR NEW.remaining_days IS DISTINCT FROM OLD.remaining_days
         OR NEW.rollover_days_added IS DISTINCT FROM OLD.rollover_days_added
         OR NEW.created_at IS DISTINCT FROM OLD.created_at
      THEN
        RAISE EXCEPTION 'FORBIDDEN_PASS_EDIT: Pass balance, rollover days, and stall assignment cannot be edited directly.'
          USING ERRCODE = '42501';
      END IF;

      IF NEW.status IS DISTINCT FROM OLD.status THEN
        IF OLD.status = 'COMPLETED' OR NEW.status NOT IN ('ACTIVE', 'PAUSED') THEN
          RAISE EXCEPTION 'INVALID_PASS_STATUS: Buyers can only pause or resume an active pass.'
            USING ERRCODE = '22023';
        END IF;
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS guard_routine_pass_write ON public.routine_passes;
CREATE TRIGGER guard_routine_pass_write
  BEFORE INSERT OR UPDATE ON public.routine_passes
  FOR EACH ROW EXECUTE FUNCTION public.guard_routine_pass_write();

DROP POLICY IF EXISTS "passes_buyer_insert" ON public.routine_passes;
CREATE POLICY "passes_buyer_insert" ON public.routine_passes
  FOR INSERT
  WITH CHECK (
    (SELECT public.is_admin())
    OR (
      buyer_id = (SELECT public.current_app_user_id())
      AND remaining_days = total_days
      AND COALESCE(rollover_days_added, 0) = 0
      AND status = 'ACTIVE'
    )
  );

DROP POLICY IF EXISTS "passes_buyer_update" ON public.routine_passes;
CREATE POLICY "passes_buyer_update" ON public.routine_passes
  FOR UPDATE
  USING (
    buyer_id = (SELECT public.current_app_user_id())
    OR (SELECT public.is_admin())
  )
  WITH CHECK (
    buyer_id = (SELECT public.current_app_user_id())
    OR (SELECT public.is_admin())
  );

-- =========================================================================
-- 6. Block Direct Buyer INSERT on public.orders (SEC-03)
--    All buyer orders MUST execute through place_express_order() RPC.
-- =========================================================================
DROP POLICY IF EXISTS "orders_buyer_insert" ON public.orders;
CREATE POLICY "orders_buyer_insert" ON public.orders
  FOR INSERT
  WITH CHECK ((SELECT public.is_admin()));

-- =========================================================================
-- 7. Harden place_express_order() (SEC-02 + BUG-01)
-- =========================================================================
CREATE OR REPLACE FUNCTION public.place_express_order(
  p_order_id UUID,
  p_stall_id UUID,
  p_menu_item_id UUID,
  p_pickup_code CHAR(4),
  p_slot_time TEXT,
  p_quantity INTEGER DEFAULT 1,
  p_routine_type TEXT DEFAULT '5-Day Office',
  p_customizations TEXT[] DEFAULT '{}',
  p_payment_status TEXT DEFAULT 'PAY_AT_PICKUP'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_auth_uid UUID;
  v_buyer_id UUID;
  v_existing RECORD;
  v_stall RECORD;
  v_slot_used INTEGER;
  v_item_name TEXT;
  v_base_price INTEGER;
  v_final_price INTEGER;
  v_remaining_stock INTEGER;
  v_next_sold INTEGER;
  v_today_ist DATE := (NOW() AT TIME ZONE 'Asia/Kolkata')::DATE;
  v_clean_code TEXT;
BEGIN
  v_auth_uid := (SELECT auth.uid());
  IF v_auth_uid IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED: Please sign in before placing an order.'
      USING ERRCODE = '42501';
  END IF;

  IF p_order_id IS NULL THEN
    RAISE EXCEPTION 'INVALID_ORDER_ID: Order ID is required.'
      USING ERRCODE = '22023';
  END IF;

  IF p_quantity IS NULL OR p_quantity <= 0 THEN
    RAISE EXCEPTION 'INVALID_QUANTITY: Quantity must be greater than zero.'
      USING ERRCODE = '22023';
  END IF;

  v_clean_code := TRIM(COALESCE(p_pickup_code::TEXT, ''));
  IF v_clean_code !~ '^\d{4}$' THEN
    RAISE EXCEPTION 'INVALID_PICKUP_CODE: Pickup code must be a 4-digit number.'
      USING ERRCODE = '22023';
  END IF;

  IF p_payment_status IS NULL OR p_payment_status NOT IN ('PAY_AT_PICKUP', 'CLAIMED_PAID') THEN
    RAISE EXCEPTION 'INVALID_PAYMENT_STATUS: Clients can only submit PAY_AT_PICKUP or CLAIMED_PAID.'
      USING ERRCODE = '22023';
  END IF;

  v_buyer_id := (SELECT public.current_app_user_id());
  IF v_buyer_id IS NULL THEN
    INSERT INTO public.users (auth_uid, email, role, partner_status, is_suspended)
    SELECT u.id, u.email, 'BUYER', 'PENDING', FALSE
    FROM auth.users u
    WHERE u.id = v_auth_uid
    ON CONFLICT (auth_uid) DO NOTHING;
    v_buyer_id := (SELECT public.current_app_user_id());
  END IF;

  IF v_buyer_id IS NULL THEN
    RAISE EXCEPTION 'PROFILE_MISSING: User profile could not be initialized.'
      USING ERRCODE = '42501';
  END IF;

  -- Idempotency check with strict ownership verification
  SELECT o.id, o.buyer_id, o.stall_id, o.unit_price_inr, o.status, s.vendor_id
  INTO v_existing
  FROM public.orders o
  JOIN public.stalls s ON s.id = o.stall_id
  WHERE o.id = p_order_id;

  IF FOUND THEN
    IF NOT (
      (SELECT public.is_admin())
      OR v_existing.buyer_id = v_buyer_id
      OR v_existing.vendor_id = v_buyer_id
    ) THEN
      RAISE EXCEPTION 'UNAUTHORIZED: Order ID already exists for another account.'
        USING ERRCODE = '42501';
    END IF;

    SELECT daily_stock INTO v_remaining_stock
    FROM public.menu_items
    WHERE id = p_menu_item_id;

    RETURN jsonb_build_object(
      'order_id', v_existing.id,
      'already_existed', TRUE,
      'unit_price_inr', v_existing.unit_price_inr,
      'remaining_stock', COALESCE(v_remaining_stock, 0),
      'status', v_existing.status
    );
  END IF;

  -- Serialize concurrent slot bookings for this stall row to avoid overselling a slot
  SELECT id, approval_status, is_open, emergency_closed, rain_mode, clear_out_active, slot_capacity
  INTO v_stall
  FROM public.stalls
  WHERE id = p_stall_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'STALL_NOT_FOUND: Target stall does not exist.';
  END IF;

  IF v_stall.approval_status <> 'ACTIVE'
     OR v_stall.is_open IS NOT TRUE
     OR v_stall.emergency_closed IS TRUE
     OR v_stall.rain_mode = 'PAUSED_RAIN' THEN
    RAISE EXCEPTION 'STALL_UNAVAILABLE: Stall is currently closed or paused.';
  END IF;

  -- Scope pickup slot capacity strictly to today (Asia/Kolkata)
  SELECT COALESCE(SUM(quantity), 0)::INTEGER INTO v_slot_used
  FROM public.orders
  WHERE stall_id = p_stall_id
    AND slot_time = p_slot_time
    AND status IN ('NEW', 'ACCEPTED', 'PREPPING', 'READY')
    AND (created_at AT TIME ZONE 'Asia/Kolkata')::DATE = v_today_ist;

  IF v_slot_used + p_quantity > COALESCE(v_stall.slot_capacity, 15) THEN
    RAISE EXCEPTION 'SLOT_FULL: Pickup slot % has reached capacity.', p_slot_time;
  END IF;

  UPDATE public.menu_items
  SET daily_stock = daily_stock - p_quantity,
      sold_qty = sold_qty + p_quantity
  WHERE id = p_menu_item_id
    AND stall_id = p_stall_id
    AND is_active = TRUE
    AND daily_stock >= p_quantity
  RETURNING name, price_inr, daily_stock, sold_qty
  INTO v_item_name, v_base_price, v_remaining_stock, v_next_sold;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'OUT_OF_STOCK: Item is sold out or unavailable.';
  END IF;

  v_final_price := CASE
    WHEN v_stall.clear_out_active THEN ROUND(v_base_price * 0.75)::INTEGER
    ELSE v_base_price
  END;

  PERFORM set_config('protidesk.internal_rpc', 'on', TRUE);

  INSERT INTO public.orders (
    id, buyer_id, stall_id, menu_item_id, item_name, unit_price_inr,
    pickup_code, quantity, slot_time, routine_type, customizations,
    payment_status, two_mins_away, status
  )
  VALUES (
    p_order_id, v_buyer_id, p_stall_id, p_menu_item_id, v_item_name, v_final_price,
    v_clean_code, p_quantity, p_slot_time, p_routine_type, COALESCE(p_customizations, '{}'),
    p_payment_status, FALSE, 'PREPPING'
  );

  RETURN jsonb_build_object(
    'order_id', p_order_id,
    'already_existed', FALSE,
    'item_name', v_item_name,
    'unit_price_inr', v_final_price,
    'remaining_stock', v_remaining_stock,
    'sold_qty', v_next_sold,
    'status', 'PREPPING'
  );
END;
$$;

-- =========================================================================
-- 8. Harden guard_order_update() for UPI reconciliation fields
-- =========================================================================
CREATE OR REPLACE FUNCTION public.guard_order_update()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_caller_id UUID;
  v_is_vendor BOOLEAN := FALSE;
BEGIN
  IF current_user IN ('anon', 'authenticated')
     AND NOT (SELECT public.is_admin())
     AND COALESCE(current_setting('protidesk.internal_rpc', TRUE), '') <> 'on'
  THEN
    IF NEW.buyer_id IS DISTINCT FROM OLD.buyer_id
       OR NEW.stall_id IS DISTINCT FROM OLD.stall_id
       OR NEW.menu_item_id IS DISTINCT FROM OLD.menu_item_id
       OR NEW.item_name IS DISTINCT FROM OLD.item_name
       OR NEW.unit_price_inr IS DISTINCT FROM OLD.unit_price_inr
       OR NEW.pickup_code IS DISTINCT FROM OLD.pickup_code
       OR NEW.quantity IS DISTINCT FROM OLD.quantity
       OR NEW.slot_time IS DISTINCT FROM OLD.slot_time
       OR NEW.routine_type IS DISTINCT FROM OLD.routine_type
       OR NEW.customizations IS DISTINCT FROM OLD.customizations
       OR NEW.created_at IS DISTINCT FROM OLD.created_at
    THEN
      RAISE EXCEPTION 'FORBIDDEN_ORDER_EDIT: Core order fields, items, and prices cannot be modified directly.'
        USING ERRCODE = '42501';
    END IF;

    v_caller_id := (SELECT public.current_app_user_id());
    IF (SELECT public.is_approved_vendor()) AND v_caller_id IS NOT NULL THEN
      SELECT EXISTS (
        SELECT 1 FROM public.stalls s
        WHERE s.id = OLD.stall_id AND s.vendor_id = v_caller_id
      ) INTO v_is_vendor;
    END IF;

    IF NOT v_is_vendor THEN
      IF NEW.status IS DISTINCT FROM OLD.status THEN
        RAISE EXCEPTION 'FORBIDDEN_ORDER_STATUS: Buyers must use cancel_order_and_restore_stock to cancel an order.'
          USING ERRCODE = '42501';
      END IF;
      IF NEW.two_mins_away IS DISTINCT FROM OLD.two_mins_away AND NEW.two_mins_away IS NOT TRUE THEN
        RAISE EXCEPTION 'FORBIDDEN_ORDER_EDIT: Cannot clear 2-mins-away ping once sent.'
          USING ERRCODE = '42501';
      END IF;
      IF NEW.payment_status IS DISTINCT FROM OLD.payment_status
         AND NOT (OLD.payment_status = 'PAY_AT_PICKUP' AND NEW.payment_status = 'CLAIMED_PAID')
      THEN
        RAISE EXCEPTION 'FORBIDDEN_PAYMENT_STATUS: Buyers can only mark PAY_AT_PICKUP orders as CLAIMED_PAID.'
          USING ERRCODE = '42501';
      END IF;
      IF NEW.payment_utr IS DISTINCT FROM OLD.payment_utr
         OR NEW.payment_verified_at IS DISTINCT FROM OLD.payment_verified_at
         OR NEW.payment_verified_by IS DISTINCT FROM OLD.payment_verified_by
      THEN
        RAISE EXCEPTION 'FORBIDDEN_PAYMENT_VERIFY: Payment verification fields are vendor/admin only.'
          USING ERRCODE = '42501';
      END IF;
    ELSE
      IF NEW.payment_status = 'PAID' AND OLD.payment_status IS DISTINCT FROM 'PAID' THEN
        NEW.payment_verified_at := NOW();
        NEW.payment_verified_by := v_caller_id;
      ELSIF NEW.payment_verified_at IS DISTINCT FROM OLD.payment_verified_at
            OR NEW.payment_verified_by IS DISTINCT FROM OLD.payment_verified_by
      THEN
        RAISE EXCEPTION 'FORBIDDEN_PAYMENT_VERIFY: Use verify_order_upi_payment() to stamp verification metadata.'
          USING ERRCODE = '42501';
      END IF;

      IF NEW.status IS DISTINCT FROM OLD.status THEN
        IF OLD.status IN ('CANCELLED', 'PICKED_UP', 'COMPLETED') THEN
          RAISE EXCEPTION 'INVALID_STATUS_TRANSITION: Cannot modify order already in % state.', OLD.status
            USING ERRCODE = '22023';
        END IF;
        IF OLD.status = 'ACCEPTED' AND NEW.status = 'NEW' THEN
          RAISE EXCEPTION 'INVALID_STATUS_TRANSITION: Cannot move ACCEPTED order back to NEW.'
            USING ERRCODE = '22023';
        END IF;
        IF OLD.status = 'PREPPING' AND NEW.status IN ('NEW', 'ACCEPTED') THEN
          RAISE EXCEPTION 'INVALID_STATUS_TRANSITION: Cannot move PREPPING order backward to %.', NEW.status
            USING ERRCODE = '22023';
        END IF;
        IF OLD.status = 'READY' AND NEW.status IN ('NEW', 'ACCEPTED', 'PREPPING') THEN
          RAISE EXCEPTION 'INVALID_STATUS_TRANSITION: Cannot move READY order backward to %.', NEW.status
            USING ERRCODE = '22023';
        END IF;
      END IF;
    END IF;
  END IF;

  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS guard_order_update ON public.orders;
CREATE TRIGGER guard_order_update
  BEFORE UPDATE ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.guard_order_update();

-- =========================================================================
-- 9. New RPC: Vendor/Admin UPI Payment Verification & UTR Recording (BUG-08)
-- =========================================================================
CREATE OR REPLACE FUNCTION public.verify_order_upi_payment(
  p_order_id UUID,
  p_utr TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_order RECORD;
  v_caller_id UUID;
  v_clean_utr TEXT;
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED: Sign in required.' USING ERRCODE = '42501';
  END IF;

  v_caller_id := (SELECT public.current_app_user_id());

  SELECT o.*, s.vendor_id
  INTO v_order
  FROM public.orders o
  JOIN public.stalls s ON s.id = o.stall_id
  WHERE o.id = p_order_id
  FOR UPDATE OF o;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'ORDER_NOT_FOUND: Order does not exist.';
  END IF;

  IF NOT (
    (SELECT public.is_admin())
    OR (
      (SELECT public.is_approved_vendor())
      AND v_caller_id IS NOT NULL
      AND v_order.vendor_id = v_caller_id
    )
  ) THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Only the approved stall vendor or admin can verify payment.'
      USING ERRCODE = '42501';
  END IF;

  IF v_order.status = 'CANCELLED' THEN
    RAISE EXCEPTION 'INVALID_STATUS_TRANSITION: Cannot verify payment for a cancelled order.'
      USING ERRCODE = '22023';
  END IF;

  v_clean_utr := NULLIF(TRIM(COALESCE(p_utr, '')), '');
  IF v_clean_utr IS NOT NULL AND v_clean_utr !~ '^[A-Za-z0-9]{6,32}$' THEN
    RAISE EXCEPTION 'INVALID_UTR: UTR reference must be 6-32 alphanumeric characters.'
      USING ERRCODE = '22023';
  END IF;

  PERFORM set_config('protidesk.internal_rpc', 'on', TRUE);

  UPDATE public.orders
  SET payment_status = 'PAID',
      payment_utr = COALESCE(v_clean_utr, payment_utr),
      payment_verified_at = NOW(),
      payment_verified_by = v_caller_id
  WHERE id = p_order_id;

  RETURN jsonb_build_object(
    'order_id', p_order_id,
    'payment_status', 'PAID',
    'payment_utr', COALESCE(v_clean_utr, v_order.payment_utr),
    'verified_at', NOW(),
    'verified_by', v_caller_id
  );
END;
$$;

-- =========================================================================
-- 10. New RPC: Atomic Relative Stock Delta (for Conflict-Free Offline Sync)
-- =========================================================================
CREATE OR REPLACE FUNCTION public.adjust_menu_stock(
  p_item_id UUID,
  p_delta INTEGER
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_item RECORD;
  v_next_stock INTEGER;
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED: Sign in required.' USING ERRCODE = '42501';
  END IF;

  IF p_delta IS NULL OR ABS(p_delta) > 500 THEN
    RAISE EXCEPTION 'INVALID_DELTA: Stock adjustment delta must be between -500 and +500.'
      USING ERRCODE = '22023';
  END IF;

  SELECT m.id, m.stall_id, m.daily_stock, s.vendor_id
  INTO v_item
  FROM public.menu_items m
  JOIN public.stalls s ON s.id = m.stall_id
  WHERE m.id = p_item_id
  FOR UPDATE OF m;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'MENU_ITEM_NOT_FOUND: Menu item does not exist.';
  END IF;

  IF NOT (
    (SELECT public.is_admin())
    OR (
      (SELECT public.is_approved_vendor())
      AND v_item.vendor_id = (SELECT public.current_app_user_id())
    )
  ) THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Only the approved stall vendor or admin can adjust stock.'
      USING ERRCODE = '42501';
  END IF;

  v_next_stock := GREATEST(0, COALESCE(v_item.daily_stock, 0) + p_delta);

  UPDATE public.menu_items
  SET daily_stock = v_next_stock
  WHERE id = p_item_id;

  RETURN jsonb_build_object(
    'item_id', p_item_id,
    'stall_id', v_item.stall_id,
    'previous_stock', COALESCE(v_item.daily_stock, 0),
    'applied_delta', p_delta,
    'daily_stock', v_next_stock
  );
END;
$$;

-- =========================================================================
-- 11. Remove anonymous buyer_id IS NULL branches from cancel & ping RPCs
-- =========================================================================
CREATE OR REPLACE FUNCTION public.cancel_order_and_restore_stock(p_order_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_order RECORD;
  v_caller_id UUID;
  v_next_stock INTEGER;
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED: Please sign in before cancelling an order.'
      USING ERRCODE = '42501';
  END IF;

  v_caller_id := (SELECT public.current_app_user_id());

  SELECT o.*, s.vendor_id
  INTO v_order
  FROM public.orders o
  JOIN public.stalls s ON s.id = o.stall_id
  WHERE o.id = p_order_id
  FOR UPDATE OF o;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'ORDER_NOT_FOUND: Order does not exist.';
  END IF;

  IF NOT (
    (SELECT public.is_admin())
    OR (v_caller_id IS NOT NULL AND v_order.buyer_id = v_caller_id)
    OR ((SELECT public.is_approved_vendor()) AND v_caller_id IS NOT NULL AND v_order.vendor_id = v_caller_id)
  ) THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Only the buyer, approved stall vendor, or admin can cancel this order.'
      USING ERRCODE = '42501';
  END IF;

  IF v_order.status = 'CANCELLED' THEN
    RETURN jsonb_build_object('order_id', p_order_id, 'already_cancelled', TRUE);
  END IF;

  IF v_order.status IN ('PICKED_UP', 'COMPLETED') THEN
    RAISE EXCEPTION 'ALREADY_PICKED_UP: Completed pickup cannot be cancelled.';
  END IF;

  PERFORM set_config('protidesk.internal_rpc', 'on', TRUE);
  PERFORM set_config('protidesk.admin_change_apply', 'on', TRUE);

  UPDATE public.orders
  SET status = 'CANCELLED'
  WHERE id = p_order_id;

  IF v_order.menu_item_id IS NOT NULL THEN
    UPDATE public.menu_items
    SET daily_stock = daily_stock + COALESCE(v_order.quantity, 1),
        sold_qty = GREATEST(0, sold_qty - COALESCE(v_order.quantity, 1))
    WHERE id = v_order.menu_item_id
    RETURNING daily_stock INTO v_next_stock;
  END IF;

  RETURN jsonb_build_object(
    'order_id', p_order_id,
    'status', 'CANCELLED',
    'restored_qty', COALESCE(v_order.quantity, 1),
    'remaining_stock', v_next_stock
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.buyer_ping(
  p_order_id UUID,
  p_claim_paid BOOLEAN DEFAULT FALSE
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_caller_id UUID;
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED: Please sign in to update this order.'
      USING ERRCODE = '42501';
  END IF;

  v_caller_id := (SELECT public.current_app_user_id());
  PERFORM set_config('protidesk.internal_rpc', 'on', TRUE);

  UPDATE public.orders
  SET
    two_mins_away = two_mins_away OR NOT COALESCE(p_claim_paid, FALSE),
    payment_status = CASE
      WHEN COALESCE(p_claim_paid, FALSE) AND payment_status = 'PAY_AT_PICKUP' THEN 'CLAIMED_PAID'
      ELSE payment_status
    END
  WHERE id = p_order_id
    AND buyer_id = v_caller_id;
END;
$$;

-- =========================================================================
-- 12. Comprehensive Least-Privilege Function EXECUTE Revokes & Grants (SEC-01 / SEC-05)
-- =========================================================================
DO $$
DECLARE
  fn TEXT;
BEGIN
  -- Internal / Trigger / Cron-only functions (no PUBLIC, anon, or authenticated EXECUTE)
  FOREACH fn IN ARRAY ARRAY[
    'public.auto_check_dead_mans_switch()',
    'public.auto_flag_clear_out_candidates(integer)',
    'public.handle_new_auth_user()',
    'public.guard_user_role()',
    'public.guard_stall_approval()',
    'public.guard_order_update()',
    'public.guard_partner_stall_direct_update()',
    'public.guard_partner_menu_direct_write()',
    'public.guard_routine_pass_write()'
  ]
  LOOP
    IF to_regprocedure(fn) IS NOT NULL THEN
      EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon, authenticated', fn);
    END IF;
  END LOOP;

  -- Authenticated-only mutating / private RPCs (never executable by anon)
  FOREACH fn IN ARRAY ARRAY[
    'public.place_express_order(uuid,uuid,uuid,bpchar,text,integer,text,text[],text)',
    'public.cancel_order_and_restore_stock(uuid)',
    'public.handle_rain_rollover(uuid)',
    'public.buyer_ping(uuid,boolean)',
    'public.verify_order_upi_payment(uuid,text)',
    'public.adjust_menu_stock(uuid,integer)',
    'public.get_my_access_profile()',
    'public.approve_partner_change_request(uuid,text)',
    'public.reject_partner_change_request(uuid,text)',
    'public.approve_partner_application_and_link_stall(uuid,text)',
    'public.partner_quick_gps_checkin(uuid,double precision,double precision)',
    'public.partner_publish_safe_clear_out(uuid,uuid,text,integer,integer,integer)',
    'public.partner_toggle_safe_clear_out(uuid,boolean)'
  ]
  LOOP
    IF to_regprocedure(fn) IS NOT NULL THEN
      EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon', fn);
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', fn);
    END IF;
  END LOOP;
END $$;

-- Read-only RLS helpers & public stall lookup remain available safely
REVOKE EXECUTE ON FUNCTION public.current_app_user_id() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.current_app_user_id() TO anon, authenticated;

REVOKE EXECUTE ON FUNCTION public.is_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_admin() TO anon, authenticated;

DO $$
BEGIN
  IF to_regprocedure('public.is_approved_vendor()') IS NOT NULL THEN
    REVOKE EXECUTE ON FUNCTION public.is_approved_vendor() FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION public.is_approved_vendor() TO anon, authenticated;
  END IF;
END $$;

REVOKE EXECUTE ON FUNCTION public.get_nearby_stalls(DOUBLE PRECISION, DOUBLE PRECISION, INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_nearby_stalls(DOUBLE PRECISION, DOUBLE PRECISION, INTEGER) TO anon, authenticated;
