/**
 * ProtiDesk Backend & Database Health Check + Supabase Free-Tier Keep-Alive Ping.
 * Usage: npm run db:health
 * Loads .env locally if present, or uses process.env in GitHub Actions.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';

function loadEnvFileIfPresent() {
  const envPath = path.resolve(process.cwd(), '.env');
  if (!fs.existsSync(envPath)) return;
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

loadEnvFileIfPresent();

const url = process.env.VITE_SUPABASE_URL;
const anonKey = process.env.VITE_SUPABASE_ANON_KEY;
const requireSecrets = process.env.REQUIRE_SUPABASE_SECRETS === 'true';

if (!url || !anonKey || url.includes('your-project-id')) {
  console.log(
    '⚠️  Supabase credentials not set in .env or GitHub Actions Secrets (VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY).'
  );
  console.log(
    '   Add them in GitHub → Settings → Secrets and variables → Actions so the Keep-Alive cron pings your DB automatically.'
  );
  process.exit(requireSecrets ? 1 : 0);
}

const supabase = createClient(url, anonKey);
const checks = [
  'zones',
  'stalls',
  'menu_items',
  'orders',
  'routine_passes',
  'v_next_day_prep_forecast',
];

let hasError = false;
const startTotal = Date.now();

console.log(`Checking ProtiDesk PostgreSQL health at ${url} ...`);

for (const target of checks) {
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

// Also verify 500m PostGIS RPC stays responsive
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

console.log(`Completed in ${Date.now() - startTotal}ms.`);
if (hasError) process.exit(1);
