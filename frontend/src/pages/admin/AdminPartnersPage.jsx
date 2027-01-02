import React, { useEffect, useMemo, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import {
  Plus,
  Printer,
  QrCode,
  Search,
  Store,
  X,
} from 'lucide-react';
import QrStandeeModal from '../../components/QrStandeeModal';
import BulkQrPrintModal from '../../components/BulkQrPrintModal';
import {
  DashboardLoading,
  DataStateNotice,
  EmptyStateCard,
} from '../../components/dashboard/DataStateNotice';
import {
  createAdminStall,
  fetchAdminPartnersAndStalls,
  updateStallAdminFields,
} from '../../services/dashboardService';

export default function AdminPartnersPage({ mode = 'partners' }) {
  const { setHeaderActions, realtimeTick = 0 } = useOutletContext() || {};
  const [rows, setRows] = useState([]);
  const [zones, setZones] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [filter, setFilter] = useState('ALL');
  const [query, setQuery] = useState('');
  const [detailStall, setDetailStall] = useState(null);
  const [qrStall, setQrStall] = useState(null);
  const [showBulkQr, setShowBulkQr] = useState(false);
  const [showAddModal, setShowAddModal] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [draft, setDraft] = useState({
    name: '',
    landmark: '',
    category: 'BUDGET_PROTEIN',
    upi_id: '',
    phone: '',
    fssai_number: '',
    closing_time: '10:30 AM',
    slot_capacity: 15,
    zone_id: '',
  });

  const load = async ({ silent = false } = {}) => {
    if (!silent) setLoading(true);
    setErrorMsg('');
    try {
      const res = await fetchAdminPartnersAndStalls();
      setRows(res.rows);
      setZones(res.zones);
      if (res.zones[0] && !draft.zone_id) {
        setDraft((prev) => ({ ...prev, zone_id: res.zones[0].id }));
      }
    } catch (err) {
      if (!silent) setErrorMsg(err.message || 'Could not load partners and stalls.');
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    setQuery('');
    setFilter('ALL');
  }, [mode]);

  useEffect(() => {
    load({ silent: realtimeTick > 0 });
  }, [realtimeTick]);

  useEffect(() => {
    setHeaderActions?.(
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setShowBulkQr(true)}
          className="hidden items-center gap-1.5 rounded-full border border-light-outline-variant bg-light-surface-container-lowest px-3.5 py-2 font-label text-label-md text-light-on-surface hover:bg-fresh-tint sm:inline-flex"
        >
          <Printer className="h-4 w-4 text-light-primary" /> Bulk QR
        </button>
        <button
          type="button"
          onClick={() => setShowAddModal(true)}
          className="inline-flex items-center gap-1.5 rounded-full bg-light-primary px-4 py-2 font-label text-label-md text-light-on-primary hover:bg-light-primary-container"
        >
          <Plus className="h-4 w-4" /> Add Stall
        </button>
      </div>
    );
    return () => setHeaderActions?.(null);
  }, [setHeaderActions]);

  const counts = useMemo(
    () => ({
      ALL: rows.length,
      ACTIVE: rows.filter((r) => r.approval_status === 'ACTIVE').length,
      PENDING: rows.filter((r) => r.approval_status === 'PENDING').length,
      SUSPENDED: rows.filter((r) => r.approval_status === 'SUSPENDED').length,
    }),
    [rows]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter((r) => {
      const matchStatus = filter === 'ALL' || r.approval_status === filter;
      const matchQuery =
        !q ||
        `${r.name} ${r.partnerName} ${r.landmark} ${r.zoneName}`.toLowerCase().includes(q);
      return matchStatus && matchQuery;
    });
  }, [rows, filter, query]);

  const handleToggleApproval = async (stall, nextStatus) => {
    setBusyId(stall.id);
    setErrorMsg('');
    try {
      const updated = await updateStallAdminFields(
        stall.id,
        {
          approval_status: nextStatus,
          ...(nextStatus === 'SUSPENDED' ? { is_open: false } : {}),
        },
        stall.vendor_id
      );
      setRows((prev) =>
        prev.map((r) =>
          r.id === stall.id
            ? {
                ...r,
                ...updated,
                partnerStatus:
                  nextStatus === 'ACTIVE'
                    ? 'APPROVED'
                    : nextStatus === 'SUSPENDED'
                    ? 'SUSPENDED'
                    : 'PENDING',
              }
            : r
        )
      );
      if (detailStall?.id === stall.id) {
        setDetailStall((prev) => ({ ...prev, ...updated }));
      }
    } catch (err) {
      setErrorMsg(err.message || 'Could not update stall status.');
    } finally {
      setBusyId(null);
    }
  };

  const handleCreateStall = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    try {
      const z = zones.find((x) => x.id === draft.zone_id);
      await createAdminStall({
        ...draft,
        lat: z?.center_lat || 12.9719,
        lng: z?.center_lng || 77.6412,
      });
      setShowAddModal(false);
      setDraft({
        name: '',
        landmark: '',
        category: 'BUDGET_PROTEIN',
        upi_id: '',
        phone: '',
        fssai_number: '',
        closing_time: '10:30 AM',
        slot_capacity: 15,
        zone_id: zones[0]?.id || '',
      });
      load();
    } catch (err) {
      setErrorMsg(err.message || 'Failed to add stall.');
    }
  };

  const qrAdapter = (s) => ({
    id: s.id,
    name: s.name,
    landmark: s.landmark || s.zoneName,
    upiId: s.upi_id || '',
    verifiedClean: Boolean(s.verified_clean),
    category: s.category === 'POPUP_BOWLS' ? 'popup' : 'budget',
  });

  if (loading) {
    return (
      <DashboardLoading
        label={mode === 'stalls' ? 'Loading stalls...' : 'Loading partners and stalls...'}
      />
    );
  }

  return (
    <>
      {errorMsg && <DataStateNotice type="error" title="Error" description={errorMsg} />}

      {/* Filters */}
      <div className="flex flex-col justify-between gap-gutter-md sm:flex-row sm:items-center">
        <div className="flex flex-wrap items-center gap-gutter-sm">
          {[
            { id: 'ALL', label: `All Stalls (${counts.ALL})` },
            { id: 'ACTIVE', label: `Active (${counts.ACTIVE})` },
            { id: 'PENDING', label: `Pending (${counts.PENDING})` },
            { id: 'SUSPENDED', label: `Suspended (${counts.SUSPENDED})` },
          ].map((pill) => (
            <button
              key={pill.id}
              type="button"
              onClick={() => setFilter(pill.id)}
              className={`rounded-full px-gutter-md py-2 font-label text-label-md transition-colors ${
                filter === pill.id
                  ? 'bg-light-primary text-light-on-primary'
                  : pill.id === 'SUSPENDED'
                  ? 'border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface hover:bg-light-error-container/40'
                  : 'border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface hover:bg-fresh-tint'
              }`}
            >
              {pill.label}
            </button>
          ))}
        </div>

        <label className="relative flex w-full items-center sm:w-72">
          <Search className="pointer-events-none absolute left-3 h-[18px] w-[18px] text-light-on-surface-variant" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter by stall or zone..."
            className="w-full rounded-full border border-light-outline-variant bg-light-surface-container-lowest py-2 pl-10 pr-gutter-md font-body text-body-md text-light-on-surface placeholder:text-light-outline focus:border-light-primary focus:outline-none focus:ring-2 focus:ring-light-primary/20"
          />
        </label>
      </div>

      {/* Partners & Stalls Table */}
      <section className="overflow-hidden rounded-lg border border-light-outline-variant/60 bg-light-surface-container-lowest shadow-sm">
        {filtered.length === 0 ? (
          <div className="p-gutter-md">
            <EmptyStateCard
              icon={Store}
              title="No stalls found"
              description="Add a new food stall or adjust the status filter above."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-light-surface-container bg-light-surface-container-low/60">
                  <th className="px-gutter-md py-3 font-label text-label-md text-light-on-surface-variant">Partner Details</th>
                  <th className="px-gutter-md py-3 font-label text-label-md text-light-on-surface-variant">Stall Name</th>
                  <th className="px-gutter-md py-3 font-label text-label-md text-light-on-surface-variant">Location</th>
                  <th className="px-gutter-md py-3 font-label text-label-md text-light-on-surface-variant">Stall Status</th>
                  <th className="px-gutter-md py-3 font-label text-label-md text-light-on-surface-variant">Hygiene Status</th>
                  <th className="px-gutter-md py-3 font-label text-label-md text-light-on-surface-variant">Availability</th>
                  <th className="px-gutter-md py-3 font-label text-label-md text-light-on-surface-variant">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-surface-container">
                {filtered.map((s) => (
                  <tr key={s.id}>
                    <td className="px-gutter-md py-3.5">
                      <p className="font-body text-body-md font-medium text-light-on-surface">
                        {s.partnerName}
                      </p>
                      <p className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
                        {s.partnerPhone}
                      </p>
                    </td>
                    <td className="px-gutter-md py-3.5 font-body text-body-md text-light-on-surface">
                      {s.name}
                    </td>
                    <td className="px-gutter-md py-3.5 font-body text-body-md text-light-on-surface-variant">
                      {s.landmark || s.zoneName}
                    </td>
                    <td className="px-gutter-md py-3.5">
                      <span
                        className={`rounded-full px-2.5 py-0.5 font-label text-label-sm ${
                          s.approval_status === 'ACTIVE'
                            ? 'bg-fresh-tint text-light-primary'
                            : s.approval_status === 'SUSPENDED'
                            ? 'bg-light-error-container text-light-on-error-container'
                            : 'bg-warm-tint text-light-secondary'
                        }`}
                      >
                        {s.approval_status === 'ACTIVE'
                          ? 'Active'
                          : s.approval_status === 'SUSPENDED'
                          ? 'Suspended'
                          : 'Pending'}
                      </span>
                    </td>
                    <td className="px-gutter-md py-3.5">
                      <span
                        className={`rounded-full px-2.5 py-0.5 font-label text-label-sm ${
                          s.verified_clean
                            ? 'bg-fresh-tint text-light-primary'
                            : s.approval_status === 'SUSPENDED'
                            ? 'bg-light-error-container text-light-on-error-container'
                            : 'bg-warm-tint text-light-secondary'
                        }`}
                      >
                        {s.verified_clean
                          ? `Verified${s.hygiene_score ? ` (${s.hygiene_score}%)` : ''}`
                          : s.approval_status === 'SUSPENDED'
                          ? 'Non-Compliant'
                          : 'Audit Due'}
                      </span>
                    </td>
                    <td
                      className={`px-gutter-md py-3.5 font-label text-label-md ${
                        s.is_open && !s.emergency_closed
                          ? 'text-light-primary'
                          : 'text-light-on-surface-variant'
                      }`}
                    >
                      {s.emergency_closed
                        ? 'Emergency Closed'
                        : s.approval_status === 'SUSPENDED'
                        ? 'Offline'
                        : s.is_open
                        ? 'Open now'
                        : 'Closed'}
                    </td>
                    <td className="px-gutter-md py-3.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setDetailStall(s)}
                          className="rounded-full border border-light-outline-variant px-3 py-1.5 font-label text-label-sm text-light-on-surface hover:bg-light-surface-container-low"
                        >
                          View details
                        </button>
                        <button
                          type="button"
                          onClick={() => setQrStall(qrAdapter(s))}
                          title="QR Standee"
                          className="inline-flex items-center justify-center rounded-full border border-light-outline-variant p-1.5 text-light-primary hover:bg-fresh-tint"
                        >
                          <QrCode className="h-4 w-4" />
                        </button>
                        {s.approval_status === 'ACTIVE' ? (
                          <button
                            type="button"
                            disabled={busyId === s.id}
                            onClick={() => handleToggleApproval(s, 'SUSPENDED')}
                            className="rounded-full bg-light-error-container px-3 py-1.5 font-label text-label-sm text-light-on-error-container hover:opacity-90 disabled:opacity-50"
                          >
                            Suspend
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={busyId === s.id}
                            onClick={() => handleToggleApproval(s, 'ACTIVE')}
                            className="rounded-full bg-light-primary px-3 py-1.5 font-label text-label-sm text-light-on-primary hover:bg-light-primary-container disabled:opacity-50"
                          >
                            Activate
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

      {/* Stall Details Modal */}
      {detailStall && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-light-inverse-surface/50 p-4">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl border border-light-outline-variant/60 bg-light-surface-container-lowest p-gutter-lg shadow-xl">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="font-headline text-headline-md text-light-on-surface">
                  {detailStall.name}
                </h2>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  {detailStall.landmark || detailStall.zoneName}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close stall details"
                onClick={() => setDetailStall(null)}
                className="rounded-full p-1.5 text-light-on-surface-variant hover:bg-light-surface-container-low"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <dl className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-md bg-light-surface-container-low p-3">
                <dt className="font-label text-label-sm text-light-on-surface-variant">Partner</dt>
                <dd className="font-body text-body-md text-light-on-surface">{detailStall.partnerName}</dd>
              </div>
              <div className="rounded-md bg-light-surface-container-low p-3">
                <dt className="font-label text-label-sm text-light-on-surface-variant">Contact</dt>
                <dd className="font-body text-body-md text-light-on-surface tabular-nums">{detailStall.partnerPhone}</dd>
              </div>
              <div className="rounded-md bg-light-surface-container-low p-3">
                <dt className="font-label text-label-sm text-light-on-surface-variant">UPI ID</dt>
                <dd className="font-mono text-mono-sm text-light-on-surface">{detailStall.upi_id || '—'}</dd>
              </div>
              <div className="rounded-md bg-light-surface-container-low p-3">
                <dt className="font-label text-label-sm text-light-on-surface-variant">FSSAI</dt>
                <dd className="font-mono text-mono-sm text-light-on-surface tabular-nums">{detailStall.fssai_number || '—'}</dd>
              </div>
              <div className="rounded-md bg-light-surface-container-low p-3">
                <dt className="font-label text-label-sm text-light-on-surface-variant">Slot Capacity</dt>
                <dd className="font-body text-body-md text-light-on-surface tabular-nums">{detailStall.slot_capacity || 15} orders/slot</dd>
              </div>
              <div className="rounded-md bg-light-surface-container-low p-3">
                <dt className="font-label text-label-sm text-light-on-surface-variant">Rain Mode</dt>
                <dd className="font-body text-body-md text-light-on-surface">{detailStall.rain_mode || 'NORMAL'}</dd>
              </div>
            </dl>

            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => setQrStall(qrAdapter(detailStall))}
                className="btn-stitch-tertiary"
              >
                <QrCode className="h-4 w-4" /> Print QR
              </button>
              <button
                type="button"
                onClick={() => setDetailStall(null)}
                className="btn-stitch-primary"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add Stall Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-light-inverse-surface/50 p-4">
          <form
            onSubmit={handleCreateStall}
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl border border-light-outline-variant/60 bg-light-surface-container-lowest p-gutter-lg shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-headline text-headline-md text-light-on-surface">
                Add New Food Stall
              </h2>
              <button
                type="button"
                aria-label="Close add stall modal"
                onClick={() => setShowAddModal(false)}
                className="rounded-full p-1.5 text-light-on-surface-variant hover:bg-light-surface-container-low"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-gutter-md sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="mb-1 block font-label text-label-md text-light-on-surface">Stall Name *</label>
                <input
                  required
                  value={draft.name}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                  placeholder="e.g. Millet Magic Cart"
                  className="input-stitch"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block font-label text-label-md text-light-on-surface">Landmark / Address *</label>
                <input
                  required
                  value={draft.landmark}
                  onChange={(e) => setDraft({ ...draft, landmark: e.target.value })}
                  placeholder="e.g. Indiranagar 100ft Road"
                  className="input-stitch"
                />
              </div>
              <div>
                <label className="mb-1 block font-label text-label-md text-light-on-surface">Category</label>
                <select
                  value={draft.category}
                  onChange={(e) => setDraft({ ...draft, category: e.target.value })}
                  className="input-stitch"
                >
                  <option value="BUDGET_PROTEIN">Budget Protein</option>
                  <option value="POPUP_BOWLS">Oats &amp; Bowls Pop-Up</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block font-label text-label-md text-light-on-surface">Zone</label>
                <select
                  value={draft.zone_id}
                  onChange={(e) => setDraft({ ...draft, zone_id: e.target.value })}
                  className="input-stitch"
                >
                  <option value="">Unassigned</option>
                  {zones.map((z) => (
                    <option key={z.id} value={z.id}>
                      {z.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block font-label text-label-md text-light-on-surface">UPI ID</label>
                <input
                  value={draft.upi_id}
                  onChange={(e) => setDraft({ ...draft, upi_id: e.target.value })}
                  placeholder="stall@upi"
                  className="input-stitch font-mono"
                />
              </div>
              <div>
                <label className="mb-1 block font-label text-label-md text-light-on-surface">FSSAI Number</label>
                <input
                  value={draft.fssai_number}
                  onChange={(e) => setDraft({ ...draft, fssai_number: e.target.value })}
                  placeholder="14-digit FSSAI"
                  className="input-stitch font-mono"
                />
              </div>
              <div>
                <label className="mb-1 block font-label text-label-md text-light-on-surface">Phone</label>
                <input
                  value={draft.phone}
                  onChange={(e) => setDraft({ ...draft, phone: e.target.value })}
                  placeholder="+91 98450 11209"
                  className="input-stitch tabular-nums"
                />
              </div>
              <div>
                <label className="mb-1 block font-label text-label-md text-light-on-surface">Slot Capacity</label>
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={draft.slot_capacity}
                  onChange={(e) => setDraft({ ...draft, slot_capacity: e.target.value })}
                  className="input-stitch tabular-nums"
                />
              </div>
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={() => setShowAddModal(false)} className="btn-stitch-tertiary">
                Cancel
              </button>
              <button type="submit" className="btn-stitch-primary">
                Create Stall (Pending)
              </button>
            </div>
          </form>
        </div>
      )}

      {showBulkQr && (
        <BulkQrPrintModal stalls={rows.map(qrAdapter)} onClose={() => setShowBulkQr(false)} />
      )}
      {qrStall && <QrStandeeModal stall={qrStall} onClose={() => setQrStall(null)} />}
    </>
  );
}
