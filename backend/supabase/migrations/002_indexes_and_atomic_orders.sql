-- Migration 002: Foreign Key & RLS Indexes, Hardened Security Helpers,
-- Realtime Routine Passes, and Atomic 8:30 AM Order / Cancellation RPCs.
-- Safe & idempotent for existing ProtiDesk Supabase databases.

-- 1. Column Upgrades, Missing Foreign Key & Query-Path Indexes
ALTER TABLE public.stalls ADD COLUMN IF NOT EXISTS last_rollover_on DATE;
ALTER TABLE public.routine_passes ADD COLUMN IF NOT EXISTS menu_item_id UUID REFERENCES public.menu_items(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_users_auth_uid ON public.users (auth_uid);
CREATE INDEX IF NOT EXISTS idx_stalls_vendor_id ON public.stalls (vendor_id);
CREATE INDEX IF NOT EXISTS idx_stalls_zone_id ON public.stalls (zone_id);
CREATE INDEX IF NOT EXISTS idx_menu_items_stall_active ON public.menu_items (stall_id, is_active);
CREATE INDEX IF NOT EXISTS idx_routine_passes_buyer_status ON public.routine_passes (buyer_id, status);
CREATE INDEX IF NOT EXISTS idx_routine_passes_stall_status ON public.routine_passes (stall_id, status);
CREATE INDEX IF NOT EXISTS idx_routine_passes_menu_item_id ON public.routine_passes (menu_item_id);
CREATE INDEX IF NOT EXISTS idx_orders_buyer_created ON public.orders (buyer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_stall_slot_status ON public.orders (stall_id, slot_time, status);
CREATE INDEX IF NOT EXISTS idx_orders_menu_item_id ON public.orders (menu_item_id);
CREATE INDEX IF NOT EXISTS idx_inventory_logs_stall_date ON public.daily_inventory_logs (stall_id, log_date DESC);
CREATE INDEX IF NOT EXISTS idx_inventory_logs_menu_item_id ON public.daily_inventory_logs (menu_item_id);

-- 2. Harden Auth Helper Functions & Auth Sync Trigger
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
    WHERE auth_uid = (SELECT auth.uid()) AND role = 'ADMIN'
  );
$$;

CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.users (auth_uid, email, full_name, role)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(COALESCE(NEW.email, 'user'), '@', 1)),
    'BUYER'
  )
  ON CONFLICT (auth_uid) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_auth_user();

CREATE OR REPLACE FUNCTION public.guard_user_role()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF current_user IN ('anon', 'authenticated') AND NOT (SELECT public.is_admin()) THEN
    IF TG_OP = 'INSERT' THEN
      NEW.role := CASE WHEN NEW.role = 'VENDOR' THEN 'VENDOR' ELSE 'BUYER' END;
    ELSE
      NEW.role := OLD.role;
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
    ELSE
      NEW.approval_status := OLD.approval_status;
      NEW.verified_clean := OLD.verified_clean;
      NEW.hygiene_fssai_verified := OLD.hygiene_fssai_verified;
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
    OR EXISTS (
      SELECT 1 FROM public.stalls s
      WHERE s.id = target_stall_id AND s.vendor_id = (SELECT public.current_app_user_id())
    )
  ) THEN
    RAISE EXCEPTION 'Unauthorized: only the stall owner or admin can pause for rain';
  END IF;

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

CREATE OR REPLACE FUNCTION public.buyer_ping(
  p_order_id UUID,
  p_claim_paid BOOLEAN DEFAULT FALSE
)
RETURNS VOID
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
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
$$;

-- 3. Atomic Rush-Hour Order Placement RPC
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
  v_buyer_id UUID;
  v_existing RECORD;
  v_stall RECORD;
  v_slot_used INTEGER;
  v_item_name TEXT;
  v_base_price INTEGER;
  v_final_price INTEGER;
  v_remaining_stock INTEGER;
  v_next_sold INTEGER;
