import {
  isProductionBuild,
  isSupabaseConfigured,
  supabase,
  upsertAppUserProfile,
  loadLocalState,
  saveLocalState,
} from './supabaseClient';

const ACCOUNTS_KEY = 'protidesk_buyer_accounts_v1';
const REMEMBER_KEY = 'protidesk_remember_identifier_v1';

const COMMON_WEAK_TOKENS = [
  'password',
  'protidesk',
  'admin123',
  'partner123',
  'qwerty',
  '123456',
  'welcome',
  'letmein',
];

/**
 * Evaluate password strength.
 * ADMIN & VENDOR (Food Partner) require >= 12 chars with upper, lower, digit, and special character.
 */
export function evaluatePasswordStrength(password = '', role = 'VENDOR', email = '') {
  const value = String(password || '');
  const upperRole = String(role || 'BUYER').toUpperCase();
  const isPrivileged = upperRole === 'ADMIN' || upperRole === 'VENDOR' || upperRole === 'PARTNER';
  const minLength = isPrivileged ? 12 : 8;

  const lowerVal = value.toLowerCase();
  const localPart = String(email || '').split('@')[0]?.trim().toLowerCase() || '';
  const hasCommonWeak =
    COMMON_WEAK_TOKENS.some((tok) => lowerVal.includes(tok)) ||
    (localPart.length >= 4 && lowerVal.includes(localPart));

  const checks = {
    length: value.length >= minLength,
    upper: /[A-Z]/.test(value),
    lower: /[a-z]/.test(value),
    digit: /[0-9]/.test(value),
    special: /[^A-Za-z0-9\s]/.test(value),
    noSpaces: value.length > 0 && !/\s/.test(value),
    notCommon: !hasCommonWeak,
  };

  const passedCriteria = [
    checks.length,
    checks.upper,
    checks.lower,
    checks.digit,
    checks.special,
  ].filter(Boolean).length;

  const valid = isPrivileged
    ? checks.length &&
      checks.upper &&
      checks.lower &&
      checks.digit &&
      checks.special &&
      checks.noSpaces &&
      checks.notCommon
    : checks.length && checks.noSpaces;

  const errors = [];
  if (!checks.length) errors.push(`Use at least ${minLength} characters.`);
  if (isPrivileged && !checks.upper) errors.push('Include an uppercase letter (A-Z).');
  if (isPrivileged && !checks.lower) errors.push('Include a lowercase letter (a-z).');
  if (isPrivileged && !checks.digit) errors.push('Include a number (0-9).');
  if (isPrivileged && !checks.special) errors.push('Include a symbol (e.g. !@#$%^&*).');
  if (!checks.noSpaces && value.length > 0) errors.push('Spaces are not allowed in passwords.');
  if (isPrivileged && !checks.notCommon) {
    errors.push('Avoid common words, your email prefix, or sequential digits.');
  }

  const label =
    passedCriteria >= 5 && checks.notCommon && checks.noSpaces
      ? 'Very Strong'
      : passedCriteria >= 4 && checks.length
      ? 'Strong'
      : passedCriteria >= 3
      ? 'Fair'
      : 'Weak';

  return {
    valid,
    isPrivileged,
    minLength,
    score: checks.noSpaces && checks.notCommon ? passedCriteria : Math.min(2, passedCriteria),
    label,
    checks,
    errors,
  };
}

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
  if (!stored || !candidate) return false;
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

  if (isProductionBuild && !isSupabaseConfigured) {
    throw new Error(
      'Database configuration is missing in production. Contact the ProtiDesk team.'
    );
  }

  if (isSupabaseConfigured && !cleanEmail) {
    throw new Error(
      'Please enter a valid email address so your account syncs securely with Supabase.'
    );
  }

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

    // Do not persist passwordless Supabase accounts into local password-login fallback
    const existing = getLocalAccounts().filter(
      (a) => a.authSource !== 'SUPABASE' && normalizeIdentifier(a.email) !== cleanEmail
    );
    saveLocalAccounts(existing);

    return {
      user: sessionUser,
      needsEmailConfirm: Boolean(data.user && !data.session),
    };
  }

  if (isProductionBuild) {
    throw new Error(
      'Local demo accounts are disabled in production. Configure Supabase Auth to continue.'
    );
  }

  // Local account store fallback (local dev / no-Supabase mode only)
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

  if (isProductionBuild && !isSupabaseConfigured) {
    throw new Error(
      'Sign-in is unavailable because Supabase is not configured for this production deployment.'
    );
  }

  // 1. Attempt Supabase password login when configured and identifier looks like email
  if (isSupabaseConfigured && supabase && cleanId.includes('@')) {
    const { data, error } = await supabase.auth.signInWithPassword({
      email: cleanId.toLowerCase(),
      password,
    });
    if (error) throw error;

    // Always read trusted role & approval status from `public.users`, never client metadata
    let profile = null;
    try {
      profile = await fetchTrustedAccessProfile(data.user.id);
    } catch {
      profile = null;
    }

    const meta = data.user.user_metadata || {};
    const trustedRole = profile?.role || 'BUYER';
    const isSuspended = Boolean(profile?.is_suspended);

    let partnerStatus = null;
    if (trustedRole === 'ADMIN') {
      if (isSuspended) {
        await supabase.auth.signOut().catch(() => {});
        throw new Error('This administrator account has been suspended.');
      }
      partnerStatus = 'APPROVED';
    } else if (trustedRole === 'VENDOR') {
      if (isSuspended) {
        partnerStatus = 'SUSPENDED';
      } else {
        partnerStatus = profile?.partner_status || null;
        if (!partnerStatus) {
          const { data: stallRow } = await supabase
            .from('stalls')
            .select('approval_status')
            .eq('vendor_id', profile.id)
            .order('created_at', { ascending: false })
            .limit(1)
            .maybeSingle();

          if (stallRow?.approval_status === 'ACTIVE') partnerStatus = 'APPROVED';
          else if (stallRow?.approval_status === 'SUSPENDED') partnerStatus = 'SUSPENDED';
          else {
            const { data: appRow } = await supabase
              .from('partner_applications')
              .select('status')
              .eq('user_id', profile.id)
              .order('created_at', { ascending: false })
              .limit(1)
              .maybeSingle();
            if (appRow?.status === 'APPROVED') partnerStatus = 'APPROVED';
            else if (appRow?.status === 'REJECTED') partnerStatus = 'REJECTED';
            else partnerStatus = 'PENDING';
          }
        }
      }
    }

    return {
      id: profile?.id || data.user.id,
      authUid: data.user.id,
      name: profile?.full_name || meta.full_name || data.user.email.split('@')[0],
      email: profile?.email || data.user.email,
      phone: profile?.phone || meta.phone || '',
      area: meta.area || '',
      role: trustedRole,
      partnerStatus,
      isSuspended,
      routineMode: meta.routine_mode || 'OFFICE_5DAY',
      mode: 'SUPABASE',
    };
  }

  if (isSupabaseConfigured || isProductionBuild) {
    throw new Error(
      'Please sign in with your registered email address (phone-only local demo login is disabled when Supabase or production mode is active).'
    );
  }

  // 2. Check local registered buyer accounts (local dev only; never match passwordless Supabase mirrors)
  const accounts = getLocalAccounts().filter(
    (a) => a.authSource !== 'SUPABASE' && a.mode !== 'SUPABASE'
  );
  const matched = accounts.find(
    (a) =>
      normalizeIdentifier(a.phone) === normId ||
      (a.email && normalizeIdentifier(a.email) === normId)
  );

  if (!matched) {
    throw new Error('No account found with that mobile number or email. Please create an account first.');
  }

  if (!(await verifyLocalSecret(matched.password, password))) {
    throw new Error('Incorrect password. Please check and try again.');
  }

  const { password: _omitted, ...safeUser } = matched;
  return safeUser;
}

