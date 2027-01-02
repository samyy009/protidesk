import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  BadgeCheck,
  CheckCircle2,
  Eye,
  EyeOff,
  Mail,
  MapPin,
  Phone,
  ShoppingBag,
  Store,
  X,
} from 'lucide-react';
import StitchBrandMark from '../../components/StitchBrandMark';
import {
  evaluatePasswordStrength,
  registerBuyerAccount,
  registerPartnerApplication,
} from '../../services/authService';
import { isProductionBuild, isSupabaseConfigured } from '../../services/supabaseClient';

export default function RegisterPage({ onAuthSuccess, onSaveArea }) {
  const navigate = useNavigate();
  const [accountType, setAccountType] = useState('BUYER');
  const [fullName, setFullName] = useState('');
  const [businessName, setBusinessName] = useState('');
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
  const [submittedPartner, setSubmittedPartner] = useState(null);
  const [legalModal, setLegalModal] = useState(null); // 'terms' | 'privacy' | null

  const isPartner = accountType === 'PARTNER';
  const emailRequired = isPartner || isSupabaseConfigured || isProductionBuild;

  const handleSelectPartner = () => {
    setErrorMsg('');
    setInfoMsg('');
    setAccountType('PARTNER');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');

    if (!fullName.trim()) {
      setErrorMsg('Please enter your full name.');
      return;
    }
    if (isPartner && !businessName.trim()) {
      setErrorMsg('Please enter your stall or business name.');
      return;
    }
    const digitsOnly = phone.replace(/\D/g, '');
    if (digitsOnly.length < 10) {
      setErrorMsg('Please enter a valid 10-digit mobile number.');
      return;
    }
    if (emailRequired && (!email.trim() || !email.includes('@'))) {
      setErrorMsg(
        isPartner
          ? 'Please enter a valid email address for Partner Hub login.'
          : 'Please enter a valid email address to create your ProtiDesk account.'
      );
      return;
    }
    if (isPartner) {
      const strength = evaluatePasswordStrength(password, 'VENDOR', email);
      if (!strength.valid) {
        setErrorMsg(`Strong Food Partner password required: ${strength.errors.join(' ')}`);
        return;
      }
    } else if (password.length < 8) {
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
      if (isPartner) {
        const result = await registerPartnerApplication({
          fullName,
          businessName,
          phone,
          email,
          password,
          area,
        });
        setSubmittedPartner(result);
        return;
      }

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
        </div>
      </header>

      {/* Unified Single Card (Image + Form inside one container with tab switch) */}
      <main className="mx-auto flex w-full max-w-5xl flex-1 items-center px-page-margin py-gutter-lg md:px-gutter-lg md:py-gutter-xl">
        <div className="grid w-full grid-cols-1 overflow-hidden rounded-2xl border border-light-outline-variant/70 bg-light-surface-container-lowest shadow-md lg:grid-cols-12">
          {/* Left Brand & Photo Panel (flush inside same card) */}
          <section className="hidden flex-col justify-between bg-fresh-tint/40 lg:col-span-4 lg:flex lg:border-r lg:border-light-outline-variant/50">
            <div className="flex-1 overflow-hidden bg-fresh-tint">
              <img
                src="/images/hero_healthy_bowls.jpg"
                alt="Fresh sprouts chaat, grilled paneer salad, and seasonal fruit bowls"
                className="h-full w-full object-cover"
              />
            </div>
            <div className="space-y-2 border-t border-light-outline-variant/40 bg-light-surface-container-lowest p-gutter-md">
              <h1 className="font-headline text-title-lg text-light-on-surface">
                Join your neighbourhood healthy food network.
              </h1>
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-label text-label-sm text-light-primary">
                  <BadgeCheck className="h-4 w-4" />
                  Hygiene-checked stalls
                </span>
                <span className="font-label text-label-sm text-light-secondary tabular-nums">
                  From ₹45
                </span>
              </div>
            </div>
          </section>

          {/* Right Registration Panel (same card — unified Sign In | Create Account switch) */}
          <section className="p-gutter-md sm:p-gutter-lg md:p-gutter-xl lg:col-span-8">
            <div className="mb-gutter-md grid grid-cols-2 rounded-full border border-light-outline-variant/60 bg-light-surface-container-low p-1">
              <Link
                to="/login"
                className="rounded-full py-2 text-center font-label text-label-md text-light-on-surface-variant hover:text-light-on-surface"
              >
                Sign In
              </Link>
              <Link
                to="/register"
                className="rounded-full bg-light-surface-container-lowest py-2 text-center font-label text-label-md text-light-primary shadow-sm"
              >
                Create Account
              </Link>
            </div>
            {submittedPartner ? (
            <div className="flex flex-col items-center justify-center py-8 text-center">
              <span className="flex h-14 w-14 items-center justify-center rounded-full bg-fresh-tint text-light-primary">
                <CheckCircle2 className="h-7 w-7" />
              </span>
              <h2 className="mt-4 font-headline text-headline-md text-light-on-surface">
                Partner Application Submitted
              </h2>
              <p className="mt-2 max-w-md font-body text-body-md text-light-on-surface-variant">
                Thank you for applying with <strong>{submittedPartner.businessName}</strong>.
                {submittedPartner.needsEmailConfirm
                  ? ` Please confirm your email (${submittedPartner.email}) first.`
                  : ' Your application is now pending review by the ProtiDesk Admin team.'}
                {' '}You will be able to access Partner Hub once approved.
              </p>
              <div className="mt-6 flex flex-wrap justify-center gap-3">
                <Link to="/login" className="btn-stitch-primary">
                  Go to Login
                </Link>
                <Link to="/" className="btn-stitch-tertiary">
                  Back to Home
                </Link>
              </div>
            </div>
          ) : (
            <>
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
            className="mt-gutter-md grid grid-cols-1 gap-gutter-sm sm:grid-cols-2"
          >
            <button
              type="button"
              id="btn-select-buyer"
              role="radio"
              aria-checked={!isPartner}
              onClick={() => {
                setErrorMsg('');
                setInfoMsg('');
                setAccountType('BUYER');
              }}
              className={`flex items-center gap-3 rounded-lg p-3 text-left transition-colors duration-state-change ${
                !isPartner
                  ? 'border-2 border-light-primary bg-fresh-tint/40'
                  : 'border border-light-outline-variant bg-light-surface-container-lowest hover:border-light-primary/60'
              }`}
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-light-primary text-light-on-primary">
                <ShoppingBag className="h-4 w-4" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-1.5">
                  <span className="font-headline text-title-md text-light-on-surface">
                    Buyer
                  </span>
                  {!isPartner && (
                    <span className="rounded-full bg-light-primary px-2 py-0.5 font-label text-[11px] leading-none text-light-on-primary">
                      Selected
                    </span>
                  )}
                </div>
                <span className="mt-0.5 block truncate font-body text-body-sm text-light-on-surface-variant">
                  Order from nearby stalls
                </span>
              </div>
            </button>

            <button
              type="button"
              id="btn-select-partner"
              role="radio"
              aria-checked={isPartner}
              onClick={handleSelectPartner}
              className={`flex items-center gap-3 rounded-lg p-3 text-left transition-colors duration-state-change ${
                isPartner
                  ? 'border-2 border-light-secondary bg-warm-tint/50'
                  : 'border border-light-outline-variant bg-light-surface-container-lowest hover:border-light-secondary'
              }`}
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-warm-tint text-light-secondary">
                <Store className="h-4 w-4" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-1.5">
                  <span className="font-headline text-title-md text-light-on-surface">
                    Food Partner
                  </span>
                  {isPartner && (
                    <span className="rounded-full bg-light-secondary px-2 py-0.5 font-label text-[11px] leading-none text-light-on-secondary">
                      Selected
                    </span>
                  )}
                </div>
                <span className="mt-0.5 block truncate font-body text-body-sm text-light-on-surface-variant">
                  List your food stall
                </span>
              </div>
            </button>
          </div>

          {isPartner && (
            <div className="mt-gutter-sm rounded-md border border-light-secondary/30 bg-warm-tint px-3.5 py-2.5 font-body text-body-sm text-light-secondary">
              Your Partner application will be reviewed by ProtiDesk Admin before stall operations are enabled. Already approved?{' '}
              <Link to="/login" className="font-label font-semibold underline hover:opacity-80">
                Log in here
              </Link>
              .
            </div>
          )}

          {/* Registration Form */}
          <form
            id="buyer-register-form"
            onSubmit={handleSubmit}
            className="mt-gutter-lg grid grid-cols-1 gap-gutter-md sm:grid-cols-2"
            noValidate
          >
            {/* Full name */}
            <div className={isPartner ? '' : 'sm:col-span-2'}>
              <label
                htmlFor="reg-fullname"
                className="mb-1.5 block font-label text-label-md text-light-on-surface"
              >
                {isPartner ? 'Owner full name' : 'Full name'}
              </label>
              <input
                id="reg-fullname"
                type="text"
                autoComplete="name"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder={isPartner ? 'e.g., Raju Patel' : 'e.g., Aarav Sharma'}
                className="input-stitch"
              />
            </div>

            {/* Stall / Business name (Partner only) */}
            {isPartner && (
              <div>
                <label
                  htmlFor="reg-business"
                  className="mb-1.5 block font-label text-label-md text-light-on-surface"
                >
                  Stall / business name
                </label>
                <div className="relative">
                  <Store className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-light-outline" />
                  <input
                    id="reg-business"
                    type="text"
                    required
                    value={businessName}
                    onChange={(e) => setBusinessName(e.target.value)}
                    placeholder="e.g., Raju's Fresh Sprouts"
                    className="input-stitch pl-10"
                  />
                </div>
              </div>
            )}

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

            {/* Email address */}
            <div>
              <label
                htmlFor="reg-email"
                className="mb-1.5 block font-label text-label-md text-light-on-surface"
              >
                Email address{' '}
                {!emailRequired && (
                  <span className="font-normal text-light-on-surface-variant">
                    (optional)
                  </span>
                )}
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-light-outline" />
                <input
                  id="reg-email"
                  type="email"
                  autoComplete="email"
                  required={emailRequired}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={isPartner ? 'partner@stall.com' : 'aarav@example.com'}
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
                Password {isPartner ? '(min 12 strong chars)' : ''}
              </label>
              <div className="relative">
                <input
                  id="reg-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  required
                  minLength={isPartner ? 12 : 8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={isPartner ? 'Min 12 chars (A-Z, a-z, 0-9, !@#)' : 'Minimum 8 characters'}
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
              {isPartner && password && (
                (() => {
                  const s = evaluatePasswordStrength(password, 'VENDOR', email);
                  return (
                    <p
                      className={`mt-1 font-body text-body-sm ${
                        s.valid ? 'text-light-primary' : 'text-light-secondary'
                      }`}
                    >
                      Strength: <strong>{s.label}</strong>
                      {!s.valid && s.errors[0] ? ` · ${s.errors[0]}` : ' · Strong partner password ready'}
                    </p>
                  );
                })()
              )}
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
                {isPartner ? 'Stall location / area' : 'Location / area'}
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
              <button
                type="button"
                onClick={() => setLegalModal('terms')}
                className="font-medium text-light-primary underline underline-offset-2 hover:text-light-primary-container"
              >
                Terms of Service
              </button>{' '}
              and{' '}
              <button
                type="button"
                onClick={() => setLegalModal('privacy')}
                className="font-medium text-light-primary underline underline-offset-2 hover:text-light-primary-container"
              >
                Privacy Policy
              </button>
              .
            </p>

            {/* Submit CTA */}
            <div className="sm:col-span-2">
              <button
                type="submit"
                disabled={loading}
                className="btn-stitch-primary w-full py-3.5 text-label-lg"
              >
                <span>
                  {loading
                    ? isPartner
                      ? 'Submitting application...'
                      : 'Creating account...'
                    : isPartner
                    ? 'Submit Partner Application'
                    : 'Register as Buyer'}
                </span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>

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
            </>
          )}
          </section>
        </div>
      </main>

      {legalModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-light-on-surface/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-label={legalModal === 'terms' ? 'Terms of Service' : 'Privacy Policy'}
        >
          <div className="max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-xl border border-light-outline-variant bg-light-surface-container-lowest p-gutter-lg shadow-2xl">
            <div className="flex items-center justify-between gap-2 border-b border-light-surface-container pb-3">
              <h2 className="font-headline text-title-lg text-light-on-surface">
                {legalModal === 'terms' ? 'ProtiDesk Pilot Terms of Service' : 'ProtiDesk Privacy Policy'}
              </h2>
              <button
                type="button"
                onClick={() => setLegalModal(null)}
                className="rounded-full p-1 text-light-outline hover:bg-light-surface-container-low"
                aria-label="Close legal dialog"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {legalModal === 'terms' ? (
              <div className="mt-4 space-y-3 font-body text-body-sm text-light-on-surface-variant">
                <p><strong>Pure Connector Platform:</strong> ProtiDesk connects buyers directly with independent street food vendors for express pickup. ProtiDesk does not own inventory, kitchens, or delivery riders.</p>
                <p><strong>Direct Vendor Payments (₹0 Fee):</strong> All payments are settled directly between buyer and vendor via UPI or cash at pickup. Clicking &ldquo;I&apos;ve Paid&rdquo; notifies the vendor to verify receipt before handover.</p>
                <p><strong>Food Safety &amp; Hygiene:</strong> Hygiene checklists and FSSAI numbers are submitted/reviewed during partner onboarding. Independent vendors remain responsible for food preparation and local compliance.</p>
                <p><strong>Pickup &amp; No-Shows:</strong> Reserve slots you plan to pick up. Orders cancelled or unpicked outside vendor closing hours may be reclaimed by the vendor to reduce perishable food waste.</p>
              </div>
            ) : (
              <div className="mt-4 space-y-3 font-body text-body-sm text-light-on-surface-variant">
                <p><strong>Data Collected:</strong> Your name, email, phone number, area preference, and pickup order history are stored securely in Supabase PostgreSQL with strict Row Level Security (RLS).</p>
                <p><strong>Access Control:</strong> Buyers can only read their own orders and routine passes. Food Partners can only access orders for their approved stall(s). Public anonymous visitors can only browse active approved stalls and menus.</p>
                <p><strong>Location &amp; Weather:</strong> Browser GPS coordinates (when allowed) are used locally to compute walking distances and fetch weather/rain alerts from Open-Meteo without API keys.</p>
                <p><strong>Account Changes:</strong> Contact your ProtiDesk pilot coordinator or platform admin to request data correction or deletion.</p>
              </div>
            )}
            <button
              type="button"
              onClick={() => setLegalModal(null)}
              className="btn-stitch-primary mt-5 w-full"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
