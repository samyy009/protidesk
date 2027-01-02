-- ProtiDesk PostgreSQL + PostGIS Production Schema (Free Supabase Tier)
-- Idempotent & safe to run on a fresh project OR re-run to upgrade an existing database.
-- Paste into Supabase Dashboard -> SQL Editor -> Run.

CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- =========================================================================
-- 1. Users (Office Commuters, Gym Members, Micro-Vendors, Admins)
-- =========================================================================
CREATE TABLE IF NOT EXISTS public.users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_uid UUID UNIQUE REFERENCES auth.users(id) ON DELETE SET NULL,
  phone TEXT UNIQUE,
  email TEXT UNIQUE,
  full_name TEXT,
  role TEXT CHECK (role IN ('BUYER', 'VENDOR', 'ADMIN')) DEFAULT 'BUYER',
  routine_mode TEXT CHECK (routine_mode IN ('OFFICE_5DAY', 'GYM_MORNING_6DAY', 'GYM_EVENING_6DAY', 'BOTH')) DEFAULT 'OFFICE_5DAY',
  office_lat DOUBLE PRECISION,
  office_lng DOUBLE PRECISION,
  gym_lat DOUBLE PRECISION,
  gym_lng DOUBLE PRECISION,
  usual_item_id UUID,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- =========================================================================
