-- ProtiDesk Zero-Touch Automations & AI Prep Forecast View (Free Supabase Tier)
-- Upgrade migration: run AFTER supabase/schema.sql in Supabase SQL Editor.

-- 1. Next-Day Morning Prep Forecast View (Security Invoker + Lateral Aggregation)
-- Combines confirmed Active Routine Passes + 35% of average historical sold demand.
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

REVOKE ALL ON public.v_next_day_prep_forecast FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.v_next_day_prep_forecast TO authenticated;

-- 2. Dead-Man's Switch Function
-- Automatically closes stalls that missed check-in for >30 minutes (called by pg_cron / service role).
CREATE OR REPLACE FUNCTION public.auto_check_dead_mans_switch()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  closed_count INTEGER;
BEGIN
  UPDATE public.stalls
  SET is_open = FALSE
  WHERE is_open = TRUE
    AND (last_checkin_at IS NULL OR last_checkin_at < NOW() - INTERVAL '30 minutes');

  GET DIAGNOSTICS closed_count = ROW_COUNT;
  RETURN closed_count;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.auto_check_dead_mans_switch() FROM PUBLIC, anon, authenticated;

-- 3. Morning Clear-Out Candidate Finder
-- Returns active stalls with >5 trays left to trigger 25% flash discount alerts.
CREATE OR REPLACE FUNCTION public.auto_flag_clear_out_candidates(min_stock INTEGER DEFAULT 5)
RETURNS TABLE (
  stall_id UUID,
  stall_name TEXT,
  total_remaining BIGINT
)
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  SELECT
    s.id AS stall_id,
    s.name AS stall_name,
    SUM(m.daily_stock) AS total_remaining
  FROM public.stalls s
  JOIN public.menu_items m ON m.stall_id = s.id AND m.is_active = TRUE
  WHERE s.is_open = TRUE
    AND s.emergency_closed = FALSE
    AND s.clear_out_active = FALSE
  GROUP BY s.id, s.name
  HAVING SUM(m.daily_stock) > min_stock;
$$;

REVOKE EXECUTE ON FUNCTION public.auto_flag_clear_out_candidates(INTEGER) FROM PUBLIC, anon, authenticated;

-- 4. Optional pg_cron Schedule (Morning 05:30 AM - 12:29 PM IST = 00:00 - 06:59 UTC)
-- Uncomment after enabling pg_cron in Supabase -> Database -> Extensions:
-- SELECT cron.schedule(
--   'protidesk-dead-mans-switch',
--   '*/15 0-6 * * *',
--   $$SELECT public.auto_check_dead_mans_switch();$$
-- );
