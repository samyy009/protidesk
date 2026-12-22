import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  BadgeCheck,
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
} from '../../services/authService';
import { isSupabaseConfigured } from '../../services/supabaseClient';

export default function LoginPage({ onAuthSuccess }) {
  const navigate = useNavigate();
  const [identifier, setIdentifier] = useState(() => getRememberedIdentifier());
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');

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
      onAuthSuccess?.(user);
      navigate('/marketplace');
    } catch (err) {
      setErrorMsg(err.message || 'Sign in failed. Please check your credentials.');
    } finally {
      setLoading(false);
    }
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
          <Link to="/register" className="btn-stitch-tertiary shrink-0 whitespace-nowrap px-3.5 py-2 text-label-md sm:px-gutter-md sm:text-label-lg">
            Create Account
          </Link>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto grid w-full max-w-6xl flex-1 grid-cols-1 items-stretch gap-gutter-xl px-page-margin py-gutter-lg md:px-gutter-lg md:py-gutter-xl lg:grid-cols-12">
        {/* Left Login Card */}
        <section className="flex flex-col justify-center gap-gutter-lg rounded-xl border border-light-outline-variant/60 bg-light-surface-container-lowest p-gutter-md shadow-sm sm:p-gutter-lg md:p-gutter-xl lg:col-span-6">
          <div>
            <h1 className="font-headline text-headline-lg-mobile text-light-on-surface md:text-headline-lg">
              Welcome back
            </h1>
            <p className="mt-1.5 font-body text-body-md text-light-on-surface-variant">
              Log in to reorder your daily healthy meals and explore nearby stalls.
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

            {!isSupabaseConfigured && (
              <p className="text-center font-body text-body-sm text-light-outline">
                Local mode active — or{' '}
                <Link to="/marketplace" className="font-medium text-light-primary hover:underline">
                  continue browsing as guest
                </Link>
                .
              </p>
            )}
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
        </section>

        {/* Right Visual Card */}
        <section className="flex flex-col overflow-hidden rounded-xl border border-light-outline-variant/60 bg-light-surface-container-lowest shadow-sm lg:col-span-6">
          <div className="min-h-[220px] flex-1 overflow-hidden bg-fresh-tint lg:min-h-[380px]">
            <img
              src="/images/hero_healthy_bowls.jpg"
              alt="Overhead view of fresh Indian sprouts chaat, fruit bowl, paneer salad, and green smoothie"
              className="h-full w-full object-cover"
            />
          </div>
          <div className="space-y-2.5 p-gutter-md sm:p-gutter-lg">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="badge-stitch-success">
                <BadgeCheck className="h-4 w-4" />
                Trusted Local Vendors
              </span>
              <span className="font-label text-label-md text-light-secondary tabular-nums">
                Ready in 10 mins
              </span>
            </div>
            <h2 className="font-headline text-title-lg text-light-on-surface">
              Fresh sprouts, protein bowls &amp; fruit cups around the corner.
            </h2>
            <p className="font-body text-body-md text-light-on-surface-variant">
              Pick up on your morning walk or get quick neighbourhood delivery.
            </p>
          </div>
        </section>
      </main>
    </div>
  );
}
