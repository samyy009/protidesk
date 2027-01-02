import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, Trash2, X } from 'lucide-react';
import SupportContact from './SupportContact';
import {
  fetchMyAccountDeletionRequest,
  submitAccountDeletionRequest,
} from '../services/dashboardService';
import { isSupabaseConfigured } from '../services/supabaseClient';

export default function AccountDeletionModal({ isOpen, onClose, user }) {
  const [reason, setReason] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [existing, setExisting] = useState(null);
  const [migrationMissing, setMigrationMissing] = useState(false);
  const [loading, setLoading] = useState(false);
  const [checking, setChecking] = useState(false);
  const [msg, setMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setMsg('');
    setErrorMsg('');
    setConfirmed(false);
    setReason('');

    if (!isSupabaseConfigured || user?.mode !== 'SUPABASE' || !user?.id) {
      return;
    }

    let active = true;
    setChecking(true);
    fetchMyAccountDeletionRequest(user.id)
      .then((res) => {
        if (!active) return;
        if (res.migrationMissing) {
          setMigrationMissing(true);
        } else {
          setMigrationMissing(false);
          setExisting(res.request || null);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setChecking(false);
      });

    return () => {
      active = false;
    };
  }, [isOpen, user?.id, user?.mode]);

  if (!isOpen) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setMsg('');
    if (!confirmed) {
      setErrorMsg('Please confirm you want to request deletion of your account.');
      return;
    }

    setLoading(true);
    try {
      const res = await submitAccountDeletionRequest({
        userId: user.id,
        email: user.email || '',
        role: user.role || 'BUYER',
        reason,
      });
      if (res.migrationMissing) {
        setMigrationMissing(true);
        setErrorMsg(
          'In-app deletion queue is awaiting migration 009_account_deletion_requests.sql. Please contact ProtiDesk support below to request deletion right away.'
        );
        return;
      }
      setExisting(res.request);
      setMsg(
        'Your account deletion request has been logged as PENDING. Our team will verify and process it.'
      );
    } catch (err) {
      if (err?.code === '23505') {
        setErrorMsg('You already have a pending deletion request on file.');
      } else {
        setErrorMsg(err?.message || 'Could not submit deletion request.');
      }
    } finally {
      setLoading(false);
    }
  };

  const mailBody = `Please delete my ProtiDesk account (${user?.email || 'email not set'}, role: ${user?.role || 'BUYER'}). Reason: ${reason || 'N/A'}`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-light-on-surface/50 p-2 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Request Account Deletion"
    >
      <div className="w-full max-w-md rounded-2xl border border-light-outline-variant bg-light-surface-container-lowest p-gutter-lg shadow-2xl">
        <div className="flex items-start justify-between gap-2 border-b border-light-surface-container pb-3">
          <div className="flex items-center gap-2">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-light-error-container text-light-on-error-container">
              <Trash2 className="h-4 w-4" />
            </span>
            <div>
              <h2 className="font-headline text-title-lg text-light-on-surface">
                Request Account Deletion
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                {user?.email || 'Signed-in account'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close deletion modal"
            className="rounded-full p-1 text-light-outline hover:bg-light-surface-container-low"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 space-y-4">
          {checking ? (
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Checking existing requests...
            </p>
          ) : existing?.status === 'PENDING' ? (
            <div className="rounded-lg border border-light-primary/30 bg-fresh-tint p-3.5 text-light-primary">
              <p className="flex items-center gap-1.5 font-label text-label-md">
                <CheckCircle2 className="h-4 w-4" /> Deletion Request Pending
              </p>
              <p className="mt-1 font-body text-body-sm text-light-on-surface-variant">
                Submitted on {new Date(existing.created_at).toLocaleDateString('en-IN')}.
                You can also contact support below if urgent.
              </p>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-3">
              <div className="rounded-lg border border-light-secondary/30 bg-warm-tint p-3 font-body text-body-sm text-light-secondary">
                <p className="flex items-center gap-1.5 font-label text-label-sm">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  Manual review before deletion
                </p>
                <p className="mt-1 text-light-on-surface-variant">
                  Deleting your account removes your personal profile, pending passes,
                  and login access. Anonymized order totals may be retained for vendor
                  accounting. See our{' '}
                  <Link to="/privacy#account-deletion" onClick={onClose} className="underline text-light-primary">
                    Privacy Policy (Draft)
                  </Link>
                  .
                </p>
              </div>

              {user?.mode === 'SUPABASE' && !migrationMissing && (
                <>
                  <div>
                    <label
                      htmlFor="deletion-reason"
                      className="mb-1 block font-label text-label-sm text-light-on-surface"
                    >
                      Reason (optional)
                    </label>
                    <textarea
                      id="deletion-reason"
                      rows={3}
                      maxLength={500}
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                      placeholder="Let us know why you'd like to leave..."
                      className="input-stitch resize-none"
                    />
                  </div>
                  <label className="flex cursor-pointer items-start gap-2 font-body text-body-sm text-light-on-surface">
                    <input
                      type="checkbox"
                      checked={confirmed}
                      onChange={(e) => setConfirmed(e.target.checked)}
                      className="mt-0.5 h-4 w-4 rounded accent-light-error"
                    />
                    <span>
                      I understand this submits a permanent account deletion request.
                    </span>
                  </label>
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full rounded-full bg-light-error px-4 py-2.5 font-label text-label-lg text-white hover:opacity-90 disabled:opacity-50"
                  >
                    {loading ? 'Submitting...' : 'Submit Deletion Request'}
                  </button>
                </>
              )}
            </form>
          )}

          {errorMsg && (
            <p className="rounded-lg bg-light-error-container px-3 py-2 font-body text-body-sm text-light-on-error-container">
              {errorMsg}
            </p>
          )}
          {msg && (
            <p className="rounded-lg bg-fresh-tint px-3 py-2 font-body text-body-sm text-light-primary">
              {msg}
            </p>
          )}

          <div className="border-t border-light-surface-container pt-3">
            <p className="mb-1 font-label text-label-sm text-light-on-surface">
              Direct Support Contact
            </p>
            <SupportContact
              subject="ProtiDesk Account Deletion Request"
              body={mailBody}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
