import {
  isSupabaseConfigured,
  supabase,
  upsertAppUserProfile,
  loadLocalState,
  saveLocalState,
} from './supabaseClient';

const ACCOUNTS_KEY = 'protidesk_buyer_accounts_v1';
const REMEMBER_KEY = 'protidesk_remember_identifier_v1';

async function hashLocalSecret(secret = '') {
  if (!secret) return '';
  if (typeof crypto !== 'undefined' && crypto.subtle && typeof TextEncoder !== 'undefined') {
    const encoded = new TextEncoder().encode(`protidesk:${secret}`);
    const digest = await crypto.subtle.digest('SHA-256', encoded);
    const hex = Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    return `sha256:${hex}`;
  }
  return secret;
}

async function verifyLocalSecret(stored, candidate = '') {
  if (!stored) return true;
  if (stored.startsWith('sha256:')) {
    return (await hashLocalSecret(candidate)) === stored;
  }
  return stored === candidate;
}

/**
 * Normalize mobile number or email for consistent matching.
 */
function normalizeIdentifier(raw = '') {
  const trimmed = raw.trim().toLowerCase();
  if (trimmed.includes('@')) return trimmed;
  return trimmed.replace(/[\s\-()]/g, '');
}

function getLocalAccounts() {
  return loadLocalState(ACCOUNTS_KEY, []);
}

function saveLocalAccounts(accounts) {
  saveLocalState(ACCOUNTS_KEY, accounts);
}

/**
 * Register a new Buyer account using Supabase Auth when configured,
 * otherwise persisting locally for ₹0 offline/demo resilience.
 */
export async function registerBuyerAccount({
  fullName,
  phone,
  email,
  password,
  area,
}) {
  const cleanName = fullName.trim();
  const cleanPhone = phone.trim();
  const cleanEmail = email.trim().toLowerCase();
  const cleanArea = area.trim();

  if (isSupabaseConfigured && supabase && cleanEmail) {
    const { data, error } = await supabase.auth.signUp({
      email: cleanEmail,
      password,
      options: {
        data: {
          full_name: cleanName,
          phone: cleanPhone,
          area: cleanArea,
          role: 'BUYER',
        },
      },
    });
    if (error) throw error;

    if (data.user && data.session) {
      await upsertAppUserProfile(data.user, 'BUYER', 'OFFICE_5DAY').catch(() => {});
    }

    const sessionUser = {
      id: data.user?.id || `sb-${Date.now()}`,
      name: cleanName,
      phone: cleanPhone,
      email: cleanEmail,
      area: cleanArea,
      role: 'BUYER',
      routineMode: 'OFFICE_5DAY',
      mode: 'SUPABASE',
      createdAt: new Date().toISOString(),
    };

    // Also mirror metadata locally for offline display
    const existing = getLocalAccounts().filter(
      (a) => normalizeIdentifier(a.email) !== cleanEmail
    );
    saveLocalAccounts([
      {
        ...sessionUser,
        passwordHash: undefined,
      },
      ...existing,
    ]);

    return {
      user: sessionUser,
      needsEmailConfirm: Boolean(data.user && !data.session),
    };
  }

  // Local account store fallback (demo / no-Supabase mode)
  const accounts = getLocalAccounts();
  const normPhone = normalizeIdentifier(cleanPhone);
  const normEmail = cleanEmail ? normalizeIdentifier(cleanEmail) : '';

  const duplicate = accounts.find(
    (a) =>
      (normPhone && normalizeIdentifier(a.phone) === normPhone) ||
      (normEmail && normalizeIdentifier(a.email) === normEmail)
  );
  if (duplicate) {
    throw new Error('An account with this mobile number or email already exists. Please log in instead.');
  }

  const passwordHash = await hashLocalSecret(password);
  const newAccount = {
    id: `buyer-${Date.now()}`,
    name: cleanName,
    phone: cleanPhone,
    email: cleanEmail,
    area: cleanArea,
    password: passwordHash,
    role: 'BUYER',
    routineMode: 'OFFICE_5DAY',
    mode: 'LOCAL_ACCOUNT',
    createdAt: new Date().toISOString(),
  };

  saveLocalAccounts([newAccount, ...accounts]);

  const { password: _omitted, ...safeUser } = newAccount;
  return {
    user: safeUser,
    needsEmailConfirm: false,
  };
}

/**
 * Sign in an existing user via Supabase Auth or local account store.
 */
export async function loginAccount({ identifier, password, rememberMe = true }) {
  const cleanId = identifier.trim();
  const normId = normalizeIdentifier(cleanId);

  if (rememberMe) {
    saveLocalState(REMEMBER_KEY, cleanId);
  } else {
    try {
      localStorage.removeItem(REMEMBER_KEY);
    } catch {
      // ignore storage errors
    }
  }

  // 1. Attempt Supabase password login when configured and identifier looks like email
  if (isSupabaseConfigured && supabase && cleanId.includes('@')) {
    const { data, error } = await supabase.auth.signInWithPassword({
      email: cleanId.toLowerCase(),
      password,
    });
    if (error) throw error;

    const meta = data.user.user_metadata || {};
    return {
      id: data.user.id,
      name: meta.full_name || data.user.email.split('@')[0],
      email: data.user.email,
      phone: meta.phone || '',
      area: meta.area || '',
      role: meta.role || 'BUYER',
      routineMode: meta.routine_mode || 'OFFICE_5DAY',
      mode: 'SUPABASE',
    };
  }

  // 2. Check local registered buyer accounts
  const accounts = getLocalAccounts();
  const matched = accounts.find(
    (a) =>
      normalizeIdentifier(a.phone) === normId ||
      (a.email && normalizeIdentifier(a.email) === normId)
  );

  if (!matched) {
    throw new Error('No account found with that mobile number or email. Please create an account first.');
  }

  if (matched.password && !(await verifyLocalSecret(matched.password, password))) {
    throw new Error('Incorrect password. Please check and try again.');
  }

  const { password: _omitted, ...safeUser } = matched;
  return safeUser;
}

/**
 * Trigger password reset email via Supabase when configured.
 */
export async function requestPasswordReset(identifier) {
  const cleanId = identifier.trim();
  if (!cleanId) {
    throw new Error('Enter your registered email address first.');
  }
  if (isSupabaseConfigured && supabase && cleanId.includes('@')) {
    const redirectTo =
      typeof window !== 'undefined' ? `${window.location.origin}/login` : undefined;
    const { error } = await supabase.auth.resetPasswordForEmail(
      cleanId.toLowerCase(),
      redirectTo ? { redirectTo } : undefined
    );
    if (error) throw error;
    return 'Password reset link sent to your email inbox.';
  }
  return 'In local demo mode, please register a new account or contact support to reset your password.';
}

export function getRememberedIdentifier() {
  return loadLocalState(REMEMBER_KEY, '');
}