BEGIN
  IF p_quantity IS NULL OR p_quantity <= 0 THEN
    RAISE EXCEPTION 'INVALID_QUANTITY: Quantity must be greater than zero';
  END IF;

  IF p_payment_status NOT IN ('PAY_AT_PICKUP', 'CLAIMED_PAID', 'UPI_CLAIMED', 'PAID') THEN
    RAISE EXCEPTION 'INVALID_PAYMENT_STATUS: Unsupported payment status %', p_payment_status;
  END IF;

  SELECT id, unit_price_inr, status INTO v_existing
  FROM public.orders
  WHERE id = p_order_id;

  IF FOUND THEN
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

  v_buyer_id := (SELECT public.current_app_user_id());

  IF (SELECT auth.uid()) IS NOT NULL AND v_buyer_id IS NULL THEN
    INSERT INTO public.users (auth_uid, email, role)
    SELECT u.id, u.email, 'BUYER'
    FROM auth.users u
    WHERE u.id = (SELECT auth.uid())
    ON CONFLICT (auth_uid) DO NOTHING;
    v_buyer_id := (SELECT public.current_app_user_id());
  END IF;

  SELECT id, approval_status, is_open, emergency_closed, rain_mode, clear_out_active, slot_capacity
  INTO v_stall
  FROM public.stalls
  WHERE id = p_stall_id
  FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'STALL_NOT_FOUND: Target stall does not exist';
  END IF;

  IF v_stall.approval_status <> 'ACTIVE'
     OR v_stall.is_open IS NOT TRUE
     OR v_stall.emergency_closed IS TRUE
     OR v_stall.rain_mode = 'PAUSED_RAIN' THEN
    RAISE EXCEPTION 'STALL_UNAVAILABLE: Stall is currently closed or paused';
  END IF;

  SELECT COALESCE(SUM(quantity), 0)::INTEGER INTO v_slot_used
  FROM public.orders
  WHERE stall_id = p_stall_id
    AND slot_time = p_slot_time
    AND status IN ('NEW', 'ACCEPTED', 'PREPPING', 'READY');

  IF v_slot_used + p_quantity > COALESCE(v_stall.slot_capacity, 15) THEN
    RAISE EXCEPTION 'SLOT_FULL: Pickup slot % has reached capacity', p_slot_time;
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
    RAISE EXCEPTION 'OUT_OF_STOCK: Item is sold out or unavailable';
  END IF;

  v_final_price := CASE
    WHEN v_stall.clear_out_active THEN ROUND(v_base_price * 0.75)::INTEGER
    ELSE v_base_price
  END;

  INSERT INTO public.orders (
    id, buyer_id, stall_id, menu_item_id, item_name, unit_price_inr,
    pickup_code, quantity, slot_time, routine_type, customizations,
    payment_status, two_mins_away, status
  )
  VALUES (
    p_order_id, v_buyer_id, p_stall_id, p_menu_item_id, v_item_name, v_final_price,
    p_pickup_code, p_quantity, p_slot_time, p_routine_type, COALESCE(p_customizations, '{}'),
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

-- 4. Atomic Order Cancellation & Stock Restore RPC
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
    OR (v_caller_id IS NOT NULL AND (v_order.buyer_id = v_caller_id OR v_order.vendor_id = v_caller_id))
    OR ((SELECT auth.uid()) IS NULL AND v_order.buyer_id IS NULL)
  ) THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Only the buyer, stall vendor, or admin can cancel this order';
  END IF;

  IF v_order.status = 'CANCELLED' THEN
    RETURN jsonb_build_object('order_id', p_order_id, 'already_cancelled', TRUE);
  END IF;

  IF v_order.status IN ('PICKED_UP', 'COMPLETED') THEN
    RAISE EXCEPTION 'ALREADY_PICKED_UP: Completed pickup cannot be cancelled';
  END IF;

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

-- 5. Add routine_passes to Realtime Publication
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.routine_passes;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.zones;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

REVOKE EXECUTE ON FUNCTION public.handle_rain_rollover(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.handle_rain_rollover(UUID) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.place_express_order(UUID, UUID, UUID, CHAR(4), TEXT, INTEGER, TEXT, TEXT[], TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.place_express_order(UUID, UUID, UUID, CHAR(4), TEXT, INTEGER, TEXT, TEXT[], TEXT) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.cancel_order_and_restore_stock(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_order_and_restore_stock(UUID) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.buyer_ping(UUID, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.buyer_ping(UUID, BOOLEAN) TO authenticated;