-- 2. Hyperlocal Zones & Geofences (Admin Managed)
-- =========================================================================
CREATE TABLE IF NOT EXISTS public.zones (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  center_lat DOUBLE PRECISION NOT NULL,
  center_lng DOUBLE PRECISION NOT NULL,
  radius_meters INTEGER NOT NULL DEFAULT 500 CHECK (radius_meters > 0),
  is_active BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- =========================================================================
-- 3. Healthy Street Stalls (Daily GPS Relocation, Rain Mode, Hygiene & Slot Caps)
-- =========================================================================
CREATE TABLE IF NOT EXISTS public.stalls (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vendor_id UUID REFERENCES public.users(id) ON DELETE CASCADE,
  zone_id UUID REFERENCES public.zones(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  category TEXT CHECK (category IN ('BUDGET_PROTEIN', 'POPUP_BOWLS')) NOT NULL,
  approval_status TEXT CHECK (approval_status IN ('PENDING', 'ACTIVE', 'SUSPENDED')) DEFAULT 'PENDING',
  landmark TEXT,
  upi_id TEXT,
  phone TEXT,
  fssai_number TEXT,
  verified_clean BOOLEAN DEFAULT FALSE,
  hygiene_gloves BOOLEAN DEFAULT FALSE,
  hygiene_covered_prep BOOLEAN DEFAULT FALSE,
  hygiene_clean_packaging BOOLEAN DEFAULT FALSE,
  hygiene_fssai_verified BOOLEAN DEFAULT FALSE,
  hygiene_last_checked_at TIMESTAMPTZ,
  scheduled_open_time TEXT DEFAULT '07:00 AM',
  closing_time TEXT DEFAULT '10:30 AM',
  slot_capacity INTEGER DEFAULT 15 CHECK (slot_capacity > 0),
  clear_out_saved_count INTEGER DEFAULT 0 CHECK (clear_out_saved_count >= 0),
  is_open BOOLEAN DEFAULT FALSE,
  rain_mode TEXT CHECK (rain_mode IN ('NORMAL', 'SHELTER_DROP', 'PAUSED_RAIN')) DEFAULT 'NORMAL',
  clear_out_active BOOLEAN DEFAULT FALSE,
  emergency_closed BOOLEAN DEFAULT FALSE,
  location GEOGRAPHY(POINT, 4326) NOT NULL,
  lat DOUBLE PRECISION GENERATED ALWAYS AS (ST_Y(location::geometry)) STORED,
  lng DOUBLE PRECISION GENERATED ALWAYS AS (ST_X(location::geometry)) STORED,
  last_checkin_at TIMESTAMPTZ,
  last_rollover_on DATE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.stalls ADD COLUMN IF NOT EXISTS phone TEXT;
ALTER TABLE public.stalls ADD COLUMN IF NOT EXISTS clear_out_saved_count INTEGER DEFAULT 0;
ALTER TABLE public.stalls ADD COLUMN IF NOT EXISTS last_rollover_on DATE;

-- =========================================================================
-- 4. Menu Items (Macros, Unit Cost P&L, Season Tags & Walk-In Buffer Rule)
-- =========================================================================
CREATE TABLE IF NOT EXISTS public.menu_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  stall_id UUID REFERENCES public.stalls(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  price_inr INTEGER NOT NULL CHECK (price_inr >= 0),
  unit_cost_inr INTEGER DEFAULT 0 CHECK (unit_cost_inr >= 0),
  protein_grams INTEGER DEFAULT 16 CHECK (protein_grams >= 0),
  diet_type TEXT CHECK (diet_type IN ('VEG', 'EGG', 'NON_VEG')) DEFAULT 'VEG',
  prep_mins INTEGER DEFAULT 3 CHECK (prep_mins >= 0),
  bestseller BOOLEAN DEFAULT FALSE,
  fitness_tag TEXT CHECK (fitness_tag IN ('QUICK_BREAKFAST', 'PRE_WORKOUT', 'POST_WORKOUT')) DEFAULT 'QUICK_BREAKFAST',
  season_tag TEXT CHECK (season_tag IN ('ALL_YEAR', 'SUMMER', 'WINTER', 'MONSOON')) DEFAULT 'ALL_YEAR',
  prepared_qty INTEGER DEFAULT 0 CHECK (prepared_qty >= 0),
  walk_in_buffer INTEGER DEFAULT 0 CHECK (walk_in_buffer >= 0),
  daily_stock INTEGER DEFAULT 0 CHECK (daily_stock >= 0),
  sold_qty INTEGER DEFAULT 0 CHECK (sold_qty >= 0),
  is_active BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.menu_items ADD COLUMN IF NOT EXISTS unit_cost_inr INTEGER DEFAULT 0;
ALTER TABLE public.menu_items ADD COLUMN IF NOT EXISTS protein_grams INTEGER DEFAULT 16;
ALTER TABLE public.menu_items ADD COLUMN IF NOT EXISTS diet_type TEXT DEFAULT 'VEG';
ALTER TABLE public.menu_items ADD COLUMN IF NOT EXISTS prep_mins INTEGER DEFAULT 3;
ALTER TABLE public.menu_items ADD COLUMN IF NOT EXISTS bestseller BOOLEAN DEFAULT FALSE;

-- =========================================================================
-- 5. Routine Passes (5-Day Office / 6-Day Gym with Auto Rain Rollover)
-- =========================================================================
CREATE TABLE IF NOT EXISTS public.routine_passes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  buyer_id UUID REFERENCES public.users(id) ON DELETE CASCADE,
  stall_id UUID REFERENCES public.stalls(id) ON DELETE CASCADE,
  menu_item_id UUID REFERENCES public.menu_items(id) ON DELETE SET NULL,
  plan_type TEXT CHECK (plan_type IN ('OFFICE_5DAY', 'GYM_6DAY')) NOT NULL,
  remaining_days INTEGER NOT NULL CHECK (remaining_days >= 0),
  total_days INTEGER NOT NULL CHECK (total_days > 0),
  rollover_days_added INTEGER DEFAULT 0 CHECK (rollover_days_added >= 0),
  pickup_slot TEXT NOT NULL,
  status TEXT CHECK (status IN ('ACTIVE', 'PAUSED', 'COMPLETED')) DEFAULT 'ACTIVE',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.routine_passes ADD COLUMN IF NOT EXISTS menu_item_id UUID REFERENCES public.menu_items(id) ON DELETE SET NULL;

-- =========================================================================
-- 6. Orders (Express Pickup, Direct UPI Claim & Drive-By Ping)
-- =========================================================================
CREATE TABLE IF NOT EXISTS public.orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  buyer_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  stall_id UUID REFERENCES public.stalls(id) ON DELETE CASCADE,
  menu_item_id UUID REFERENCES public.menu_items(id) ON DELETE SET NULL,
  item_name TEXT NOT NULL,
  unit_price_inr INTEGER NOT NULL DEFAULT 0 CHECK (unit_price_inr >= 0),
  pickup_code CHAR(4) NOT NULL,
  quantity INTEGER DEFAULT 1 CHECK (quantity > 0),
  slot_time TEXT NOT NULL,
  routine_type TEXT,
  customizations TEXT[] DEFAULT '{}',
  payment_status TEXT CHECK (payment_status IN ('PAY_AT_PICKUP', 'CLAIMED_PAID', 'UPI_CLAIMED', 'PAID')) DEFAULT 'PAY_AT_PICKUP',
  payment_utr TEXT,
  payment_verified_at TIMESTAMPTZ,
  payment_verified_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  two_mins_away BOOLEAN DEFAULT FALSE,
  status TEXT CHECK (status IN ('NEW', 'ACCEPTED', 'PREPPING', 'READY', 'PICKED_UP', 'COMPLETED', 'CANCELLED')) DEFAULT 'PREPPING',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS payment_status TEXT DEFAULT 'PAY_AT_PICKUP';
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS payment_utr TEXT;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS payment_verified_at TIMESTAMPTZ;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS payment_verified_by UUID REFERENCES public.users(id) ON DELETE SET NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'orders_payment_status_check'
      AND conrelid = 'public.orders'::regclass
  ) THEN
    ALTER TABLE public.orders
      ADD CONSTRAINT orders_payment_status_check
      CHECK (payment_status IN ('PAY_AT_PICKUP', 'CLAIMED_PAID', 'UPI_CLAIMED', 'PAID'));
  END IF;
END $$;

-- =========================================================================
-- 7. Seasonal Sold vs. Unsold Inventory Log
-- =========================================================================
CREATE TABLE IF NOT EXISTS public.daily_inventory_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  stall_id UUID REFERENCES public.stalls(id) ON DELETE CASCADE,
  menu_item_id UUID REFERENCES public.menu_items(id) ON DELETE CASCADE,
  log_date DATE DEFAULT CURRENT_DATE,
  season TEXT CHECK (season IN ('SUMMER', 'WINTER', 'MONSOON')),
  weather_condition TEXT,
  prepared_qty INTEGER NOT NULL CHECK (prepared_qty >= 0),
  sold_qty INTEGER NOT NULL CHECK (sold_qty >= 0),
  unsold_saved_clearout INTEGER DEFAULT 0 CHECK (unsold_saved_clearout >= 0),
  unsold_qty INTEGER GENERATED ALWAYS AS (GREATEST(0, prepared_qty - sold_qty)) STORED,
  CONSTRAINT uq_daily_inventory_logs_item_date UNIQUE (stall_id, menu_item_id, log_date)
);

-- =========================================================================
-- Performance Indexes (PostGIS, Foreign Keys, RLS & Rush-Hour Slot Queries)
-- =========================================================================
CREATE INDEX IF NOT EXISTS idx_users_auth_uid ON public.users (auth_uid);
CREATE INDEX IF NOT EXISTS idx_stalls_location ON public.stalls USING GIST (location);
CREATE INDEX IF NOT EXISTS idx_stalls_status ON public.stalls (approval_status, is_open);
CREATE INDEX IF NOT EXISTS idx_stalls_vendor_id ON public.stalls (vendor_id);
CREATE INDEX IF NOT EXISTS idx_stalls_zone_id ON public.stalls (zone_id);
CREATE INDEX IF NOT EXISTS idx_menu_items_stall_active ON public.menu_items (stall_id, is_active);
CREATE INDEX IF NOT EXISTS idx_routine_passes_buyer_status ON public.routine_passes (buyer_id, status);
CREATE INDEX IF NOT EXISTS idx_routine_passes_stall_status ON public.routine_passes (stall_id, status);
CREATE INDEX IF NOT EXISTS idx_routine_passes_menu_item_id ON public.routine_passes (menu_item_id);
CREATE INDEX IF NOT EXISTS idx_orders_buyer_created ON public.orders (buyer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_stall_slot_status ON public.orders (stall_id, slot_time, status);
CREATE INDEX IF NOT EXISTS idx_orders_stall_slot_created ON public.orders (stall_id, slot_time, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_menu_item_id ON public.orders (menu_item_id);
CREATE INDEX IF NOT EXISTS idx_orders_payment_verified_by ON public.orders (payment_verified_by);
CREATE INDEX IF NOT EXISTS idx_inventory_logs_stall_date ON public.daily_inventory_logs (stall_id, log_date DESC);
CREATE INDEX IF NOT EXISTS idx_inventory_logs_menu_item_id ON public.daily_inventory_logs (menu_item_id);

-- =========================================================================
-- Morning Prep Forecast View (Security Invoker + Accurate Lateral Aggregation)
-- =========================================================================
CREATE OR REPLACE VIEW public.v_next_day_prep_forecast
WITH (security_invoker = true) AS
SELECT
  s.id AS stall_id,
  s.name AS stall_name,
  m.id AS menu_item_id,
  m.name AS item_name,
  p.n AS confirmed_pass_orders,
  l.avg_sold AS avg_daily_sold,
  (p.n + ROUND(l.avg_sold * 0.35))::INTEGER AS recommended_prep_qty
FROM public.stalls s
JOIN public.menu_items m ON m.stall_id = s.id AND m.is_active = TRUE
CROSS JOIN LATERAL (
  SELECT COUNT(*)::INTEGER AS n
  FROM public.routine_passes rp
  WHERE rp.status = 'ACTIVE'
    AND (rp.menu_item_id = m.id OR (rp.menu_item_id IS NULL AND rp.stall_id = s.id))
) p
CROSS JOIN LATERAL (
  SELECT COALESCE(ROUND(AVG(d.sold_qty)), 0)::INTEGER AS avg_sold
  FROM public.daily_inventory_logs d
  WHERE d.menu_item_id = m.id
) l;

REVOKE ALL ON public.v_next_day_prep_forecast FROM PUBLIC, anon;
GRANT SELECT ON public.v_next_day_prep_forecast TO authenticated;

-- =========================================================================
-- Auth Helper Functions (Hardened Search Path + Cached Lookup)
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
    WHERE auth_uid = (SELECT auth.uid()) AND role = 'ADMIN'
  );
$$;

-- Auto-create Buyer profile (+ PENDING partner application if signup metadata includes business_name)
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id UUID;
  v_existing_buyer_id UUID;
  v_full_name TEXT;
  v_phone TEXT;
  v_safe_phone TEXT;
  v_business_name TEXT;
  v_clean_email TEXT;
BEGIN
  v_clean_email := NULLIF(LOWER(TRIM(COALESCE(NEW.email, ''))), '');
  v_full_name := COALESCE(NULLIF(TRIM(NEW.raw_user_meta_data->>'full_name'), ''), split_part(COALESCE(NEW.email, 'user'), '@', 1));
  v_phone := NULLIF(TRIM(COALESCE(NEW.raw_user_meta_data->>'phone', '')), '');

  SELECT id INTO v_user_id
  FROM public.users
  WHERE auth_uid = NEW.id
  LIMIT 1;

  IF v_user_id IS NULL THEN
    IF v_clean_email IS NOT NULL THEN
      SELECT id INTO v_existing_buyer_id
      FROM public.users
      WHERE LOWER(email) = v_clean_email
        AND auth_uid IS NULL
        AND role = 'BUYER'
      LIMIT 1;
    END IF;

    v_safe_phone := CASE
      WHEN v_phone IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.users u WHERE u.phone = v_phone)
      THEN v_phone
      ELSE NULL
    END;

    IF v_existing_buyer_id IS NOT NULL THEN
      UPDATE public.users
      SET
        auth_uid = NEW.id,
        full_name = COALESCE(NULLIF(TRIM(public.users.full_name), ''), v_full_name),
        phone = COALESCE(public.users.phone, v_safe_phone)
      WHERE id = v_existing_buyer_id
      RETURNING id INTO v_user_id;
    ELSE
      IF v_clean_email IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.users WHERE LOWER(email) = v_clean_email
      ) THEN
        RAISE EXCEPTION 'ACCOUNT_EMAIL_CONFLICT: A public.users profile with email % already exists and cannot be auto-linked.', v_clean_email
          USING ERRCODE = '23505';
      END IF;

      INSERT INTO public.users (auth_uid, email, full_name, phone, role)
      VALUES (NEW.id, COALESCE(v_clean_email, NEW.email), v_full_name, v_safe_phone, 'BUYER')
      ON CONFLICT (auth_uid) DO UPDATE SET email = COALESCE(public.users.email, EXCLUDED.email)
      RETURNING id INTO v_user_id;
    END IF;
  END IF;

  v_business_name := NULLIF(TRIM(COALESCE(NEW.raw_user_meta_data->>'business_name', '')), '');
  IF v_business_name IS NOT NULL AND v_user_id IS NOT NULL AND to_regclass('public.partner_applications') IS NOT NULL THEN
    INSERT INTO public.partner_applications (
      user_id, owner_name, business_name, phone, email, location_text, fssai_number, fssai_status, status
    )
    SELECT
      v_user_id,
      v_full_name,
      v_business_name,
      COALESCE(v_phone, 'Not provided'),
      COALESCE(v_clean_email, NEW.email),
      COALESCE(NULLIF(TRIM(NEW.raw_user_meta_data->>'area'), ''), 'Pending Zone'),
      NULLIF(TRIM(COALESCE(NEW.raw_user_meta_data->>'fssai_number', '')), ''),
      'DOC_PENDING',
      'PENDING'
    WHERE NOT EXISTS (SELECT 1 FROM public.partner_applications pa WHERE pa.user_id = v_user_id);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_auth_user();

-- Server-side trigger guards (defense-in-depth alongside RLS)
CREATE OR REPLACE FUNCTION public.guard_user_role()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF current_user IN ('anon', 'authenticated') AND NOT (SELECT public.is_admin()) THEN
    IF TG_OP = 'INSERT' THEN
      NEW.role := 'BUYER';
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
      IF NEW.status IS DISTINCT FROM OLD.status AND (OLD.status = 'COMPLETED' OR NEW.status NOT IN ('ACTIVE', 'PAUSED')) THEN
        RAISE EXCEPTION 'INVALID_PASS_STATUS: Buyers can only pause or resume an active pass.'
          USING ERRCODE = '22023';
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

-- =========================================================================
-- RPC 1: 500m Radius Discovery Query (Free PostGIS Geospatial Lookup)
-- =========================================================================
CREATE OR REPLACE FUNCTION public.get_nearby_stalls(
  user_lat DOUBLE PRECISION,
  user_lng DOUBLE PRECISION,
  radius_meters INTEGER DEFAULT 500
)
RETURNS TABLE (
  id UUID,
  name TEXT,
  category TEXT,
  landmark TEXT,
  upi_id TEXT,
  verified_clean BOOLEAN,
  is_open BOOLEAN,
  rain_mode TEXT,
  clear_out_active BOOLEAN,
  emergency_closed BOOLEAN,
  closing_time TEXT,
  slot_capacity INTEGER,
  lat DOUBLE PRECISION,
  lng DOUBLE PRECISION,
  meters_away DOUBLE PRECISION
)
LANGUAGE sql
STABLE
SET search_path = public, extensions
AS $$
  SELECT
    s.id,
    s.name,
    s.category,
    s.landmark,
    s.upi_id,
    s.verified_clean,
    s.is_open,
    s.rain_mode,
    s.clear_out_active,
    s.emergency_closed,
    s.closing_time,
    s.slot_capacity,
    s.lat,
    s.lng,
    ROUND(
      ST_Distance(
        s.location,
        ST_SetSRID(ST_MakePoint(user_lng, user_lat), 4326)::geography
      )::numeric,
      1
    )::double precision AS meters_away
  FROM public.stalls s
  WHERE s.approval_status = 'ACTIVE'
    AND s.is_open = TRUE
    AND s.rain_mode <> 'PAUSED_RAIN'
    AND s.emergency_closed = FALSE
    AND ST_DWithin(
      s.location,
      ST_SetSRID(ST_MakePoint(user_lng, user_lat), 4326)::geography,
      radius_meters
    )
  ORDER BY meters_away ASC;
$$;

-- =========================================================================
-- RPC 2: Automatic Rain Pause & Idempotent Once-Per-Day IST Routine Pass Rollover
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
    OR EXISTS (
      SELECT 1 FROM public.users u
      JOIN public.stalls s ON s.vendor_id = u.id
      WHERE s.id = target_stall_id
        AND u.auth_uid = (SELECT auth.uid())
        AND u.role = 'VENDOR'
    )
  ) THEN
    RAISE EXCEPTION 'Unauthorized: only the stall owner or admin can pause for rain';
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

