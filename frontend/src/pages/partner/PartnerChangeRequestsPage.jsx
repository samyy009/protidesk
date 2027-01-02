import React, { useMemo, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { Check, Clock, GitPullRequest, Undo2, X } from 'lucide-react';
import {
  DataStateNotice,
  EmptyStateCard,
} from '../../components/dashboard/DataStateNotice';
import {
  CHANGE_REQUEST_LABELS,
  cancelPartnerChangeRequest,
  formatDateTime,
} from '../../services/dashboardService';

const FILTERS = ['ALL', 'PENDING', 'APPROVED', 'REJECTED', 'CANCELLED'];

function statusBadge(status) {
  if (status === 'APPROVED') return 'bg-fresh-tint text-light-primary';
  if (status === 'REJECTED') return 'bg-light-error-container text-light-on-error-container';
  if (status === 'CANCELLED') return 'bg-light-surface-container text-light-on-surface-variant';
  return 'bg-warm-tint text-light-secondary';
}

function formatPayloadPreview(payload = {}) {
  const entries = Object.entries(payload || {}).filter(
    ([, val]) => val !== undefined && val !== null && val !== ''
  );
  if (entries.length === 0) return '—';
  return entries
    .map(([k, v]) => `${k.replace(/_/g, ' ')}: ${typeof v === 'object' ? JSON.stringify(v) : v}`)
    .join(' · ');
}

export default function PartnerChangeRequestsPage() {
  const { bundle, setBundle } = useOutletContext();
  const [filter, setFilter] = useState('ALL');
  const [busyId, setBusyId] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');

  const requests = bundle.changeRequests || [];

  const counts = useMemo(
    () => ({
      ALL: requests.length,
      PENDING: requests.filter((r) => r.status === 'PENDING').length,
      APPROVED: requests.filter((r) => r.status === 'APPROVED').length,
      REJECTED: requests.filter((r) => r.status === 'REJECTED').length,
      CANCELLED: requests.filter((r) => r.status === 'CANCELLED').length,
    }),
    [requests]
  );

  const filtered = useMemo(() => {
    if (filter === 'ALL') return requests;
    return requests.filter((r) => r.status === filter);
  }, [requests, filter]);

  const handleWithdraw = async (req) => {
    setBusyId(req.id);
    setErrorMsg('');
    try {
      const updated = await cancelPartnerChangeRequest(req.id);
      setBundle((prev) => ({
        ...prev,
        changeRequests: prev.changeRequests.map((r) =>
          r.id === req.id ? { ...r, ...updated } : r
        ),
      }));
    } catch (err) {
      setErrorMsg(err.message || 'Could not withdraw request.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <>
      {bundle.changeRequestsMissing && (
        <DataStateNotice
          type="warning"
          title="Change approval table pending"
          description="Ask an Administrator to run backend/supabase/migrations/003_partner_change_requests_and_strong_auth.sql in Supabase SQL Editor."
        />
      )}

      {errorMsg && <DataStateNotice type="error" title="Error" description={errorMsg} />}

      <DataStateNotice
        type="info"
        title="How Food Partner edits work"
        description="Edits to Menu dishes, Prices, Stall UPI, Slot Capacity, Location/Timings (>150 m), and Clear-Out discounts outside 15–30% go to ProtiDesk Admin for approval first. Live order fulfillment, -1 / +5 / Out portion stock adjustments, 15–30% Clear-Out deals, ≤150 m GPS check-ins, and Rain/Emergency Pause remain instant."
      />

      {/* Filter Pills */}
      <div className="flex flex-wrap items-center gap-gutter-sm">
        {FILTERS.map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setFilter(f)}
            className={`rounded-full px-4 py-2 font-label text-label-md transition-colors ${
              filter === f
                ? 'bg-light-primary text-light-on-primary'
                : 'border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface hover:bg-fresh-tint'
            }`}
          >
            {f === 'ALL' ? 'All' : f.charAt(0) + f.slice(1).toLowerCase()} ({counts[f]})
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <EmptyStateCard
          icon={GitPullRequest}
          title="No change requests yet"
          description="Whenever you add/edit a dish, update UPI, change timings or location, or publish a Clear-Out deal, your request will appear here until Admin reviews it."
        />
      ) : (
        <div className="space-y-gutter-md">
          {filtered.map((req) => (
            <article
              key={req.id}
              className="flex flex-col justify-between gap-gutter-md rounded-lg border border-light-outline-variant/60 bg-light-surface-container-lowest p-gutter-md shadow-sm sm:flex-row sm:items-center"
            >
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-light-surface-container-low px-2.5 py-0.5 font-label text-label-sm text-light-on-surface">
                    {CHANGE_REQUEST_LABELS[req.entity_type] || req.entity_type}
                  </span>
                  <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-label text-label-sm ${statusBadge(req.status)}`}>
                    {req.status === 'APPROVED' && <Check className="h-3.5 w-3.5" />}
                    {req.status === 'PENDING' && <Clock className="h-3.5 w-3.5" />}
                    {req.status === 'REJECTED' && <X className="h-3.5 w-3.5" />}
                    {req.status}
                  </span>
                  <span className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
                    Submitted {formatDateTime(req.created_at)}
                  </span>
                </div>

                <h2 className="font-headline text-title-md text-light-on-surface">
                  {req.title}
                </h2>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  Proposed: {formatPayloadPreview(req.proposed_payload)}
                </p>

                {req.reviewer_notes && (
                  <p className="rounded-md bg-light-surface-container-low px-3 py-1.5 font-body text-body-sm text-light-on-surface">
                    Admin note: {req.reviewer_notes}
                  </p>
                )}
              </div>

              {req.status === 'PENDING' && (
                <button
                  type="button"
                  disabled={busyId === req.id}
                  onClick={() => handleWithdraw(req)}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-light-outline-variant px-4 py-2 font-label text-label-md text-light-on-surface hover:bg-light-surface-container-low disabled:opacity-50"
                >
                  <Undo2 className="h-4 w-4" />
                  <span>{busyId === req.id ? 'Withdrawing...' : 'Withdraw'}</span>
                </button>
              )}
            </article>
          ))}
        </div>
      )}
    </>
  );
}
