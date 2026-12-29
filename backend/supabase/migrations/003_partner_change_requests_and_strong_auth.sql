-- ProtiDesk Migration 003: Partner Change-Request Approval Workflow + 3-Role Auth Hardening
-- Run AFTER backend/supabase/schema.sql and backend/supabase/migrations/admin_partner_dashboards.sql
-- Idempotent & safe to re-run in Supabase Dashboard -> SQL Editor.

-- =========================================================================
-- 1. Cached 3-Role Helper Functions (BUYER / VENDOR / ADMIN)
-- =========================================================================
CREATE OR REPLACE FUNCTION public.current_app_user_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT id FROM public.users WHERE auth_uid = (SELECT auth.uid()) LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.users
    WHERE auth_uid = (SELECT auth.uid())
      AND role = 'ADMIN'
      AND COALESCE(is_suspended, FALSE) = FALSE
  );
$$;

CREATE OR REPLACE FUNCTION public.is_approved_vendor()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.users
    WHERE auth_uid = (SELECT auth.uid())
      AND role = 'VENDOR'
      AND partner_status = 'APPROVED'
      AND COALESCE(is_suspended, FALSE) = FALSE
  );
$$;

CREATE OR REPLACE FUNCTION public.get_my_access_profile()
RETURNS TABLE (
  id UUID,
  email TEXT,
  full_name TEXT,
  phone TEXT,
  role TEXT,
  partner_status TEXT,
  is_suspended BOOLEAN
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    u.id,
    u.email,
    u.full_name,
    u.phone,
    u.role,
    u.partner_status,
    COALESCE(u.is_suspended, FALSE)
  FROM public.users u
  WHERE u.auth_uid = (SELECT auth.uid())
  LIMIT 1;
$$;

-- =========================================================================
-- 2. Partner Change Requests Table (Partner submits -> Admin approves -> Live)
-- =========================================================================
CREATE TABLE IF NOT EXISTS public.partner_change_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  stall_id UUID NOT NULL REFERENCES public.stalls(id) ON DELETE CASCADE,
  vendor_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  entity_type TEXT NOT NULL CHECK (
    entity_type IN (
      'MENU_ADD',
      'MENU_EDIT',
      'MENU_TOGGLE',
      'MENU_DELETE',
      'STALL_PROFILE',
      'STALL_LOCATION',
      'CLEAR_OUT_ADD',
      'CLEAR_OUT_TOGGLE',
      'CLEAR_OUT_DELETE'
    )
  ),
  target_id UUID,
  title TEXT NOT NULL,
  current_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
  proposed_payload JSONB NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (
    status IN ('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED')
  ),
  reviewer_notes TEXT,
  reviewed_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_partner_change_req_status
  ON public.partner_change_requests (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_partner_change_req_stall
  ON public.partner_change_requests (stall_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_partner_change_req_vendor
  ON public.partner_change_requests (vendor_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_partner_change_req_reviewed_by
  ON public.partner_change_requests (reviewed_by);

ALTER TABLE public.partner_change_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "change_req_read" ON public.partner_change_requests;
CREATE POLICY "change_req_read" ON public.partner_change_requests
  FOR SELECT USING (
    (SELECT public.is_admin())
    OR (
      (SELECT public.is_approved_vendor())
      AND vendor_id = (SELECT public.current_app_user_id())
    )
  );

DROP POLICY IF EXISTS "change_req_vendor_insert" ON public.partner_change_requests;
CREATE POLICY "change_req_vendor_insert" ON public.partner_change_requests
  FOR INSERT WITH CHECK (
    (SELECT public.is_approved_vendor())
    AND vendor_id = (SELECT public.current_app_user_id())
    AND status = 'PENDING'
    AND reviewed_by IS NULL
    AND reviewed_at IS NULL
    AND EXISTS (
      SELECT 1 FROM public.stalls s
      WHERE s.id = partner_change_requests.stall_id
        AND s.vendor_id = (SELECT public.current_app_user_id())
    )
  );

DROP POLICY IF EXISTS "change_req_vendor_cancel" ON public.partner_change_requests;
CREATE POLICY "change_req_vendor_cancel" ON public.partner_change_requests
  FOR UPDATE
  USING (
    (SELECT public.is_approved_vendor())
    AND vendor_id = (SELECT public.current_app_user_id())
    AND status = 'PENDING'
  )
  WITH CHECK (
    vendor_id = (SELECT public.current_app_user_id())
    AND status = 'CANCELLED'
  );

DROP POLICY IF EXISTS "change_req_admin_all" ON public.partner_change_requests;
CREATE POLICY "change_req_admin_all" ON public.partner_change_requests
  FOR ALL
  USING ((SELECT public.is_admin()))
  WITH CHECK ((SELECT public.is_admin()));

-- =========================================================================
-- 3. DB Triggers Blocking Unapproved Direct Partner Edits on Stalls & Menus
--    Operational toggles (Open/Pause, Rain Mode, Emergency Close, -1/+1 Stock,
--    and live Order fulfillment) remain instant.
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
    THEN
      RAISE EXCEPTION 'APPROVAL_REQUIRED: Submit stall profile, UPI, timings, and location edits to Admin for approval first.'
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

CREATE OR REPLACE FUNCTION public.guard_partner_menu_direct_write()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF current_user IN ('anon', 'authenticated')
     AND NOT (SELECT public.is_admin())
     AND COALESCE(current_setting('protidesk.admin_change_apply', TRUE), '') <> 'on'
  THEN
    IF TG_OP IN ('INSERT', 'DELETE') THEN
      RAISE EXCEPTION 'APPROVAL_REQUIRED: Adding or deleting menu items requires Admin approval first.'
        USING ERRCODE = '42501';
    END IF;

    IF NEW.stall_id IS DISTINCT FROM OLD.stall_id
       OR NEW.name IS DISTINCT FROM OLD.name
       OR NEW.description IS DISTINCT FROM OLD.description
       OR NEW.price_inr IS DISTINCT FROM OLD.price_inr
       OR NEW.unit_cost_inr IS DISTINCT FROM OLD.unit_cost_inr
       OR NEW.protein_grams IS DISTINCT FROM OLD.protein_grams
       OR NEW.calories IS DISTINCT FROM OLD.calories
       OR NEW.diet_type IS DISTINCT FROM OLD.diet_type
       OR NEW.prep_mins IS DISTINCT FROM OLD.prep_mins
       OR NEW.prep_time_mins IS DISTINCT FROM OLD.prep_time_mins
       OR NEW.bestseller IS DISTINCT FROM OLD.bestseller
       OR NEW.fitness_tag IS DISTINCT FROM OLD.fitness_tag
       OR NEW.season_tag IS DISTINCT FROM OLD.season_tag
       OR NEW.category IS DISTINCT FROM OLD.category
       OR NEW.image_url IS DISTINCT FROM OLD.image_url
       OR NEW.clear_out_eligible IS DISTINCT FROM OLD.clear_out_eligible
       OR NEW.is_active IS DISTINCT FROM OLD.is_active
    THEN
      RAISE EXCEPTION 'APPROVAL_REQUIRED: Menu item, price, and availability edits require Admin approval first. Only daily portion counts can update immediately.'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS guard_partner_menu_direct_write ON public.menu_items;
CREATE TRIGGER guard_partner_menu_direct_write
  BEFORE INSERT OR UPDATE OR DELETE ON public.menu_items
  FOR EACH ROW EXECUTE FUNCTION public.guard_partner_menu_direct_write();

-- Tighten clear_out_offers RLS: partners read own & submit requests; only Admin/RPC mutates
DROP POLICY IF EXISTS "clear_out_vendor_admin_write" ON public.clear_out_offers;
DROP POLICY IF EXISTS "clear_out_admin_write" ON public.clear_out_offers;
CREATE POLICY "clear_out_admin_write" ON public.clear_out_offers
  FOR ALL
  USING ((SELECT public.is_admin()))
  WITH CHECK ((SELECT public.is_admin()));

-- Tighten menu_items RLS: direct INSERT/DELETE restricted to Admin/RPC; approved vendors update stock only
DROP POLICY IF EXISTS "menu_vendor_write" ON public.menu_items;
DROP POLICY IF EXISTS "menu_admin_insert" ON public.menu_items;
CREATE POLICY "menu_admin_insert" ON public.menu_items
  FOR INSERT
  WITH CHECK ((SELECT public.is_admin()));

DROP POLICY IF EXISTS "menu_admin_delete" ON public.menu_items;
CREATE POLICY "menu_admin_delete" ON public.menu_items
  FOR DELETE
  USING ((SELECT public.is_admin()));

DROP POLICY IF EXISTS "menu_vendor_or_admin_update" ON public.menu_items;
CREATE POLICY "menu_vendor_or_admin_update" ON public.menu_items
  FOR UPDATE
  USING (
    (SELECT public.is_admin())
    OR (
      (SELECT public.is_approved_vendor())
      AND EXISTS (
        SELECT 1 FROM public.stalls s
        WHERE s.id = menu_items.stall_id
          AND s.vendor_id = (SELECT public.current_app_user_id())
      )
    )
  )
  WITH CHECK (
    (SELECT public.is_admin())
    OR (
      (SELECT public.is_approved_vendor())
      AND EXISTS (
        SELECT 1 FROM public.stalls s
        WHERE s.id = menu_items.stall_id
          AND s.vendor_id = (SELECT public.current_app_user_id())
      )
    )
  );

-- =========================================================================
-- 4. Atomic Admin RPCs: Approve & Reject Partner Change Requests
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
  v_orig INTEGER;
  v_disc INTEGER;
  v_pct INTEGER;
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
      GREATEST(1, (v_p->>'price_inr')::INTEGER),
      COALESCE((v_p->>'unit_cost_inr')::INTEGER, ROUND(GREATEST(1, (v_p->>'price_inr')::INTEGER) * 0.55)::INTEGER),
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
      protein_grams = COALESCE((v_p->>'protein_grams')::INTEGER, protein_grams),
      calories = COALESCE((v_p->>'calories')::INTEGER, calories),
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

  ELSIF v_req.entity_type = 'STALL_PROFILE' THEN
    UPDATE public.stalls
    SET
      name = COALESCE(NULLIF(TRIM(v_p->>'name'), ''), name),
      upi_id = CASE WHEN v_p ? 'upi_id' THEN TRIM(COALESCE(v_p->>'upi_id', '')) ELSE upi_id END,
      slot_capacity = CASE WHEN v_p ? 'slot_capacity' THEN GREATEST(1, LEAST(100, (v_p->>'slot_capacity')::INTEGER)) ELSE slot_capacity END,
      phone = CASE WHEN v_p ? 'phone' THEN NULLIF(TRIM(COALESCE(v_p->>'phone', '')), '') ELSE phone END,
      owner_phone = CASE WHEN v_p ? 'owner_phone' THEN NULLIF(TRIM(COALESCE(v_p->>'owner_phone', '')), '') ELSE owner_phone END
    WHERE id = v_req.stall_id
    RETURNING id INTO v_applied_id;

  ELSIF v_req.entity_type = 'STALL_LOCATION' THEN
    v_lat := CASE WHEN v_p ? 'lat' AND NULLIF(v_p->>'lat', '') IS NOT NULL THEN (v_p->>'lat')::DOUBLE PRECISION ELSE NULL END;
    v_lng := CASE WHEN v_p ? 'lng' AND NULLIF(v_p->>'lng', '') IS NOT NULL THEN (v_p->>'lng')::DOUBLE PRECISION ELSE NULL END;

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
    v_orig := GREATEST(1, (v_p->>'original_price_inr')::INTEGER);
    v_disc := GREATEST(1, (v_p->>'discount_price_inr')::INTEGER);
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
      NULLIF(v_p->>'menu_item_id', '')::UUID,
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

CREATE OR REPLACE FUNCTION public.reject_partner_change_request(
  p_request_id UUID,
  p_notes TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_req RECORD;
  v_admin_id UUID;
BEGIN
  IF NOT (SELECT public.is_admin()) THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Only an active Admin can reject partner changes.'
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

  UPDATE public.partner_change_requests
  SET
    status = 'REJECTED',
    reviewer_notes = NULLIF(TRIM(COALESCE(p_notes, '')), ''),
    reviewed_by = v_admin_id,
    reviewed_at = NOW(),
    updated_at = NOW()
  WHERE id = p_request_id;

  RETURN jsonb_build_object(
    'id', p_request_id,
    'status', 'REJECTED',
    'entity_type', v_req.entity_type
  );
END;
$$;

-- =========================================================================
-- 5. Atomic Partner Application Review + Auto Stall Provisioning
-- =========================================================================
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
  v_lat DOUBLE PRECISION := 12.9352;
  v_lng DOUBLE PRECISION := 77.6245;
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
      role = 'VENDOR',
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
        ST_SetSRID(ST_MakePoint(COALESCE(v_lng, 77.6245), COALESCE(v_lat, 12.9352)), 4326)::geography,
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

REVOKE EXECUTE ON FUNCTION public.approve_partner_change_request(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.approve_partner_change_request(UUID, TEXT) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.reject_partner_change_request(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reject_partner_change_request(UUID, TEXT) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.approve_partner_application_and_link_stall(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.approve_partner_application_and_link_stall(UUID, TEXT) TO authenticated;

-- Table-level grants (RLS enforces buyer/vendor/admin row isolation)
GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.partner_applications TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.hygiene_inspections TO authenticated;
GRANT SELECT ON public.clear_out_offers TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.clear_out_offers TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.partner_change_requests TO authenticated;

GRANT EXECUTE ON FUNCTION public.current_app_user_id() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_approved_vendor() TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_access_profile() TO authenticated;

-- =========================================================================
-- 6. Realtime Publication for Partner Change Requests (idempotent)
-- =========================================================================
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.partner_change_requests;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