-- =========================================================================
-- RPC 3: Atomic Rush-Hour Order Placement (Prevents Overselling & Slot Overflow)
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
    RAISE EXCEPTION 'INVALID_QUANTITY: Quantity must be greater than zero'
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
    INSERT INTO public.users (auth_uid, email, role)
    SELECT u.id, u.email, 'BUYER'
    FROM auth.users u
    WHERE u.id = v_auth_uid
    ON CONFLICT (auth_uid) DO NOTHING;
    v_buyer_id := (SELECT public.current_app_user_id());
  END IF;

  IF v_buyer_id IS NULL THEN
    RAISE EXCEPTION 'PROFILE_MISSING: User profile could not be initialized.'
      USING ERRCODE = '42501';
  END IF;

  -- Idempotency check for offline queue replays (scoped to owner / vendor / admin)
  SELECT o.id, o.buyer_id, o.unit_price_inr, o.status, s.vendor_id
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

  SELECT id, approval_status, is_open, emergency_closed, rain_mode, clear_out_active, slot_capacity
  INTO v_stall
  FROM public.stalls
  WHERE id = p_stall_id
  FOR UPDATE;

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
    AND status IN ('NEW', 'ACCEPTED', 'PREPPING', 'READY')
    AND (created_at AT TIME ZONE 'Asia/Kolkata')::DATE = v_today_ist;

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
-- RPC 4: Atomic Order Cancellation & Inventory Restoration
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
    RAISE EXCEPTION 'ORDER_NOT_FOUND: Order does not exist';
  END IF;

  IF NOT (
    (SELECT public.is_admin())
    OR (v_caller_id IS NOT NULL AND (v_order.buyer_id = v_caller_id OR v_order.vendor_id = v_caller_id))
  ) THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Only the buyer, stall vendor, or admin can cancel this order';
  END IF;

  IF v_order.status = 'CANCELLED' THEN
    RETURN jsonb_build_object('order_id', p_order_id, 'already_cancelled', TRUE);
  END IF;

  IF v_order.status IN ('PICKED_UP', 'COMPLETED') THEN
    RAISE EXCEPTION 'ALREADY_PICKED_UP: Completed pickup cannot be cancelled';
  END IF;

  PERFORM set_config('protidesk.internal_rpc', 'on', TRUE);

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

