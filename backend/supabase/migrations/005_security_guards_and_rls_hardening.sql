-- ProtiDesk Migration 005: Security Guards, Order Transition Integrity,
-- Cached InitPlan RLS Policies, FK Indexes & Email-Confirmed Partner Signup
-- Run AFTER: schema.sql -> admin_partner_dashboards.sql -> 003 -> 004
-- Idempotent & safe to re-run in Supabase Dashboard -> SQL Editor.

-- =========================================================================
-- 1. Ensure expected columns & missing foreign-key indexes exist
-- =========================================================================
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS partner_status TEXT DEFAULT 'PENDING';
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS is_suspended BOOLEAN DEFAULT FALSE;
ALTER TABLE public.stalls ADD COLUMN IF NOT EXISTS last_rollover_on DATE;
ALTER TABLE public.stalls ADD COLUMN IF NOT EXISTS hygiene_score INTEGER DEFAULT 0;
ALTER TABLE public.stalls ADD COLUMN IF NOT EXISTS rejected_reason TEXT;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

CREATE INDEX IF NOT EXISTS idx_partner_apps_reviewed_by
  ON public.partner_applications (reviewed_by);
CREATE INDEX IF NOT EXISTS idx_partner_apps_zone_id
  ON public.partner_applications (zone_id);
CREATE INDEX IF NOT EXISTS idx_clear_out_menu_item_id
  ON public.clear_out_offers (menu_item_id);

-- Ensure Migration 002 guard triggers exist even on older databases
CREATE OR REPLACE FUNCTION public.guard_user_role()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF current_user IN ('anon', 'authenticated') AND NOT (SELECT public.is_admin()) THEN
    IF TG_OP = 'INSERT' THEN
      NEW.role := 'BUYER';
      NEW.partner_status := 'PENDING';
      NEW.is_suspended := FALSE;
    ELSE
      NEW.role := OLD.role;
      NEW.partner_status := OLD.partner_status;
      NEW.is_suspended := OLD.is_suspended;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS guard_user_role ON public.users;
CREATE TRIGGER guard_user_role
  BEFORE INSERT OR UPDATE ON public.users
  FOR EACH ROW EXECUTE FUNCTION public.guard_user_role();

CREATE OR REPLACE FUNCTION public.guard_stall_approval()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF current_user IN ('anon', 'authenticated') AND NOT (SELECT public.is_admin()) THEN
    IF TG_OP = 'INSERT' THEN
      NEW.approval_status := 'PENDING';
      NEW.verified_clean := FALSE;
      NEW.hygiene_fssai_verified := FALSE;
      NEW.hygiene_score := 0;
    ELSE
      NEW.approval_status := OLD.approval_status;
      NEW.verified_clean := OLD.verified_clean;
      NEW.hygiene_fssai_verified := OLD.hygiene_fssai_verified;
      NEW.hygiene_score := OLD.hygiene_score;
      NEW.vendor_id := OLD.vendor_id;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS guard_stall_approval ON public.stalls;
CREATE TRIGGER guard_stall_approval
  BEFORE INSERT OR UPDATE ON public.stalls
  FOR EACH ROW EXECUTE FUNCTION public.guard_stall_approval();

-- =========================================================================
-- 2. Harden handle_new_auth_user() so email-confirmed Food Partners always
--    get a PENDING partner_applications row (even when signup has no session)
-- =========================================================================
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id UUID;
  v_business_name TEXT;
  v_phone TEXT;
  v_area TEXT;
  v_fssai TEXT;
  v_full_name TEXT;
BEGIN
  v_full_name := COALESCE(
    NULLIF(TRIM(NEW.raw_user_meta_data->>'full_name'), ''),
    split_part(COALESCE(NEW.email, 'user'), '@', 1)
  );
  v_phone := NULLIF(TRIM(COALESCE(NEW.raw_user_meta_data->>'phone', '')), '');

  -- Always start new accounts safely as BUYER / PENDING (Admin promotes later)
  INSERT INTO public.users (auth_uid, email, full_name, phone, role, partner_status, is_suspended)
  VALUES (
    NEW.id,
    NEW.email,
    v_full_name,
    CASE
      WHEN v_phone IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.users u WHERE u.phone = v_phone)
      THEN v_phone
      ELSE NULL
    END,
    'BUYER',
    'PENDING',
    FALSE
  )
  ON CONFLICT (auth_uid) DO UPDATE
  SET email = COALESCE(public.users.email, EXCLUDED.email)
  RETURNING id INTO v_user_id;

  v_business_name := NULLIF(TRIM(COALESCE(NEW.raw_user_meta_data->>'business_name', '')), '');
  IF v_business_name IS NOT NULL AND v_user_id IS NOT NULL AND to_regclass('public.partner_applications') IS NOT NULL THEN
    v_area := COALESCE(NULLIF(TRIM(NEW.raw_user_meta_data->>'area'), ''), 'Pending Zone');
    v_fssai := NULLIF(TRIM(COALESCE(NEW.raw_user_meta_data->>'fssai_number', '')), '');

    INSERT INTO public.partner_applications (
      user_id,
      owner_name,
      business_name,
      phone,
      email,
      location_text,
      fssai_number,
      fssai_status,
      status
    )
    SELECT
      v_user_id,
      v_full_name,
      v_business_name,
      COALESCE(v_phone, 'Not provided'),
      NEW.email,
      v_area,
      v_fssai,
      'DOC_PENDING',
      'PENDING'
    WHERE NOT EXISTS (
      SELECT 1 FROM public.partner_applications pa
      WHERE pa.user_id = v_user_id
    );
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_auth_user();

