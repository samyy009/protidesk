import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  BadgeCheck,
  Ban,
  Clock,
  Eye,
  EyeOff,
  Lock,
  User,
} from 'lucide-react';
import StitchBrandMark from '../../components/StitchBrandMark';
import {
  getRememberedIdentifier,
  loginAccount,
  requestPasswordReset,
  signOutAccount,
} from '../../services/authService';

export default function LoginPage({ onAuthSuccess }) {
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
  const [infoMsg, setInfoMsg] = useState('');
  const [partnerGate, setPartnerGate] = useState(null);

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
            <Link to="/register" className="btn-stitch-tertiary shrink-0 whitespace-nowrap px-3.5 py-2 text-label-md sm:px-gutter-md sm:text-label-lg">
              Create Account
            </Link>
          </div>
        </div>
      </header>

      {/* Unified Single Card (Image + Form inside one container with tab switch) */}
      <main className="mx-auto flex w-full max-w-5xl flex-1 items-center px-page-margin py-gutter-lg md:px-gutter-lg md:py-gutter-xl">
        <div className="grid w-full grid-cols-1 overflow-hidden rounded-2xl border border-light-outline-variant/70 bg-light-surface-container-lowest shadow-md lg:grid-cols-12">
          {/* Left Visual Panel (flush inside the single card) */}
          <section className="relative flex flex-col justify-between bg-fresh-tint/40 lg:col-span-5 lg:border-r lg:border-light-outline-variant/50">
            <div className="h-44 w-full overflow-hidden sm:h-52 lg:h-full lg:min-h-[420px]">
              <img
                src="/images/hero_healthy_bowls.jpg"
                alt="Fresh Indian sprouts chaat, fruit bowl, paneer salad, and green smoothie"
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
            {partnerGate ? (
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
          <div className="border-t border-light-surface-container pt-gutter-md text-center font-body text-body-md text-light-on-surface-variant">
            New to ProtiDesk?{' '}
            <Link
              to="/register"
              className="font-label text-label-lg text-light-primary hover:underline"
            >
              Create a new account
            </Link>
          </div>
            </>
          )}
          </section>
        </div>
      </main>
    </div>
  );
}