-- =========================================================================
-- RPC 5: Scoped Buyer Ping & UPI Payment Claim (Cannot mutate price/status)
-- =========================================================================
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
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED: Please sign in to update this order.'
      USING ERRCODE = '42501';
  END IF;

  PERFORM set_config('protidesk.internal_rpc', 'on', TRUE);

  UPDATE public.orders
  SET
    two_mins_away = two_mins_away OR NOT COALESCE(p_claim_paid, FALSE),
    payment_status = CASE
      WHEN COALESCE(p_claim_paid, FALSE) AND payment_status = 'PAY_AT_PICKUP' THEN 'CLAIMED_PAID'
      ELSE payment_status
    END
  WHERE id = p_order_id
    AND buyer_id = (SELECT public.current_app_user_id());
END;
$$;

-- =========================================================================
-- Row Level Security (RLS) Policies (InitPlan Cached via SELECT wrapper)
-- =========================================================================
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.zones ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stalls ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.menu_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.routine_passes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_inventory_logs ENABLE ROW LEVEL SECURITY;

-- USERS policies (blocks client self-promotion to ADMIN)
DROP POLICY IF EXISTS "users_read_self_or_admin" ON public.users;
CREATE POLICY "users_read_self_or_admin" ON public.users
  FOR SELECT USING ((SELECT auth.uid()) = auth_uid OR (SELECT public.is_admin()));

