/**
 * Static Schema Integrity Guard for ProtiDesk PostgreSQL + PostGIS files.
 * Works from either repo root or frontend/ working directory.
 * Usage: node scripts/verify-schema.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const repoRoot = path.resolve(path.dirname(__filename), '..');
const supabaseDir = path.join(repoRoot, 'backend', 'supabase');

const schemaPath = path.join(supabaseDir, 'schema.sql');
const migrationPath = path.join(supabaseDir, 'migrations', '002_indexes_and_atomic_orders.sql');
const dashboardMigrationPath = path.join(supabaseDir, 'migrations', 'admin_partner_dashboards.sql');
const approvalMigrationPath = path.join(
  supabaseDir,
  'migrations',
  '003_partner_change_requests_and_strong_auth.sql'
);
const hardeningMigrationPath = path.join(
  supabaseDir,
  'migrations',
  '005_security_guards_and_rls_hardening.sql'
);
const safeOpsMigrationPath = path.join(
  supabaseDir,
  'migrations',
  '006_instant_safe_ops_rpc.sql'
);
const lockdownMigrationPath = path.join(
  supabaseDir,
  'migrations',
  '007_production_lockdown.sql'
);
const signupTriggerMigrationPath = path.join(
  supabaseDir,
  'migrations',
  '008_safe_auth_signup_trigger.sql'
);
const devDemoPath = path.join(supabaseDir, 'dev_demo_rls.sql');
const automationsPath = path.join(supabaseDir, 'migrations', 'automations.sql');

if (!fs.existsSync(schemaPath)) {
  console.error('❌ Missing backend/supabase/schema.sql');
  process.exit(1);
}

const schemaSql = fs.readFileSync(schemaPath, 'utf8');

if (/demo_open_/i.test(schemaSql)) {
  console.error(
    '❌ CRITICAL: backend/supabase/schema.sql contains dev_demo_rls demo policies! Keep demo policies strictly in backend/supabase/dev_demo_rls.sql.'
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
  { label: 'orders.payment_utr column', regex: /payment_utr\s+TEXT/i },
  { label: 'orders.payment_verified_at column', regex: /payment_verified_at\s+TIMESTAMPTZ/i },
  { label: 'orders.payment_verified_by column', regex: /payment_verified_by\s+UUID/i },
  { label: 'unique daily_inventory_logs constraint', regex: /uq_daily_inventory_logs_item_date/i },
  { label: 'FK index idx_orders_stall_slot_status', regex: /CREATE\s+INDEX\s+IF\s+NOT\s+EXISTS\s+idx_orders_stall_slot_status/i },
  { label: 'index idx_orders_stall_slot_created', regex: /idx_orders_stall_slot_created/i },
  { label: 'FK index idx_orders_payment_verified_by', regex: /idx_orders_payment_verified_by/i },
  { label: 'cached RLS (SELECT auth.uid())', regex: /\(\s*SELECT\s+auth\.uid\(\)\s*\)/i },
  { label: 'trigger guard_user_role', regex: /CREATE\s+TRIGGER\s+guard_user_role\b/i },
  { label: 'trigger guard_stall_approval', regex: /CREATE\s+TRIGGER\s+guard_stall_approval\b/i },
  { label: 'trigger guard_routine_pass_write', regex: /CREATE\s+TRIGGER\s+guard_routine_pass_write\b/i },
  { label: 'orders_buyer_insert admin-only', regex: /CREATE\s+POLICY\s+"orders_buyer_insert"[\s\S]*?is_admin\(\)/i },
  { label: 'IST date scoping in place_express_order', regex: /AT\s+TIME\s+ZONE\s+'Asia\/Kolkata'/i },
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
  console.error('❌ backend/supabase/schema.sql failed structural integrity check:');
  for (const m of missing) {
    console.error(`   - Missing ${m.label}`);
  }
  process.exit(1);
}

const placeOrderFnMatch = schemaSql.match(
  /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.place_express_order[\s\S]*?\$\$;/i
);
if (!placeOrderFnMatch || /'PAID'/i.test(placeOrderFnMatch[0])) {
  console.error('❌ backend/supabase/schema.sql: place_express_order() must never accept client-supplied PAID status.');
  process.exit(1);
}

for (const [name, p] of [
  ['backend/supabase/migrations/002_indexes_and_atomic_orders.sql', migrationPath],
  ['backend/supabase/migrations/admin_partner_dashboards.sql', dashboardMigrationPath],
  ['backend/supabase/migrations/003_partner_change_requests_and_strong_auth.sql', approvalMigrationPath],
  ['backend/supabase/migrations/005_security_guards_and_rls_hardening.sql', hardeningMigrationPath],
  ['backend/supabase/migrations/006_instant_safe_ops_rpc.sql', safeOpsMigrationPath],
  ['backend/supabase/migrations/007_production_lockdown.sql', lockdownMigrationPath],
  ['backend/supabase/migrations/008_safe_auth_signup_trigger.sql', signupTriggerMigrationPath],
  ['backend/supabase/dev_demo_rls.sql', devDemoPath],
  ['backend/supabase/migrations/automations.sql', automationsPath],
]) {
  if (!fs.existsSync(p)) {
    console.error(`❌ Missing ${name}`);
    process.exit(1);
  }
}

const automationsSql = fs.readFileSync(automationsPath, 'utf8');
const autoChecks = [
  { label: 'security_invoker view', regex: /WITH\s*\(\s*security_invoker\s*=\s*true\s*\)/i },
  { label: 'CROSS JOIN LATERAL forecast', regex: /CROSS\s+JOIN\s+LATERAL/i },
  { label: 'REVOKE dead-mans switch execute', regex: /REVOKE\s+EXECUTE\s+ON\s+FUNCTION\s+public\.auto_check_dead_mans_switch/i },
  { label: 'REVOKE clear-out candidates execute', regex: /REVOKE\s+EXECUTE\s+ON\s+FUNCTION\s+public\.auto_flag_clear_out_candidates/i },
  { label: 'Morning IST pg_cron schedule', regex: /\*\/15\s+0-6\s+\*\s+\*\s+\*/ },
];
const missingAuto = autoChecks.filter((rule) => !rule.regex.test(automationsSql));
if (missingAuto.length > 0) {
  console.error('❌ backend/supabase/migrations/automations.sql failed integrity check:');
  for (const m of missingAuto) {
    console.error(`   - Missing ${m.label}`);
  }
  process.exit(1);
}

