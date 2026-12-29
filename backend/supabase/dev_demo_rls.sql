-- ⚠️ PILOT / MULTI-PHONE DEMO ONLY — DO NOT USE IN PUBLIC PRODUCTION!
-- If you want to test live multi-phone sync across Buyer, Partner (PIN 1234),
-- and Admin (PIN 9999) WITHOUT creating Supabase Auth email accounts first,
-- run this ONLY on a disposable local/staging database AFTER intentionally
-- removing the safety abort block below.
-- To restore strict production security, run Migration 007_production_lockdown.sql!

DO $$
BEGIN
  RAISE EXCEPTION
    'SAFETY ABORT: dev_demo_rls.sql grants unrestricted anon write/execute access. Never run on production. Only remove this guard on a disposable staging/demo project.';
END $$;

GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO anon, authenticated;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO anon, authenticated;

DROP POLICY IF EXISTS "demo_open_zones" ON zones;
CREATE POLICY "demo_open_zones" ON zones FOR ALL USING (TRUE) WITH CHECK (TRUE);

DROP POLICY IF EXISTS "demo_open_stalls" ON stalls;
CREATE POLICY "demo_open_stalls" ON stalls FOR ALL USING (TRUE) WITH CHECK (TRUE);

DROP POLICY IF EXISTS "demo_open_menu_items" ON menu_items;
CREATE POLICY "demo_open_menu_items" ON menu_items FOR ALL USING (TRUE) WITH CHECK (TRUE);

DROP POLICY IF EXISTS "demo_open_orders" ON orders;
CREATE POLICY "demo_open_orders" ON orders FOR ALL USING (TRUE) WITH CHECK (TRUE);

DROP POLICY IF EXISTS "demo_open_routine_passes" ON routine_passes;
CREATE POLICY "demo_open_routine_passes" ON routine_passes FOR ALL USING (TRUE) WITH CHECK (TRUE);
