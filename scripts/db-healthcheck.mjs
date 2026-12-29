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
  } else {
    console.log(`✅ ${target}: OK (${data?.length ?? 0} rows, ${ms}ms)`);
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

// Non-destructive check for Migration 002 atomic order RPC presence & anon restriction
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
    'ℹ️  Migration 002 RPC (place_express_order) not yet applied in Supabase SQL Editor — run backend/supabase/schema.sql or backend/supabase/migrations/002_indexes_and_atomic_orders.sql when ready.'
  );
} else if (
  !atomicProbeErr ||
  atomicProbeErr.code === '42501' ||
  /permission denied|insufficient_privilege|P0001|quantity|authentication|JWT/i.test(
    atomicProbeErr.message || ''
  )
) {
  console.log('✅ Migration 002 RPC (place_express_order): installed & guarded');
} else {
  hasError = true;
  console.error(
    `❌ Migration 002 RPC (place_express_order): ${atomicProbeErr.message || 'Unknown error'}`
  );
}

console.log(`Completed in ${Date.now() - startTotal}ms.`);
if (hasError) process.exit(1);
