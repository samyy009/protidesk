import React, { useEffect, useMemo, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { Check, Clock, Eye, FileCheck2, Search, X } from 'lucide-react';
import {
  DashboardLoading,
  DataStateNotice,
  EmptyStateCard,
} from '../../components/dashboard/DataStateNotice';
import {
  approvePartnerChangeRequest,
  fetchPartnerChangeRequests,
  formatDateTime,
  rejectPartnerChangeRequest,
} from '../../services/dashboardService';
import { subscribeToProtiDeskRealtime } from '../../services/realtimeService';

const FILTERS = ['PENDING', 'ALL', 'APPROVED', 'REJECTED'];

function statusPill(status) {
  if (status === 'APPROVED') return 'bg-fresh-tint text-light-primary';
  if (status === 'REJECTED') return 'bg-light-error-container text-light-on-error-container';
  if (status === 'CANCELLED') return 'bg-light-surface-container text-light-on-surface-variant';
  return 'bg-warm-tint text-light-secondary';
}

function renderKeyValueRows(obj = {}) {
  const entries = Object.entries(obj || {});
  if (entries.length === 0) {
    return <p className="font-body text-body-sm text-light-on-surface-variant">None</p>;
  }
  return (
    <dl className="space-y-1.5">
      {entries.map(([k, v]) => (
        <div key={k} className="flex items-start justify-between gap-2 text-body-sm">
          <dt className="font-label text-label-sm capitalize text-light-on-surface-variant">
            {k.replace(/_/g, ' ')}
          </dt>
          <dd className="text-right font-mono text-mono-sm text-light-on-surface">
            {typeof v === 'boolean' ? (v ? 'Yes' : 'No') : v ?? '—'}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export default function AdminChangeRequestsPage() {
  const { setPendingChangesCount } = useOutletContext() || {};
  const [rows, setRows] = useState([]);
  const [migrationMissing, setMigrationMissing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');
  const [filter, setFilter] = useState('PENDING');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(null);
  const [notes, setNotes] = useState('');
  const [busyId, setBusyId] = useState(null);

  const load = async (silent = false) => {
    if (!silent) setLoading(true);
    setErrorMsg('');
    try {
      const res = await fetchPartnerChangeRequests();
      setRows(res.rows);
      setMigrationMissing(res.migrationMissing);
      setPendingChangesCount?.(res.rows.filter((r) => r.status === 'PENDING').length);
    } catch (err) {
      setErrorMsg(err.message || 'Could not load partner change requests.');
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    load();
    const unsub = subscribeToProtiDeskRealtime({
      channelName: 'admin-requests-sync',
      onChangeRequestChange: () => load(true),
    });
    return () => unsub();
  }, []);

  const counts = useMemo(
    () => ({
      ALL: rows.length,
      PENDING: rows.filter((r) => r.status === 'PENDING').length,
      APPROVED: rows.filter((r) => r.status === 'APPROVED').length,
      REJECTED: rows.filter((r) => r.status === 'REJECTED').length,
    }),
    [rows]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter((r) => {
      const matchStatus = filter === 'ALL' || r.status === filter;
      const matchQuery =
        !q ||
        `${r.title} ${r.typeLabel} ${r.stallName} ${r.partnerName}`.toLowerCase().includes(q);
      return matchStatus && matchQuery;
    });
  }, [rows, filter, query]);

  const handleReview = async (req, approve, customNotes = '') => {
    setBusyId(req.id);
    setErrorMsg('');
    setInfoMsg('');
    try {
      if (approve) {
        await approvePartnerChangeRequest({ requestId: req.id, notes: customNotes });
        setInfoMsg(`Approved "${req.title}" and applied changes live for ${req.stallName}.`);
      } else {
        await rejectPartnerChangeRequest({ requestId: req.id, notes: customNotes });
        setInfoMsg(`Rejected "${req.title}". Live stall data was left unchanged.`);
      }
      setSelected(null);
      setNotes('');
      await load(true);
    } catch (err) {
      setErrorMsg(err.message || 'Could not review change request.');
    } finally {
      setBusyId(null);
    }
  };

  if (loading) return <DashboardLoading label="Loading Food Partner change requests..." />;

  return (
    <>
      {migrationMissing && (
        <DataStateNotice
          type="warning"
          title="partner_change_requests table missing"
          description="Run backend/supabase/migrations/003_partner_change_requests_and_strong_auth.sql in Supabase SQL Editor to enable partner change approvals."
        />
      )}

      {errorMsg && <DataStateNotice type="error" title="Action failed" description={errorMsg} />}
      {infoMsg && <DataStateNotice type="info" title="Updated" description={infoMsg} />}

      {/* Filter Pills + Search */}
      <div className="flex flex-col justify-between gap-gutter-md sm:flex-row sm:items-center">
        <div className="flex flex-wrap items-center gap-gutter-sm">
          {FILTERS.map((opt) => (
            <button
              key={opt}
              type="button"
              onClick={() => setFilter(opt)}
              className={`rounded-full px-gutter-md py-2 font-label text-label-md transition-colors ${
                filter === opt
                  ? 'bg-light-primary text-light-on-primary'
                  : 'border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface hover:bg-fresh-tint'
              }`}
            >
              {opt === 'ALL' ? 'All' : opt.charAt(0) + opt.slice(1).toLowerCase()} ({counts[opt]})
            </button>
          ))}
        </div>

        <label className="relative flex w-full items-center sm:w-72">
          <Search className="pointer-events-none absolute left-3 h-[18px] w-[18px] text-light-on-surface-variant" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search stall, partner, or edit..."
            className="w-full rounded-full border border-light-outline-variant bg-light-surface-container-lowest py-2 pl-10 pr-gutter-md font-body text-body-md text-light-on-surface placeholder:text-light-outline focus:border-light-primary focus:outline-none focus:ring-2 focus:ring-light-primary/20"
          />
        </label>
      </div>

      {/* Table */}
      <section className="overflow-hidden rounded-lg border border-light-outline-variant/60 bg-light-surface-container-lowest shadow-sm">
        {filtered.length === 0 ? (
          <div className="p-gutter-md">
            <EmptyStateCard
              icon={FileCheck2}
              title="No partner change requests"
              description={
                filter === 'PENDING'
                  ? 'All Food Partner edits have been reviewed. New menu, UPI, location, or clear-out requests will appear here.'
                  : 'No requests match the current filter.'
              }
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-light-surface-container bg-light-surface-container-low/60">
                  <th className="px-gutter-md py-3 font-label text-label-md text-light-on-surface-variant">Stall &amp; Partner</th>
                  <th className="px-gutter-md py-3 font-label text-label-md text-light-on-surface-variant">Change Type</th>
                  <th className="px-gutter-md py-3 font-label text-label-md text-light-on-surface-variant">Summary</th>
                  <th className="px-gutter-md py-3 font-label text-label-md text-light-on-surface-variant">Submitted</th>
                  <th className="px-gutter-md py-3 font-label text-label-md text-light-on-surface-variant">Status</th>
                  <th className="px-gutter-md py-3 font-label text-label-md text-light-on-surface-variant">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-surface-container">
                {filtered.map((req) => (
                  <tr key={req.id}>
                    <td className="px-gutter-md py-3.5">
                      <p className="font-body text-body-md font-medium text-light-on-surface">
                        {req.stallName}
                      </p>
                      <p className="font-body text-body-sm text-light-on-surface-variant">
                        {req.partnerName}
                      </p>
                    </td>
                    <td className="px-gutter-md py-3.5">
                      <span className="rounded-full bg-light-surface-container-low px-2.5 py-0.5 font-label text-label-sm text-light-on-surface">
                        {req.typeLabel}
                      </span>
                    </td>
                    <td className="px-gutter-md py-3.5 font-body text-body-md text-light-on-surface">
                      {req.title}
                    </td>
                    <td className="px-gutter-md py-3.5 font-body text-body-sm text-light-on-surface-variant tabular-nums">
                      {formatDateTime(req.created_at)}
                    </td>
                    <td className="px-gutter-md py-3.5">
                      <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-label text-label-sm ${statusPill(req.status)}`}>
                        {req.status === 'PENDING' && <Clock className="h-3 w-3" />}
                        {req.status}
                      </span>
                    </td>
                    <td className="px-gutter-md py-3.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setSelected(req);
                            setNotes(req.reviewer_notes || '');
                          }}
                          className="inline-flex items-center gap-1 rounded-full border border-light-outline-variant px-3 py-1.5 font-label text-label-sm text-light-on-surface hover:bg-light-surface-container-low"
                        >
                          <Eye className="h-3.5 w-3.5" /> Inspect
                        </button>
                        {req.status === 'PENDING' && (
                          <>
                            <button
                              type="button"
                              disabled={busyId === req.id}
                              onClick={() => handleReview(req, true)}
                              className="inline-flex items-center gap-1 rounded-full bg-light-primary px-3 py-1.5 font-label text-label-sm text-light-on-primary hover:bg-light-primary-container disabled:opacity-50"
                            >
                              <Check className="h-3.5 w-3.5" /> Approve
                            </button>
                            <button
                              type="button"
                              disabled={busyId === req.id}
                              onClick={() => handleReview(req, false, 'Rejected by Admin review')}
                              className="inline-flex items-center gap-1 rounded-full bg-light-error-container px-3 py-1.5 font-label text-label-sm text-light-on-error-container hover:opacity-90 disabled:opacity-50"
                            >
                              <X className="h-3.5 w-3.5" /> Reject
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Diff Review Modal */}
      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-light-inverse-surface/50 p-4">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-light-outline-variant/60 bg-light-surface-container-lowest p-gutter-lg shadow-xl">
            <div className="flex items-start justify-between gap-2">
              <div>
                <span className="rounded-full bg-warm-tint px-2.5 py-0.5 font-label text-label-sm text-light-secondary">
                  {selected.typeLabel}
                </span>
                <h2 className="mt-1.5 font-headline text-headline-md text-light-on-surface">
                  {selected.title}
                </h2>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  {selected.stallName} · {selected.partnerName} ({selected.partnerEmail || '—'})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="rounded-full p-1.5 text-light-on-surface-variant hover:bg-light-surface-container-low"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-gutter-md sm:grid-cols-2">
              <div className="rounded-lg bg-light-surface-container-low p-gutter-md">
                <p className="mb-2 font-label text-label-md text-light-on-surface-variant">
                  Current Live Values
                </p>
                {renderKeyValueRows(selected.current_snapshot)}
              </div>
              <div className="rounded-lg border border-light-primary/30 bg-fresh-tint/40 p-gutter-md">
                <p className="mb-2 font-label text-label-md text-light-primary">
                  Proposed Changes
                </p>
                {renderKeyValueRows(selected.proposed_payload)}
              </div>
            </div>

            <div className="mt-4">
              <label className="mb-1 block font-label text-label-md text-light-on-surface">
                Admin Reviewer Note (optional — visible to Food Partner)
              </label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="e.g. Price verified and approved, or Please attach valid UPI handle"
                className="input-stitch"
                disabled={selected.status !== 'PENDING'}
              />
            </div>

            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="btn-stitch-tertiary"
              >
                Close
              </button>
              {selected.status === 'PENDING' && (
                <>
                  <button
                    type="button"
                    disabled={busyId === selected.id}
                    onClick={() => handleReview(selected, false, notes)}
                    className="rounded-full bg-light-error-container px-4 py-2.5 font-label text-label-lg text-light-on-error-container hover:opacity-90 disabled:opacity-50"
                  >
                    Reject Request
                  </button>
                  <button
                    type="button"
                    disabled={busyId === selected.id}
                    onClick={() => handleReview(selected, true, notes)}
                    className="btn-stitch-primary"
                  >
                    <Check className="h-4 w-4" />
                    <span>{busyId === selected.id ? 'Applying...' : 'Approve & Apply Live'}</span>
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
