import React, { useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { Database, Lock, ShieldCheck, Trash2, User } from 'lucide-react';
import StrongPasswordCard from '../../components/dashboard/StrongPasswordCard';
import SupportContact from '../../components/SupportContact';
import {
  fetchAllAccountDeletionRequests,
  fetchPartnerChangeRequests,
  updateAccountDeletionRequestStatus,
} from '../../services/dashboardService';
import { isSupabaseConfigured } from '../../services/supabaseClient';

export default function AdminSettingsPage() {
  const { adminUser } = useOutletContext() || {};
  const [approvalStatus, setApprovalStatus] = useState(
    isSupabaseConfigured ? 'Checking...' : 'Local Only'
  );
  const [deletionState, setDeletionState] = useState({
    loading: isSupabaseConfigured,
    migrationMissing: false,
    requests: [],
    error: '',
  });
  const [busyId, setBusyId] = useState(null);

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    let active = true;
    fetchPartnerChangeRequests()
      .then((res) => {
        if (!active) return;
        setApprovalStatus(res.migrationMissing ? 'Migration Pending' : 'Enforced in RLS');
      })
      .catch(() => {
        if (active) setApprovalStatus('Check Failed');
      });

    fetchAllAccountDeletionRequests()
      .then((res) => {
        if (!active) return;
        setDeletionState({
          loading: false,
          migrationMissing: res.migrationMissing,
          requests: res.requests || [],
          error: '',
        });
      })
      .catch((err) => {
        if (!active) return;
        setDeletionState({
          loading: false,
          migrationMissing: false,
          requests: [],
          error: err?.message || 'Could not load deletion requests.',
        });
      });
    return () => {
      active = false;
    };
  }, []);

  const handleUpdateDeletionStatus = async (requestId, nextStatus) => {
    setBusyId(requestId);
    try {
      const updated = await updateAccountDeletionRequestStatus({
        requestId,
        status: nextStatus,
        adminUserId: adminUser?.id || null,
      });
      setDeletionState((prev) => ({
        ...prev,
        requests: prev.requests.map((r) =>
          r.id === requestId
            ? { ...r, status: updated.status, reviewed_at: updated.reviewed_at }
            : r
        ),
      }));
    } catch (err) {
      setDeletionState((prev) => ({
        ...prev,
        error: err?.message || 'Could not update request status.',
      }));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-gutter-lg lg:grid-cols-2">
      {/* Administrator Profile */}
      <section className="flex flex-col gap-gutter-md rounded-lg border border-light-outline-variant/60 bg-light-surface-container-lowest p-gutter-md shadow-sm sm:p-gutter-lg">
        <div className="flex items-center gap-gutter-sm">
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-fresh-tint text-light-primary">
            <User className="h-5 w-5" />
          </span>
          <div>
            <h2 className="font-headline text-title-lg text-light-on-surface">
              Administrator Profile
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Verified against trusted public user record
            </p>
          </div>
        </div>

        <dl className="space-y-3 rounded-lg bg-light-surface-container-low p-gutter-md">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <dt className="font-label text-label-sm text-light-on-surface-variant">Name</dt>
            <dd className="font-body text-body-md text-light-on-surface">
              {adminUser?.name || 'Platform Admin'}
            </dd>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <dt className="font-label text-label-sm text-light-on-surface-variant">Email</dt>
            <dd className="font-body text-body-md text-light-on-surface">
              {adminUser?.email || '—'}
            </dd>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <dt className="font-label text-label-sm text-light-on-surface-variant">Role</dt>
            <dd>
              <span className="badge-stitch-success">
                <ShieldCheck className="h-4 w-4" /> ADMIN
              </span>
            </dd>
          </div>
        </dl>
      </section>

      {/* Security & Backend Readiness */}
      <section className="flex flex-col gap-gutter-md rounded-lg border border-light-outline-variant/60 bg-light-surface-container-lowest p-gutter-md shadow-sm sm:p-gutter-lg">
        <div className="flex items-center gap-gutter-sm">
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-fresh-tint text-light-primary">
            <Lock className="h-5 w-5" />
          </span>
          <div>
            <h2 className="font-headline text-title-lg text-light-on-surface">
              Security &amp; Database Status
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Authorization controls and Supabase connection
            </p>
          </div>
        </div>

        <ul className="space-y-2.5">
          <li className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-light-surface-container-low p-3">
            <span className="flex items-center gap-2 font-body text-body-md text-light-on-surface">
              <Database className="h-4 w-4 shrink-0 text-light-primary" /> Supabase Connection
            </span>
            <span className={isSupabaseConfigured ? 'badge-stitch-success' : 'badge-stitch-warning'}>
              {isSupabaseConfigured ? 'Connected' : 'Not Configured'}
            </span>
          </li>
          <li className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-light-surface-container-low p-3">
            <span className="font-body text-body-md text-light-on-surface">
              Public Admin Registration
            </span>
            <span className="badge-stitch-success">Disabled</span>
          </li>
          <li className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-light-surface-container-low p-3">
            <span className="font-body text-body-md text-light-on-surface">
              Service Role Key in Frontend
            </span>
            <span className="badge-stitch-success">Never Exposed</span>
          </li>
          <li className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-light-surface-container-low p-3">
            <span className="font-body text-body-md text-light-on-surface">
              Partner Change Approval Lock
            </span>
            <span className={approvalStatus === 'Enforced in RLS' ? 'badge-stitch-success' : 'badge-stitch-warning'}>
              {approvalStatus}
            </span>
          </li>
        </ul>
      </section>

      <div className="lg:col-span-2">
        <StrongPasswordCard role="ADMIN" email={adminUser?.email || ''} />
      </div>

      {/* Account Deletion Requests Review Queue */}
      <section className="space-y-gutter-md rounded-lg border border-light-outline-variant/60 bg-light-surface-container-lowest p-gutter-md shadow-sm sm:p-gutter-lg lg:col-span-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-gutter-sm">
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-warm-tint text-light-secondary">
              <Trash2 className="h-5 w-5" />
            </span>
            <div>
              <h2 className="font-headline text-title-lg text-light-on-surface">
                Account Deletion Requests
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Review Buyer &amp; Partner deletion requests (Admin accounts cannot self-delete).
              </p>
            </div>
          </div>
          <SupportContact compact subject="ProtiDesk Admin Support" />
        </div>

        {deletionState.migrationMissing ? (
          <p className="rounded-md bg-warm-tint p-3 font-body text-body-sm text-light-secondary">
            Pending database migration: review and run{' '}
            <code className="font-mono text-mono-sm">
              backend/supabase/migrations/009_account_deletion_requests.sql
            </code>{' '}
            in Supabase SQL Editor to enable the in-app deletion request queue.
          </p>
        ) : deletionState.error ? (
          <p className="rounded-md bg-light-error-container p-3 font-body text-body-sm text-light-on-error-container">
            {deletionState.error}
          </p>
        ) : deletionState.loading ? (
          <p className="font-body text-body-sm text-light-on-surface-variant">
            Loading deletion requests...
          </p>
        ) : deletionState.requests.length === 0 ? (
          <p className="rounded-md bg-light-surface-container-low p-4 font-body text-body-sm text-light-on-surface-variant">
            No account deletion requests yet.
          </p>
        ) : (
          <div className="space-y-2">
            {deletionState.requests.map((req) => (
              <div
                key={req.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-light-outline-variant/60 bg-light-surface-container-low p-3"
              >
                <div className="min-w-0">
                  <p className="break-all font-label text-label-md text-light-on-surface">
                    {req.user_email || req.user_id}{' '}
                    <span className="ml-1 rounded-full bg-fresh-tint px-2 py-0.5 text-[11px] text-light-primary">
                      {req.role_snapshot}
                    </span>
                    <span className="ml-1 rounded-full bg-warm-tint px-2 py-0.5 text-[11px] text-light-secondary">
                      {req.status}
                    </span>
                  </p>
                  {req.reason && (
                    <p className="mt-0.5 font-body text-body-sm text-light-on-surface-variant">
                      Reason: {req.reason}
                    </p>
                  )}
                </div>
                {req.status === 'PENDING' && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={busyId === req.id}
                      onClick={() => handleUpdateDeletionStatus(req.id, 'REVIEWED')}
                      className="btn-stitch-tertiary px-3 py-1.5 text-label-sm"
                    >
                      Mark Reviewed
                    </button>
                    <button
                      type="button"
                      disabled={busyId === req.id}
                      onClick={() => handleUpdateDeletionStatus(req.id, 'COMPLETED')}
                      className="btn-stitch-primary px-3 py-1.5 text-label-sm"
                    >
                      Mark Completed
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
