import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  BadgeCheck,
  Ban,
  Clock,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  User,
} from 'lucide-react';
import StitchBrandMark from '../../components/StitchBrandMark';
import SupportContact from '../../components/SupportContact';
import {
  evaluatePasswordStrength,
  fetchTrustedAccessProfile,
  getRememberedIdentifier,
  loginAccount,
  requestPasswordReset,
  signOutAccount,
  updateAccountPassword,
} from '../../services/authService';
import { isSupabaseConfigured, supabase } from '../../services/supabaseClient';

function readUrlRecoveryInfo() {
  if (typeof window === 'undefined') return { isRecovery: false, errorDesc: '' };
  const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  const search = new URLSearchParams(window.location.search);
  const type = hash.get('type') || search.get('type') || '';
  const errorDesc =
    hash.get('error_description') ||
    search.get('error_description') ||
    '';
  return {
    isRecovery: type === 'recovery',
    errorDesc: errorDesc ? errorDesc.replace(/\+/g, ' ') : '',
  };
}

export default function LoginPage({ onAuthSuccess, forceRecovery = false }) {
  const location = useLocation();
  const navigate = useNavigate();
  const requestedFrom =
    typeof location.state?.from === 'string' ? location.state.from : '';
  const [identifier, setIdentifier] = useState(() => getRememberedIdentifier());
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState(() =>
    location.state?.resetSuccess
      ? 'Password updated! Please sign in with your new password.'
      : ''
  );
  const [partnerGate, setPartnerGate] = useState(null);

  // Password recovery state (handles both /reset-password and older /login reset links)
  const [recoveryMode, setRecoveryMode] = useState(() => {
    const info = readUrlRecoveryInfo();
    return Boolean(forceRecovery || info.isRecovery);
  });
  const [recoverySessionReady, setRecoverySessionReady] = useState(false);
  const [recoveryMeta, setRecoveryMeta] = useState({ role: 'BUYER', email: '' });
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);

  useEffect(() => {
    const info = readUrlRecoveryInfo();
    if (forceRecovery || info.isRecovery) {
      setRecoveryMode(true);
    }
    if (info.errorDesc) {
      setRecoveryMode(true);
      setRecoverySessionReady(false);
      setErrorMsg(`Reset link invalid or expired: ${info.errorDesc}`);
    }

    if (!isSupabaseConfigured || !supabase) return undefined;
    let active = true;

    const loadRecoveryContext = async (session) => {
      if (!active || !session?.user) return;
      setRecoverySessionReady(true);
      const profile = await fetchTrustedAccessProfile(session.user.id).catch(() => null);
      if (!active) return;
      setRecoveryMeta({
        role: profile?.role || 'BUYER',
        email: profile?.email || session.user.email || '',
      });
    };

    if (forceRecovery || info.isRecovery) {
      supabase.auth.getSession().then(({ data }) => {
        if (!active) return;
        if (data?.session?.user) {
          loadRecoveryContext(data.session);
        }
      });
    }

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      if (event === 'PASSWORD_RECOVERY') {
        setRecoveryMode(true);
        setErrorMsg('');
        loadRecoveryContext(session);
      } else if ((forceRecovery || info.isRecovery) && event === 'SIGNED_IN' && session?.user) {
        loadRecoveryContext(session);
      }
    });

    return () => {
      active = false;
      subscription?.unsubscribe();
    };
  }, [forceRecovery]);

  const handleSetNewPassword = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');

    if (!recoverySessionReady) {
      setErrorMsg(
        'Your reset link is missing or expired. Please request a new password reset email from Sign In.'
      );
      return;
    }
    const strength = evaluatePasswordStrength(
      newPassword,
      recoveryMeta.role,
      recoveryMeta.email
    );
    if (!strength.valid) {
      setErrorMsg(strength.errors.join(' '));
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setErrorMsg('Passwords do not match. Please re-enter.');
      return;
    }

    setLoading(true);
    try {
      await updateAccountPassword({
        newPassword,
        role: recoveryMeta.role,
        email: recoveryMeta.email,
      });
      await signOutAccount();
      setNewPassword('');
      setConfirmNewPassword('');
      setRecoveryMode(false);
      setRecoverySessionReady(false);
      navigate('/login', { replace: true, state: { resetSuccess: true } });
      setInfoMsg('Password updated! Please sign in with your new password.');
    } catch (err) {
      setErrorMsg(err.message || 'Could not update your password. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');
    setPartnerGate(null);

    if (!identifier.trim()) {
      setErrorMsg('Please enter your mobile number or email.');
      return;
    }
    if (!password) {
      setErrorMsg('Please enter your password.');
      return;
    }

    setLoading(true);
    try {
      const user = await loginAccount({
        identifier,
        password,
        rememberMe,
      });

      // Role-based routing using trusted Supabase profile (preserving requested subpath when authorized)
      if (user.role === 'ADMIN' && user.mode === 'SUPABASE') {
        onAuthSuccess?.(user);
        const dest = requestedFrom.startsWith('/admin') ? requestedFrom : '/admin';
        navigate(dest, { replace: true });
        return;
      }

      if (user.role === 'VENDOR' && user.mode === 'SUPABASE') {
        if (user.partnerStatus !== 'APPROVED') {
          setPartnerGate(user.partnerStatus || 'PENDING');
          return;
        }
        onAuthSuccess?.(user);
        const dest = requestedFrom.startsWith('/partner') ? requestedFrom : '/partner';
        navigate(dest, { replace: true });
        return;
      }

      onAuthSuccess?.(user);
      const dest =
        requestedFrom && !requestedFrom.startsWith('/admin') && !requestedFrom.startsWith('/partner')
          ? requestedFrom
          : '/marketplace';
      navigate(dest, { replace: true });
    } catch (err) {
      setErrorMsg(err.message || 'Sign in failed. Please check your credentials.');
    } finally {
      setLoading(false);
    }
  };

  const handleResetGate = async () => {
    await signOutAccount();
    setPartnerGate(null);
    setPassword('');
  };

  const handleForgotPassword = async () => {
    setErrorMsg('');
    setInfoMsg('');
    try {
      const message = await requestPasswordReset(identifier);
      setInfoMsg(message);
    } catch (err) {
      setErrorMsg(err.message || 'Could not start password reset.');
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-light-surface text-light-on-surface">
      {/* Top Header */}
      <header className="border-b border-light-outline-variant/50 bg-light-surface-container-lowest">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-page-margin py-gutter-md md:px-gutter-lg">
          <StitchBrandMark to="/" subtitle="Fresh local street food" />
          <div className="flex items-center gap-2">
            <Link to="/marketplace" className="hidden rounded-full px-3 py-2 font-label text-label-md text-light-on-surface-variant hover:bg-light-surface-container-low sm:inline-flex">
              Browse Food
            </Link>
            <Link to="/register" className="btn-stitch-tertiary hidden shrink-0 whitespace-nowrap px-gutter-md py-2 text-label-lg sm:inline-flex">
              Create Account
            </Link>
          </div>
        </div>
      </header>

      {/* Unified Single Card (Image + Form inside one container with tab switch) */}
      <main className="mx-auto flex w-full max-w-5xl flex-1 items-center px-page-margin py-gutter-lg md:px-gutter-lg md:py-gutter-xl">
        <div className="grid w-full grid-cols-1 overflow-hidden rounded-2xl border border-light-outline-variant/70 bg-light-surface-container-lowest shadow-md lg:grid-cols-12">
          {/* Left Visual Panel (flush inside the single card; matches Register mobile layout) */}
          <section className="relative hidden flex-col justify-between bg-fresh-tint/40 lg:col-span-5 lg:flex lg:border-r lg:border-light-outline-variant/50">
            <div className="h-44 w-full overflow-hidden sm:h-52 lg:h-full lg:min-h-[420px]">
              <img
                src="/images/pb_fruit_toast.jpg"
                alt="Whole-grain toast topped with creamy peanut butter, sliced bananas, pomegranate, and chia seeds"
                className="h-full w-full object-cover"
              />
            </div>
            <div className="space-y-2 border-t border-light-outline-variant/40 bg-light-surface-container-lowest/95 p-gutter-md lg:border-t-0">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="badge-stitch-success">
                  <BadgeCheck className="h-4 w-4" />
                  Trusted Local Vendors
                </span>
                <span className="font-label text-label-sm text-light-secondary tabular-nums">
                  Ready in 10 mins
                </span>
              </div>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Fresh sprouts, protein bowls &amp; fruit cups around the corner.
              </p>
            </div>
          </section>

          {/* Right Form Panel (same card — unified Sign In | Create Account switch) */}
          <section className="flex flex-col justify-center gap-gutter-md p-gutter-md sm:p-gutter-lg md:p-gutter-xl lg:col-span-7">
            <div className="grid grid-cols-2 rounded-full border border-light-outline-variant/60 bg-light-surface-container-low p-1">
              <Link
                to="/login"
                className="rounded-full bg-light-surface-container-lowest py-2 text-center font-label text-label-md text-light-primary shadow-sm"
              >
                Sign In
              </Link>
              <Link
                to="/register"
                className="rounded-full py-2 text-center font-label text-label-md text-light-on-surface-variant hover:text-light-on-surface"
              >
                Create Account
              </Link>
            </div>
            {recoveryMode ? (
              <div className="space-y-gutter-md">
                <div className="flex items-start gap-3">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-fresh-tint text-light-primary">
                    <KeyRound className="h-5 w-5" />
                  </span>
                  <div>
                    <h1 className="font-headline text-headline-md text-light-on-surface">
                      Set a new password
                    </h1>
                    <p className="mt-1 font-body text-body-sm text-light-on-surface-variant">
                      {recoverySessionReady
                        ? `Choose a ${
                            recoveryMeta.role === 'BUYER' ? '8+ character' : 'strong 12+ character'
                          } password for ${recoveryMeta.email || 'your account'}.`
                        : 'Open the recovery link sent to your email to verify this session, or request a new link below.'}
                    </p>
                  </div>
                </div>

                <form onSubmit={handleSetNewPassword} className="space-y-gutter-md" noValidate>
                  <div>
                    <label
                      htmlFor="reset-new-password"
                      className="mb-1.5 block font-label text-label-md text-light-on-surface"
                    >
                      New password
                    </label>
                    <div className="relative">
                      <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-light-outline" />
                      <input
                        id="reset-new-password"
                        type={showNewPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        required
                        disabled={!recoverySessionReady}
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder={
                          recoveryMeta.role === 'BUYER'
                            ? 'Minimum 8 characters'
                            : 'Min 12 chars (A-Z, a-z, 0-9, !@#)'
                        }
                        className="input-stitch pl-10 pr-11 disabled:opacity-60"
                      />
                      <button
                        type="button"
                        onClick={() => setShowNewPassword((prev) => !prev)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-light-outline hover:bg-light-surface-container-low hover:text-light-on-surface"
                        aria-label={showNewPassword ? 'Hide password' : 'Show password'}
                      >
                        {showNewPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                    {newPassword && (() => {
                      const s = evaluatePasswordStrength(
                        newPassword,
                        recoveryMeta.role,
                        recoveryMeta.email
                      );
                      return (
                        <p className={`mt-1 font-body text-body-sm ${s.valid ? 'text-light-primary' : 'text-light-secondary'}`}>
                          Strength: <strong>{s.label}</strong>
                          {!s.valid && s.errors[0] ? ` · ${s.errors[0]}` : ' · Ready'}
                        </p>
                      );
                    })()}
                  </div>

                  <div>
                    <label
                      htmlFor="reset-confirm-password"
                      className="mb-1.5 block font-label text-label-md text-light-on-surface"
                    >
                      Confirm new password
                    </label>
                    <input
                      id="reset-confirm-password"
                      type={showNewPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      required
                      disabled={!recoverySessionReady}
                      value={confirmNewPassword}
                      onChange={(e) => setConfirmNewPassword(e.target.value)}
                      placeholder="Re-enter new password"
                      className="input-stitch disabled:opacity-60"
                    />
                  </div>

                  {errorMsg && (
                    <div className="rounded-md border border-light-error/30 bg-light-error-container px-3.5 py-2.5 font-body text-body-sm text-light-on-error-container">
                      {errorMsg}
                    </div>
                  )}

                  {infoMsg && (
                    <div className="rounded-md border border-light-primary/30 bg-fresh-tint px-3.5 py-2.5 font-body text-body-sm text-light-primary">
                      {infoMsg}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={loading || !recoverySessionReady}
                    className="btn-stitch-primary w-full py-3.5 text-label-lg disabled:opacity-50"
                  >
                    <span>{loading ? 'Updating password...' : 'Save New Password'}</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </form>

                <button
                  type="button"
                  onClick={() => {
                    setRecoveryMode(false);
                    setErrorMsg('');
                    navigate('/login', { replace: true });
                  }}
                  className="btn-stitch-tertiary w-full"
                >
                  Back to Sign In
                </button>
              </div>
            ) : partnerGate ? (
            <div className="space-y-4 py-6 text-center">
              <span
                className={`mx-auto flex h-14 w-14 items-center justify-center rounded-full ${
                  partnerGate === 'PENDING'
                    ? 'bg-warm-tint text-light-secondary'
                    : 'bg-light-error-container text-light-on-error-container'
                }`}
              >
                {partnerGate === 'PENDING' ? <Clock className="h-7 w-7" /> : <Ban className="h-7 w-7" />}
              </span>
              <h1 className="font-headline text-headline-md text-light-on-surface">
                {partnerGate === 'PENDING'
                  ? 'Application Pending Approval'
                  : partnerGate === 'SUSPENDED'
                  ? 'Partner Account Suspended'
                  : 'Application Not Approved'}
              </h1>
              <p className="mx-auto max-w-sm font-body text-body-md text-light-on-surface-variant">
                {partnerGate === 'PENDING'
                  ? 'Your Food Partner application is still under review by the ProtiDesk Admin team. You will be redirected to Partner Hub once approved.'
                  : partnerGate === 'SUSPENDED'
                  ? 'Your partner account has been temporarily suspended. Please contact ProtiDesk support.'
                  : 'Your partner application could not be approved at this time.'}
              </p>
              <div className="flex justify-center">
                <SupportContact subject="ProtiDesk Partner Account Support" />
              </div>
              <button
                type="button"
                onClick={handleResetGate}
                className="btn-stitch-tertiary mx-auto"
              >
                Sign in with a different account
              </button>
            </div>
          ) : (
            <>
          <div>
            <h1 className="font-headline text-headline-lg-mobile text-light-on-surface md:text-headline-lg">
              Welcome back
            </h1>
            <p className="mt-1.5 font-body text-body-md text-light-on-surface-variant">
              Sign in with your ProtiDesk account — Buyers, Food Partners, and Admins.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-gutter-md" noValidate>
            {/* Mobile number or email */}
            <div>
              <label
                htmlFor="login-identifier"
                className="mb-1.5 block font-label text-label-md text-light-on-surface"
              >
                Mobile number or email
              </label>
              <div className="relative">
                <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-light-outline" />
                <input
                  id="login-identifier"
                  type="text"
                  autoComplete="username"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="+91 98765 43210 or you@example.com"
                  className="input-stitch pl-10 tabular-nums"
                />
              </div>
            </div>

            {/* Password */}
            <div>
              <label
                htmlFor="login-password"
                className="mb-1.5 block font-label text-label-md text-light-on-surface"
              >
                Password
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-light-outline" />
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="input-stitch pl-10 pr-11"
                />
                <button
                  id="toggle-login-password"
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-light-outline hover:bg-light-surface-container-low hover:text-light-on-surface"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            {/* Remember me & Forgot password */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex cursor-pointer items-center gap-2 font-body text-body-md text-light-on-surface-variant">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="h-4 w-4 rounded border-light-outline-variant text-light-primary accent-light-primary focus:ring-light-primary/30"
                />
                Remember me
              </label>
              <button
                type="button"
                onClick={handleForgotPassword}
                className="font-label text-label-md text-light-primary hover:underline"
              >
                Forgot password?
              </button>
            </div>

            {errorMsg && (
              <div className="rounded-md border border-light-error/30 bg-light-error-container px-3.5 py-2.5 font-body text-body-sm text-light-on-error-container">
                {errorMsg}
              </div>
            )}

            {infoMsg && (
              <div className="rounded-md border border-light-primary/30 bg-fresh-tint px-3.5 py-2.5 font-body text-body-sm text-light-primary">
                {infoMsg}
              </div>
            )}

            {/* Submit CTA */}
            <button
              type="submit"
              disabled={loading}
              className="btn-stitch-primary w-full py-3.5 text-label-lg"
            >
              <span>{loading ? 'Logging in...' : 'Log In to ProtiDesk'}</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          {/* Footer link */}
          <div className="space-y-2 border-t border-light-surface-container pt-gutter-md text-center font-body text-body-md text-light-on-surface-variant">
            <p>
              New to ProtiDesk?{' '}
              <Link
                to="/register"
                className="font-label text-label-lg text-light-primary hover:underline"
              >
                Create a new account
              </Link>
            </p>
            <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-body-sm">
              <Link to="/terms" className="hover:text-light-primary hover:underline">
                Terms (Draft)
              </Link>
              <span>·</span>
              <Link to="/privacy" className="hover:text-light-primary hover:underline">
                Privacy (Draft)
              </Link>
            </div>
            <div className="flex justify-center">
              <SupportContact compact subject="ProtiDesk Login Support" />
            </div>
          </div>
            </>
          )}
          </section>
        </div>
      </main>
    </div>
  );
}
