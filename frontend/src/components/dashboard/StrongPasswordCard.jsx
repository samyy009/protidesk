import React, { useMemo, useState } from 'react';
import { CheckCircle2, Eye, EyeOff, KeyRound, ShieldCheck } from 'lucide-react';
import {
  evaluatePasswordStrength,
  updateAccountPassword,
} from '../../services/authService';
import { DataStateNotice } from './DataStateNotice';

/**
 * Shared strong-password rotation card for Admin and Food Partner settings pages.
 */
export default function StrongPasswordCard({ role = 'VENDOR', email = '' }) {
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const strength = useMemo(
    () => evaluatePasswordStrength(newPassword, role, email),
    [newPassword, role, email]
  );

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');

    if (!strength.valid) {
      setErrorMsg(strength.errors[0] || 'Please meet every strong password rule.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMsg('Passwords do not match.');
      return;
    }

    setSaving(true);
    try {
      const msg = await updateAccountPassword({ newPassword, role, email });
      setSuccessMsg(msg);
      setNewPassword('');
      setConfirmPassword('');
    } catch (err) {
      setErrorMsg(err.message || 'Could not update password.');
    } finally {
      setSaving(false);
    }
  };

  const barColors = [
    'bg-light-outline-variant',
    'bg-light-error',
    'bg-light-secondary',
    'bg-light-secondary',
    'bg-light-primary/70',
    'bg-light-primary',
  ];

  return (
    <section className="flex flex-col gap-gutter-md rounded-lg border border-light-outline-variant/60 bg-light-surface-container-lowest p-gutter-md shadow-sm sm:p-gutter-lg">
      <div className="flex items-center gap-gutter-sm">
        <span className="flex h-10 w-10 items-center justify-center rounded-full bg-fresh-tint text-light-primary">
          <KeyRound className="h-5 w-5" />
        </span>
        <div>
          <h2 className="font-headline text-title-lg text-light-on-surface">
            Update Account Password
          </h2>
          <p className="font-body text-body-sm text-light-on-surface-variant">
            {role === 'ADMIN' ? 'Admin' : 'Food Partner'} policy: min 12 chars with uppercase,
            lowercase, number, and symbol
          </p>
        </div>
      </div>

      {errorMsg && <DataStateNotice type="error" title="Password error" description={errorMsg} />}
      {successMsg && <DataStateNotice type="info" title="Updated" description={successMsg} />}

      <form onSubmit={handleSubmit} className="space-y-gutter-sm">
        <div>
          <label className="mb-1 block font-label text-label-md text-light-on-surface">
            New Strong Password
          </label>
          <div className="relative">
            <input
              type={showPass ? 'text' : 'password'}
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Minimum 12 chars (e.g. Pr0ti!Desk#2026)"
              className="input-stitch pr-11"
            />
            <button
              type="button"
              onClick={() => setShowPass((p) => !p)}
              aria-label={showPass ? 'Hide password' : 'Show password'}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-light-outline hover:bg-light-surface-container-low"
            >
              {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {newPassword && (
          <div className="space-y-2 rounded-md bg-light-surface-container-low p-3">
            <div className="flex items-center justify-between text-label-sm">
              <span className="font-label text-light-on-surface-variant">Password Strength</span>
              <span className="font-label text-light-primary">{strength.label}</span>
            </div>
            <div className="grid grid-cols-5 gap-1">
              {[1, 2, 3, 4, 5].map((step) => (
                <span
                  key={step}
                  className={`h-1.5 rounded-full transition-colors ${
                    step <= strength.score ? barColors[strength.score] : 'bg-light-surface-container-high'
                  }`}
                />
              ))}
            </div>
            <div className="grid grid-cols-1 gap-1 font-body text-body-sm sm:grid-cols-2">
              {[
                { ok: strength.checks.length, label: '12+ characters' },
                { ok: strength.checks.upper, label: 'Uppercase A-Z' },
                { ok: strength.checks.lower, label: 'Lowercase a-z' },
                { ok: strength.checks.digit, label: 'Number 0-9' },
                { ok: strength.checks.special, label: 'Symbol (!@#...)' },
                { ok: strength.checks.notCommon, label: 'Not common/email' },
              ].map((rule) => (
                <span
                  key={rule.label}
                  className={`inline-flex items-center gap-1 ${
                    rule.ok ? 'text-light-primary' : 'text-light-on-surface-variant'
                  }`}
                >
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                  {rule.label}
                </span>
              ))}
            </div>
          </div>
        )}

        <div>
          <label className="mb-1 block font-label text-label-md text-light-on-surface">
            Confirm New Password
          </label>
          <input
            type={showPass ? 'text' : 'password'}
            autoComplete="new-password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            placeholder="Re-enter strong password"
            className="input-stitch"
          />
        </div>

        <button
          type="submit"
          disabled={saving}
          className="btn-stitch-primary w-full sm:w-auto"
        >
          <ShieldCheck className="h-4 w-4" />
          <span>{saving ? 'Updating...' : 'Save Strong Password'}</span>
        </button>
      </form>
    </section>
  );
}