/**
 * Trigger password reset email via Supabase when configured.
 */
export async function requestPasswordReset(identifier, redirectPath = '/reset-password') {
  const cleanId = identifier.trim();
  if (!cleanId) {
    throw new Error('Enter your registered email address first.');
  }
  if (isProductionBuild && !isSupabaseConfigured) {
    throw new Error(
      'Password reset is unavailable because Supabase Auth is not configured in production.'
    );
  }
  if (isSupabaseConfigured && !cleanId.includes('@')) {
    throw new Error('Enter your registered email address to receive a password reset link.');
  }
  if (isSupabaseConfigured && supabase && cleanId.includes('@')) {
    const redirectTo =
      typeof window !== 'undefined' ? `${window.location.origin}${redirectPath}` : undefined;
    const { error } = await supabase.auth.resetPasswordForEmail(
      cleanId.toLowerCase(),
      redirectTo ? { redirectTo } : undefined
    );
    if (error) throw error;
    return 'Password reset link sent to your email inbox.';
  }
  return 'In local demo mode, please register a new account or enable Supabase Auth in frontend/.env for email password resets.';
}

/**
 * Fetch the authenticated user's trusted profile from `public.users` via RPC or direct RLS query.
 * Never relies on client `user_metadata.role` or localStorage.
 */
