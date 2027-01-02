import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { X, ShieldCheck, MapPin, Navigation, Mail, Sparkles } from 'lucide-react';
import {
  isProductionBuild,
  isSupabaseConfigured,
  supabase,
  upsertAppUserProfile,
} from '../services/supabaseClient';
import { fetchTrustedAccessProfile } from '../services/authService';
import StallMap from './StallMap';

const ROUTINES = [
  { id: 'OFFICE_5DAY', label: '5-Day Office (Mon–Fri)' },
  { id: 'GYM_MORNING_6DAY', label: '6-Day Morning Gym' },
  { id: 'GYM_EVENING_6DAY', label: '6-Day Evening Gym' },
  { id: 'BOTH', label: 'Both Office + Gym' },
];

export default function AuthModal({
  isOpen,
  onClose,
  user,
  onAuthSuccess,
  stalls,
  officePin,
  gymPin,
  onSavePins,
}) {
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [authMode, setAuthMode] = useState('magic'); // magic | password | signup
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [selectedRoutine, setSelectedRoutine] = useState(user?.routineMode || 'OFFICE_5DAY');
  const [pickMode, setPickMode] = useState(null);
  const [draftOffice, setDraftOffice] = useState(officePin);
  const [draftGym, setDraftGym] = useState(gymPin);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setDraftOffice(officePin);
      setDraftGym(gymPin);
      setSelectedRoutine(user?.routineMode || 'OFFICE_5DAY');
      setStatusMsg('');
      setErrorMsg('');
    }
  }, [isOpen, officePin, gymPin, user?.routineMode]);

  if (!isOpen) return null;

  const handleSupabaseLogin = async (e) => {
    e.preventDefault();
    if (!supabase) return;
    setLoading(true);
    setErrorMsg('');
    setStatusMsg('');
    try {
      if (authMode === 'magic') {
        const { error } = await supabase.auth.signInWithOtp({
          email,
          options: { emailRedirectTo: window.location.origin },
        });
        if (error) throw error;
        setStatusMsg('Magic link sent! Check your email inbox to sign in.');
      } else if (authMode === 'signup') {
        const cleanName = fullName.trim() || email.split('@')[0];
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: { data: { full_name: cleanName } },
        });
        if (error) throw error;
        if (data.user && data.session) {
          const profile = await upsertAppUserProfile(data.user, 'BUYER', selectedRoutine).catch(() => null);
          onAuthSuccess({
            id: profile?.id || data.user.id,
            authUid: data.user.id,
            name: profile?.full_name || cleanName,
            email: profile?.email || email,
            role: profile?.role || 'BUYER',
            routineMode: selectedRoutine,
            mode: 'SUPABASE',
          });
          onClose();
        }
        setStatusMsg(
          data.session
            ? 'Account created & signed in!'
            : 'Confirmation email sent! Check your inbox to activate before signing in.'
        );
      } else {
        const { data, error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        const profile = await fetchTrustedAccessProfile(data.user.id).catch(() => null);
        if (!profile) {
          throw new Error('Account profile not ready yet. Please finish signing in via /login.');
        }
        onAuthSuccess({
          id: profile.id,
          authUid: data.user.id,
          name: profile.full_name || data.user.email.split('@')[0],
          email: profile.email || data.user.email,
          phone: profile.phone || '',
          role: profile.role || 'BUYER',
          partnerStatus: profile.partner_status || null,
          isSuspended: Boolean(profile.is_suspended),
          routineMode: selectedRoutine,
          mode: 'SUPABASE',
        });
        onClose();
      }
    } catch (err) {
      setErrorMsg(err.message || 'Sign-in failed. Try 1-Tap Demo Mode instead.');
    } finally {
      setLoading(false);
    }
  };

  const handleDemoLogin = () => {
    if (isProductionBuild || isSupabaseConfigured) return;
    onSavePins(draftOffice, draftGym);
    onAuthSuccess({
      id: 'demo-buyer',
      name: 'Commuter Guest',
      role: 'BUYER',
      routineMode: selectedRoutine,
      mode: 'LOCAL_DEMO',
    });
    onClose();
  };

  const handleUseMyLocation = (target) => {
    if (!navigator.geolocation) {
      setErrorMsg('Geolocation is not supported in this browser.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const pin = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        if (target === 'office') setDraftOffice(pin);
        else setDraftGym(pin);
        setStatusMsg(`${target === 'office' ? 'Office Gate' : 'Gym Location'} pinned via GPS!`);
      },
      () => setErrorMsg('Location permission denied — tap directly on the map instead.')
    );
  };

  const handleMapClick = (coords) => {
    if (!pickMode) return;
    if (pickMode === 'office') setDraftOffice(coords);
    if (pickMode === 'gym') setDraftGym(coords);
    setStatusMsg(`${pickMode === 'office' ? 'Office Gate' : 'Gym Location'} updated on map!`);
    setPickMode(null);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-pd-ink/50 p-2 sm:items-center sm:p-4">
      <div className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-3xl border border-pd-outline-variant bg-pd-surface-lowest p-5 shadow-2xl">
        <div className="flex items-start justify-between">
          <div>
            <h2 className="font-headline text-lg font-bold text-pd-ink">
              Sign In &amp; Routine Setup
            </h2>
            <p className="text-xs text-pd-ink-muted">
              {isSupabaseConfigured
                ? 'Sign in securely with Supabase Auth.'
                : isProductionBuild
                ? 'Supabase configuration is required in production.'
                : 'Local dev demo mode active (no API fees required).'}
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded-full p-1.5 text-pd-ink-muted hover:bg-pd-surface-low"
            aria-label="Close modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Quick Access (local demo button disabled in production / live Supabase) */}
        <div className="mt-4 rounded-2xl border border-pd-outline-variant bg-pd-surface-low p-3.5">
          <p className="flex items-center gap-1.5 text-xs font-bold text-pd-primary">
            <Sparkles className="h-3.5 w-3.5" /> Quick Access
          </p>
          <div className={`mt-2 grid gap-2 ${!isProductionBuild && !isSupabaseConfigured ? 'grid-cols-2' : 'grid-cols-1'}`}>
            {!isProductionBuild && !isSupabaseConfigured && (
              <button
                onClick={handleDemoLogin}
                className="rounded-full bg-pd-primary px-2 py-2 text-xs font-semibold text-pd-on-primary hover:bg-pd-primary-container"
              >
                Buyer Guest
              </button>
            )}
            <Link
              to="/login"
              onClick={onClose}
              className="rounded-full bg-pd-secondary px-2 py-2 text-center text-xs font-semibold text-pd-on-secondary hover:opacity-90"
            >
              Account Login
            </Link>
          </div>
          <p className="mt-2 text-[11px] text-pd-ink-muted">
            Partner, Admin, and live Buyer accounts use verified Supabase credentials.
          </p>
        </div>

        {/* Routine & Pin Onboarding */}
        <div className="mt-4 space-y-3 border-t border-pd-outline-variant/60 pt-4">
          <p className="text-[11px] font-bold uppercase tracking-wide text-pd-ink-muted">
            Buyer Default Routine
          </p>
          <div className="grid grid-cols-2 gap-2">
            {ROUTINES.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => setSelectedRoutine(r.id)}
                className={`rounded-full px-3 py-2 text-center text-xs font-semibold transition ${
                  selectedRoutine === r.id
                    ? 'bg-pd-primary text-pd-on-primary'
                    : 'border border-pd-outline-variant bg-pd-surface-low text-pd-ink hover:bg-pd-surface-container'
                }`}
              >
                {r.label}
              </button>
            ))}
          </div>

          <div className="space-y-2 pt-1">
            <p className="text-[11px] font-bold uppercase tracking-wide text-pd-ink-muted">
              Pin Office Gate &amp; Gym Location
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setPickMode(pickMode === 'office' ? null : 'office')}
                className={`flex items-center justify-center gap-1 rounded-full border px-2 py-2 text-xs font-semibold ${
                  pickMode === 'office'
                    ? 'border-pd-tertiary bg-pd-tertiary/10 text-pd-tertiary'
                    : 'border-pd-outline-variant text-pd-ink hover:bg-pd-surface-low'
                }`}
              >
                <MapPin className="h-3.5 w-3.5 text-pd-tertiary" />
                {draftOffice ? 'Office Pinned' : 'Pin Office'}
              </button>
              <button
                type="button"
                onClick={() => setPickMode(pickMode === 'gym' ? null : 'gym')}
                className={`flex items-center justify-center gap-1 rounded-full border px-2 py-2 text-xs font-semibold ${
                  pickMode === 'gym'
                    ? 'border-pd-primary bg-pd-surface-container text-pd-primary'
                    : 'border-pd-outline-variant text-pd-ink hover:bg-pd-surface-low'
                }`}
              >
                <MapPin className="h-3.5 w-3.5 text-pd-primary" />
                {draftGym ? 'Gym Pinned' : 'Pin Gym'}
              </button>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => handleUseMyLocation('office')}
                className="flex flex-1 items-center justify-center gap-1 rounded-full bg-pd-surface-container px-2 py-1.5 text-[11px] font-semibold text-pd-ink hover:bg-pd-surface-high"
              >
                <Navigation className="h-3 w-3 text-pd-tertiary" /> GPS for Office
              </button>
              <button
                type="button"
                onClick={() => handleUseMyLocation('gym')}
                className="flex flex-1 items-center justify-center gap-1 rounded-full bg-pd-surface-container px-2 py-1.5 text-[11px] font-semibold text-pd-ink hover:bg-pd-surface-high"
              >
                <Navigation className="h-3 w-3 text-pd-primary" /> GPS for Gym
              </button>
            </div>

            <StallMap
              stalls={stalls}
              officePin={draftOffice}
              gymPin={draftGym}
              pickMode={pickMode}
              onMapClick={handleMapClick}
              heightClass="h-[180px]"
            />

            <button
              type="button"
              onClick={() => {
                onSavePins(draftOffice, draftGym);
                setStatusMsg('Office & Gym pins saved!');
              }}
              className="w-full rounded-full bg-pd-primary py-2.5 text-xs font-semibold text-pd-on-primary hover:bg-pd-primary-container"
            >
              Save Locations &amp; Preferences
            </button>
          </div>
        </div>

        {/* Supabase Email Auth */}
        {isSupabaseConfigured && (
          <form
            onSubmit={handleSupabaseLogin}
            className="mt-4 space-y-2.5 border-t border-pd-outline-variant/60 pt-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="flex items-center gap-1 text-xs font-bold text-pd-ink">
                <Mail className="h-3.5 w-3.5 text-pd-primary" /> Supabase Email Auth
              </p>
              <div className="flex gap-1.5 text-[11px] font-semibold">
                {['magic', 'password', 'signup'].map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setAuthMode(m)}
                    className={`rounded-full px-2 py-0.5 ${
                      authMode === m
                        ? 'bg-pd-primary text-white'
                        : 'text-pd-primary hover:underline'
                    }`}
                  >
                    {m === 'magic' ? 'Magic Link' : m === 'password' ? 'Sign In' : 'Sign Up'}
                  </button>
                ))}
              </div>
            </div>
            {/* Partner and Admin roles are verified strictly on /login */}
            {authMode === 'signup' && (
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Full name"
                className="w-full rounded-full border border-pd-outline-variant bg-pd-surface-low px-4 py-2 text-sm text-pd-ink focus:border-pd-primary focus:outline-none"
              />
            )}
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="w-full rounded-full border border-pd-outline-variant bg-pd-surface-low px-4 py-2 text-sm text-pd-ink focus:border-pd-primary focus:outline-none"
            />
            {(authMode === 'password' || authMode === 'signup') && (
              <input
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Password (min 8 chars)"
                className="w-full rounded-full border border-pd-outline-variant bg-pd-surface-low px-4 py-2 text-sm text-pd-ink focus:border-pd-primary focus:outline-none"
              />
            )}
            <button
              type="submit"
              disabled={loading}
              className="flex w-full items-center justify-center gap-1.5 rounded-full bg-pd-ink py-2.5 text-xs font-semibold text-pd-surface hover:opacity-90 disabled:opacity-40"
            >
              <ShieldCheck className="h-4 w-4" />
              {loading
                ? 'Please wait...'
                : authMode === 'magic'
                ? 'Send Free Magic Link'
                : authMode === 'signup'
                ? 'Create Supabase Account'
                : 'Sign In'}
            </button>
          </form>
        )}

        {statusMsg && (
          <p className="mt-3 rounded-xl bg-pd-secondary-container/40 px-3 py-2 text-xs font-semibold text-pd-on-secondary-container">
            {statusMsg}
          </p>
        )}
        {errorMsg && (
          <p className="mt-3 rounded-xl bg-pd-error-container px-3 py-2 text-xs font-semibold text-pd-on-error-container">
            {errorMsg}
          </p>
        )}
      </div>
    </div>
  );
}