const approvalSql = fs.readFileSync(approvalMigrationPath, 'utf8');
const approvalChecks = [
  { label: 'table public.partner_change_requests', regex: /CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+public\.partner_change_requests/i },
  { label: 'trigger guard_partner_stall_direct_update', regex: /CREATE\s+TRIGGER\s+guard_partner_stall_direct_update/i },
  { label: 'trigger guard_partner_menu_direct_write', regex: /CREATE\s+TRIGGER\s+guard_partner_menu_direct_write/i },
  { label: 'RPC approve_partner_change_request', regex: /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.approve_partner_change_request/i },
  { label: 'RPC reject_partner_change_request', regex: /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.reject_partner_change_request/i },
  { label: 'RPC approve_partner_application_and_link_stall', regex: /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.approve_partner_application_and_link_stall/i },
];
const missingApproval = approvalChecks.filter((rule) => !rule.regex.test(approvalSql));
if (missingApproval.length > 0) {
  console.error('❌ backend/supabase/migrations/003_partner_change_requests_and_strong_auth.sql failed integrity check:');
  for (const m of missingApproval) {
    console.error(`   - Missing ${m.label}`);
  }
  process.exit(1);
}

const hardeningSql = fs.readFileSync(hardeningMigrationPath, 'utf8');
const hardeningChecks = [
  { label: 'trigger guard_order_update', regex: /CREATE\s+TRIGGER\s+guard_order_update\b/i },
  { label: 'clear_out_active guard in stall trigger', regex: /clear_out_active\s+IS\s+DISTINCT\s+FROM/i },
  { label: 'WITH CHECK on orders_buyer_or_vendor_update', regex: /CREATE\s+POLICY\s+"orders_buyer_or_vendor_update"[\s\S]*?WITH\s+CHECK/i },
  { label: 'FK index idx_partner_apps_reviewed_by', regex: /idx_partner_apps_reviewed_by/i },
  { label: 'FK index idx_clear_out_menu_item_id', regex: /idx_clear_out_menu_item_id/i },
  { label: 'INVALID_DISCOUNT check', regex: /INVALID_DISCOUNT/i },
  { label: 'INVALID_COORDS check', regex: /INVALID_COORDS/i },
  { label: 'REVOKE guard_order_update execute', regex: /REVOKE\s+EXECUTE\s+ON\s+FUNCTION\s+public\.guard_order_update/i },
];
const missingHardening = hardeningChecks.filter((rule) => !rule.regex.test(hardeningSql));
if (missingHardening.length > 0) {
  console.error('❌ backend/supabase/migrations/005_security_guards_and_rls_hardening.sql failed integrity check:');
  for (const m of missingHardening) {
    console.error(`   - Missing ${m.label}`);
  }
  process.exit(1);
}

const safeOpsSql = fs.readFileSync(safeOpsMigrationPath, 'utf8');
const safeOpsChecks = [
  { label: 'RPC partner_quick_gps_checkin', regex: /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.partner_quick_gps_checkin/i },
  { label: '150m GPS cap', regex: /v_dist\s*>\s*150/ },
  { label: 'RPC partner_publish_safe_clear_out', regex: /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.partner_publish_safe_clear_out/i },
  { label: '15%-30% Clear-Out cap', regex: /v_pct\s*<\s*15\s+OR\s+v_pct\s*>\s*30/i },
  { label: 'RPC partner_toggle_safe_clear_out', regex: /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.partner_toggle_safe_clear_out/i },
];
const missingSafeOps = safeOpsChecks.filter((rule) => !rule.regex.test(safeOpsSql));
if (missingSafeOps.length > 0) {
  console.error('❌ backend/supabase/migrations/006_instant_safe_ops_rpc.sql failed integrity check:');
  for (const m of missingSafeOps) {
    console.error(`   - Missing ${m.label}`);
  }
  process.exit(1);
}