export async function fetchTrustedAccessProfile(authUserId) {
  if (!isSupabaseConfigured || !supabase || !authUserId) return null;

  // Prefer the SECURITY DEFINER RPC added in admin_partner_dashboards.sql
  const { data: rpcData, error: rpcError } = await supabase.rpc('get_my_access_profile');
  if (!rpcError && Array.isArray(rpcData) && rpcData[0]) {
    return rpcData[0];
  }

  // Fallback to direct RLS-protected `users` table lookup (when migration hasn't run yet)
  const { data: row, error } = await supabase
    .from('users')
    .select('id, email, full_name, phone, role, partner_status, is_suspended')
    .eq('auth_uid', authUserId)
    .maybeSingle();

  if (error) {
    // Graceful retry without newer columns if migration not yet applied
    const { data: baseRow, error: baseErr } = await supabase
      .from('users')
      .select('id, email, full_name, phone, role')
      .eq('auth_uid', authUserId)
      .maybeSingle();
    if (baseErr) throw baseErr;
    return baseRow
      ? { ...baseRow, partner_status: null, is_suspended: false }
      : null;
  }

  return row;
}

/**
 * Verify the active Supabase session against the trusted `public.users` record.
 */
export async function verifyTrustedSession() {
  if (!isSupabaseConfigured || !supabase) {
    return { status: 'UNCONFIGURED', user: null, profile: null };
  }

  const {
    data: { session },
    error,
  } = await supabase.auth.getSession();

  if (error || !session?.user) {
    return { status: 'UNAUTHENTICATED', user: null, profile: null };
  }

  try {
    const profile = await fetchTrustedAccessProfile(session.user.id);
    if (!profile) {
      return { status: 'NO_PROFILE', user: session.user, profile: null };
    }
    return {
      status: 'AUTHENTICATED',
      user: session.user,
      profile,
    };
  } catch {
    return { status: 'ERROR', user: session.user, profile: null };
  }
}

/**
 * Direct Admin login via Supabase Auth + trusted `public.users.role = 'ADMIN'` verification.
 * Public Admin registration is disabled; accounts must be created privately.
 */
export async function loginAdmin({ email, password }) {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error(
      'Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to frontend/.env to enable secure Admin login.'
    );
  }

  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail || !cleanEmail.includes('@')) {
    throw new Error('Please enter a valid administrator email address.');
  }
  if (!password) {
    throw new Error('Please enter your password.');
  }

  const { data, error } = await supabase.auth.signInWithPassword({
    email: cleanEmail,
    password,
  });
  if (error) throw error;

  const profile = await fetchTrustedAccessProfile(data.user.id);
  if (!profile || profile.role !== 'ADMIN' || profile.is_suspended) {
    await supabase.auth.signOut().catch(() => {});
    throw new Error(
      'Access denied. This account is not authorized as an active ProtiDesk Administrator.'
    );
  }

  return {
    id: profile.id,
    authUid: data.user.id,
    email: profile.email || data.user.email,
    name: profile.full_name || 'Platform Admin',
    phone: profile.phone || '',
    role: 'ADMIN',
    partnerStatus: profile.partner_status || 'APPROVED',
    isSuspended: Boolean(profile.is_suspended),
    mode: 'SUPABASE',
  };
}

/**
 * Direct Partner login via Supabase Auth + trusted `public.users.role = 'VENDOR'`
 * and approval status verification (`PENDING`, `APPROVED`, `REJECTED`, `SUSPENDED`).
 */
export async function loginPartner({ email, password }) {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error(
      'Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to frontend/.env to enable secure Partner login.'
    );
  }

  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail || !cleanEmail.includes('@')) {
    throw new Error('Please enter a valid partner email address.');
  }
  if (!password) {
    throw new Error('Please enter your password.');
  }

  const { data, error } = await supabase.auth.signInWithPassword({
    email: cleanEmail,
    password,
  });
  if (error) throw error;

  const profile = await fetchTrustedAccessProfile(data.user.id);
  if (!profile || (profile.role !== 'VENDOR' && profile.role !== 'ADMIN')) {
    await supabase.auth.signOut().catch(() => {});
    throw new Error(
      'This account is not registered as a ProtiDesk Food Partner. Please use the Buyer login or contact Admin for partner onboarding.'
    );
  }

  // Derive approval status from `users.partner_status`, falling back to stalls/partner_applications
  let partnerStatus = profile.partner_status || null;
  if (profile.is_suspended) {
    partnerStatus = 'SUSPENDED';
  } else if (profile.role === 'ADMIN') {
    partnerStatus = 'APPROVED';
  } else if (!partnerStatus) {
    const { data: stallRow } = await supabase
      .from('stalls')
      .select('approval_status')
      .eq('vendor_id', profile.id)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (stallRow?.approval_status === 'ACTIVE') partnerStatus = 'APPROVED';
    else if (stallRow?.approval_status === 'SUSPENDED') partnerStatus = 'SUSPENDED';
    else {
      const { data: appRow } = await supabase
        .from('partner_applications')
        .select('status')
        .eq('user_id', profile.id)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (appRow?.status === 'APPROVED') partnerStatus = 'APPROVED';
      else if (appRow?.status === 'REJECTED') partnerStatus = 'REJECTED';
      else partnerStatus = 'PENDING';
    }
  }

  return {
    id: profile.id,
    authUid: data.user.id,
    email: profile.email || data.user.email,
    name: profile.full_name || 'Partner',
    phone: profile.phone || '',
    role: profile.role,
    partnerStatus,
    isSuspended: Boolean(profile.is_suspended),
    mode: 'SUPABASE',
  };
}

