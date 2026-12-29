/**
 * ProtiDesk Backend & Database Health Check + Supabase Free-Tier Keep-Alive Ping.
 * Usage: npm run db:health (from frontend/) or node scripts/db-healthcheck.mjs (from repo root)
 * Loads frontend/.env or root .env locally if present, or uses process.env in GitHub Actions.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const repoRoot = path.resolve(path.dirname(__filename), '..');
const frontendPkgPath = path.join(repoRoot, 'frontend', 'package.json');

const requireFromFrontend = fs.existsSync(frontendPkgPath)
  ? createRequire(frontendPkgPath)
  : createRequire(import.meta.url);
const { createClient } = requireFromFrontend('@supabase/supabase-js');

function loadEnvFileIfPresent() {
  const candidates = [
    path.join(repoRoot, 'frontend', '.env'),
    path.join(repoRoot, '.env'),
  ];
  for (const envPath of candidates) {
    if (!fs.existsSync(envPath)) continue;
    const raw = fs.readFileSync(envPath, 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq === -1) continue;
      const key = trimmed.slice(0, eq).trim();
      const val = trimmed.slice(eq + 1).trim();
      if (!process.env[key]) {
        process.env[key] = val;
      }
    }
  }
}

loadEnvFileIfPresent();

const url = process.env.VITE_SUPABASE_URL;
const anonKey = process.env.VITE_SUPABASE_ANON_KEY;
const requireSecrets = process.env.REQUIRE_SUPABASE_SECRETS === 'true';

if (!url || !anonKey || url.includes('your-project-id')) {
  console.log(
    '⚠️  Supabase credentials not set in frontend/.env, .env, or GitHub Actions Secrets (VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY).'
  );
  console.log(
    '   Add them in GitHub → Settings → Secrets and variables → Actions so the Keep-Alive cron pings your DB automatically.'
  );
  process.exit(requireSecrets ? 1 : 0);
}

const supabase = createClient(url, anonKey);
const publicChecks = ['zones', 'stalls', 'menu_items'];
const rlsGuardedChecks = ['orders', 'routine_passes', 'v_next_day_prep_forecast'];
const optionalMigrationTables = [
  'partner_applications',
  'hygiene_inspections',
  'clear_out_offers',
  'partner_change_requests',
];

let hasError = false;
const startTotal = Date.now();

console.log(`Checking ProtiDesk PostgreSQL health at ${url} ...`);

for (const target of publicChecks) {
  const t0 = Date.now();
  const { data, error } = await supabase.from(target).select('*').limit(100);
  const ms = Date.now() - t0;
  if (error) {
    hasError = true;
    console.error(`❌ ${target}: ${error.message} (${ms}ms)`);
  } else {
    console.log(`✅ ${target}: OK (${data?.length ?? 0} rows, ${ms}ms)`);
  }
}

for (const target of rlsGuardedChecks) {
  const t0 = Date.now();
  const { data, error } = await supabase.from(target).select('*').limit(100);
  const ms = Date.now() - t0;
  if (error) {
    const strictRlsBlocked =
      error.code === '42501' || /permission denied|row-level security/i.test(error.message || '');
    if (strictRlsBlocked) {
      console.log(`🔒 ${target}: strict RLS active (anon blocked as intended, ${ms}ms)`);
    } else {
      hasError = true;
      console.error(`❌ ${target}: ${error.message} (${ms}ms)`);
    }
  } else if (target === 'v_next_day_prep_forecast' || (data?.length ?? 0) > 0) {
    hasError = true;
    console.error(
      `🚨 SECURITY: anon could read ${data?.length ?? 0} row(s) from ${target} (${ms}ms) — apply Migration 007_production_lockdown.sql!`
    );
  } else {
    console.log(`✅ ${target}: anon saw 0 rows (${ms}ms)`);
  }
}

for (const target of optionalMigrationTables) {
  const t0 = Date.now();
  const { data, error } = await supabase.from(target).select('id').limit(25);
  const ms = Date.now() - t0;
  if (error) {
    const missingTable =
      error.code === '42P01' ||
      error.code === 'PGRST205' ||
      /does not exist|could not find the table/i.test(error.message || '');
    const strictRlsBlocked =
      error.code === '42501' || /permission denied|row-level security/i.test(error.message || '');
    if (missingTable) {
      console.log(`ℹ️  ${target}: pending SQL migration (${ms}ms)`);
    } else if (strictRlsBlocked) {
      console.log(`🔒 ${target}: strict RLS active (anon blocked as intended, ${ms}ms)`);
    } else {
      hasError = true;
      console.error(`❌ ${target}: ${error.message} (${ms}ms)`);
    }
  } else {
    console.log(`✅ ${target}: OK (${data?.length ?? 0} rows, ${ms}ms)`);
  }
}

// Verify 500m PostGIS RPC stays responsive
const rpcStart = Date.now();
const { data: rpcData, error: rpcError } = await supabase.rpc('get_nearby_stalls', {
  user_lat: 12.936,
  user_lng: 77.6255,
  radius_meters: 500,
});
const rpcMs = Date.now() - rpcStart;
if (rpcError) {
  hasError = true;
  console.error(`❌ RPC get_nearby_stalls: ${rpcError.message} (${rpcMs}ms)`);
} else {
  console.log(
    `✅ RPC get_nearby_stalls(500m): OK (${rpcData?.length ?? 0} open stalls in zone, ${rpcMs}ms)`
  );
}

// Non-destructive check for Migration 002/007 atomic order RPC presence & strict anon block
const { error: atomicProbeErr } = await supabase.rpc('place_express_order', {
  p_order_id: '00000000-0000-4000-8000-000000000000',
  p_stall_id: '00000000-0000-4000-8000-000000000000',
  p_menu_item_id: '00000000-0000-4000-8000-000000000000',
  p_pickup_code: '0000',
  p_slot_time: '08:30 AM',
  p_quantity: 0,
});
if (atomicProbeErr && (atomicProbeErr.code === 'PGRST202' || atomicProbeErr.code === '42883')) {
  console.log(
    'ℹ️  Migration 002/007 RPC (place_express_order) not yet applied in Supabase SQL Editor.'
  );
} else if (
  atomicProbeErr &&
  (atomicProbeErr.code === '42501' ||
    /permission denied|insufficient_privilege|UNAUTHENTICATED|JWT/i.test(
      atomicProbeErr.message || ''
    ))
) {
  console.log('🔒 RPC place_express_order: installed & anon blocked as intended');
} else if (!atomicProbeErr) {
  hasError = true;
  console.error(
    '🚨 SECURITY: anon executed place_express_order without rejection — apply Migration 007_production_lockdown.sql!'
  );
} else {
  hasError = true;
  console.error(
    `🚨 SECURITY / ERROR: RPC place_express_order returned unexpected error for anon (${atomicProbeErr.code}): ${atomicProbeErr.message || 'Unknown error'}`
  );
}

// Read-only security probe: auto_flag_clear_out_candidates must NOT be callable by anon
// (Never call auto_check_dead_mans_switch() here because it mutates stalls.is_open!)
const { error: clearOutRpcErr } = await supabase.rpc('auto_flag_clear_out_candidates', {
  min_stock: 0,
});
if (clearOutRpcErr && (clearOutRpcErr.code === 'PGRST202' || clearOutRpcErr.code === '42883')) {
  console.log('ℹ️  Optional RPC auto_flag_clear_out_candidates not installed.');
} else if (
  clearOutRpcErr &&
  (clearOutRpcErr.code === '42501' || /permission denied/i.test(clearOutRpcErr.message || ''))
) {
  console.log('🔒 RPC auto_flag_clear_out_candidates: anon blocked as intended');
} else {
  hasError = true;
  console.error(
    '🚨 SECURITY: anon can execute auto_flag_clear_out_candidates() — apply Migration 007_production_lockdown.sql!'
  );
}

// Non-destructive presence & anon-block probes for Migration 007 RPCs
for (const [rpcName, args] of [
  ['verify_order_upi_payment', { p_order_id: '00000000-0000-4000-8000-000000000000' }],
  ['adjust_menu_stock', { p_item_id: '00000000-0000-4000-8000-000000000000', p_delta: 0 }],
]) {
  const { error: err007 } = await supabase.rpc(rpcName, args);
  if (err007 && (err007.code === 'PGRST202' || err007.code === '42883')) {
    console.log(`ℹ️  Migration 007 RPC (${rpcName}): pending SQL migration`);
  } else if (
    err007 &&
    (err007.code === '42501' ||
      /permission denied|UNAUTHENTICATED/i.test(err007.message || ''))
  ) {
    console.log(`🔒 Migration 007 RPC (${rpcName}): installed & anon blocked as intended`);
  } else {
    hasError = true;
    console.error(
      `🚨 SECURITY / ERROR: RPC ${rpcName} allowed anon or failed unexpectedly (${err007?.code || 'OK'}): ${err007?.message || ''}`
    );
  }
}

console.log(`Completed in ${Date.now() - startTotal}ms.`);
if (hasError) process.exit(1);