DROP POLICY IF EXISTS "users_update_self" ON public.users;
CREATE POLICY "users_update_self" ON public.users
  FOR UPDATE
  USING ((SELECT auth.uid()) = auth_uid OR (SELECT public.is_admin()))
  WITH CHECK (
    (SELECT public.is_admin())
    OR (
      (SELECT auth.uid()) = auth_uid
      AND role = (SELECT u.role FROM public.users u WHERE u.auth_uid = (SELECT auth.uid()) LIMIT 1)
    )
  );

DROP POLICY IF EXISTS "users_insert_self" ON public.users;
CREATE POLICY "users_insert_self" ON public.users
  FOR INSERT
  WITH CHECK (
    (SELECT auth.uid()) = auth_uid
    AND role = 'BUYER'
  );

-- ZONES policies
DROP POLICY IF EXISTS "zones_public_read" ON public.zones;
CREATE POLICY "zones_public_read" ON public.zones
  FOR SELECT USING (TRUE);

DROP POLICY IF EXISTS "zones_admin_write" ON public.zones;
CREATE POLICY "zones_admin_write" ON public.zones
  FOR ALL
  USING ((SELECT public.is_admin()))
  WITH CHECK ((SELECT public.is_admin()));

-- STALLS policies
DROP POLICY IF EXISTS "stalls_public_read" ON public.stalls;
CREATE POLICY "stalls_public_read" ON public.stalls
  FOR SELECT USING (
    approval_status = 'ACTIVE'
    OR vendor_id = (SELECT public.current_app_user_id())
    OR (SELECT public.is_admin())
  );

