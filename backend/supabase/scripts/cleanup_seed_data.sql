-- =============================================================================
-- REVIEW-ONLY SCRIPT: Inspect & Optionally Remove Sample seed.sql Rows
-- =============================================================================
-- DO NOT RUN BLINDLY. Review the SELECT outputs first in Supabase SQL Editor.
-- This script ONLY targets the deterministic sample UUIDs from backend/supabase/seed.sql:
--   Zone:       11111111-1111-4111-8111-111111111111
--   Stalls:     22222222-2222-4222-8222-222222222201..2203
--   Menu Items: 33333333-3333-4333-8333-333333333301..3306
-- It never deletes real user-created zones, stalls, menu items, or accounts.
-- =============================================================================

-- STEP 1: Read-only preview of seeded rows currently in your database
SELECT 'zone' AS kind, id, name FROM public.zones
WHERE id = '11111111-1111-4111-8111-111111111111'
UNION ALL
SELECT 'stall' AS kind, id, name FROM public.stalls
WHERE id IN (
  '22222222-2222-4222-8222-222222222201',
  '22222222-2222-4222-8222-222222222202',
  '22222222-2222-4222-8222-222222222203'
)
UNION ALL
SELECT 'menu_item' AS kind, id, name FROM public.menu_items
WHERE id IN (
  '33333333-3333-4333-8333-333333333301',
  '33333333-3333-4333-8333-333333333302',
  '33333333-3333-4333-8333-333333333303',
  '33333333-3333-4333-8333-333333333304',
  '33333333-3333-4333-8333-333333333305',
  '33333333-3333-4333-8333-333333333306'
);

-- STEP 2: Check whether any orders or routine_passes reference those seeded stalls
-- (If count > 0, decide whether to keep/archive those test records first.)
SELECT 'orders_referencing_seed_stalls' AS check_name, COUNT(*) AS row_count
FROM public.orders
WHERE stall_id IN (
  '22222222-2222-4222-8222-222222222201',
  '22222222-2222-4222-8222-222222222202',
  '22222222-2222-4222-8222-222222222203'
)
UNION ALL
SELECT 'passes_referencing_seed_stalls' AS check_name, COUNT(*) AS row_count
FROM public.routine_passes
WHERE stall_id IN (
  '22222222-2222-4222-8222-222222222201',
  '22222222-2222-4222-8222-222222222202',
  '22222222-2222-4222-8222-222222222203'
)
UNION ALL
SELECT 'real_stalls_in_seed_zone' AS check_name, COUNT(*) AS row_count
FROM public.stalls
WHERE zone_id = '11111111-1111-4111-8111-111111111111'
  AND id NOT IN (
    '22222222-2222-4222-8222-222222222201',
    '22222222-2222-4222-8222-222222222202',
    '22222222-2222-4222-8222-222222222203'
  );

-- STEP 3: Optional cleanup (uncomment ONLY after reviewing Steps 1 & 2 and backing up).
-- Note: Do NOT delete the seed zone if real_stalls_in_seed_zone > 0.
-- BEGIN;
--   DELETE FROM public.menu_items
--   WHERE id IN (
--     '33333333-3333-4333-8333-333333333301',
--     '33333333-3333-4333-8333-333333333302',
--     '33333333-3333-4333-8333-333333333303',
--     '33333333-3333-4333-8333-333333333304',
--     '33333333-3333-4333-8333-333333333305',
--     '33333333-3333-4333-8333-333333333306'
--   );
--
--   DELETE FROM public.stalls
--   WHERE id IN (
--     '22222222-2222-4222-8222-222222222201',
--     '22222222-2222-4222-8222-222222222202',
--     '22222222-2222-4222-8222-222222222203'
--   );
--
--   DELETE FROM public.zones
--   WHERE id = '11111111-1111-4111-8111-111111111111'
--     AND NOT EXISTS (
--       SELECT 1 FROM public.stalls WHERE zone_id = '11111111-1111-4111-8111-111111111111'
--     );
-- COMMIT;
