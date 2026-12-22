import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  BadgeCheck,
  Eye,
  EyeOff,
  Mail,
  MapPin,
  Phone,
  ShoppingBag,
  Store,
} from 'lucide-react';
import StitchBrandMark from '../../components/StitchBrandMark';
import { registerBuyerAccount } from '../../services/authService';
import { isSupabaseConfigured } from '../../services/supabaseClient';

export default function RegisterPage({ onAuthSuccess, onSaveArea }) {
  const navigate = useNavigate();
  const [accountType, setAccountType] = useState('BUYER');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [area, setArea] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');
  const [partnerNotice, setPartnerNotice] = useState(false);

  const handleSelectPartner = () => {
    setPartnerNotice(true);
    setAccountType('BUYER');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');

    if (!fullName.trim()) {
      setErrorMsg('Please enter your full name.');
      return;
    }
    const digitsOnly = phone.replace(/\D/g, '');
    if (digitsOnly.length < 10) {
      setErrorMsg('Please enter a valid 10-digit mobile number.');
      return;
    }
    if (password.length < 8) {
      setErrorMsg('Password must be at least 8 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg('Passwords do not match. Please re-enter.');
      return;
    }
    if (!area.trim()) {
      setErrorMsg('Please enter your location or neighbourhood area.');
      return;
    }

    setLoading(true);
    try {
      const { user, needsEmailConfirm } = await registerBuyerAccount({
        fullName,
        phone,
        email,
        password,
        area,
      });

      if (onSaveArea) {
        onSaveArea(area.trim());
      }

      if (needsEmailConfirm) {
        setInfoMsg(
          'Account created! Please check your email inbox to confirm your address, then log in.'
        );
        return;
      }

      onAuthSuccess?.(user);
      navigate('/marketplace');
    } catch (err) {
      setErrorMsg(err.message || 'Could not create your account. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-light-surface text-light-on-surface">
      {/* Top Header */}
      <header className="border-b border-light-outline-variant/50 bg-light-surface-container-lowest">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-page-margin py-gutter-md md:px-gutter-lg">
          <StitchBrandMark to="/" subtitle="Fresh local street food" />
          <div className="flex items-center gap-3">
            <span className="hidden font-body text-body-md text-light-on-surface-variant sm:inline">
              Already have an account?
            </span>
            <Link to="/login" className="btn-stitch-tertiary shrink-0 whitespace-nowrap px-3.5 py-2 text-label-md sm:px-gutter-md sm:text-label-lg">
              Log In
            </Link>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto grid w-full max-w-6xl flex-1 grid-cols-1 items-start gap-gutter-xl px-page-margin py-gutter-lg md:px-gutter-lg md:py-gutter-xl lg:grid-cols-12">
        {/* Left Brand & Photo Column */}
        <section className="space-y-gutter-lg lg:col-span-5 lg:sticky lg:top-8">
          <div className="space-y-3">
            <h1 className="font-headline text-headline-lg-mobile text-light-on-surface md:text-headline-lg">
              Join your neighbourhood healthy food network.
            </h1>
            <p className="font-body text-body-lg text-light-on-surface-variant">
              Fresh sprouts, protein bowls, and wholesome breakfast from trusted
              local vendors — priced for every day.
            </p>
          </div>

          <div className="hidden overflow-hidden rounded-xl border border-light-outline-variant/60 bg-light-surface-container-lowest shadow-sm lg:block">
            <div className="h-64 w-full overflow-hidden bg-fresh-tint">
              <img
                src="/images/hero_healthy_bowls.jpg"
                alt="Fresh sprouts chaat, grilled paneer salad, and seasonal fruit bowls"
                className="h-full w-full object-cover"
              />
            </div>
            <div className="flex items-center justify-between gap-3 p-gutter-md">
              <span className="inline-flex items-center gap-1.5 font-label text-label-md text-light-on-surface">
                <BadgeCheck className="h-4 w-4 text-light-primary" />
                Hygiene-checked local stalls
              </span>
              <span className="font-label text-label-md text-light-secondary tabular-nums">
                Starting ₹45
              </span>
            </div>
          </div>
        </section>

        {/* Right Registration Card */}
        <section className="rounded-xl border border-light-outline-variant/60 bg-light-surface-container-lowest p-gutter-md shadow-sm sm:p-gutter-lg md:p-gutter-xl lg:col-span-7">
          <div>
            <h2 className="font-headline text-headline-md text-light-on-surface">
              Create your account
            </h2>
            <p className="mt-1 font-body text-body-md text-light-on-surface-variant">
              Choose how you want to use ProtiDesk.
            </p>
          </div>

          {/* Account Type Selector */}
          <div
            role="radiogroup"
            aria-label="Account type"
            className="mt-gutter-lg grid grid-cols-1 gap-gutter-md sm:grid-cols-2"
          >
            <button
              type="button"
              id="btn-select-buyer"
              role="radio"
              aria-checked={accountType === 'BUYER'}
              onClick={() => {
                setAccountType('BUYER');
                setPartnerNotice(false);
              }}
              className="flex flex-col items-start rounded-lg border-2 border-light-primary bg-fresh-tint/40 p-gutter-md text-left transition-colors duration-state-change"
            >
              <div className="flex w-full items-center justify-between gap-2">
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-light-primary text-light-on-primary">
                  <ShoppingBag className="h-5 w-5" />
                </span>
                <span className="rounded-full bg-light-primary px-2.5 py-0.5 font-label text-label-sm text-light-on-primary">
                  Active
                </span>
              </div>
              <span className="mt-3 font-headline text-title-lg text-light-on-surface">
                Buyer
              </span>
              <span className="mt-0.5 font-body text-body-sm text-light-on-surface-variant">
                Order fresh, affordable meals from nearby stalls.
              </span>
            </button>

            <button
              type="button"
              id="btn-select-partner"
              role="radio"
              aria-checked={false}
              onClick={handleSelectPartner}
              className="flex flex-col items-start rounded-lg border border-light-outline-variant bg-light-surface-container-lowest p-gutter-md text-left transition-colors duration-state-change hover:border-light-secondary"
            >
              <div className="flex w-full items-center justify-between gap-2">
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-warm-tint text-light-secondary">
                  <Store className="h-5 w-5" />
                </span>
                <span className="badge-stitch-warning">Next Phase</span>
              </div>
              <span className="mt-3 font-headline text-title-lg text-light-on-surface">
                Food Partner
              </span>
              <span className="mt-0.5 font-body text-body-sm text-light-on-surface-variant">
                List your healthy street-food stall on ProtiDesk.
              </span>
            </button>
          </div>

          {partnerNotice && (
            <div className="mt-gutter-md rounded-md border border-light-secondary/30 bg-warm-tint px-3.5 py-2.5 font-body text-body-sm text-light-secondary">
              Food Partner onboarding is scheduled for the next phase. You can register as a Buyer right now to explore and order from local stalls.
            </div>
          )}

          {/* Buyer Registration Form */}
          <form
            id="buyer-register-form"
            onSubmit={handleSubmit}
            className="mt-gutter-lg grid grid-cols-1 gap-gutter-md sm:grid-cols-2"
            noValidate
          >
            {/* Full name */}
            <div className="sm:col-span-2">
              <label
                htmlFor="reg-fullname"
                className="mb-1.5 block font-label text-label-md text-light-on-surface"
              >
                Full name
              </label>
              <input
                id="reg-fullname"
                type="text"
                autoComplete="name"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="e.g., Aarav Sharma"
                className="input-stitch"
              />
            </div>

            {/* Mobile number */}
            <div>
              <label
                htmlFor="reg-phone"
                className="mb-1.5 block font-label text-label-md text-light-on-surface"
              >
                Mobile number
              </label>
              <div className="relative">
                <Phone className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-light-outline" />
                <input
                  id="reg-phone"
                  type="tel"
                  autoComplete="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91 98765 43210"
                  className="input-stitch pl-10 tabular-nums"
                />
              </div>
            </div>

            {/* Email address (optional) */}
            <div>
              <label
                htmlFor="reg-email"
                className="mb-1.5 block font-label text-label-md text-light-on-surface"
              >
                Email address{' '}
                <span className="font-normal text-light-on-surface-variant">
                  (optional)
                </span>
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-light-outline" />
                <input
                  id="reg-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="aarav@example.com"
                  className="input-stitch pl-10"
                />
              </div>
            </div>

            {/* Password */}
            <div>
              <label
                htmlFor="reg-password"
                className="mb-1.5 block font-label text-label-md text-light-on-surface"
              >
                Password
              </label>
              <div className="relative">
                <input
                  id="reg-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 8 characters"
                  className="input-stitch pr-11"
                />
                <button
                  id="toggle-reg-password"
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

            {/* Confirm password */}
            <div>
              <label
                htmlFor="reg-confirm-password"
                className="mb-1.5 block font-label text-label-md text-light-on-surface"
              >
                Confirm password
              </label>
              <div className="relative">
                <input
                  id="reg-confirm-password"
                  type={showConfirmPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter password"
                  className="input-stitch pr-11"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword((prev) => !prev)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-light-outline hover:bg-light-surface-container-low hover:text-light-on-surface"
                  aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                >
                  {showConfirmPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            {/* Location / area */}
            <div className="sm:col-span-2">
              <label
                htmlFor="reg-area"
                className="mb-1.5 block font-label text-label-md text-light-on-surface"
              >
                Location / area
              </label>
              <div className="relative">
                <MapPin className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-light-primary" />
                <input
                  id="reg-area"
                  type="text"
                  required
                  value={area}
                  onChange={(e) => setArea(e.target.value)}
                  placeholder="e.g., Indiranagar 100ft Road, Bengaluru"
                  className="input-stitch pl-10"
                />
              </div>
              <p className="mt-1.5 font-body text-body-sm text-light-on-surface-variant">
                Used to show healthy food stalls within walking distance
              </p>
            </div>

            {errorMsg && (
              <div className="rounded-md border border-light-error/30 bg-light-error-container px-3.5 py-2.5 font-body text-body-sm text-light-on-error-container sm:col-span-2">
                {errorMsg}
              </div>
            )}

            {infoMsg && (
              <div className="rounded-md border border-light-primary/30 bg-fresh-tint px-3.5 py-2.5 font-body text-body-sm text-light-primary sm:col-span-2">
                {infoMsg}
              </div>
            )}

            {/* Legal copy */}
            <p className="font-body text-body-sm text-light-on-surface-variant sm:col-span-2">
              By registering, you agree to ProtiDesk&apos;s{' '}
              <a
                href="#terms"
                onClick={(e) => e.preventDefault()}
                className="font-medium text-light-primary underline underline-offset-2 hover:text-light-primary-container"
              >
                Terms of Service
              </a>{' '}
              and{' '}
              <a
                href="#privacy"
                onClick={(e) => e.preventDefault()}
                className="font-medium text-light-primary underline underline-offset-2 hover:text-light-primary-container"
              >
                Privacy Policy
              </a>
              .
            </p>

            {/* Submit CTA */}
            <div className="sm:col-span-2">
              <button
                type="submit"
                disabled={loading}
                className="btn-stitch-primary w-full py-3.5 text-label-lg"
              >
                <span>{loading ? 'Creating account...' : 'Register as Buyer'}</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>

            {!isSupabaseConfigured && (
              <p className="text-center font-body text-body-sm text-light-outline sm:col-span-2">
                Running in local mode — your account is saved securely in this browser.
              </p>
            )}

            {/* Bottom login link */}
            <div className="border-t border-light-surface-container pt-gutter-md text-center font-body text-body-md text-light-on-surface-variant sm:col-span-2">
              Already registered on ProtiDesk?{' '}
              <Link
                to="/login"
                className="font-label text-label-lg text-light-primary hover:underline"
              >
                Log in to your account
              </Link>
            </div>
          </form>
        </section>
      </main>
    </div>
  );
}
