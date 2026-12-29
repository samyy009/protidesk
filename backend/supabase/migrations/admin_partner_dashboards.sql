-- ProtiDesk Admin & Partner Dashboards Migration + Hardened RLS Policies
-- Run AFTER backend/supabase/schema.sql in Supabase Dashboard -> SQL Editor.
-- Idempotent: preserves existing tables, columns, and records.

-- =========================================================================
-- 1. Extend existing `users` table for trusted Partner approval status
-- =========================================================================
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS partner_status TEXT
    CHECK (partner_status IN ('PENDING', 'APPROVED', 'REJECTED', 'SUSPENDED'))
    DEFAULT 'PENDING';

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS is_suspended BOOLEAN DEFAULT FALSE;

-- =========================================================================
-- 2. Extend existing `zones` table for Zone Management metrics
-- =========================================================================
ALTER TABLE zones
  ADD COLUMN IF NOT EXISTS area_sq_km DOUBLE PRECISION DEFAULT 5.0;

ALTER TABLE zones
  ADD COLUMN IF NOT EXISTS density_label TEXT DEFAULT 'Steady';

-- =========================================================================
-- 3. Extend existing `stalls` table for Partner/Admin operations
-- =========================================================================
ALTER TABLE stalls
  ADD COLUMN IF NOT EXISTS rejected_reason TEXT;

ALTER TABLE stalls
  ADD COLUMN IF NOT EXISTS morning_open_time TEXT DEFAULT '07:00 AM';

ALTER TABLE stalls
  ADD COLUMN IF NOT EXISTS evening_open_time TEXT DEFAULT '04:30 PM';

ALTER TABLE stalls
  ADD COLUMN IF NOT EXISTS evening_closing_time TEXT DEFAULT '09:30 PM';

ALTER TABLE stalls
  ADD COLUMN IF NOT EXISTS hygiene_score INTEGER DEFAULT 0;

ALTER TABLE stalls
  ADD COLUMN IF NOT EXISTS owner_phone TEXT;

-- =========================================================================
-- 4. Extend existing `menu_items` table for Menu Management UI
-- =========================================================================
ALTER TABLE menu_items
  ADD COLUMN IF NOT EXISTS description TEXT;

ALTER TABLE menu_items
  ADD COLUMN IF NOT EXISTS protein_grams INTEGER DEFAULT 0;

ALTER TABLE menu_items
  ADD COLUMN IF NOT EXISTS calories INTEGER DEFAULT 0;

ALTER TABLE menu_items
  ADD COLUMN IF NOT EXISTS prep_time_mins INTEGER DEFAULT 8;

ALTER TABLE menu_items
  ADD COLUMN IF NOT EXISTS category TEXT DEFAULT 'Sprouts & Salads';

ALTER TABLE menu_items
  ADD COLUMN IF NOT EXISTS image_url TEXT;

ALTER TABLE menu_items
  ADD COLUMN IF NOT EXISTS clear_out_eligible BOOLEAN DEFAULT FALSE;

-- =========================================================================
-- 5. Extend existing `orders` table for full status lifecycle & payment info
-- =========================================================================
ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS buyer_name TEXT;

ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS payment_method TEXT DEFAULT 'UPI';

ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS payment_status TEXT DEFAULT 'PAY_AT_PICKUP';

ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

-- Widen orders status check constraint safely to support Partner & Admin workflows
ALTER TABLE public.orders
  DROP CONSTRAINT IF EXISTS orders_status_check;

DO $$
DECLARE
  rec RECORD;
BEGIN
  FOR rec IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.orders'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ~* '\mstatus\M'
  LOOP
    EXECUTE format('ALTER TABLE public.orders DROP CONSTRAINT IF EXISTS %I', rec.conname);
  END LOOP;
END $$;

ALTER TABLE public.orders
  ADD CONSTRAINT orders_status_check
  CHECK (status IN ('NEW', 'ACCEPTED', 'PREPPING', 'READY', 'PICKED_UP', 'COMPLETED', 'CANCELLED'));

