-- ProtiDesk Zero-Touch Automations & AI Prep Forecast View (Free Supabase Tier)
-- Optional upgrade migration: run AFTER supabase/schema.sql in Supabase SQL Editor.

-- 1. Next-Day Morning Prep Forecast View
-- Combines confirmed Active Routine Passes + 35% of average historical sold demand.
CREATE OR REPLACE VIEW v_next_day_prep_forecast AS
SELECT
  s.id AS stall_id,
  s.name AS stall_name,
  m.id AS menu_item_id,
  m.name AS item_name,
  COUNT(DISTINCT rp.id) FILTER (WHERE rp.status = 'ACTIVE') AS confirmed_pass_orders,
  COALESCE(ROUND(AVG(l.sold_qty)), 0)::INTEGER AS avg_daily_sold,
  (
    COUNT(DISTINCT rp.id) FILTER (WHERE rp.status = 'ACTIVE')
    + COALESCE(ROUND(AVG(l.sold_qty) * 0.35), 0)
  )::INTEGER AS recommended_prep_qty
FROM stalls s
JOIN menu_items m ON m.stall_id = s.id AND m.is_active = TRUE
LEFT JOIN routine_passes rp ON rp.stall_id = s.id AND rp.status = 'ACTIVE'
LEFT JOIN daily_inventory_logs l ON l.menu_item_id = m.id
GROUP BY s.id, s.name, m.id, m.name;

GRANT SELECT ON v_next_day_prep_forecast TO anon, authenticated;

-- 2. Dead-Man's Switch Function
-- Automatically closes stalls that missed check-in for >30 minutes.
CREATE OR REPLACE FUNCTION auto_check_dead_mans_switch()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  closed_count INTEGER;
BEGIN
  UPDATE stalls
  SET is_open = FALSE
  WHERE is_open = TRUE
    AND (last_checkin_at IS NULL OR last_checkin_at < NOW() - INTERVAL '30 minutes');

  GET DIAGNOSTICS closed_count = ROW_COUNT;
  RETURN closed_count;
END;
$$;

-- 3. Morning Clear-Out Candidate Finder
-- Returns active stalls with >5 trays left to trigger 25% flash discount alerts.
CREATE OR REPLACE FUNCTION auto_flag_clear_out_candidates(min_stock INTEGER DEFAULT 5)
RETURNS TABLE (
  stall_id UUID,
  stall_name TEXT,
  total_remaining BIGINT
)
LANGUAGE sql
STABLE
AS $$
  SELECT
    s.id AS stall_id,
    s.name AS stall_name,
    SUM(m.daily_stock) AS total_remaining
  FROM stalls s
  JOIN menu_items m ON m.stall_id = s.id AND m.is_active = TRUE
  WHERE s.is_open = TRUE
    AND s.emergency_closed = FALSE
    AND s.clear_out_active = FALSE
  GROUP BY s.id, s.name
  HAVING SUM(m.daily_stock) > min_stock;
$$;

-- 4. Optional pg_cron Schedule (uncomment after enabling pg_cron in Supabase → Database → Extensions)
-- SELECT cron.schedule(
--   'protidesk-dead-mans-switch',
--   '*/15 6-11 * * *',
--   $$SELECT auto_check_dead_mans_switch();$$
-- );