DROP POLICY IF EXISTS "stalls_vendor_insert" ON public.stalls;
CREATE POLICY "stalls_vendor_insert" ON public.stalls
  FOR INSERT
  WITH CHECK (
    vendor_id = (SELECT public.current_app_user_id())
    OR (SELECT public.is_admin())
  );

DROP POLICY IF EXISTS "stalls_vendor_update" ON public.stalls;
CREATE POLICY "stalls_vendor_update" ON public.stalls
  FOR UPDATE
  USING (
    vendor_id = (SELECT public.current_app_user_id())
    OR (SELECT public.is_admin())
  )
  WITH CHECK (
    vendor_id = (SELECT public.current_app_user_id())
    OR (SELECT public.is_admin())
  );

-- MENU ITEMS policies
DROP POLICY IF EXISTS "menu_public_read" ON public.menu_items;
CREATE POLICY "menu_public_read" ON public.menu_items
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.stalls s
      WHERE s.id = menu_items.stall_id
        AND (
          s.approval_status = 'ACTIVE'
          OR s.vendor_id = (SELECT public.current_app_user_id())
          OR (SELECT public.is_admin())
        )
    )
  );

DROP POLICY IF EXISTS "menu_vendor_write" ON public.menu_items;
CREATE POLICY "menu_vendor_write" ON public.menu_items
  FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.stalls s
      WHERE s.id = menu_items.stall_id
        AND (
          s.vendor_id = (SELECT public.current_app_user_id())
          OR (SELECT public.is_admin())
        )
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.stalls s
      WHERE s.id = menu_items.stall_id
        AND (
          s.vendor_id = (SELECT public.current_app_user_id())
          OR (SELECT public.is_admin())
        )
    )
  );

