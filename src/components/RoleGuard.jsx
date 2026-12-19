import React, { useState } from 'react';
import { Lock, ShieldCheck } from 'lucide-react';
import { isSupabaseConfigured } from '../services/supabaseClient';

const DEMO_PINS = {
  VENDOR: '1234',
  ADMIN: '9999',
};

export default function RoleGuard({ requiredRole, user, onUnlockRole, children }) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');

  const isAllowed =
    user &&
    (user.role === requiredRole || (requiredRole === 'VENDOR' && user.role === 'ADMIN'));

  if (isAllowed) {
    return children;
  }

  const handlePinSubmit = (e) => {
    e.preventDefault();
    if (pin.trim() === DEMO_PINS[requiredRole]) {
      setError('');
      onUnlockRole(requiredRole);
    } else {
      setError(`Invalid PIN. Demo ${requiredRole === 'ADMIN' ? 'Admin' : 'Partner'} PIN is ${DEMO_PINS[requiredRole]}.`);
    }
  };

  return (
    <div className="mx-auto max-w-sm rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
        <Lock className="h-6 w-6" />
      </div>
      <h2 className="mt-3 text-lg font-extrabold text-slate-900">
        {requiredRole === 'ADMIN' ? 'Admin Access Required' : 'Partner Access Required'}
      </h2>
      <p className="mt-1 text-xs text-slate-500">
        {isSupabaseConfigured
          ? `Sign in with a ${requiredRole} Supabase account or enter the local demo PIN.`
          : `Enter the quick demo PIN to access ${
              requiredRole === 'ADMIN' ? 'Admin Panel' : 'ProtiDesk Partner'
            }.`}
      </p>

      <form onSubmit={handlePinSubmit} className="mt-4 space-y-3">
        <input
          type="password"
          inputMode="numeric"
          maxLength={6}
          value={pin}
          onChange={(e) => setPin(e.target.value)}
          placeholder={`Enter PIN (Demo: ${DEMO_PINS[requiredRole]})`}
          className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-center text-lg font-bold tracking-widest focus:border-emerald-500 focus:outline-none"
        />
        {error && <p className="text-xs font-medium text-rose-600">{error}</p>}
        <button
          type="submit"
          className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-600 py-2.5 text-sm font-bold text-white hover:bg-emerald-700"
        >
          <ShieldCheck className="h-4 w-4" /> Unlock{' '}
          {requiredRole === 'ADMIN' ? 'Admin Panel' : 'Partner App'}
        </button>
      </form>
    </div>
  );
}
