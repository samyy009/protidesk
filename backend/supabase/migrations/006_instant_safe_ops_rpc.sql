-- ProtiDesk Migration 006: Safe Instant Daily Ops for Approved Food Partners
-- Allows approved partners to act instantly ONLY within tight server-enforced caps:
--   1) Morning GPS check-in within <= 150 meters of current stall pin
--   2) Clear-Out flash deals between 15% and 30% OFF (verified against menu_items.price_inr)
--   3) Pausing active Clear-Out deals (or re-enabling 15%-30% deals)
-- Anything outside those limits (>150m relocation, <15% or >30% discount, menu/price/UPI/timings)
-- continues to require Admin approval via partner_change_requests.
-- Run AFTER Migration 005 in Supabase Dashboard -> SQL Editor. Idempotent.

-- =========================================================================
-- 1. Safe Instant Morning GPS Check-In (<= 150 meters)
-- =========================================================================
CREATE OR REPLACE FUNCTION public.partner_quick_gps_checkin(
  p_stall_id UUID,
  p_lat DOUBLE PRECISION,
  p_lng DOUBLE PRECISION
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_stall RECORD;
  v_new_point GEOGRAPHY;
  v_dist DOUBLE PRECISION;
  v_is_admin BOOLEAN;
BEGIN
  v_is_admin := (SELECT public.is_admin());
  IF NOT (
    v_is_admin
    OR (
      (SELECT public.is_approved_vendor())
      AND EXISTS (
        SELECT 1 FROM public.stalls s
        WHERE s.id = p_stall_id AND s.vendor_id = (SELECT public.current_app_user_id())
      )
    )
  ) THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Only the approved stall owner or admin can check in GPS.'
      USING ERRCODE = '42501';
  END IF;

  IF p_lat IS NULL OR p_lng IS NULL
     OR p_lat <> p_lat OR p_lng <> p_lng
     OR p_lat < -90 OR p_lat > 90
     OR p_lng < -180 OR p_lng > 180
  THEN
    RAISE EXCEPTION 'INVALID_COORDS: Latitude must be within -90..90 and longitude within -180..180.';
  END IF;

  SELECT id, location INTO v_stall
  FROM public.stalls
  WHERE id = p_stall_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'STALL_NOT_FOUND: Target stall does not exist.';
  END IF;

  v_new_point := ST_SetSRID(ST_MakePoint(p_lng, p_lat), 4326)::geography;
  v_dist := ROUND(ST_Distance(v_stall.location, v_new_point)::numeric, 1)::double precision;

  IF NOT v_is_admin AND v_dist > 150 THEN
    RETURN jsonb_build_object(
      'applied', FALSE,
      'approval_required', TRUE,
      'distance_meters', v_dist,
      'max_instant_meters', 150
    );
  END IF;

  PERFORM set_config('protidesk.internal_rpc', 'on', TRUE);

  UPDATE public.stalls
  SET location = v_new_point,
      last_checkin_at = NOW()
  WHERE id = p_stall_id;

  RETURN jsonb_build_object(
    'applied', TRUE,
    'approval_required', FALSE,
    'distance_meters', v_dist,
    'lat', p_lat,
    'lng', p_lng
  );
END;
$$;

-- =========================================================================
-- 2. Safe Instant Clear-Out Deal Publishing (15% - 30% OFF cap)
-- =========================================================================
CREATE OR REPLACE FUNCTION public.partner_publish_safe_clear_out(
  p_stall_id UUID,
  p_menu_item_id UUID,
  p_item_name TEXT,
  p_original_price_inr INTEGER,
  p_discount_price_inr INTEGER,
  p_remaining_qty INTEGER DEFAULT 5
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_is_admin BOOLEAN;
  v_orig INTEGER;
  v_disc INTEGER;
  v_pct INTEGER;
  v_name TEXT;
  v_offer_id UUID;
BEGIN
  v_is_admin := (SELECT public.is_admin());
  IF NOT (
    v_is_admin
    OR (
      (SELECT public.is_approved_vendor())
      AND EXISTS (
        SELECT 1 FROM public.stalls s
        WHERE s.id = p_stall_id AND s.vendor_id = (SELECT public.current_app_user_id())
      )
    )
  ) THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Only the approved stall owner or admin can publish Clear-Out deals.'
      USING ERRCODE = '42501';
  END IF;

  v_name := TRIM(COALESCE(p_item_name, ''));
  v_orig := p_original_price_inr;

  -- When linked to a menu item, verify ownership and use authoritative menu price
  IF p_menu_item_id IS NOT NULL THEN
    SELECT name, price_inr INTO v_name, v_orig
    FROM public.menu_items
    WHERE id = p_menu_item_id AND stall_id = p_stall_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'INVALID_MENU_ITEM: Referenced menu item does not belong to this stall.';
    END IF;
  END IF;

  v_disc := p_discount_price_inr;
  IF v_name = '' THEN
    RAISE EXCEPTION 'INVALID_NAME: Item name is required.';
  END IF;
  IF v_orig IS NULL OR v_orig < 2 OR v_disc IS NULL OR v_disc < 1 OR v_disc >= v_orig THEN
    RAISE EXCEPTION 'INVALID_DISCOUNT: Clear-out price must be lower than original price and at least ₹1.';
  END IF;

  v_pct := ROUND(((v_orig - v_disc)::NUMERIC / v_orig) * 100)::INTEGER;

  IF NOT v_is_admin AND (v_pct < 15 OR v_pct > 30) THEN
    RETURN jsonb_build_object(
      'applied', FALSE,
      'approval_required', TRUE,
      'discount_pct', v_pct,
      'min_instant_pct', 15,
      'max_instant_pct', 30
    );
  END IF;

  PERFORM set_config('protidesk.internal_rpc', 'on', TRUE);
  PERFORM set_config('protidesk.admin_change_apply', 'on', TRUE);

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
    p_stall_id,
    p_menu_item_id,
    v_name,
    v_orig,
    v_disc,
    v_pct,
    GREATEST(1, COALESCE(p_remaining_qty, 5)),
    TRUE
  )
  RETURNING id INTO v_offer_id;

  UPDATE public.stalls
  SET clear_out_active = TRUE
  WHERE id = p_stall_id;

  RETURN jsonb_build_object(
    'applied', TRUE,
    'approval_required', FALSE,
    'offer_id', v_offer_id,
    'discount_pct', v_pct,
    'original_price_inr', v_orig,
    'discount_price_inr', v_disc
  );
END;
$$;

-- =========================================================================
-- 3. Safe Instant Pause / Toggle for Existing Clear-Out Offers
-- =========================================================================
CREATE OR REPLACE FUNCTION public.partner_toggle_safe_clear_out(
  p_offer_id UUID,
  p_is_active BOOLEAN
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_offer RECORD;
  v_is_admin BOOLEAN;
BEGIN
  v_is_admin := (SELECT public.is_admin());

  SELECT co.*, s.vendor_id
  INTO v_offer
  FROM public.clear_out_offers co
  JOIN public.stalls s ON s.id = co.stall_id
  WHERE co.id = p_offer_id
  FOR UPDATE OF co;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'TARGET_NOT_FOUND: Clear-out offer does not exist.';
  END IF;

  IF NOT (
    v_is_admin
    OR (
      (SELECT public.is_approved_vendor())
      AND v_offer.vendor_id = (SELECT public.current_app_user_id())
    )
  ) THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Only the approved stall owner or admin can toggle this offer.'
      USING ERRCODE = '42501';
  END IF;

  -- Pausing is always instant; re-activating requires 15%-30% cap (unless Admin)
  IF COALESCE(p_is_active, FALSE) IS TRUE
     AND NOT v_is_admin
     AND (v_offer.discount_pct < 15 OR v_offer.discount_pct > 30)
  THEN
    RETURN jsonb_build_object(
      'applied', FALSE,
      'approval_required', TRUE,
      'discount_pct', v_offer.discount_pct
    );
  END IF;

  PERFORM set_config('protidesk.internal_rpc', 'on', TRUE);
  PERFORM set_config('protidesk.admin_change_apply', 'on', TRUE);

  UPDATE public.clear_out_offers
  SET is_active = COALESCE(p_is_active, FALSE)
  WHERE id = p_offer_id;

  UPDATE public.stalls
  SET clear_out_active = EXISTS (
    SELECT 1 FROM public.clear_out_offers co
    WHERE co.stall_id = v_offer.stall_id AND co.is_active = TRUE
  )
  WHERE id = v_offer.stall_id;

  RETURN jsonb_build_object(
    'applied', TRUE,
    'approval_required', FALSE,
    'offer_id', p_offer_id,
    'is_active', COALESCE(p_is_active, FALSE)
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.partner_quick_gps_checkin(UUID, DOUBLE PRECISION, DOUBLE PRECISION) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.partner_quick_gps_checkin(UUID, DOUBLE PRECISION, DOUBLE PRECISION) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.partner_publish_safe_clear_out(UUID, UUID, TEXT, INTEGER, INTEGER, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.partner_publish_safe_clear_out(UUID, UUID, TEXT, INTEGER, INTEGER, INTEGER) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.partner_toggle_safe_clear_out(UUID, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.partner_toggle_safe_clear_out(UUID, BOOLEAN) TO authenticated;