-- ROUTINE PASSES policies
DROP POLICY IF EXISTS "passes_buyer_vendor_admin_read" ON public.routine_passes;
CREATE POLICY "passes_buyer_vendor_admin_read" ON public.routine_passes
  FOR SELECT USING (
    buyer_id = (SELECT public.current_app_user_id())
    OR (SELECT public.is_admin())
    OR EXISTS (
      SELECT 1 FROM public.stalls s
      WHERE s.id = routine_passes.stall_id
        AND s.vendor_id = (SELECT public.current_app_user_id())
    )
  );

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

-- ORDERS policies
DROP POLICY IF EXISTS "orders_read_own_or_vendor" ON public.orders;
CREATE POLICY "orders_read_own_or_vendor" ON public.orders
  FOR SELECT USING (
    buyer_id = (SELECT public.current_app_user_id())
    OR (SELECT public.is_admin())
    OR EXISTS (
      SELECT 1 FROM public.stalls s
      WHERE s.id = orders.stall_id
        AND s.vendor_id = (SELECT public.current_app_user_id())
    )
  );

DROP POLICY IF EXISTS "orders_buyer_insert" ON public.orders;
CREATE POLICY "orders_buyer_insert" ON public.orders
  FOR INSERT
  WITH CHECK ((SELECT public.is_admin()));

