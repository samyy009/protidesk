-- ProtiDesk Starter Seed Data for PostgreSQL + PostGIS (Free Supabase Tier)
-- Optional: Run AFTER supabase/schema.sql in Supabase SQL Editor to preload
-- sample Bengaluru Tech Park Gate 2 stalls for immediate multi-phone testing.

INSERT INTO zones (id, name, center_lat, center_lng, radius_meters, is_active)
VALUES (
  '11111111-1111-4111-8111-111111111111',
  'Tech Park Gate 2 + Nearby Gyms',
  12.9360,
  77.6255,
  500,
  TRUE
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO stalls (
  id, zone_id, name, category, approval_status, landmark, upi_id, phone,
  fssai_number, verified_clean, hygiene_gloves, hygiene_covered_prep,
  hygiene_clean_packaging, hygiene_fssai_verified, hygiene_last_checked_at,
  scheduled_open_time, closing_time, slot_capacity, clear_out_saved_count,
  is_open, rain_mode, clear_out_active, emergency_closed, location, last_checkin_at
)
VALUES
  (
    '22222222-2222-4222-8222-222222222201',
    '11111111-1111-4111-8111-111111111111',
    'Raju Protein & Sprout Cart',
    'BUDGET_PROTEIN',
    'ACTIVE',
    'Outside Gold Gym & Tech Park Gate 2',
    'raju.sprouts@upi',
    '919000000001',
    '21224001000482',
    TRUE, TRUE, TRUE, TRUE, TRUE, NOW(),
    '07:00 AM', '10:30 AM', 15, 6,
    TRUE, 'NORMAL', FALSE, FALSE,
    ST_SetSRID(ST_MakePoint(77.6245, 12.9352), 4326)::geography,
    NOW()
  ),
  (
    '22222222-2222-4222-8222-222222222202',
    '11111111-1111-4111-8111-111111111111',
    'FreshBowl Morning Pop-Up',
    'POPUP_BOWLS',
    'ACTIVE',
    'Near IT Campus Bus Stop',
    'freshbowl.popup@upi',
    '919000000002',
    '21224001000913',
    TRUE, TRUE, TRUE, TRUE, TRUE, NOW(),
    '07:00 AM', '11:00 AM', 12, 4,
    TRUE, 'NORMAL', FALSE, FALSE,
    ST_SetSRID(ST_MakePoint(77.6268, 12.9371), 4326)::geography,
    NOW()
  ),
  (
    '22222222-2222-4222-8222-222222222203',
    '11111111-1111-4111-8111-111111111111',
    'Suresh Sweet Corn & Eggs Corner',
    'BUDGET_PROTEIN',
    'PENDING',
    'Opposite Metro Pillar 42',
    'suresh.corn@upi',
    '919000000003',
    '',
    FALSE, TRUE, FALSE, TRUE, FALSE, NOW() - INTERVAL '9 days',
    '06:30 AM', '10:00 AM', 10, 2,
    TRUE, 'NORMAL', FALSE, FALSE,
    ST_SetSRID(ST_MakePoint(77.6272, 12.9344), 4326)::geography,
    NOW() - INTERVAL '45 minutes'
  )
ON CONFLICT (id) DO NOTHING;

INSERT INTO menu_items (
  id, stall_id, name, price_inr, unit_cost_inr, protein_grams, diet_type,
  prep_mins, bestseller, fitness_tag, season_tag, prepared_qty, walk_in_buffer,
  daily_stock, sold_qty, is_active
)
VALUES
  (
    '33333333-3333-4333-8333-333333333301',
    '22222222-2222-4222-8222-222222222201',
    'Protein Sprout Salad Tray', 50, 28, 22, 'VEG', 2, TRUE,
    'POST_WORKOUT', 'ALL_YEAR', 50, 10, 18, 22, TRUE
  ),
  (
    '33333333-3333-4333-8333-333333333302',
    '22222222-2222-4222-8222-222222222201',
    'Boiled Eggs & Black Chana Box', 60, 34, 24, 'EGG', 3, FALSE,
    'QUICK_BREAKFAST', 'WINTER', 35, 5, 12, 18, TRUE
  ),
  (
    '33333333-3333-4333-8333-333333333303',
    '22222222-2222-4222-8222-222222222202',
    'Overnight Oats & Chia Fruit Bowl', 120, 65, 16, 'VEG', 2, TRUE,
    'QUICK_BREAKFAST', 'SUMMER', 40, 6, 9, 25, TRUE
  ),
  (
    '33333333-3333-4333-8333-333333333304',
    '22222222-2222-4222-8222-222222222202',
    'Loaded Peanut Butter Fruit Toast', 90, 48, 14, 'VEG', 4, FALSE,
    'PRE_WORKOUT', 'ALL_YEAR', 30, 4, 14, 12, TRUE
  ),
  (
    '33333333-3333-4333-8333-333333333305',
    '22222222-2222-4222-8222-222222222202',
    'Banana & Honey Rice Cakes (2 pcs)', 80, 42, 8, 'VEG', 2, FALSE,
    'PRE_WORKOUT', 'ALL_YEAR', 25, 3, 7, 15, TRUE
  ),
  (
    '33333333-3333-4333-8333-333333333306',
    '22222222-2222-4222-8222-222222222203',
    'Warm Sweet Corn & Chana Cup', 50, 26, 11, 'VEG', 3, TRUE,
    'PRE_WORKOUT', 'MONSOON', 30, 5, 16, 9, TRUE
  )
ON CONFLICT (id) DO NOTHING;