-- =========================================================================
-- 3. Order Integrity & Status-Transition Guard Trigger
--    Blocks buyers from tampering with prices/status/payment_status = PAID
--    and blocks invalid backward status jumps by vendors.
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
    -- Immutable core order fields for non-admin direct updates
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
      -- Buyer direct update: only allow 2-mins-away ping or CLAIMED_PAID flag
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
    ELSE
      -- Approved vendor transition check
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
-- 4. Tighten guard_partner_stall_direct_update() to also block
--    clear_out_active, clear_out_saved_count, hygiene fields, rejected_reason,
--    and last_rollover_on from unapproved direct partner updates.
-- =========================================================================
CREATE OR REPLACE FUNCTION public.guard_partner_stall_direct_update()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF current_user IN ('anon', 'authenticated')
     AND NOT (SELECT public.is_admin())
     AND COALESCE(current_setting('protidesk.admin_change_apply', TRUE), '') <> 'on'
     AND COALESCE(current_setting('protidesk.internal_rpc', TRUE), '') <> 'on'
  THEN
    IF NEW.name IS DISTINCT FROM OLD.name
       OR NEW.category IS DISTINCT FROM OLD.category
       OR NEW.landmark IS DISTINCT FROM OLD.landmark
       OR NEW.upi_id IS DISTINCT FROM OLD.upi_id
       OR NEW.phone IS DISTINCT FROM OLD.phone
       OR NEW.owner_phone IS DISTINCT FROM OLD.owner_phone
       OR NEW.fssai_number IS DISTINCT FROM OLD.fssai_number
       OR NEW.slot_capacity IS DISTINCT FROM OLD.slot_capacity
       OR NEW.scheduled_open_time IS DISTINCT FROM OLD.scheduled_open_time
       OR NEW.morning_open_time IS DISTINCT FROM OLD.morning_open_time
       OR NEW.closing_time IS DISTINCT FROM OLD.closing_time
       OR NEW.evening_open_time IS DISTINCT FROM OLD.evening_open_time
       OR NEW.evening_closing_time IS DISTINCT FROM OLD.evening_closing_time
       OR NEW.zone_id IS DISTINCT FROM OLD.zone_id
       OR NEW.location IS DISTINCT FROM OLD.location
       OR NEW.clear_out_active IS DISTINCT FROM OLD.clear_out_active
       OR NEW.clear_out_saved_count IS DISTINCT FROM OLD.clear_out_saved_count
       OR NEW.hygiene_score IS DISTINCT FROM OLD.hygiene_score
       OR NEW.hygiene_gloves IS DISTINCT FROM OLD.hygiene_gloves
       OR NEW.hygiene_covered_prep IS DISTINCT FROM OLD.hygiene_covered_prep
       OR NEW.hygiene_clean_packaging IS DISTINCT FROM OLD.hygiene_clean_packaging
       OR NEW.hygiene_last_checked_at IS DISTINCT FROM OLD.hygiene_last_checked_at
       OR NEW.rejected_reason IS DISTINCT FROM OLD.rejected_reason
       OR NEW.last_rollover_on IS DISTINCT FROM OLD.last_rollover_on
    THEN
      RAISE EXCEPTION 'APPROVAL_REQUIRED: Submit stall profile, UPI, timings, location, hygiene, and Clear-Out edits to Admin for approval first.'
        USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS guard_partner_stall_direct_update ON public.stalls;
CREATE TRIGGER guard_partner_stall_direct_update
  BEFORE UPDATE ON public.stalls
  FOR EACH ROW EXECUTE FUNCTION public.guard_partner_stall_direct_update();

