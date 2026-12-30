import React, { useEffect, useMemo, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import {
  Check,
  ClipboardCheck,
  Eye,
  HelpCircle,
  Search,
  X,
} from 'lucide-react';
import {
  DashboardLoading,
  DataStateNotice,
  EmptyStateCard,
} from '../../components/dashboard/DataStateNotice';
import {
  fetchPartnerApplications,
  formatShortDate,
  reviewPartnerApplication,
} from '../../services/dashboardService';

const FILTER_OPTIONS = ['ALL', 'PENDING', 'APPROVED', 'REJECTED', 'INFO_REQUESTED'];

function statusLabel(s) {
  if (s === 'APPROVED') return 'Approved';
  if (s === 'REJECTED') return 'Rejected';
  if (s === 'INFO_REQUESTED') return 'Info Requested';
  return 'Pending';
}

function statusPillClass(s) {
  if (s === 'APPROVED') return 'bg-fresh-tint text-light-primary';
  if (s === 'REJECTED') return 'bg-light-error-container text-light-on-error-container';
  return 'bg-warm-tint text-light-secondary';
}

function fssaiPillClass(s) {
  if (s === 'VERIFIED') return 'bg-fresh-tint text-light-primary';
  if (s === 'EXPIRED') return 'bg-light-error-container text-light-on-error-container';
  return 'bg-warm-tint text-light-secondary';
}

export default function AdminApplicationsPage() {
  const { setPendingAppsCount, realtimeTick = 0 } = useOutletContext() || {};
  const [rows, setRows] = useState([]);
  const [migrationMissing, setMigrationMissing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [filter, setFilter] = useState('ALL');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(null);
  const [reviewNotes, setReviewNotes] = useState('');
  const [busyId, setBusyId] = useState(null);

  const load = async ({ silent = false } = {}) => {
    if (!silent) setLoading(true);
    setErrorMsg('');
    try {
      const res = await fetchPartnerApplications();
      setRows(res.rows);
      setMigrationMissing(res.migrationMissing);
      setPendingAppsCount?.(res.rows.filter((r) => r.status === 'PENDING').length);
    } catch (err) {
      if (!silent) setErrorMsg(err.message || 'Could not load partner applications.');
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    load({ silent: realtimeTick > 0 });
  }, [realtimeTick]);

  const counts = useMemo(() => {
    return {
      ALL: rows.length,
      PENDING: rows.filter((r) => r.status === 'PENDING').length,
      APPROVED: rows.filter((r) => r.status === 'APPROVED').length,
      REJECTED: rows.filter((r) => r.status === 'REJECTED').length,
      INFO_REQUESTED: rows.filter((r) => r.status === 'INFO_REQUESTED').length,
    };
  }, [rows]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter((r) => {
      const matchStatus = filter === 'ALL' || r.status === filter;
      const matchQuery =
        !q ||
        `${r.owner_name} ${r.business_name} ${r.location_text} ${r.phone}`
          .toLowerCase()
          .includes(q);
      return matchStatus && matchQuery;
    });
  }, [rows, filter, query]);

  const handleAction = async (app, nextStatus, notes = '') => {
    setBusyId(app.id);
    setErrorMsg('');
    try {
      const updated = await reviewPartnerApplication({
        applicationId: app.id,
        status: nextStatus,
        reviewerNotes: notes,
        userId: app.user_id,
      });
      setRows((prev) => {
        const next = prev.map((r) => (r.id === app.id ? { ...r, ...updated } : r));
        setPendingAppsCount?.(next.filter((r) => r.status === 'PENDING').length);
        return next;
      });
      if (selected?.id === app.id) {
        setSelected({ ...app, ...updated });
      }
    } catch (err) {
      setErrorMsg(err.message || 'Could not update application status.');
    } finally {
      setBusyId(null);
    }
  };

  if (loading) return <DashboardLoading label="Loading partner applications..." />;

  return (
    <>
      {migrationMissing && (
        <DataStateNotice
          type="warning"
          title="partner_applications table missing"
          description="Run backend/supabase/migrations/admin_partner_dashboards.sql in your Supabase SQL Editor to enable Partner Applications."
        />
      )}

      {errorMsg && (
        <DataStateNotice type="error" title="Action failed" description={errorMsg} />
      )}

      {/* Filter Pills + Search */}
      <div className="flex flex-col justify-between gap-gutter-md sm:flex-row sm:items-center">
        <div className="flex flex-wrap items-center gap-gutter-sm">
          {FILTER_OPTIONS.filter((opt) => opt !== 'INFO_REQUESTED' || counts.INFO_REQUESTED > 0).map(
            (opt) => {
              const active = filter === opt;
              return (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setFilter(opt)}
                  className={`rounded-full px-gutter-md py-2 font-label text-label-md transition-colors ${
                    active
                      ? 'bg-light-primary text-light-on-primary'
                      : 'border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface hover:bg-fresh-tint'
                  }`}
                >
                  {opt === 'ALL' ? 'All' : statusLabel(opt)} ({counts[opt]})
                </button>
              );
            }
          )}
        </div>

        <label className="relative flex w-full items-center sm:w-72">
          <Search className="pointer-events-none absolute left-3 h-[18px] w-[18px] text-light-on-surface-variant" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search partner or stall..."
            className="w-full rounded-full border border-light-outline-variant bg-light-surface-container-lowest py-2 pl-10 pr-gutter-md font-body text-body-md text-light-on-surface placeholder:text-light-outline focus:border-light-primary focus:outline-none focus:ring-2 focus:ring-light-primary/20"
          />
        </label>
      </div>

      {/* Applications Table */}
      <section className="overflow-hidden rounded-lg border border-light-outline-variant/60 bg-light-surface-container-lowest shadow-sm">
        {filtered.length === 0 ? (
          <div className="p-gutter-md">
            <EmptyStateCard
              icon={ClipboardCheck}
              title="No partner applications found"
              description={
                migrationMissing
                  ? 'Apply the Supabase migration to start receiving partner applications.'
                  : 'Applications matching the selected filter will appear here.'
              }
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-light-surface-container bg-light-surface-container-low/60">
                  <th className="px-gutter-md py-3 font-label text-label-md text-light-on-surface-variant">Partner</th>
                  <th className="px-gutter-md py-3 font-label text-label-md text-light-on-surface-variant">Business / Stall</th>
                  <th className="px-gutter-md py-3 font-label text-label-md text-light-on-surface-variant">Contact</th>
                  <th className="px-gutter-md py-3 font-label text-label-md text-light-on-surface-variant">Location</th>
                  <th className="px-gutter-md py-3 font-label text-label-md text-light-on-surface-variant">Applied</th>
                  <th className="px-gutter-md py-3 font-label text-label-md text-light-on-surface-variant">FSSAI Status</th>
                  <th className="px-gutter-md py-3 font-label text-label-md text-light-on-surface-variant">Status</th>
                  <th className="px-gutter-md py-3 font-label text-label-md text-light-on-surface-variant">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-surface-container">
                {filtered.map((app) => (
                  <tr key={app.id}>
                    <td className="px-gutter-md py-3.5 font-body text-body-md font-medium text-light-on-surface">
                      {app.owner_name}
                    </td>
                    <td className="px-gutter-md py-3.5 font-body text-body-md text-light-on-surface">
                      {app.business_name}
                    </td>
                    <td className="px-gutter-md py-3.5 font-body text-body-md text-light-on-surface-variant tabular-nums">
                      {app.phone}
                    </td>
                    <td className="px-gutter-md py-3.5 font-body text-body-md text-light-on-surface-variant">
                      {app.location_text}
                    </td>
                    <td className="px-gutter-md py-3.5 font-body text-body-sm text-light-on-surface-variant tabular-nums">
                      {formatShortDate(app.created_at)}
                    </td>
                    <td className="px-gutter-md py-3.5">
                      <span
                        className={`rounded-full px-2.5 py-0.5 font-label text-label-sm ${fssaiPillClass(
                          app.fssai_status
                        )}`}
                      >
                        {app.fssai_status === 'VERIFIED'
                          ? `Verified${app.fssai_number ? ` · ${app.fssai_number.slice(0, 7)}` : ''}`
                          : app.fssai_status === 'EXPIRED'
                          ? 'Expired'
                          : 'Doc Pending'}
                      </span>
                    </td>
                    <td className="px-gutter-md py-3.5">
                      <span
                        className={`rounded-full px-2.5 py-0.5 font-label text-label-sm ${statusPillClass(
                          app.status
                        )}`}
                      >
                        {statusLabel(app.status)}
                      </span>
                    </td>
                    <td className="px-gutter-md py-3.5">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setSelected(app);
                            setReviewNotes(app.reviewer_notes || '');
                          }}
                          title="View application"
                          aria-label="View application"
                          className="rounded-md border border-light-outline-variant p-1.5 text-light-on-surface hover:bg-light-surface-container-low"
                        >
                          <Eye className="h-[18px] w-[18px]" />
                        </button>
                        {app.status !== 'APPROVED' && (
                          <button
                            type="button"
                            disabled={busyId === app.id}
                            onClick={() => handleAction(app, 'APPROVED')}
                            title="Approve"
                            aria-label="Approve application"
                            className="rounded-md bg-light-primary p-1.5 text-light-on-primary hover:bg-light-primary-container disabled:opacity-50"
                          >
                            <Check className="h-[18px] w-[18px]" />
                          </button>
                        )}
                        {app.status !== 'REJECTED' && (
                          <button
                            type="button"
                            disabled={busyId === app.id}
                            onClick={() => handleAction(app, 'REJECTED')}
                            title="Reject"
                            aria-label="Reject application"
                            className="rounded-md bg-light-error-container p-1.5 text-light-on-error-container hover:opacity-90 disabled:opacity-50"
                          >
                            <X className="h-[18px] w-[18px]" />
                          </button>
                        )}
                        {app.status === 'PENDING' && (
                          <button
                            type="button"
                            disabled={busyId === app.id}
                            onClick={() => handleAction(app, 'INFO_REQUESTED')}
                            title="Request additional info"
                            aria-label="Request additional information"
                            className="rounded-md bg-warm-tint p-1.5 text-light-secondary hover:opacity-90 disabled:opacity-50"
                          >
                            <HelpCircle className="h-[18px] w-[18px]" />
                          </button>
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

      {/* Application Detail Modal */}
      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-light-inverse-surface/50 p-4">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl border border-light-outline-variant/60 bg-light-surface-container-lowest p-gutter-lg shadow-xl">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="font-headline text-headline-md text-light-on-surface">
                  {selected.business_name}
                </h2>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  Submitted {formatShortDate(selected.created_at)}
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

            <dl className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-md bg-light-surface-container-low p-3">
                <dt className="font-label text-label-sm text-light-on-surface-variant">Owner</dt>
                <dd className="font-body text-body-md text-light-on-surface">{selected.owner_name}</dd>
              </div>
              <div className="rounded-md bg-light-surface-container-low p-3">
                <dt className="font-label text-label-sm text-light-on-surface-variant">Phone</dt>
                <dd className="font-body text-body-md text-light-on-surface tabular-nums">{selected.phone}</dd>
              </div>
              <div className="rounded-md bg-light-surface-container-low p-3">
                <dt className="font-label text-label-sm text-light-on-surface-variant">Email</dt>
                <dd className="truncate font-body text-body-md text-light-on-surface">{selected.email || '—'}</dd>
              </div>
              <div className="rounded-md bg-light-surface-container-low p-3">
                <dt className="font-label text-label-sm text-light-on-surface-variant">FSSAI Number</dt>
                <dd className="font-mono text-mono-sm text-light-on-surface tabular-nums">
                  {selected.fssai_number || 'Not provided'}
                </dd>
              </div>
              <div className="rounded-md bg-light-surface-container-low p-3 sm:col-span-2">
                <dt className="font-label text-label-sm text-light-on-surface-variant">Location</dt>
                <dd className="font-body text-body-md text-light-on-surface">{selected.location_text}</dd>
              </div>
            </dl>

            <div className="mt-4">
              <label
                htmlFor="app-review-notes"
                className="mb-1.5 block font-label text-label-md text-light-on-surface"
              >
                Reviewer notes
              </label>
              <textarea
                id="app-review-notes"
                rows={3}
                value={reviewNotes}
                onChange={(e) => setReviewNotes(e.target.value)}
                placeholder="Add verification notes or requested documents..."
                className="input-stitch"
              />
            </div>

            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                disabled={busyId === selected.id}
                onClick={() => handleAction(selected, 'INFO_REQUESTED', reviewNotes)}
                className="btn-stitch-secondary"
              >
                Request Info
              </button>
              <button
                type="button"
                disabled={busyId === selected.id}
                onClick={() => handleAction(selected, 'REJECTED', reviewNotes)}
                className="inline-flex items-center justify-center rounded-full bg-light-error-container px-gutter-md py-2 font-label text-label-lg text-light-on-error-container hover:opacity-90"
              >
                Reject
              </button>
              <button
                type="button"
                disabled={busyId === selected.id}
                onClick={() => handleAction(selected, 'APPROVED', reviewNotes)}
                className="btn-stitch-primary"
              >
                Approve Partner
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
