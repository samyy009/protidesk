/**
 * Provision ProtiDesk Admin & Food Partner Supabase Auth accounts with strong generated passwords.
 * Saves credentials ONLY locally in gitignored `.credentials.local` (never committed to Git).
 *
 * Usage:
 *   node scripts/provision-auth-accounts.mjs --admin-email admin@yourdomain.com --partner-email partner@yourdomain.com
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const repoRoot = path.resolve(path.dirname(__filename), '..');
const requireFromFrontend = createRequire(path.join(repoRoot, 'frontend', 'package.json'));
const { createClient } = requireFromFrontend('@supabase/supabase-js');

function readFlag(flagName) {
  const idx = process.argv.indexOf(flagName);
  if (idx !== -1 && process.argv[idx + 1]) return process.argv[idx + 1].trim();
  return '';
}

function loadEnv() {
  const env = { ...process.env };
  for (const p of [path.join(repoRoot, 'frontend', '.env'), path.join(repoRoot, '.env')]) {
    if (!fs.existsSync(p)) continue;
    for (const line of fs.readFileSync(p, 'utf8').split(/\r?\n/)) {
      const t = line.trim();
      if (!t || t.startsWith('#')) continue;
      const eq = t.indexOf('=');
      if (eq === -1) continue;
      const k = t.slice(0, eq).trim();
      const v = t.slice(eq + 1).trim();
      if (!env[k]) env[k] = v;
    }
  }
  return env;
}

function generateStrongPassword(length = 18) {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const symbols = '!@#$%^*_+-=?';
  const all = upper + lower + digits + symbols;

  const chars = [
    upper[crypto.randomInt(upper.length)],
    lower[crypto.randomInt(lower.length)],
    digits[crypto.randomInt(digits.length)],
    symbols[crypto.randomInt(symbols.length)],
  ];
  while (chars.length < length) {
    chars.push(all[crypto.randomInt(all.length)]);
  }
  for (let i = chars.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

const env = loadEnv();
const url = env.VITE_SUPABASE_URL;
const anonKey = env.VITE_SUPABASE_ANON_KEY;

if (!url || !anonKey) {
  console.error('❌ Missing VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY in .env or frontend/.env');
  process.exit(1);
}

const adminEmail =
  readFlag('--admin-email') || process.env.PROTIDESK_ADMIN_EMAIL || 'admin@protidesk.in';
const partnerEmail =
  readFlag('--partner-email') || process.env.PROTIDESK_PARTNER_EMAIL || 'partner@protidesk.in';

const sb = createClient(url, anonKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const targets = [
  {
    role: 'ADMIN',
    email: adminEmail,
    fullName: 'ProtiDesk Platform Admin',
    phone: '9900000001',
    area: 'Indiranagar HQ, Bengaluru',
  },
  {
    role: 'VENDOR',
    email: partnerEmail,
    fullName: 'Raju Patel',
    phone: '919000000001',
    area: 'Outside Gold Gym & Tech Park Gate 2',
  },
];

const results = [];
for (const acct of targets) {
  const password = generateStrongPassword(18);
  const { data, error } = await sb.auth.signUp({
    email: acct.email,
    password,
    options: {
      data: {
        full_name: acct.fullName,
        phone: acct.phone,
        area: acct.area,
        role: 'BUYER', // Always promoted server-side in SQL Editor after signup
      },
    },
  });

  if (error) {
    results.push({
      ...acct,
      password,
      status: 'NEEDS_DASHBOARD_ADD_USER',
      message: `${error.message} — Create this user manually in Supabase Dashboard -> Authentication -> Users -> Add user with this generated strong password, then run Migration 004.`,
      userId: null,
    });
  } else {
    results.push({
      ...acct,
      password,
      status: data.session ? 'CREATED_CONFIRMED' : 'CREATED_NEEDS_SQL_CONFIRM',
      userId: data.user?.id || null,
      message: data.session
        ? 'Auth user created and confirmed'
        : 'Auth user created; run Migration 004 in SQL Editor to confirm email & assign role',
    });
  }
}

const outPath = path.join(repoRoot, '.credentials.local');
const lines = [
  '# ProtiDesk Local Strong Credentials (GITIGNORED - NEVER COMMIT)',
  `# Generated: ${new Date().toISOString()}`,
  `# Supabase URL: ${url}`,
  '',
];
for (const r of results) {
  lines.push(`[${r.role}]`);
  lines.push(`email=${r.email}`);
  lines.push(`password=${r.password}`);
  lines.push(`status=${r.status}`);
  if (r.userId) lines.push(`auth_uid=${r.userId}`);
  lines.push(`note=${r.message}`);
  lines.push('');
}
fs.writeFileSync(outPath, lines.join('\n'), 'utf8');

console.log('✅ Provisioning complete. Summary:');
for (const r of results) {
  console.log(` - ${r.role} (${r.email}): ${r.status}`);
}
console.log('📄 Strong passwords written locally to .credentials.local (gitignored).');
