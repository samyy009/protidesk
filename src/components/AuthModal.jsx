import React, { useState } from 'react';
import { X, ShieldCheck, MapPin, Navigation, Mail, Sparkles } from 'lucide-react';
import { isSupabaseConfigured, supabase } from '../services/supabaseClient';
import StallMap from './StallMap';

const ROUTINES = [
  { id: 'OFFICE_5DAY', label: '5-Day Office (Mon-Fri)' },
  { id: 'GYM_MORNING_6DAY', label: '6-Day Morning Gym (Mon-Sat)' },
  { id: 'GYM_EVENING_6DAY', label: '6-Day Evening Gym (Mon-Sat)' },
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
  const [password, setPassword] = useState('');
  const [authMode, setAuthMode] = useState('magic'); // magic | password | demo
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [selectedRoutine, setSelectedRoutine] = useState(user?.routineMode || 'OFFICE_5DAY');
  const [pickMode, setPickMode] = useState(null); // null | 'office' | 'gym'
  const [draftOffice, setDraftOffice] = useState(officePin);
  const [draftGym, setDraftGym] = useState(gymPin);
  const [loading, setLoading] = useState(false);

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
      } else {
        const { data, error } = await supabase.auth.signInWithPassword({
          email,
          password,
        });
        if (error) throw error;
        onAuthSuccess({
          id: data.user.id,
          name: data.user.email.split('@')[0],
          email: data.user.email,
          role: data.user.user_metadata?.role || 'BUYER',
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

  const handleDemoLogin = (role) => {
    onSavePins(draftOffice, draftGym);
    onAuthSuccess({
      id: `demo-${role.toLowerCase()}`,
      name:
        role === 'ADMIN'
          ? 'Zone Admin'
          : role === 'VENDOR'
          ? 'Raju (Vendor)'
          : 'Commuter Guest',
      role,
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
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-2 sm:items-center sm:p-4">
      <div className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl">
        <div className="flex items-start justify-between">
          <div>
            <h2 className="text-lg font-extrabold text-slate-900">Sign In & Onboarding</h2>
            <p className="text-xs text-slate-500">
              {isSupabaseConfigured
                ? 'Supabase Auth connected — or use 1-Tap Demo Mode.'
                : '₹0 Local Demo Mode active (no SMS/API fees required).'}
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
            aria-label="Close modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* 1-Tap Demo Role Buttons */}
        <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3">
          <p className="flex items-center gap-1.5 text-xs font-bold text-emerald-800">
            <Sparkles className="h-3.5 w-3.5" /> 1-Tap Quick Guest / Demo Access
          </p>
          <div className="mt-2 grid grid-cols-3 gap-2">
            <button
              onClick={() => handleDemoLogin('BUYER')}
              className="rounded-lg bg-emerald-600 px-2 py-2 text-xs font-bold text-white hover:bg-emerald-700"
            >
              Buyer
            </button>
            <button
              onClick={() => handleDemoLogin('VENDOR')}
              className="rounded-lg bg-slate-800 px-2 py-2 text-xs font-bold text-white hover:bg-slate-900"
            >
              Partner
            </button>
            <button
              onClick={() => handleDemoLogin('ADMIN')}
              className="rounded-lg bg-indigo-600 px-2 py-2 text-xs font-bold text-white hover:bg-indigo-700"
            >
              Admin
            </button>
          </div>
          <p className="mt-1.5 text-[11px] text-emerald-700">
            Local guard PINs: Partner <strong>1234</strong> • Admin <strong>9999</strong>
          </p>
        </div>

        {/* Routine & Pin Onboarding */}
        <div className="mt-4 space-y-3 border-t border-slate-100 pt-4">
          <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
            Buyer Default Routine
          </p>
          <div className="grid grid-cols-2 gap-2">
            {ROUTINES.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => setSelectedRoutine(r.id)}
                className={`rounded-lg px-2.5 py-2 text-left text-xs font-semibold transition ${
                  selectedRoutine === r.id
                    ? 'bg-emerald-600 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {r.label}
              </button>
            ))}
          </div>

          <div className="space-y-2 pt-1">
            <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
              Pin Office Gate & Gym Location
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setPickMode(pickMode === 'office' ? null : 'office')}
                className={`flex items-center justify-center gap-1 rounded-lg border px-2 py-2 text-xs font-semibold ${
                  pickMode === 'office'
                    ? 'border-blue-600 bg-blue-50 text-blue-700'
                    : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                <MapPin className="h-3.5 w-3.5 text-blue-600" />
                {draftOffice ? 'Office Pinned' : 'Pin Office'}
              </button>
              <button
                type="button"
                onClick={() => setPickMode(pickMode === 'gym' ? null : 'gym')}
                className={`flex items-center justify-center gap-1 rounded-lg border px-2 py-2 text-xs font-semibold ${
                  pickMode === 'gym'
                    ? 'border-purple-600 bg-purple-50 text-purple-700'
                    : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                <MapPin className="h-3.5 w-3.5 text-purple-600" />
                {draftGym ? 'Gym Pinned' : 'Pin Gym'}
              </button>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => handleUseMyLocation('office')}
                className="flex flex-1 items-center justify-center gap-1 rounded-lg bg-slate-100 px-2 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-200"
              >
                <Navigation className="h-3 w-3" /> Use GPS for Office
              </button>
              <button
                type="button"
                onClick={() => handleUseMyLocation('gym')}
                className="flex flex-1 items-center justify-center gap-1 rounded-lg bg-slate-100 px-2 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-200"
              >
                <Navigation className="h-3 w-3" /> Use GPS for Gym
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
              className="w-full rounded-lg bg-emerald-600 py-2 text-xs font-bold text-white hover:bg-emerald-700"
            >
              Save Locations & Preferences
            </button>
          </div>
        </div>

        {/* Supabase Email Auth (When Configured) */}
        {isSupabaseConfigured && (
          <form
            onSubmit={handleSupabaseLogin}
            className="mt-4 space-y-2.5 border-t border-slate-100 pt-4"
          >
            <div className="flex items-center justify-between">
              <p className="flex items-center gap-1 text-xs font-bold text-slate-700">
                <Mail className="h-3.5 w-3.5 text-emerald-600" /> Supabase Email Login
              </p>
              <button
                type="button"
                onClick={() => setAuthMode(authMode === 'magic' ? 'password' : 'magic')}
                className="text-[11px] font-semibold text-emerald-700 hover:underline"
              >
                Use {authMode === 'magic' ? 'Password' : 'Magic Link'}
              </button>
            </div>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
            />
            {authMode === 'password' && (
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Password"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
              />
            )}
            <button
              type="submit"
              disabled={loading}
              className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-slate-900 py-2 text-xs font-bold text-white hover:bg-slate-800 disabled:bg-slate-400"
            >
              <ShieldCheck className="h-4 w-4" />
              {loading
                ? 'Please wait...'
                : authMode === 'magic'
                ? 'Send Free Magic Link'
                : 'Sign In'}
            </button>
          </form>
        )}

        {statusMsg && (
          <p className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
            {statusMsg}
          </p>
        )}
        {errorMsg && (
          <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
            {errorMsg}
          </p>
        )}
      </div>
    </div>
  );
}
