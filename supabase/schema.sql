-- ProtiDesk PostgreSQL + PostGIS Schema (Free Supabase Tier)
-- Paste and run this entire script in your Supabase Dashboard → SQL Editor.

CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Users (Office Commuters, Gym Members, Micro-Vendors, Admins)
CREATE TABLE IF NOT EXISTS users (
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

-- 2. Hyperlocal Zones & Geofences (Admin Managed)
CREATE TABLE IF NOT EXISTS zones (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  center_lat DOUBLE PRECISION NOT NULL,
  center_lng DOUBLE PRECISION NOT NULL,
  radius_meters INTEGER DEFAULT 500,
  is_active BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 3. Healthy Street Stalls (Daily GPS Relocation, Rain Mode, Hygiene & Slot Caps)
CREATE TABLE IF NOT EXISTS stalls (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vendor_id UUID REFERENCES users(id) ON DELETE CASCADE,
  zone_id UUID REFERENCES zones(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  category TEXT CHECK (category IN ('BUDGET_PROTEIN', 'POPUP_BOWLS')) NOT NULL,
  approval_status TEXT CHECK (approval_status IN ('PENDING', 'ACTIVE', 'SUSPENDED')) DEFAULT 'PENDING',
  landmark TEXT,
  upi_id TEXT,
  fssai_number TEXT,
  verified_clean BOOLEAN DEFAULT FALSE,
  hygiene_gloves BOOLEAN DEFAULT FALSE,
  hygiene_covered_prep BOOLEAN DEFAULT FALSE,
  hygiene_clean_packaging BOOLEAN DEFAULT FALSE,
  hygiene_fssai_verified BOOLEAN DEFAULT FALSE,
  hygiene_last_checked_at TIMESTAMPTZ,
  scheduled_open_time TEXT DEFAULT '07:00 AM',
  closing_time TEXT DEFAULT '10:30 AM',
  slot_capacity INTEGER DEFAULT 15,
  is_open BOOLEAN DEFAULT FALSE,
  rain_mode TEXT CHECK (rain_mode IN ('NORMAL', 'SHELTER_DROP', 'PAUSED_RAIN')) DEFAULT 'NORMAL',
  clear_out_active BOOLEAN DEFAULT FALSE,
  emergency_closed BOOLEAN DEFAULT FALSE,
  location GEOGRAPHY(POINT, 4326) NOT NULL,
  lat DOUBLE PRECISION GENERATED ALWAYS AS (ST_Y(location::geometry)) STORED,
  lng DOUBLE PRECISION GENERATED ALWAYS AS (ST_X(location::geometry)) STORED,
  last_checkin_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_stalls_location ON stalls USING GIST (location);
CREATE INDEX IF NOT EXISTS idx_stalls_status ON stalls (approval_status, is_open);

-- 4. Menu Items (With Season Tags & Walk-In Buffer Rule)
CREATE TABLE IF NOT EXISTS menu_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  stall_id UUID REFERENCES stalls(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  price_inr INTEGER NOT NULL,
  fitness_tag TEXT CHECK (fitness_tag IN ('QUICK_BREAKFAST', 'PRE_WORKOUT', 'POST_WORKOUT')) DEFAULT 'QUICK_BREAKFAST',
  season_tag TEXT CHECK (season_tag IN ('ALL_YEAR', 'SUMMER', 'WINTER', 'MONSOON')) DEFAULT 'ALL_YEAR',
  prepared_qty INTEGER DEFAULT 0,
  walk_in_buffer INTEGER DEFAULT 0,
  daily_stock INTEGER DEFAULT 0,
  sold_qty INTEGER DEFAULT 0,
  is_active BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 5. Routine Passes (5-Day Office / 6-Day Gym with Auto Rain Rollover)
CREATE TABLE IF NOT EXISTS routine_passes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  buyer_id UUID REFERENCES users(id) ON DELETE CASCADE,
  stall_id UUID REFERENCES stalls(id) ON DELETE CASCADE,
  plan_type TEXT CHECK (plan_type IN ('OFFICE_5DAY', 'GYM_6DAY')) NOT NULL,
  remaining_days INTEGER NOT NULL,
  total_days INTEGER NOT NULL,
  rollover_days_added INTEGER DEFAULT 0,
  pickup_slot TEXT NOT NULL,
  status TEXT CHECK (status IN ('ACTIVE', 'PAUSED', 'COMPLETED')) DEFAULT 'ACTIVE',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 6. Orders (Express Pickup, Customizations & Drive-By Ping)
CREATE TABLE IF NOT EXISTS orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  buyer_id UUID REFERENCES users(id) ON DELETE SET NULL,
  stall_id UUID REFERENCES stalls(id) ON DELETE CASCADE,
  menu_item_id UUID REFERENCES menu_items(id) ON DELETE SET NULL,
  item_name TEXT NOT NULL,
  unit_price_inr INTEGER NOT NULL DEFAULT 0,
  pickup_code CHAR(4) NOT NULL,
  quantity INTEGER DEFAULT 1,
  slot_time TEXT NOT NULL,
  routine_type TEXT,
  customizations TEXT[] DEFAULT '{}',
  two_mins_away BOOLEAN DEFAULT FALSE,
  status TEXT CHECK (status IN ('PREPPING', 'READY', 'PICKED_UP', 'CANCELLED')) DEFAULT 'PREPPING',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 7. Seasonal Sold vs. Unsold Inventory Log
CREATE TABLE IF NOT EXISTS daily_inventory_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  stall_id UUID REFERENCES stalls(id) ON DELETE CASCADE,
  menu_item_id UUID REFERENCES menu_items(id) ON DELETE CASCADE,
  log_date DATE DEFAULT CURRENT_DATE,
  season TEXT CHECK (season IN ('SUMMER', 'WINTER', 'MONSOON')),
  weather_condition TEXT,
  prepared_qty INTEGER NOT NULL,
  sold_qty INTEGER NOT NULL,
  unsold_saved_clearout INTEGER DEFAULT 0,
  unsold_qty INTEGER GENERATED ALWAYS AS (GREATEST(0, prepared_qty - sold_qty)) STORED
);

-- =========================================================================
-- RPC 1: 500m Radius Discovery Query (Free PostGIS Geospatial Lookup)
-- =========================================================================
CREATE OR REPLACE FUNCTION get_nearby_stalls(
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
  FROM stalls s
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
-- Auth Helper Functions (Defined before RPCs and RLS policies)
-- =========================================================================
CREATE OR REPLACE FUNCTION current_app_user_id()
RETURNS UUID
LANGUAGE sql
STABLE
AS $$
  SELECT id FROM users WHERE auth_uid = auth.uid() LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
AS $$
  SELECT EXISTS (
    SELECT 1 FROM users WHERE auth_uid = auth.uid() AND role = 'ADMIN'
  );
$$;

-- =========================================================================
-- RPC 2: Automatic Rain Pause & +1 Day Routine Pass Rollover
-- =========================================================================
CREATE OR REPLACE FUNCTION handle_rain_rollover(target_stall_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  updated_passes INTEGER;
BEGIN
  IF NOT (
    is_admin()
    OR EXISTS (
      SELECT 1 FROM stalls s
      WHERE s.id = target_stall_id AND s.vendor_id = current_app_user_id()
    )
  ) THEN
    RAISE EXCEPTION 'Unauthorized: only the stall owner or admin can pause for rain';
  END IF;

  UPDATE stalls
  SET rain_mode = 'PAUSED_RAIN',
      is_open = FALSE,
      last_checkin_at = NOW()
  WHERE id = target_stall_id;

  UPDATE routine_passes
  SET remaining_days = remaining_days + 1,
      rollover_days_added = rollover_days_added + 1
  WHERE stall_id = target_stall_id
    AND status = 'ACTIVE';

  GET DIAGNOSTICS updated_passes = ROW_COUNT;

  RETURN jsonb_build_object(
    'stall_id', target_stall_id,
    'rain_mode', 'PAUSED_RAIN',
    'passes_extended', updated_passes
  );
END;
$$;

-- =========================================================================
-- Row Level Security (RLS) Policies
-- =========================================================================
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE zones ENABLE ROW LEVEL SECURITY;
ALTER TABLE stalls ENABLE ROW LEVEL SECURITY;
ALTER TABLE menu_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE routine_passes ENABLE ROW LEVEL SECURITY;
ALTER TABLE orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE daily_inventory_logs ENABLE ROW LEVEL SECURITY;

-- USERS policies
DROP POLICY IF EXISTS "users_read_self_or_admin" ON users;
CREATE POLICY "users_read_self_or_admin" ON users
  FOR SELECT USING (auth_uid = auth.uid() OR is_admin());

DROP POLICY IF EXISTS "users_update_self" ON users;
CREATE POLICY "users_update_self" ON users
  FOR UPDATE USING (auth_uid = auth.uid() OR is_admin());

DROP POLICY IF EXISTS "users_insert_self" ON users;
CREATE POLICY "users_insert_self" ON users
  FOR INSERT WITH CHECK (auth_uid = auth.uid());

-- ZONES policies
DROP POLICY IF EXISTS "zones_public_read" ON zones;
CREATE POLICY "zones_public_read" ON zones
  FOR SELECT USING (TRUE);

DROP POLICY IF EXISTS "zones_admin_write" ON zones;
CREATE POLICY "zones_admin_write" ON zones
  FOR ALL USING (is_admin()) WITH CHECK (is_admin());

-- STALLS policies
DROP POLICY IF EXISTS "stalls_public_read" ON stalls;
CREATE POLICY "stalls_public_read" ON stalls
  FOR SELECT USING (approval_status = 'ACTIVE' OR vendor_id = current_app_user_id() OR is_admin());

DROP POLICY IF EXISTS "stalls_vendor_insert" ON stalls;
CREATE POLICY "stalls_vendor_insert" ON stalls
  FOR INSERT WITH CHECK (vendor_id = current_app_user_id() OR is_admin());

DROP POLICY IF EXISTS "stalls_vendor_update" ON stalls;
CREATE POLICY "stalls_vendor_update" ON stalls
  FOR UPDATE USING (vendor_id = current_app_user_id() OR is_admin())
  WITH CHECK (vendor_id = current_app_user_id() OR is_admin());

-- MENU ITEMS policies
DROP POLICY IF EXISTS "menu_public_read" ON menu_items;
CREATE POLICY "menu_public_read" ON menu_items
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM stalls s
      WHERE s.id = menu_items.stall_id
        AND (s.approval_status = 'ACTIVE' OR s.vendor_id = current_app_user_id() OR is_admin())
    )
  );

DROP POLICY IF EXISTS "menu_vendor_write" ON menu_items;
CREATE POLICY "menu_vendor_write" ON menu_items
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM stalls s
      WHERE s.id = menu_items.stall_id
        AND (s.vendor_id = current_app_user_id() OR is_admin())
    )
  );

-- ROUTINE PASSES policies
DROP POLICY IF EXISTS "passes_buyer_vendor_admin_read" ON routine_passes;
CREATE POLICY "passes_buyer_vendor_admin_read" ON routine_passes
  FOR SELECT USING (
    buyer_id = current_app_user_id()
    OR is_admin()
    OR EXISTS (
      SELECT 1 FROM stalls s
      WHERE s.id = routine_passes.stall_id AND s.vendor_id = current_app_user_id()
    )
  );

DROP POLICY IF EXISTS "passes_buyer_insert" ON routine_passes;
CREATE POLICY "passes_buyer_insert" ON routine_passes
  FOR INSERT WITH CHECK (buyer_id = current_app_user_id() OR is_admin());

DROP POLICY IF EXISTS "passes_buyer_update" ON routine_passes;
CREATE POLICY "passes_buyer_update" ON routine_passes
  FOR UPDATE USING (buyer_id = current_app_user_id() OR is_admin());

-- ORDERS policies
DROP POLICY IF EXISTS "orders_read_own_or_vendor" ON orders;
CREATE POLICY "orders_read_own_or_vendor" ON orders
  FOR SELECT USING (
    buyer_id = current_app_user_id()
    OR is_admin()
    OR EXISTS (
      SELECT 1 FROM stalls s
      WHERE s.id = orders.stall_id AND s.vendor_id = current_app_user_id()
    )
  );

DROP POLICY IF EXISTS "orders_buyer_insert" ON orders;
CREATE POLICY "orders_buyer_insert" ON orders
  FOR INSERT WITH CHECK (buyer_id = current_app_user_id() OR is_admin());

DROP POLICY IF EXISTS "orders_buyer_or_vendor_update" ON orders;
CREATE POLICY "orders_buyer_or_vendor_update" ON orders
  FOR UPDATE USING (
    buyer_id = current_app_user_id()
    OR is_admin()
    OR EXISTS (
      SELECT 1 FROM stalls s
      WHERE s.id = orders.stall_id AND s.vendor_id = current_app_user_id()
    )
  );

-- DAILY INVENTORY LOGS policies
DROP POLICY IF EXISTS "inventory_vendor_admin_all" ON daily_inventory_logs;
CREATE POLICY "inventory_vendor_admin_all" ON daily_inventory_logs
  FOR ALL USING (
    is_admin()
    OR EXISTS (
      SELECT 1 FROM stalls s
      WHERE s.id = daily_inventory_logs.stall_id AND s.vendor_id = current_app_user_id()
    )
  );

-- =========================================================================
-- Realtime Broadcast Publication (Idempotent — safe to re-run)
-- =========================================================================
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE stalls;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE menu_items;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE orders;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