-- =========================================================================
-- 6. New table: `partner_applications` (Admin Partner Onboarding Review)
-- =========================================================================
CREATE TABLE IF NOT EXISTS partner_applications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  zone_id UUID REFERENCES zones(id) ON DELETE SET NULL,
  owner_name TEXT NOT NULL,
  business_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  email TEXT,
  location_text TEXT NOT NULL,
  fssai_number TEXT,
  fssai_status TEXT CHECK (fssai_status IN ('VERIFIED', 'DOC_PENDING', 'EXPIRED')) DEFAULT 'DOC_PENDING',
  status TEXT CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED', 'INFO_REQUESTED')) DEFAULT 'PENDING',
  reviewer_notes TEXT,
  reviewed_by UUID REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_partner_apps_status ON partner_applications (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_partner_apps_user ON partner_applications (user_id);

-- =========================================================================
-- 7. New table: `hygiene_inspections` (Admin Hygiene & Compliance Audits)
-- =========================================================================
CREATE TABLE IF NOT EXISTS hygiene_inspections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  stall_id UUID NOT NULL REFERENCES stalls(id) ON DELETE CASCADE,
  photo_url TEXT,
  checklist_score INTEGER NOT NULL DEFAULT 0,
  max_score INTEGER NOT NULL DEFAULT 20,
  gloves_worn BOOLEAN DEFAULT FALSE,
  covered_prep BOOLEAN DEFAULT FALSE,
  clean_water BOOLEAN DEFAULT FALSE,
  chilled_storage BOOLEAN DEFAULT FALSE,
  inspector_name TEXT,
  status TEXT CHECK (status IN ('PENDING', 'COMPLIANT', 'NON_COMPLIANT')) DEFAULT 'PENDING',
  notes TEXT,
  inspected_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_hygiene_insp_stall ON hygiene_inspections (stall_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_hygiene_insp_status ON hygiene_inspections (status);

-- =========================================================================
-- 8. New table: `clear_out_offers` (Partner Surplus Rescue & Admin Waste View)
-- =========================================================================
CREATE TABLE IF NOT EXISTS clear_out_offers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  stall_id UUID NOT NULL REFERENCES stalls(id) ON DELETE CASCADE,
  menu_item_id UUID REFERENCES menu_items(id) ON DELETE CASCADE,
  item_name TEXT NOT NULL,
  original_price_inr INTEGER NOT NULL,
  discount_price_inr INTEGER NOT NULL,
  discount_pct INTEGER NOT NULL DEFAULT 25,
  remaining_qty INTEGER NOT NULL DEFAULT 0,
  expires_at TIMESTAMPTZ,
  is_active BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_clear_out_stall_active ON clear_out_offers (stall_id, is_active);
CREATE INDEX IF NOT EXISTS idx_orders_stall_status ON orders (stall_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_created_at ON orders (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_menu_items_stall ON menu_items (stall_id, is_active);
CREATE INDEX IF NOT EXISTS idx_daily_inv_date ON daily_inventory_logs (log_date DESC, stall_id);

-- =========================================================================
-- 9. Trusted Role Helper Functions (SECURITY DEFINER avoids RLS recursion)
-- =========================================================================
CREATE OR REPLACE FUNCTION current_app_user_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT id FROM users WHERE auth_uid = auth.uid() LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM users
    WHERE auth_uid = auth.uid()
      AND role = 'ADMIN'
      AND COALESCE(is_suspended, FALSE) = FALSE
  );
$$;

CREATE OR REPLACE FUNCTION is_approved_vendor()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM users
    WHERE auth_uid = auth.uid()
      AND role = 'VENDOR'
      AND partner_status = 'APPROVED'
      AND COALESCE(is_suspended, FALSE) = FALSE
  );
$$;

-- Returns the signed-in user's trusted profile record (never client metadata)
CREATE OR REPLACE FUNCTION get_my_access_profile()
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
SET search_path = public
AS $$
  SELECT
    u.id,
    u.email,
    u.full_name,
    u.phone,
    u.role,
    u.partner_status,
    COALESCE(u.is_suspended, FALSE)
  FROM users u
  WHERE u.auth_uid = auth.uid()
  LIMIT 1;
$$;

-- =========================================================================
-- 10. Hardened Row Level Security Policies
-- =========================================================================
ALTER TABLE partner_applications ENABLE ROW LEVEL SECURITY;
ALTER TABLE hygiene_inspections ENABLE ROW LEVEL SECURITY;
ALTER TABLE clear_out_offers ENABLE ROW LEVEL SECURITY;

-- USERS: prevent self-privilege escalation (cannot self-assign ADMIN/VENDOR)
DROP POLICY IF EXISTS "users_insert_self" ON users;
CREATE POLICY "users_insert_self" ON users
  FOR INSERT WITH CHECK (
    auth_uid = auth.uid()
    AND role = 'BUYER'
    AND COALESCE(partner_status, 'PENDING') = 'PENDING'
    AND COALESCE(is_suspended, FALSE) = FALSE
  );

DROP POLICY IF EXISTS "users_update_self" ON users;
CREATE POLICY "users_update_self" ON users
  FOR UPDATE
  USING (auth_uid = auth.uid() OR is_admin())
  WITH CHECK (
    is_admin()
    OR (
      auth_uid = auth.uid()
      AND role = (SELECT u.role FROM users u WHERE u.auth_uid = auth.uid())
      AND partner_status IS NOT DISTINCT FROM (SELECT u.partner_status FROM users u WHERE u.auth_uid = auth.uid())
      AND COALESCE(is_suspended, FALSE) = COALESCE((SELECT u.is_suspended FROM users u WHERE u.auth_uid = auth.uid()), FALSE)
    )
  );

-- STALLS: only approved vendors can modify their own stalls; admins manage all
DROP POLICY IF EXISTS "stalls_vendor_insert" ON stalls;
CREATE POLICY "stalls_vendor_insert" ON stalls
  FOR INSERT WITH CHECK (
    is_admin()
    OR (vendor_id = current_app_user_id() AND is_approved_vendor())
  );

DROP POLICY IF EXISTS "stalls_vendor_update" ON stalls;
CREATE POLICY "stalls_vendor_update" ON stalls
  FOR UPDATE
  USING (
    is_admin()
    OR (vendor_id = current_app_user_id() AND is_approved_vendor())
  )
  WITH CHECK (
    is_admin()
    OR (
      vendor_id = current_app_user_id()
      AND is_approved_vendor()
      AND approval_status = (SELECT s.approval_status FROM stalls s WHERE s.id = stalls.id)
    )
  );

-- MENU ITEMS: approved vendor owns their stall's menu; admin manages all
DROP POLICY IF EXISTS "menu_vendor_write" ON menu_items;
CREATE POLICY "menu_vendor_write" ON menu_items
  FOR ALL
  USING (
    is_admin()
    OR (
      is_approved_vendor()
      AND EXISTS (
        SELECT 1 FROM stalls s
        WHERE s.id = menu_items.stall_id AND s.vendor_id = current_app_user_id()
      )
    )
  )
  WITH CHECK (
    is_admin()
    OR (
      is_approved_vendor()
      AND EXISTS (
        SELECT 1 FROM stalls s
        WHERE s.id = menu_items.stall_id AND s.vendor_id = current_app_user_id()
      )
    )
  );

-- ORDERS: approved vendor only sees & updates their own stall's orders; admin sees all
DROP POLICY IF EXISTS "orders_read_own_or_vendor" ON orders;
CREATE POLICY "orders_read_own_or_vendor" ON orders
  FOR SELECT USING (
    buyer_id = current_app_user_id()
    OR is_admin()
    OR (
      is_approved_vendor()
      AND EXISTS (
        SELECT 1 FROM stalls s
        WHERE s.id = orders.stall_id AND s.vendor_id = current_app_user_id()
      )
    )
  );

DROP POLICY IF EXISTS "orders_buyer_or_vendor_update" ON orders;
CREATE POLICY "orders_buyer_or_vendor_update" ON orders
  FOR UPDATE USING (
    buyer_id = current_app_user_id()
    OR is_admin()
    OR (
      is_approved_vendor()
      AND EXISTS (
        SELECT 1 FROM stalls s
        WHERE s.id = orders.stall_id AND s.vendor_id = current_app_user_id()
      )
    )
  );

-- DAILY INVENTORY LOGS: approved vendor own stall; admin all
DROP POLICY IF EXISTS "inventory_vendor_admin_all" ON daily_inventory_logs;
CREATE POLICY "inventory_vendor_admin_all" ON daily_inventory_logs
  FOR ALL USING (
    is_admin()
    OR (
      is_approved_vendor()
      AND EXISTS (
        SELECT 1 FROM stalls s
        WHERE s.id = daily_inventory_logs.stall_id AND s.vendor_id = current_app_user_id()
      )
    )
  );

-- PARTNER APPLICATIONS: applicant sees own, admin manages all (no public read)
DROP POLICY IF EXISTS "partner_apps_read" ON partner_applications;
CREATE POLICY "partner_apps_read" ON partner_applications
  FOR SELECT USING (user_id = current_app_user_id() OR is_admin());

DROP POLICY IF EXISTS "partner_apps_admin_write" ON partner_applications;
CREATE POLICY "partner_apps_admin_write" ON partner_applications
  FOR ALL USING (is_admin()) WITH CHECK (is_admin());

DROP POLICY IF EXISTS "partner_apps_self_insert" ON partner_applications;
CREATE POLICY "partner_apps_self_insert" ON partner_applications
  FOR INSERT WITH CHECK (
    user_id = current_app_user_id()
    AND status = 'PENDING'
  );

-- HYGIENE INSPECTIONS: approved stall owner reads/submits own, admin manages all
DROP POLICY IF EXISTS "hygiene_read_owner_or_admin" ON hygiene_inspections;
CREATE POLICY "hygiene_read_owner_or_admin" ON hygiene_inspections
  FOR SELECT USING (
    is_admin()
    OR (
      is_approved_vendor()
      AND EXISTS (
        SELECT 1 FROM stalls s
        WHERE s.id = hygiene_inspections.stall_id AND s.vendor_id = current_app_user_id()
      )
    )
  );

DROP POLICY IF EXISTS "hygiene_admin_all" ON hygiene_inspections;
CREATE POLICY "hygiene_admin_all" ON hygiene_inspections
  FOR ALL USING (is_admin()) WITH CHECK (is_admin());

DROP POLICY IF EXISTS "hygiene_vendor_insert" ON hygiene_inspections;
CREATE POLICY "hygiene_vendor_insert" ON hygiene_inspections
  FOR INSERT WITH CHECK (
    is_approved_vendor()
    AND status = 'PENDING'
    AND EXISTS (
      SELECT 1 FROM stalls s
      WHERE s.id = hygiene_inspections.stall_id AND s.vendor_id = current_app_user_id()
    )
  );

-- CLEAR-OUT OFFERS: public read active offers on active stalls; approved vendor CRUD own; admin all
DROP POLICY IF EXISTS "clear_out_public_read" ON clear_out_offers;
CREATE POLICY "clear_out_public_read" ON clear_out_offers
  FOR SELECT USING (
    (
      is_active = TRUE
      AND EXISTS (
        SELECT 1 FROM stalls s
        WHERE s.id = clear_out_offers.stall_id AND s.approval_status = 'ACTIVE'
      )
    )
    OR is_admin()
    OR (
      is_approved_vendor()
      AND EXISTS (
        SELECT 1 FROM stalls s
        WHERE s.id = clear_out_offers.stall_id AND s.vendor_id = current_app_user_id()
      )
    )
  );

DROP POLICY IF EXISTS "clear_out_vendor_admin_write" ON clear_out_offers;
CREATE POLICY "clear_out_vendor_admin_write" ON clear_out_offers
  FOR ALL
  USING (
    is_admin()
    OR (
      is_approved_vendor()
      AND EXISTS (
        SELECT 1 FROM stalls s
        WHERE s.id = clear_out_offers.stall_id AND s.vendor_id = current_app_user_id()
      )
    )
  )
  WITH CHECK (
    is_admin()
    OR (
      is_approved_vendor()
      AND EXISTS (
        SELECT 1 FROM stalls s
        WHERE s.id = clear_out_offers.stall_id AND s.vendor_id = current_app_user_id()
      )
    )
  );

-- =========================================================================
-- 11. Realtime Publication (idempotent)
-- =========================================================================
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE clear_out_offers;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE partner_applications;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- Table & helper grants (RLS policies strictly restrict row access by role)
GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON partner_applications TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON hygiene_inspections TO authenticated;
GRANT SELECT ON clear_out_offers TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON clear_out_offers TO authenticated;
GRANT EXECUTE ON FUNCTION current_app_user_id() TO authenticated;
GRANT EXECUTE ON FUNCTION is_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION is_approved_vendor() TO authenticated;
GRANT EXECUTE ON FUNCTION get_my_access_profile() TO authenticated;

-- Note: Create Admin accounts privately via Supabase Auth + SQL Editor:
-- INSERT INTO users (auth_uid, email, full_name, role, partner_status)
-- VALUES ('<auth-user-uuid>', 'admin@yourdomain.com', 'Platform Admin', 'ADMIN', 'APPROVED');