-- =========================================================================
-- 5. Harden handle_rain_rollover(), cancel_order_and_restore_stock(),
--    and buyer_ping() with internal_rpc flag + approved vendor check.
-- =========================================================================
CREATE OR REPLACE FUNCTION public.handle_rain_rollover(target_stall_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  updated_passes INTEGER := 0;
  v_today DATE := (NOW() AT TIME ZONE 'Asia/Kolkata')::DATE;
  v_already_rolled BOOLEAN := TRUE;
BEGIN
  IF NOT (
    (SELECT public.is_admin())
    OR (
      (SELECT public.is_approved_vendor())
      AND EXISTS (
        SELECT 1 FROM public.stalls s
        WHERE s.id = target_stall_id AND s.vendor_id = (SELECT public.current_app_user_id())
      )
    )
  ) THEN
    RAISE EXCEPTION 'Unauthorized: only the approved stall owner or admin can pause for rain'
      USING ERRCODE = '42501';
  END IF;

  PERFORM set_config('protidesk.internal_rpc', 'on', TRUE);

  UPDATE public.stalls
  SET rain_mode = 'PAUSED_RAIN',
      is_open = FALSE,
      last_checkin_at = NOW()
  WHERE id = target_stall_id;

  UPDATE public.stalls
  SET last_rollover_on = v_today
  WHERE id = target_stall_id
    AND last_rollover_on IS DISTINCT FROM v_today;

  IF FOUND THEN
    v_already_rolled := FALSE;
    UPDATE public.routine_passes
    SET remaining_days = remaining_days + 1,
        rollover_days_added = rollover_days_added + 1
    WHERE stall_id = target_stall_id
      AND status = 'ACTIVE';

    GET DIAGNOSTICS updated_passes = ROW_COUNT;
  END IF;

  RETURN jsonb_build_object(
    'stall_id', target_stall_id,
    'rain_mode', 'PAUSED_RAIN',
    'rollover_date_ist', v_today,
    'already_rolled_over_today', v_already_rolled,
    'passes_extended', updated_passes
  );
END;
$$;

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
  v_caller_id := (SELECT public.current_app_user_id());

  SELECT o.*, s.vendor_id
  INTO v_order
  FROM public.orders o
  JOIN public.stalls s ON s.id = o.stall_id
  WHERE o.id = p_order_id
  FOR UPDATE OF o;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'ORDER_NOT_FOUND: Order does not exist';
  END IF;

  IF NOT (
    (SELECT public.is_admin())
    OR (v_caller_id IS NOT NULL AND v_order.buyer_id = v_caller_id)
    OR ((SELECT public.is_approved_vendor()) AND v_caller_id IS NOT NULL AND v_order.vendor_id = v_caller_id)
    OR ((SELECT auth.uid()) IS NULL AND v_order.buyer_id IS NULL)
  ) THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Only the buyer, approved stall vendor, or admin can cancel this order'
      USING ERRCODE = '42501';
  END IF;

  IF v_order.status = 'CANCELLED' THEN
    RETURN jsonb_build_object('order_id', p_order_id, 'already_cancelled', TRUE);
  END IF;

  IF v_order.status IN ('PICKED_UP', 'COMPLETED') THEN
    RAISE EXCEPTION 'ALREADY_PICKED_UP: Completed pickup cannot be cancelled';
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
BEGIN
  PERFORM set_config('protidesk.internal_rpc', 'on', TRUE);

  UPDATE public.orders
  SET
    two_mins_away = two_mins_away OR NOT COALESCE(p_claim_paid, FALSE),
    payment_status = CASE
      WHEN COALESCE(p_claim_paid, FALSE) AND payment_status = 'PAY_AT_PICKUP' THEN 'CLAIMED_PAID'
      ELSE payment_status
    END
  WHERE id = p_order_id
    AND (
      buyer_id = (SELECT public.current_app_user_id())
      OR ((SELECT auth.uid()) IS NULL AND buyer_id IS NULL)
    );
END;
$$;

-- =========================================================================
-- 6. Harden approve_partner_change_request() & approve_partner_application_and_link_stall()
-- =========================================================================
CREATE OR REPLACE FUNCTION public.approve_partner_change_request(
  p_request_id UUID,
  p_notes TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_req RECORD;
  v_p JSONB;
  v_admin_id UUID;
  v_applied_id UUID;
  v_prepared INTEGER;
  v_buffer INTEGER;
  v_prep_mins INTEGER;
  v_price INTEGER;
  v_unit_cost INTEGER;
  v_orig INTEGER;
  v_disc INTEGER;
  v_pct INTEGER;
  v_menu_item_id UUID;
  v_upi TEXT;
  v_lat DOUBLE PRECISION;
  v_lng DOUBLE PRECISION;
BEGIN
  IF NOT (SELECT public.is_admin()) THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Only an active Admin can approve partner changes.'
      USING ERRCODE = '42501';
  END IF;

  v_admin_id := (SELECT public.current_app_user_id());

  SELECT *
  INTO v_req
  FROM public.partner_change_requests
  WHERE id = p_request_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: Change request does not exist.';
  END IF;

  IF v_req.status <> 'PENDING' THEN
    RAISE EXCEPTION 'ALREADY_REVIEWED: Request is already %.', v_req.status;
  END IF;

  v_p := v_req.proposed_payload;
  v_applied_id := COALESCE(v_req.target_id, v_req.stall_id);

  PERFORM set_config('protidesk.admin_change_apply', 'on', TRUE);

  IF v_req.entity_type = 'MENU_ADD' THEN
    v_price := (v_p->>'price_inr')::INTEGER;
    IF v_price IS NULL OR v_price < 1 THEN
      RAISE EXCEPTION 'INVALID_PRICE: Menu item price must be at least ₹1.';
    END IF;
    v_unit_cost := COALESCE((v_p->>'unit_cost_inr')::INTEGER, ROUND(v_price * 0.55)::INTEGER);
    IF v_unit_cost < 0 THEN
      RAISE EXCEPTION 'INVALID_COST: Unit cost cannot be negative.';
    END IF;
    v_prepared := GREATEST(0, COALESCE((v_p->>'prepared_qty')::INTEGER, 25));
    v_buffer := GREATEST(0, LEAST(v_prepared, COALESCE((v_p->>'walk_in_buffer')::INTEGER, 5)));
    v_prep_mins := GREATEST(1, COALESCE((v_p->>'prep_time_mins')::INTEGER, (v_p->>'prep_mins')::INTEGER, 8));

    INSERT INTO public.menu_items (
      stall_id,
      name,
      description,
      price_inr,
      unit_cost_inr,
      protein_grams,
      calories,
      prep_mins,
      prep_time_mins,
      category,
      fitness_tag,
      season_tag,
      prepared_qty,
      walk_in_buffer,
      daily_stock,
      sold_qty,
      is_active,
      clear_out_eligible
    )
    VALUES (
      v_req.stall_id,
      TRIM(v_p->>'name'),
      NULLIF(TRIM(COALESCE(v_p->>'description', '')), ''),
      v_price,
      v_unit_cost,
      GREATEST(0, COALESCE((v_p->>'protein_grams')::INTEGER, 0)),
      GREATEST(0, COALESCE((v_p->>'calories')::INTEGER, 0)),
      v_prep_mins,
      v_prep_mins,
      COALESCE(NULLIF(v_p->>'category', ''), 'Sprouts & Salads'),
      COALESCE(NULLIF(v_p->>'fitness_tag', ''), 'QUICK_BREAKFAST'),
      COALESCE(NULLIF(v_p->>'season_tag', ''), 'ALL_YEAR'),
      v_prepared,
      v_buffer,
      GREATEST(0, v_prepared - v_buffer),
      0,
      TRUE,
      COALESCE((v_p->>'clear_out_eligible')::BOOLEAN, FALSE)
    )
    RETURNING id INTO v_applied_id;

  ELSIF v_req.entity_type = 'MENU_EDIT' THEN
    IF v_p ? 'price_inr' AND ((v_p->>'price_inr')::INTEGER IS NULL OR (v_p->>'price_inr')::INTEGER < 1) THEN
      RAISE EXCEPTION 'INVALID_PRICE: Menu item price must be at least ₹1.';
    END IF;
    v_prep_mins := CASE
      WHEN v_p ? 'prep_time_mins' THEN GREATEST(1, (v_p->>'prep_time_mins')::INTEGER)
      WHEN v_p ? 'prep_mins' THEN GREATEST(1, (v_p->>'prep_mins')::INTEGER)
      ELSE NULL
    END;

    UPDATE public.menu_items
    SET
      name = COALESCE(NULLIF(TRIM(v_p->>'name'), ''), name),
      category = COALESCE(NULLIF(v_p->>'category', ''), category),
      price_inr = COALESCE((v_p->>'price_inr')::INTEGER, price_inr),
      protein_grams = CASE WHEN v_p ? 'protein_grams' THEN GREATEST(0, (v_p->>'protein_grams')::INTEGER) ELSE protein_grams END,
      calories = CASE WHEN v_p ? 'calories' THEN GREATEST(0, (v_p->>'calories')::INTEGER) ELSE calories END,
      prep_mins = COALESCE(v_prep_mins, prep_mins),
      prep_time_mins = COALESCE(v_prep_mins, prep_time_mins),
      clear_out_eligible = COALESCE((v_p->>'clear_out_eligible')::BOOLEAN, clear_out_eligible),
      description = CASE WHEN v_p ? 'description' THEN NULLIF(TRIM(COALESCE(v_p->>'description', '')), '') ELSE description END
    WHERE id = v_req.target_id
      AND stall_id = v_req.stall_id
    RETURNING id INTO v_applied_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'TARGET_NOT_FOUND: Menu item no longer exists.';
    END IF;

  ELSIF v_req.entity_type = 'MENU_TOGGLE' THEN
    UPDATE public.menu_items
    SET is_active = COALESCE((v_p->>'is_active')::BOOLEAN, NOT is_active)
    WHERE id = v_req.target_id
      AND stall_id = v_req.stall_id
    RETURNING id INTO v_applied_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'TARGET_NOT_FOUND: Menu item no longer exists.';
    END IF;

  ELSIF v_req.entity_type = 'MENU_DELETE' THEN
    DELETE FROM public.menu_items
    WHERE id = v_req.target_id
      AND stall_id = v_req.stall_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'TARGET_NOT_FOUND: Menu item no longer exists.';
    END IF;

  ELSIF v_req.entity_type = 'STALL_PROFILE' THEN
    IF v_p ? 'upi_id' THEN
      v_upi := TRIM(COALESCE(v_p->>'upi_id', ''));
      IF v_upi <> '' AND v_upi !~ '^[^\s@]+@[^\s@]+$' THEN
        RAISE EXCEPTION 'INVALID_UPI: UPI ID must look like name@bank.';
      END IF;
    END IF;

    UPDATE public.stalls
    SET
      name = COALESCE(NULLIF(TRIM(v_p->>'name'), ''), name),
      upi_id = CASE WHEN v_p ? 'upi_id' THEN v_upi ELSE upi_id END,
      slot_capacity = CASE WHEN v_p ? 'slot_capacity' THEN GREATEST(1, LEAST(100, (v_p->>'slot_capacity')::INTEGER)) ELSE slot_capacity END,
      phone = CASE WHEN v_p ? 'phone' THEN NULLIF(TRIM(COALESCE(v_p->>'phone', '')), '') ELSE phone END,
      owner_phone = CASE WHEN v_p ? 'owner_phone' THEN NULLIF(TRIM(COALESCE(v_p->>'owner_phone', '')), '') ELSE owner_phone END
    WHERE id = v_req.stall_id
    RETURNING id INTO v_applied_id;

  ELSIF v_req.entity_type = 'STALL_LOCATION' THEN
    v_lat := CASE WHEN v_p ? 'lat' AND NULLIF(v_p->>'lat', '') IS NOT NULL THEN (v_p->>'lat')::DOUBLE PRECISION ELSE NULL END;
    v_lng := CASE WHEN v_p ? 'lng' AND NULLIF(v_p->>'lng', '') IS NOT NULL THEN (v_p->>'lng')::DOUBLE PRECISION ELSE NULL END;

    IF (v_lat IS NOT NULL AND (v_lat <> v_lat OR v_lat < -90 OR v_lat > 90))
       OR (v_lng IS NOT NULL AND (v_lng <> v_lng OR v_lng < -180 OR v_lng > 180))
    THEN
      RAISE EXCEPTION 'INVALID_COORDS: Latitude must be within -90..90 and longitude within -180..180.';
    END IF;

    UPDATE public.stalls
    SET
      landmark = CASE WHEN v_p ? 'landmark' THEN TRIM(COALESCE(v_p->>'landmark', '')) ELSE landmark END,
      morning_open_time = COALESCE(NULLIF(TRIM(v_p->>'morning_open_time'), ''), morning_open_time),
      scheduled_open_time = COALESCE(NULLIF(TRIM(v_p->>'morning_open_time'), ''), scheduled_open_time),
      closing_time = COALESCE(NULLIF(TRIM(v_p->>'closing_time'), ''), closing_time),
      evening_open_time = COALESCE(NULLIF(TRIM(v_p->>'evening_open_time'), ''), evening_open_time),
      evening_closing_time = COALESCE(NULLIF(TRIM(v_p->>'evening_closing_time'), ''), evening_closing_time),
      location = CASE
        WHEN v_lat IS NOT NULL AND v_lng IS NOT NULL
        THEN ST_SetSRID(ST_MakePoint(v_lng, v_lat), 4326)::geography
        ELSE location
      END,
      last_checkin_at = CASE
        WHEN v_lat IS NOT NULL AND v_lng IS NOT NULL THEN NOW()
        ELSE last_checkin_at
      END
    WHERE id = v_req.stall_id
    RETURNING id INTO v_applied_id;

  ELSIF v_req.entity_type = 'CLEAR_OUT_ADD' THEN
    v_orig := (v_p->>'original_price_inr')::INTEGER;
    v_disc := (v_p->>'discount_price_inr')::INTEGER;
    IF v_orig IS NULL OR v_orig < 2 OR v_disc IS NULL OR v_disc < 1 OR v_disc >= v_orig THEN
      RAISE EXCEPTION 'INVALID_DISCOUNT: Clear-out price must be lower than original price and at least ₹1.';
    END IF;

    v_menu_item_id := NULLIF(v_p->>'menu_item_id', '')::UUID;
    IF v_menu_item_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM public.menu_items mi
      WHERE mi.id = v_menu_item_id AND mi.stall_id = v_req.stall_id
    ) THEN
      RAISE EXCEPTION 'INVALID_MENU_ITEM: Referenced menu item does not belong to this stall.';
    END IF;

    v_pct := GREATEST(1, LEAST(90, ROUND(((v_orig - v_disc)::NUMERIC / v_orig) * 100)::INTEGER));

    INSERT INTO public.clear_out_offers (
      stall_id,
      menu_item_id,
      item_name,
      original_price_inr,
      discount_price_inr,
      discount_pct,
      remaining_qty,
      is_active
    )
    VALUES (
      v_req.stall_id,
      v_menu_item_id,
      TRIM(v_p->>'item_name'),
      v_orig,
      v_disc,
      v_pct,
      GREATEST(0, COALESCE((v_p->>'remaining_qty')::INTEGER, 5)),
      TRUE
    )
    RETURNING id INTO v_applied_id;

    UPDATE public.stalls SET clear_out_active = TRUE WHERE id = v_req.stall_id;

  ELSIF v_req.entity_type = 'CLEAR_OUT_TOGGLE' THEN
    UPDATE public.clear_out_offers
    SET is_active = COALESCE((v_p->>'is_active')::BOOLEAN, NOT is_active)
    WHERE id = v_req.target_id
      AND stall_id = v_req.stall_id
    RETURNING id INTO v_applied_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'TARGET_NOT_FOUND: Clear-out offer no longer exists.';
    END IF;

    UPDATE public.stalls
    SET clear_out_active = EXISTS (
      SELECT 1 FROM public.clear_out_offers co
      WHERE co.stall_id = v_req.stall_id AND co.is_active = TRUE
    )
    WHERE id = v_req.stall_id;

  ELSIF v_req.entity_type = 'CLEAR_OUT_DELETE' THEN
    DELETE FROM public.clear_out_offers
    WHERE id = v_req.target_id
      AND stall_id = v_req.stall_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'TARGET_NOT_FOUND: Clear-out offer no longer exists.';
    END IF;

    UPDATE public.stalls
    SET clear_out_active = EXISTS (
      SELECT 1 FROM public.clear_out_offers co
      WHERE co.stall_id = v_req.stall_id AND co.is_active = TRUE
    )
    WHERE id = v_req.stall_id;
  END IF;

  UPDATE public.partner_change_requests
  SET
    status = 'APPROVED',
    reviewer_notes = NULLIF(TRIM(COALESCE(p_notes, '')), ''),
    reviewed_by = v_admin_id,
    reviewed_at = NOW(),
    updated_at = NOW()
  WHERE id = p_request_id;

  RETURN jsonb_build_object(
    'id', p_request_id,
    'status', 'APPROVED',
    'entity_type', v_req.entity_type,
    'applied_target_id', v_applied_id
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.approve_partner_application_and_link_stall(
  p_application_id UUID,
  p_notes TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_app RECORD;
  v_admin_id UUID;
  v_stall_id UUID;
  v_zone_id UUID;
  v_lat DOUBLE PRECISION := 12.9360;
  v_lng DOUBLE PRECISION := 77.6255;
BEGIN
  IF NOT (SELECT public.is_admin()) THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Only an active Admin can approve partner applications.'
      USING ERRCODE = '42501';
  END IF;

  v_admin_id := (SELECT public.current_app_user_id());

  SELECT *
  INTO v_app
  FROM public.partner_applications
  WHERE id = p_application_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: Partner application does not exist.';
  END IF;

  IF v_app.status NOT IN ('PENDING', 'INFO_REQUESTED') THEN
    RAISE EXCEPTION 'ALREADY_REVIEWED: Partner application is already %.', v_app.status;
  END IF;

  UPDATE public.partner_applications
  SET
    status = 'APPROVED',
    reviewer_notes = NULLIF(TRIM(COALESCE(p_notes, '')), ''),
    reviewed_by = v_admin_id,
    reviewed_at = NOW()
  WHERE id = p_application_id;

  IF v_app.user_id IS NOT NULL THEN
    UPDATE public.users
    SET
      role = CASE WHEN role = 'ADMIN' THEN 'ADMIN' ELSE 'VENDOR' END,
      partner_status = 'APPROVED',
      is_suspended = FALSE
    WHERE id = v_app.user_id;

    SELECT id INTO v_stall_id
    FROM public.stalls
    WHERE vendor_id = v_app.user_id
    ORDER BY created_at ASC
    LIMIT 1;

    IF v_stall_id IS NULL THEN
      SELECT id, center_lat, center_lng
      INTO v_zone_id, v_lat, v_lng
      FROM public.zones
      WHERE (v_app.zone_id IS NULL OR id = v_app.zone_id)
      ORDER BY is_active DESC, created_at ASC
      LIMIT 1;

      INSERT INTO public.stalls (
        vendor_id,
        zone_id,
        name,
        category,
        approval_status,
        landmark,
        phone,
        owner_phone,
        fssai_number,
        verified_clean,
        hygiene_fssai_verified,
        is_open,
        location,
        last_checkin_at
      )
      VALUES (
        v_app.user_id,
        COALESCE(v_app.zone_id, v_zone_id),
        v_app.business_name,
        'BUDGET_PROTEIN',
        'ACTIVE',
        v_app.location_text,
        v_app.phone,
        v_app.phone,
        v_app.fssai_number,
        v_app.fssai_status = 'VERIFIED',
        v_app.fssai_status = 'VERIFIED',
        FALSE,
        ST_SetSRID(ST_MakePoint(COALESCE(v_lng, 77.6255), COALESCE(v_lat, 12.9360)), 4326)::geography,
        NOW()
      )
      RETURNING id INTO v_stall_id;
    ELSE
      UPDATE public.stalls
      SET approval_status = 'ACTIVE'
      WHERE id = v_stall_id;
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'application_id', p_application_id,
    'status', 'APPROVED',
    'user_id', v_app.user_id,
    'stall_id', v_stall_id
  );
END;
$$;

-- =========================================================================
-- 7. Restore Cached InitPlan RLS Policies & WITH CHECK Constraints
-- =========================================================================
DROP POLICY IF EXISTS "users_insert_self" ON public.users;
CREATE POLICY "users_insert_self" ON public.users
  FOR INSERT WITH CHECK (
    (SELECT auth.uid()) = auth_uid
    AND role = 'BUYER'
    AND COALESCE(partner_status, 'PENDING') = 'PENDING'
    AND COALESCE(is_suspended, FALSE) = FALSE
  );

DROP POLICY IF EXISTS "users_update_self" ON public.users;
CREATE POLICY "users_update_self" ON public.users
  FOR UPDATE
  USING ((SELECT auth.uid()) = auth_uid OR (SELECT public.is_admin()))
  WITH CHECK (
    (SELECT public.is_admin())
    OR (
      (SELECT auth.uid()) = auth_uid
      AND role = (SELECT u.role FROM public.users u WHERE u.auth_uid = (SELECT auth.uid()) LIMIT 1)
      AND partner_status IS NOT DISTINCT FROM (SELECT u.partner_status FROM public.users u WHERE u.auth_uid = (SELECT auth.uid()) LIMIT 1)
      AND COALESCE(is_suspended, FALSE) = COALESCE((SELECT u.is_suspended FROM public.users u WHERE u.auth_uid = (SELECT auth.uid()) LIMIT 1), FALSE)
    )
  );

DROP POLICY IF EXISTS "stalls_vendor_insert" ON public.stalls;
CREATE POLICY "stalls_vendor_insert" ON public.stalls
  FOR INSERT WITH CHECK (
    (SELECT public.is_admin())
    OR (vendor_id = (SELECT public.current_app_user_id()) AND (SELECT public.is_approved_vendor()))
  );

DROP POLICY IF EXISTS "stalls_vendor_update" ON public.stalls;
CREATE POLICY "stalls_vendor_update" ON public.stalls
  FOR UPDATE
  USING (
    (SELECT public.is_admin())
    OR (vendor_id = (SELECT public.current_app_user_id()) AND (SELECT public.is_approved_vendor()))
  )
  WITH CHECK (
    (SELECT public.is_admin())
    OR (
      vendor_id = (SELECT public.current_app_user_id())
      AND (SELECT public.is_approved_vendor())
      AND approval_status = (SELECT s.approval_status FROM public.stalls s WHERE s.id = stalls.id)
    )
  );

DROP POLICY IF EXISTS "orders_read_own_or_vendor" ON public.orders;
CREATE POLICY "orders_read_own_or_vendor" ON public.orders
  FOR SELECT USING (
    buyer_id = (SELECT public.current_app_user_id())
    OR (SELECT public.is_admin())
    OR (
      (SELECT public.is_approved_vendor())
      AND EXISTS (
        SELECT 1 FROM public.stalls s
        WHERE s.id = orders.stall_id AND s.vendor_id = (SELECT public.current_app_user_id())
      )
    )
  );

DROP POLICY IF EXISTS "orders_buyer_or_vendor_update" ON public.orders;
CREATE POLICY "orders_buyer_or_vendor_update" ON public.orders
  FOR UPDATE
  USING (
    buyer_id = (SELECT public.current_app_user_id())
    OR (SELECT public.is_admin())
    OR (
      (SELECT public.is_approved_vendor())
      AND EXISTS (
        SELECT 1 FROM public.stalls s
        WHERE s.id = orders.stall_id AND s.vendor_id = (SELECT public.current_app_user_id())
      )
    )
  )
  WITH CHECK (
    buyer_id = (SELECT public.current_app_user_id())
    OR (SELECT public.is_admin())
    OR (
      (SELECT public.is_approved_vendor())
      AND EXISTS (
        SELECT 1 FROM public.stalls s
        WHERE s.id = orders.stall_id AND s.vendor_id = (SELECT public.current_app_user_id())
      )
    )
  );

DROP POLICY IF EXISTS "inventory_vendor_admin_all" ON public.daily_inventory_logs;
CREATE POLICY "inventory_vendor_admin_all" ON public.daily_inventory_logs
  FOR ALL
  USING (
    (SELECT public.is_admin())
    OR (
      (SELECT public.is_approved_vendor())
      AND EXISTS (
        SELECT 1 FROM public.stalls s
        WHERE s.id = daily_inventory_logs.stall_id AND s.vendor_id = (SELECT public.current_app_user_id())
      )
    )
  )
  WITH CHECK (
    (SELECT public.is_admin())
    OR (
      (SELECT public.is_approved_vendor())
      AND EXISTS (
        SELECT 1 FROM public.stalls s
        WHERE s.id = daily_inventory_logs.stall_id AND s.vendor_id = (SELECT public.current_app_user_id())
      )
    )
  );

DROP POLICY IF EXISTS "partner_apps_read" ON public.partner_applications;
CREATE POLICY "partner_apps_read" ON public.partner_applications
  FOR SELECT USING (
    user_id = (SELECT public.current_app_user_id()) OR (SELECT public.is_admin())
  );

DROP POLICY IF EXISTS "partner_apps_admin_write" ON public.partner_applications;
CREATE POLICY "partner_apps_admin_write" ON public.partner_applications
  FOR ALL
  USING ((SELECT public.is_admin()))
  WITH CHECK ((SELECT public.is_admin()));

DROP POLICY IF EXISTS "partner_apps_self_insert" ON public.partner_applications;
CREATE POLICY "partner_apps_self_insert" ON public.partner_applications
  FOR INSERT WITH CHECK (
    user_id = (SELECT public.current_app_user_id())
    AND status = 'PENDING'
  );

DROP POLICY IF EXISTS "hygiene_read_owner_or_admin" ON public.hygiene_inspections;
CREATE POLICY "hygiene_read_owner_or_admin" ON public.hygiene_inspections
  FOR SELECT USING (
    (SELECT public.is_admin())
    OR (
      (SELECT public.is_approved_vendor())
      AND EXISTS (
        SELECT 1 FROM public.stalls s
        WHERE s.id = hygiene_inspections.stall_id AND s.vendor_id = (SELECT public.current_app_user_id())
      )
    )
  );

DROP POLICY IF EXISTS "hygiene_admin_all" ON public.hygiene_inspections;
CREATE POLICY "hygiene_admin_all" ON public.hygiene_inspections
  FOR ALL
  USING ((SELECT public.is_admin()))
  WITH CHECK ((SELECT public.is_admin()));

DROP POLICY IF EXISTS "hygiene_vendor_insert" ON public.hygiene_inspections;
CREATE POLICY "hygiene_vendor_insert" ON public.hygiene_inspections
  FOR INSERT WITH CHECK (
    (SELECT public.is_approved_vendor())
    AND status = 'PENDING'
    AND EXISTS (
      SELECT 1 FROM public.stalls s
      WHERE s.id = hygiene_inspections.stall_id AND s.vendor_id = (SELECT public.current_app_user_id())
    )
  );

DROP POLICY IF EXISTS "clear_out_public_read" ON public.clear_out_offers;
CREATE POLICY "clear_out_public_read" ON public.clear_out_offers
  FOR SELECT USING (
    (
      is_active = TRUE
      AND EXISTS (
        SELECT 1 FROM public.stalls s
        WHERE s.id = clear_out_offers.stall_id AND s.approval_status = 'ACTIVE'
      )
    )
    OR (SELECT public.is_admin())
    OR (
      (SELECT public.is_approved_vendor())
      AND EXISTS (
        SELECT 1 FROM public.stalls s
        WHERE s.id = clear_out_offers.stall_id AND s.vendor_id = (SELECT public.current_app_user_id())
      )
    )
  );

-- =========================================================================
-- 8. Least-Privilege Function Grants
--    NOTE: current_app_user_id / is_admin / is_approved_vendor stay granted
--    to anon + authenticated because public SELECT RLS policies reference them
--    (they safely return NULL / FALSE when auth.uid() is NULL).
-- =========================================================================
REVOKE EXECUTE ON FUNCTION public.handle_new_auth_user() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.guard_user_role() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.guard_stall_approval() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.guard_order_update() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.guard_partner_stall_direct_update() FROM PUBLIC, anon, authenticated;

DO $$
BEGIN
  IF to_regprocedure('public.guard_partner_menu_direct_write()') IS NOT NULL THEN
    REVOKE EXECUTE ON FUNCTION public.guard_partner_menu_direct_write() FROM PUBLIC, anon, authenticated;
  END IF;
END $$;

REVOKE EXECUTE ON FUNCTION public.current_app_user_id() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.current_app_user_id() TO anon, authenticated;

REVOKE EXECUTE ON FUNCTION public.is_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_admin() TO anon, authenticated;

REVOKE EXECUTE ON FUNCTION public.is_approved_vendor() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_approved_vendor() TO anon, authenticated;

REVOKE EXECUTE ON FUNCTION public.get_my_access_profile() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_access_profile() TO authenticated;

REVOKE EXECUTE ON FUNCTION public.handle_rain_rollover(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.handle_rain_rollover(UUID) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.cancel_order_and_restore_stock(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_order_and_restore_stock(UUID) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.buyer_ping(UUID, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.buyer_ping(UUID, BOOLEAN) TO authenticated;

-- Ensure hygiene_inspections publishes to Realtime alongside partner_applications
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.hygiene_inspections;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
