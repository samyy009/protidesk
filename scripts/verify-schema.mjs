/**
 * Static Schema Integrity Guard for ProtiDesk PostgreSQL + PostGIS files.
 * Ensures supabase/schema.sql never regresses to dev_demo_rls.sql or loses critical tables/RPCs.
 * Usage: node scripts/verify-schema.mjs
 */
import fs from 'node:fs';
import path from 'node:path';

const schemaPath = path.resolve(process.cwd(), 'supabase', 'schema.sql');
const migrationPath = path.resolve(
  process.cwd(),
  'supabase',
  'migrations',
  '002_indexes_and_atomic_orders.sql'
);
const automationsPath = path.resolve(
  process.cwd(),
  'supabase',
  'migrations',
  'automations.sql'
);

if (!fs.existsSync(schemaPath)) {
  console.error('❌ Missing supabase/schema.sql');
  process.exit(1);
}

const schemaSql = fs.readFileSync(schemaPath, 'utf8');

if (/demo_open_/i.test(schemaSql)) {
  console.error(
    '❌ CRITICAL: supabase/schema.sql contains dev_demo_rls demo policies! Keep demo policies strictly in supabase/dev_demo_rls.sql.'
  );
  process.exit(1);
}

const requiredPatterns = [
  { label: 'PostGIS extension', regex: /CREATE\s+EXTENSION\s+IF\s+NOT\s+EXISTS\s+postgis/i },
  { label: 'table public.users', regex: /CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+public\.users\b/i },
  { label: 'table public.zones', regex: /CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+public\.zones\b/i },
  { label: 'table public.stalls', regex: /CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+public\.stalls\b/i },
  { label: 'table public.menu_items', regex: /CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+public\.menu_items\b/i },
  { label: 'table public.routine_passes', regex: /CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+public\.routine_passes\b/i },
  { label: 'table public.orders', regex: /CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+public\.orders\b/i },
  { label: 'table public.daily_inventory_logs', regex: /CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+public\.daily_inventory_logs\b/i },
  { label: 'stalls.last_rollover_on column', regex: /last_rollover_on\s+DATE/i },
  { label: 'routine_passes.menu_item_id FK', regex: /idx_routine_passes_menu_item_id/i },
  { label: 'orders.payment_status CLAIMED_PAID enum', regex: /CLAIMED_PAID/ },
  { label: 'FK index idx_orders_stall_slot_status', regex: /CREATE\s+INDEX\s+IF\s+NOT\s+EXISTS\s+idx_orders_stall_slot_status/i },
  { label: 'cached RLS (SELECT auth.uid())', regex: /\(\s*SELECT\s+auth\.uid\(\)\s*\)/i },
  { label: 'trigger guard_user_role', regex: /CREATE\s+TRIGGER\s+guard_user_role\b/i },
  { label: 'trigger guard_stall_approval', regex: /CREATE\s+TRIGGER\s+guard_stall_approval\b/i },
  { label: 'RPC get_nearby_stalls', regex: /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.get_nearby_stalls/i },
  { label: 'RPC handle_rain_rollover', regex: /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.handle_rain_rollover/i },
  { label: 'RPC place_express_order', regex: /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.place_express_order/i },
  { label: 'RPC cancel_order_and_restore_stock', regex: /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.cancel_order_and_restore_stock/i },
  { label: 'RPC buyer_ping', regex: /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.buyer_ping/i },
  { label: 'Realtime routine_passes publication', regex: /ALTER\s+PUBLICATION\s+supabase_realtime\s+ADD\s+TABLE\s+public\.routine_passes/i },
  { label: 'Realtime zones publication', regex: /ALTER\s+PUBLICATION\s+supabase_realtime\s+ADD\s+TABLE\s+public\.zones/i },
];

const missing = requiredPatterns.filter((rule) => !rule.regex.test(schemaSql));
if (missing.length > 0) {
  console.error('❌ supabase/schema.sql failed structural integrity check:');
  for (const m of missing) {
    console.error(`   - Missing ${m.label}`);
  }
  process.exit(1);
}

if (!fs.existsSync(migrationPath)) {
  console.error('❌ Missing supabase/migrations/002_indexes_and_atomic_orders.sql');
  process.exit(1);
}

if (!fs.existsSync(automationsPath)) {
  console.error('❌ Missing supabase/migrations/automations.sql');
  process.exit(1);
}

const automationsSql = fs.readFileSync(automationsPath, 'utf8');
const autoChecks = [
  { label: 'security_invoker view', regex: /WITH\s*\(\s*security_invoker\s*=\s*true\s*\)/i },
  { label: 'CROSS JOIN LATERAL forecast', regex: /CROSS\s+JOIN\s+LATERAL/i },
  { label: 'REVOKE dead-mans switch execute', regex: /REVOKE\s+EXECUTE\s+ON\s+FUNCTION\s+public\.auto_check_dead_mans_switch/i },
  { label: 'Morning IST pg_cron schedule', regex: /\*\/15\s+0-6\s+\*\s+\*\s+\*/ },
];
const missingAuto = autoChecks.filter((rule) => !rule.regex.test(automationsSql));
if (missingAuto.length > 0) {
  console.error('❌ supabase/migrations/automations.sql failed integrity check:');
  for (const m of missingAuto) {
    console.error(`   - Missing ${m.label}`);
  }
  process.exit(1);
}

const lineCount = schemaSql.split(/\r?\n/).length;
console.log(
  `✅ Schema integrity OK: supabase/schema.sql (${lineCount} lines, 7 tables, strict triggers, FK/RLS indexes, 5 RPCs, Realtime) + Migration 002 + automations.sql verified.`
);