export async function signOutAccount() {
  if (isSupabaseConfigured && supabase) {
    await supabase.auth.signOut().catch(() => {});
  }
}

/**
 * Update the currently signed-in user's password under the ProtiDesk strong password policy.
 */
export async function updateAccountPassword({ newPassword, role = 'VENDOR', email = '' }) {
  const strength = evaluatePasswordStrength(newPassword, role, email);
  if (!strength.valid) {
    throw new Error(strength.errors[0] || 'Password does not meet security requirements.');
  }
  if (!isSupabaseConfigured || !supabase) {
    throw new Error('Supabase Auth must be configured to update account passwords.');
  }
  const { error } = await supabase.auth.updateUser({ password: newPassword });
  if (error) throw error;
  return 'Password updated cleanly under the strong password policy.';
}

/**
 * Submit a new Food Partner application.
 * Always creates a PENDING application — never grants ADMIN or APPROVED Partner access
 * from the browser. Admin must approve the application in /admin/applications.
 */
export async function registerPartnerApplication({
  fullName,
  businessName,
  phone,
  email,
  password,
  area,
  fssaiNumber = '',
}) {
  const cleanName = fullName.trim();
  const cleanBusiness = businessName.trim();
  const cleanPhone = phone.trim();
  const cleanEmail = email.trim().toLowerCase();
  const cleanArea = area.trim();
  const cleanFssai = fssaiNumber.trim();

  if (!cleanEmail || !cleanEmail.includes('@')) {
    throw new Error('A valid email address is required for Food Partner accounts.');
  }

  const strength = evaluatePasswordStrength(password, 'VENDOR', cleanEmail);
  if (!strength.valid) {
    throw new Error(
      `Food Partner password too weak: ${strength.errors.join(' ')}`
    );
  }

  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase.auth.signUp({
      email: cleanEmail,
      password,
      options: {
        data: {
          full_name: cleanName,
          phone: cleanPhone,
          area: cleanArea,
          business_name: cleanBusiness,
          fssai_number: cleanFssai || null,
        },
      },
    });
    if (error) throw error;

    const needsEmailConfirm = Boolean(data.user && !data.session);

    // When a session is active immediately, create the base BUYER/PENDING profile
    // (RLS prevents self-assigning ADMIN or APPROVED VENDOR) and the PENDING application.
    if (data.session && data.user) {
      let profile = await fetchTrustedAccessProfile(data.user.id).catch(() => null);
      if (!profile) {
        const { data: insertedProfile, error: profileErr } = await supabase
          .from('users')
          .insert({
            auth_uid: data.user.id,
            email: cleanEmail,
            full_name: cleanName,
            phone: cleanPhone,
            role: 'BUYER',
            partner_status: 'PENDING',
          })
          .select('id')
          .single();
        if (profileErr) throw profileErr;
        profile = insertedProfile;
      }

      const { error: appErr } = await supabase.from('partner_applications').insert({
        user_id: profile.id,
        owner_name: cleanName,
        business_name: cleanBusiness,
        phone: cleanPhone,
        email: cleanEmail,
        location_text: cleanArea,
        fssai_number: cleanFssai || null,
        fssai_status: 'DOC_PENDING',
        status: 'PENDING',
      });
      if (appErr) throw appErr;
    }

    return {
      status: 'PENDING',
      needsEmailConfirm,
      businessName: cleanBusiness,
      email: cleanEmail,
    };
  }

  throw new Error(
    'Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to frontend/.env to submit Partner applications.'
  );
}

export function getRememberedIdentifier() {
  return loadLocalState(REMEMBER_KEY, '');
}