DROP POLICY IF EXISTS "orders_buyer_or_vendor_update" ON public.orders;
CREATE POLICY "orders_buyer_or_vendor_update" ON public.orders
  FOR UPDATE
  USING (
    buyer_id = (SELECT public.current_app_user_id())
    OR (SELECT public.is_admin())
    OR EXISTS (
      SELECT 1 FROM public.stalls s
      WHERE s.id = orders.stall_id
        AND s.vendor_id = (SELECT public.current_app_user_id())
    )
  )
  WITH CHECK (
    buyer_id = (SELECT public.current_app_user_id())
    OR (SELECT public.is_admin())
    OR EXISTS (
      SELECT 1 FROM public.stalls s
      WHERE s.id = orders.stall_id
        AND s.vendor_id = (SELECT public.current_app_user_id())
    )
  );

-- DAILY INVENTORY LOGS policies
DROP POLICY IF EXISTS "inventory_vendor_admin_all" ON public.daily_inventory_logs;
CREATE POLICY "inventory_vendor_admin_all" ON public.daily_inventory_logs
  FOR ALL
  USING (
    (SELECT public.is_admin())
    OR EXISTS (
      SELECT 1 FROM public.stalls s
      WHERE s.id = daily_inventory_logs.stall_id
        AND s.vendor_id = (SELECT public.current_app_user_id())
    )
  )
  WITH CHECK (
    (SELECT public.is_admin())
    OR EXISTS (
      SELECT 1 FROM public.stalls s
      WHERE s.id = daily_inventory_logs.stall_id
        AND s.vendor_id = (SELECT public.current_app_user_id())
    )
  );

-- =========================================================================
-- Realtime Broadcast Publication (Idempotent — safe to re-run)
-- =========================================================================
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.stalls;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.menu_items;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.orders;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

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

-- Least-Privilege Function Grants (Production: mutating RPCs require authenticated session;
-- pilot/demo opens anon via dev_demo_rls.sql explicitly)
REVOKE EXECUTE ON FUNCTION public.handle_rain_rollover(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.handle_rain_rollover(UUID) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.place_express_order(UUID, UUID, UUID, CHAR(4), TEXT, INTEGER, TEXT, TEXT[], TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.place_express_order(UUID, UUID, UUID, CHAR(4), TEXT, INTEGER, TEXT, TEXT[], TEXT) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.cancel_order_and_restore_stock(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_order_and_restore_stock(UUID) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.buyer_ping(UUID, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.buyer_ping(UUID, BOOLEAN) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.handle_new_auth_user() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.guard_user_role() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.guard_stall_approval() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.guard_routine_pass_write() FROM PUBLIC, anon, authenticated;

REVOKE EXECUTE ON FUNCTION public.current_app_user_id() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.current_app_user_id() TO anon, authenticated;

REVOKE EXECUTE ON FUNCTION public.is_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_admin() TO anon, authenticated;

GRANT EXECUTE ON FUNCTION public.get_nearby_stalls(DOUBLE PRECISION, DOUBLE PRECISION, INTEGER) TO anon, authenticated;