const devDemoSql = fs.readFileSync(devDemoPath, 'utf8');
if (!/RAISE\s+EXCEPTION[\s\S]*SAFETY\s+ABORT/i.test(devDemoSql)) {
  console.error('❌ backend/supabase/dev_demo_rls.sql is missing its production safety abort guard.');
  process.exit(1);
}

const lockdownSql = fs.readFileSync(lockdownMigrationPath, 'utf8');
const lockdownChecks = [
  { label: 'drop demo_open_* policies loop', regex: /demo_open_%/i },
  { label: 'revoke anon writes', regex: /REVOKE\s+INSERT,\s*UPDATE,\s*DELETE,\s*TRUNCATE/i },
  { label: 'unique daily_inventory_logs constraint', regex: /uq_daily_inventory_logs_item_date/i },
  { label: 'trigger guard_routine_pass_write', regex: /CREATE\s+TRIGGER\s+guard_routine_pass_write\b/i },
  { label: 'orders_buyer_insert admin-only', regex: /CREATE\s+POLICY\s+"orders_buyer_insert"[\s\S]*?is_admin\(\)/i },
  { label: 'bpchar signature in revoke loop', regex: /place_express_order\(uuid,uuid,uuid,bpchar,/i },
  { label: 'IST slot capacity scoping', regex: /AT\s+TIME\s+ZONE\s+'Asia\/Kolkata'/i },
  { label: 'RPC verify_order_upi_payment', regex: /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.verify_order_upi_payment/i },
  { label: 'RPC adjust_menu_stock', regex: /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.adjust_menu_stock/i },
  { label: 'revoke auto_check_dead_mans_switch', regex: /public\.auto_check_dead_mans_switch\(\)/i },
  { label: 'revoke auto_flag_clear_out_candidates', regex: /public\.auto_flag_clear_out_candidates\(integer\)/i },
];
const missingLockdown = lockdownChecks.filter((rule) => !rule.regex.test(lockdownSql));
if (missingLockdown.length > 0) {
  console.error('❌ backend/supabase/migrations/007_production_lockdown.sql failed integrity check:');
  for (const m of missingLockdown) {
    console.error(`   - Missing ${m.label}`);
  }
  process.exit(1);
}

const lockdownPlaceOrder = lockdownSql.match(
  /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.place_express_order[\s\S]*?\$\$;/i
);
if (!lockdownPlaceOrder || /'PAID'/i.test(lockdownPlaceOrder[0])) {
  console.error('❌ backend/supabase/migrations/007_production_lockdown.sql: place_express_order() must reject client PAID status.');
  process.exit(1);
}

const supabaseClientSrc = fs.readFileSync(path.join(repoRoot, 'frontend', 'src', 'services', 'supabaseClient.js'), 'utf8');
if (/await\s+insertOrderToSupabase\s*\(|await\s+syncOrderStatusToSupabase\s*\(|await\s+updateOrderInSupabase\s*\(/.test(supabaseClientSrc)) {
  console.error('❌ frontend/src/services/supabaseClient.js still contains an unsafe direct-table RPC fallback.');
  process.exit(1);
}

const dashboardServiceSrc = fs.readFileSync(path.join(repoRoot, 'frontend', 'src', 'services', 'dashboardService.js'), 'utf8');
if (/return\s+updatePartnerOrderStatus\s*\(\s*orderId\s*,\s*'CANCELLED'\s*\)/.test(dashboardServiceSrc)) {
  console.error('❌ frontend/src/services/dashboardService.js still falls back to status-only cancellation without stock restore.');
  process.exit(1);
}

const signupTriggerSql = fs.readFileSync(signupTriggerMigrationPath, 'utf8');
if (
  !/ACCOUNT_EMAIL_CONFLICT/.test(signupTriggerSql) ||
  !/auth_uid\s+IS\s+NULL\s+AND\s+role\s*=\s*'BUYER'/i.test(signupTriggerSql) ||
  !/REVOKE\s+EXECUTE\s+ON\s+FUNCTION\s+public\.handle_new_auth_user/i.test(signupTriggerSql)
) {
  console.error('❌ backend/supabase/migrations/008_safe_auth_signup_trigger.sql failed integrity check.');
  process.exit(1);
}

const lineCount = schemaSql.split(/\r?\n/).length;
console.log(
  `✅ Schema integrity OK: backend/supabase/schema.sql (${lineCount} lines, 7 tables, strict triggers, FK/RLS indexes, 5 RPCs, Realtime) + Migrations 002/003/005/006/007/008 + admin_partner_dashboards.sql + automations.sql + safe services verified.`
);
