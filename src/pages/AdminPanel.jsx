import React, { useEffect, useState } from 'react';
import {
  ShieldCheck,
  MapPin,
  AlertTriangle,
  QrCode,
  TrendingUp,
  CheckSquare,
  Square,
  Clock,
  Power,
  Plus,
  Download,
  Printer,
  RotateCcw,
  X,
} from 'lucide-react';
import StallMap from '../components/StallMap';
import QrStandeeModal from '../components/QrStandeeModal';
import BulkQrPrintModal from '../components/BulkQrPrintModal';
import { evaluateDeadManSwitch, evaluateHygieneRenewal } from '../services/automationEngine';
import { downloadCsv } from '../utils/csv';
import { MENU_TEMPLATES } from '../data/mockStalls';

const HYGIENE_KEYS = [
  { key: 'gloves', label: 'Food-Grade Gloves' },
  { key: 'coveredPrep', label: 'Covered Prep' },
  { key: 'cleanPackaging', label: 'Clean Packaging' },
  { key: 'fssaiVerified', label: 'Verified FSSAI' },
];

export default function AdminPanel({
  stalls,
  passes,
  zone,
  onUpdateZone,
  onUpdateStallAdmin,
  onForceCloseStall,
  onAddStall,
  onResetDemoData,
}) {
  const [qrStall, setQrStall] = useState(null);
  const [showBulkQr, setShowBulkQr] = useState(false);
  const [showAddStall, setShowAddStall] = useState(false);
  const [draftZone, setDraftZone] = useState(zone);
  const [newStallDraft, setNewStallDraft] = useState({
    name: '',
    landmark: '',
    category: 'budget',
    upiId: '',
    phone: '',
    fssaiNumber: '',
    closingTime: '10:30 AM',
    slotCapacity: 15,
  });

  const handleExportPilotCsv = () => {
    const today = new Date().toISOString().slice(0, 10);
    const headers = [
      'Stall ID',
      'Name',
      'Category',
      'Approval Status',
      'Verified Clean',
      'FSSAI',
      'UPI ID',
      'Open Now',
      'Rain Mode',
      'Prepared',
      'Sold',
      'Remaining',
      'Saved via Clear-Out',
    ];
    const rows = stalls.map((s) => {
      const prep = s.items.reduce((a, i) => a + (i.prepared || 0), 0);
      const rem = s.items.reduce((a, i) => a + (i.stock || 0), 0);
      const sold = s.items.reduce(
        (a, i) =>
          a +
          (typeof i.sold === 'number'
            ? i.sold
            : Math.max(0, (i.prepared || 0) - (i.stock || 0) - (i.walkInBuffer || 0))),
        0
      );
      return [
        s.id,
        s.name,
        s.category,
        s.approvalStatus || 'ACTIVE',
        s.verifiedClean ? 'YES' : 'NO',
        s.fssaiNumber || '',
        s.upiId || '',
        s.isOpen ? 'OPEN' : 'CLOSED',
        s.rainMode || 'NORMAL',
        prep,
        sold,
        rem,
        s.clearOutSavedCount || 0,
      ];
    });
    downloadCsv(`protidesk-pilot-metrics-${today}.csv`, headers, rows);
  };

  const handleCreateStall = (e) => {
    e.preventDefault();
    if (!newStallDraft.name.trim() || !onAddStall) return;
    const starter = MENU_TEMPLATES[newStallDraft.category === 'budget' ? 0 : 2];
    const id = `stall-${Date.now().toString(36)}`;
    onAddStall({
      id,
      name: newStallDraft.name.trim(),
      landmark: newStallDraft.landmark.trim() || zone.name,
      category: newStallDraft.category,
      approvalStatus: 'PENDING',
      fssaiNumber: newStallDraft.fssaiNumber.trim(),
      verifiedClean: false,
      hygieneLastCheckedAt: null,
      hygieneChecks: {
        gloves: false,
        coveredPrep: false,
        cleanPackaging: false,
        fssaiVerified: Boolean(newStallDraft.fssaiNumber.trim()),
      },
      isOpen: false,
      emergencyClosed: false,
      rainMode: 'NORMAL',
      clearOutActive: false,
      lat: Number((zone.centerLat + (Math.random() - 0.5) * 0.002).toFixed(5)),
      lng: Number((zone.centerLng + (Math.random() - 0.5) * 0.002).toFixed(5)),
      scheduledOpenTime: '07:00 AM',
      closingTime: newStallDraft.closingTime.trim() || '10:30 AM',
      lastCheckinAt: null,
      slotCapacity: Math.max(1, Number(newStallDraft.slotCapacity) || 15),
      upiId: newStallDraft.upiId.trim() || `${id}@upi`,
      phone: newStallDraft.phone.trim(),
      clearOutSavedCount: 0,
      items: [
        {
          id: `item-${Date.now()}`,
          ...starter,
          stock: Math.max(0, starter.prepared - starter.walkInBuffer),
          sold: 0,
        },
      ],
    });
    setNewStallDraft({
      name: '',
      landmark: '',
      category: 'budget',
      upiId: '',
      phone: '',
      fssaiNumber: '',
      closingTime: '10:30 AM',
      slotCapacity: 15,
    });
    setShowAddStall(false);
  };

  useEffect(() => {
    setDraftZone(zone);
  }, [zone]);

  const totalPrepared = stalls.reduce(
    (sum, s) => sum + s.items.reduce((is, i) => is + (i.prepared || 0), 0),
    0
  );
  const totalRemaining = stalls.reduce(
    (sum, s) => sum + s.items.reduce((is, i) => is + (i.stock || 0), 0),
    0
  );
  const totalSold = stalls.reduce(
    (sum, s) =>
      sum +
      s.items.reduce(
        (is, i) =>
          is +
          (typeof i.sold === 'number'
            ? i.sold
            : Math.max(0, (i.prepared || 0) - (i.stock || 0) - (i.walkInBuffer || 0))),
        0
      ),
    0
  );
  const totalUnsoldSaved = stalls.reduce(
    (sum, s) => sum + (s.clearOutSavedCount || 0),
    0
  );
  const totalGrossRevenue = stalls.reduce(
    (sum, s) =>
      sum +
      s.items.reduce((is, i) => {
        const sold =
          typeof i.sold === 'number'
            ? i.sold
            : Math.max(0, (i.prepared || 0) - (i.stock || 0) - (i.walkInBuffer || 0));
        return is + sold * (i.price || 0);
      }, 0),
    0
  );
  const totalPrepCost = stalls.reduce(
    (sum, s) =>
      sum +
      s.items.reduce(
        (is, i) =>
          is +
          (i.prepared || 0) *
            (typeof i.unitCost === 'number' ? i.unitCost : Math.round((i.price || 0) * 0.55)),
        0
      ),
    0
  );
  const totalNetProfit = totalGrossRevenue - totalPrepCost;
  const activePasses = passes.filter((p) => p.status === 'ACTIVE').length;

  const staleStalls = stalls.filter((s) => evaluateDeadManSwitch(s).isStale);

  const handleSaveZone = (e) => {
    e.preventDefault();
    const lat = Number(draftZone.centerLat);
    const lng = Number(draftZone.centerLng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      return;
    }
    onUpdateZone({
      ...draftZone,
      name: draftZone.name?.trim() || 'Target Zone',
      centerLat: lat,
      centerLng: lng,
      radiusMeters: Math.max(100, Math.min(5000, Number(draftZone.radiusMeters) || 500)),
    });
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-wide text-pd-tertiary">
            Zone Ops &amp; Pilot Metrics
          </span>
          <h2 className="font-headline text-2xl font-bold text-pd-ink">
            ProtiDesk Admin Panel
          </h2>
        </div>

        <div className="flex flex-wrap gap-1.5">
          <button
            onClick={() => setShowAddStall(true)}
            className="inline-flex items-center gap-1 rounded-full bg-pd-primary px-3.5 py-2 text-xs font-semibold text-pd-on-primary hover:bg-pd-primary-container"
          >
            <Plus className="h-3.5 w-3.5" /> Add Stall
          </button>
          <button
            onClick={() => setShowBulkQr(true)}
            className="inline-flex items-center gap-1 rounded-full border border-pd-outline-variant bg-pd-surface-lowest px-3 py-2 text-xs font-semibold text-pd-ink hover:bg-pd-surface-low"
          >
            <Printer className="h-3.5 w-3.5 text-pd-primary" /> Bulk QR
          </button>
          <button
            onClick={handleExportPilotCsv}
            className="inline-flex items-center gap-1 rounded-full border border-pd-outline-variant bg-pd-surface-lowest px-3 py-2 text-xs font-semibold text-pd-ink hover:bg-pd-surface-low"
          >
            <Download className="h-3.5 w-3.5 text-pd-secondary" /> CSV
          </button>
          {onResetDemoData && (
            <button
              onClick={() => {
                if (window.confirm('Reset all local demo stalls, orders, and passes to defaults?')) {
                  onResetDemoData();
                }
              }}
              className="inline-flex items-center gap-1 rounded-full border border-pd-error/30 bg-pd-error-container px-3 py-2 text-xs font-semibold text-pd-on-error-container hover:opacity-90"
              title="Reset local demo state"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Reset
            </button>
          )}
        </div>
      </div>

      {/* Platform-Wide Waste Reduction & Order Dashboard */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="rounded-2xl border border-pd-outline-variant bg-pd-surface-lowest p-3.5 shadow-sm">
          <p className="text-[11px] font-semibold text-pd-ink-muted">Bowls Prepared</p>
          <p className="mt-1 font-mono text-2xl font-bold text-pd-ink tabular-nums">
            {totalPrepared}
          </p>
        </div>
        <div className="rounded-2xl border border-pd-secondary/30 bg-pd-secondary-container/40 p-3.5 shadow-sm">
          <p className="text-[11px] font-semibold text-pd-on-secondary-container">
            Total Sold
          </p>
          <p className="mt-1 font-mono text-2xl font-bold text-pd-on-secondary-container tabular-nums">
            {totalSold}
          </p>
        </div>
        <div className="rounded-2xl border border-pd-primary/25 bg-pd-surface-container p-3.5 shadow-sm">
          <p className="text-[11px] font-semibold text-pd-primary">Saved (Clear-Out)</p>
          <p className="mt-1 font-mono text-2xl font-bold text-pd-primary tabular-nums">
            {totalUnsoldSaved}
          </p>
        </div>
        <div className="rounded-2xl border border-pd-tertiary/25 bg-pd-tertiary/10 p-3.5 shadow-sm">
          <p className="text-[11px] font-semibold text-pd-tertiary">Active Passes</p>
          <p className="mt-1 font-mono text-2xl font-bold text-pd-tertiary tabular-nums">
            {activePasses}
          </p>
        </div>
      </div>

      {/* Platform-Wide P&L Progress Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-pd-outline-variant bg-pd-surface-low px-4 py-3 shadow-sm">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wide text-pd-ink-muted">
            Stall Financial Progress (Today)
          </p>
          <p className="font-mono text-xs text-pd-ink tabular-nums">
            Gross Revenue: <strong>₹{totalGrossRevenue}</strong> · Prep Cost:{' '}
            <strong>₹{totalPrepCost}</strong>
          </p>
        </div>
        <span
          className={`rounded-full px-3 py-1 font-mono text-xs font-bold tabular-nums ${
            totalNetProfit >= 0
              ? 'bg-pd-secondary-container text-pd-on-secondary-container'
              : 'bg-pd-error-container text-pd-on-error-container'
          }`}
        >
          {totalNetProfit >= 0
            ? `Net +₹${totalNetProfit}`
            : `Net -₹${Math.abs(totalNetProfit)}`}
        </span>
      </div>

      {/* Dead-Man's Switch Monitor */}
      <div className="rounded-2xl border border-pd-warning/40 bg-amber-50 p-4 shadow-sm">
        <h3 className="flex items-center gap-2 font-headline text-sm font-bold text-amber-950">
          <AlertTriangle className="h-4 w-4 text-pd-warning" />
          Dead-Man&apos;s Switch Monitor (&gt;30 min missed check-in)
        </h3>
        {staleStalls.length === 0 ? (
          <p className="mt-2 text-xs font-medium text-pd-secondary">
            All open stalls checked in within the last 30 minutes.
          </p>
        ) : (
          <div className="mt-2.5 space-y-2">
            {staleStalls.map((s) => {
              const { minsSinceCheckin: minsAgo } = evaluateDeadManSwitch(s);
              return (
                <div
                  key={s.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-pd-surface-lowest p-3"
                >
                  <div>
                    <p className="text-sm font-bold text-pd-ink">{s.name}</p>
                    <p className="flex items-center gap-1 text-xs text-amber-900">
                      <Clock className="h-3.5 w-3.5" />
                      Scheduled {s.scheduledOpenTime} · Last check-in:{' '}
                      {minsAgo !== null ? `${minsAgo} min ago` : 'Never'}
                    </p>
                  </div>
                  <button
                    onClick={() => onForceCloseStall(s.id)}
                    className="inline-flex items-center gap-1 rounded-full bg-pd-error px-3.5 py-1.5 text-xs font-bold text-white hover:opacity-90"
                  >
                    <Power className="h-3.5 w-3.5" /> Mark Closed
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Hyperlocal Zone & Geofence Manager */}
      <div className="rounded-2xl border border-pd-outline-variant bg-pd-surface-lowest p-4 shadow-sm">
        <h3 className="flex items-center gap-2 font-headline text-base font-bold text-pd-ink">
          <MapPin className="h-4 w-4 text-pd-primary" /> Hyperlocal Zone &amp; Geofence
          Manager
        </h3>
        <form onSubmit={handleSaveZone} className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-4">
          <input
            type="text"
            value={draftZone.name}
            onChange={(e) => setDraftZone({ ...draftZone, name: e.target.value })}
            placeholder="Zone name"
            className="rounded-xl border border-pd-outline-variant bg-pd-surface-low px-3 py-2 text-xs font-semibold text-pd-ink sm:col-span-2"
          />
          <input
            type="number"
            step="0.0001"
            value={draftZone.centerLat}
            onChange={(e) => setDraftZone({ ...draftZone, centerLat: e.target.value })}
            placeholder="Center Lat"
            className="rounded-xl border border-pd-outline-variant bg-pd-surface-low px-2.5 py-2 font-mono text-xs text-pd-ink"
          />
          <input
            type="number"
            step="0.0001"
            value={draftZone.centerLng}
            onChange={(e) => setDraftZone({ ...draftZone, centerLng: e.target.value })}
            placeholder="Center Lng"
            className="rounded-xl border border-pd-outline-variant bg-pd-surface-low px-2.5 py-2 font-mono text-xs text-pd-ink"
          />
          <div className="flex items-center gap-2 sm:col-span-4">
            <label className="text-xs font-semibold text-pd-ink-muted">Radius (m):</label>
            <input
              type="number"
              min={100}
              max={5000}
              step={50}
              value={draftZone.radiusMeters}
              onChange={(e) => setDraftZone({ ...draftZone, radiusMeters: e.target.value })}
              className="w-24 rounded-xl border border-pd-outline-variant bg-pd-surface-low px-2.5 py-1.5 font-mono text-xs font-bold text-pd-ink"
            />
            <button
              type="submit"
              className="ml-auto rounded-full bg-pd-primary px-4 py-1.5 text-xs font-semibold text-pd-on-primary hover:bg-pd-primary-container"
            >
              Update Geofence
            </button>
          </div>
        </form>

        <div className="mt-3">
          <StallMap stalls={stalls} zone={zone} heightClass="h-[240px]" />
        </div>
      </div>

      {/* Stall Approval & Verified Clean Stall Checklist */}
      <div className="space-y-3">
        <h3 className="flex items-center gap-2 font-headline text-base font-bold text-pd-ink">
          <TrendingUp className="h-4 w-4 text-pd-primary" /> Stall Approval &amp; Hygiene
          Audit ({stalls.length})
        </h3>

        {stalls.map((stall) => {
          const checks = stall.hygieneChecks || {
            gloves: false,
            coveredPrep: false,
            cleanPackaging: false,
            fssaiVerified: false,
          };
          const hygieneRenewal = evaluateHygieneRenewal(stall);

          return (
            <div
              key={stall.id}
              className="rounded-2xl border border-pd-outline-variant bg-pd-surface-lowest p-4 shadow-sm"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <h4 className="font-headline text-base font-bold text-pd-ink">
                      {stall.name}
                    </h4>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                        stall.category === 'budget'
                          ? 'bg-pd-surface-container text-pd-primary'
                          : 'bg-pd-tertiary/10 text-pd-tertiary'
                      }`}
                    >
                      {stall.category === 'budget' ? '₹50–₹80 Budget' : 'Oats & Bowls Pop-Up'}
                    </span>
                  </div>
                  <p className="text-xs text-pd-ink-muted">{stall.landmark}</p>
                  <p className="mt-0.5 font-mono text-[11px] text-pd-ink-muted">
                    UPI: {stall.upiId}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <select
                    value={stall.approvalStatus || 'ACTIVE'}
                    onChange={(e) =>
                      onUpdateStallAdmin(stall.id, { approvalStatus: e.target.value })
                    }
                    className={`rounded-full border px-3 py-1.5 text-xs font-bold ${
                      stall.approvalStatus === 'ACTIVE'
                        ? 'border-pd-secondary/40 bg-pd-secondary-container/50 text-pd-on-secondary-container'
                        : stall.approvalStatus === 'SUSPENDED'
                        ? 'border-pd-error/40 bg-pd-error-container text-pd-on-error-container'
                        : 'border-amber-300 bg-amber-50 text-amber-900'
                    }`}
                  >
                    <option value="PENDING">Pending</option>
                    <option value="ACTIVE">Active</option>
                    <option value="SUSPENDED">Suspended</option>
                  </select>

                  <button
                    onClick={() => setQrStall(stall)}
                    className="inline-flex items-center gap-1 rounded-full border border-pd-outline-variant bg-pd-surface-low px-3 py-1.5 text-xs font-semibold text-pd-ink hover:bg-pd-surface-container"
                  >
                    <QrCode className="h-3.5 w-3.5 text-pd-primary" /> QR
                  </button>
                </div>
              </div>

              <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                <label className="text-xs font-semibold text-pd-ink-muted">
                  FSSAI Registration No.
                  <input
                    type="text"
                    value={stall.fssaiNumber || ''}
                    onChange={(e) =>
                      onUpdateStallAdmin(stall.id, { fssaiNumber: e.target.value })
                    }
                    placeholder="Enter 14-digit FSSAI"
                    className="mt-1 w-full rounded-xl border border-pd-outline-variant bg-pd-surface-low px-3 py-1.5 font-mono text-xs text-pd-ink"
                  />
                </label>

                <div className="flex items-end">
                  <button
                    onClick={() =>
                      onUpdateStallAdmin(stall.id, {
                        verifiedClean: !stall.verifiedClean,
                      })
                    }
                    className={`flex w-full items-center justify-center gap-1.5 rounded-full px-3 py-2 text-xs font-bold transition ${
                      stall.verifiedClean
                        ? 'bg-pd-secondary text-white hover:opacity-90'
                        : 'border border-pd-outline-variant bg-pd-surface-low text-pd-ink hover:bg-pd-surface-container'
                    }`}
                  >
                    <ShieldCheck className="h-4 w-4" />
                    {stall.verifiedClean
                      ? 'Verified Clean Stall: ON'
                      : 'Mark Verified Clean'}
                  </button>
                </div>
              </div>

              {/* Weekly Hygiene Check */}
              <div className="mt-3 border-t border-pd-outline-variant/60 pt-2.5">
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <p className="text-[11px] font-bold uppercase tracking-wide text-pd-ink-muted">
                    Weekly Hygiene Check
                  </p>
                  {hygieneRenewal.isDue && (
                    <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                      Renewal due
                      {hygieneRenewal.daysAgo !== null ? ` (${hygieneRenewal.daysAgo}d)` : ''}
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {HYGIENE_KEYS.map(({ key, label }) => {
                    const checked = Boolean(checks[key]);
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() =>
                          onUpdateStallAdmin(stall.id, {
                            hygieneChecks: { ...checks, [key]: !checked },
                            hygieneLastCheckedAt: new Date().toISOString(),
                          })
                        }
                        className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-2 text-left text-[11px] font-semibold transition ${
                          checked
                            ? 'border-pd-secondary/40 bg-pd-secondary-container/40 text-pd-on-secondary-container'
                            : 'border-pd-outline-variant bg-pd-surface-low text-pd-ink-muted'
                        }`}
                      >
                        {checked ? (
                          <CheckSquare className="h-3.5 w-3.5 shrink-0 text-pd-secondary" />
                        ) : (
                          <Square className="h-3.5 w-3.5 shrink-0 text-pd-outline" />
                        )}
                        <span className="truncate">{label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {showAddStall && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-pd-ink/50 p-2 sm:items-center sm:p-4">
          <form
            onSubmit={handleCreateStall}
            className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-3xl border border-pd-outline-variant bg-pd-surface-lowest p-5 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-headline text-lg font-bold text-pd-ink">
                Onboard New Street Stall
              </h3>
              <button
                type="button"
                onClick={() => setShowAddStall(false)}
                className="rounded-full p-1.5 text-pd-ink-muted hover:bg-pd-surface-low"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="mt-3 space-y-2.5 text-xs">
              <label className="block font-semibold text-pd-ink-muted">
                Stall Name *
                <input
                  required
                  value={newStallDraft.name}
                  onChange={(e) =>
                    setNewStallDraft({ ...newStallDraft, name: e.target.value })
                  }
                  placeholder="e.g. Mahesh Sprouts & Eggs Cart"
                  className="mt-1 w-full rounded-xl border border-pd-outline-variant bg-pd-surface-low px-3 py-2 text-sm text-pd-ink"
                />
              </label>
              <label className="block font-semibold text-pd-ink-muted">
                Landmark / Gate *
                <input
                  required
                  value={newStallDraft.landmark}
                  onChange={(e) =>
                    setNewStallDraft({ ...newStallDraft, landmark: e.target.value })
                  }
                  placeholder="e.g. Outside Tech Park Gate 4"
                  className="mt-1 w-full rounded-xl border border-pd-outline-variant bg-pd-surface-low px-3 py-2 text-sm text-pd-ink"
                />
              </label>
              <div className="grid grid-cols-2 gap-2">
                <label className="block font-semibold text-pd-ink-muted">
                  Category
                  <select
                    value={newStallDraft.category}
                    onChange={(e) =>
                      setNewStallDraft({ ...newStallDraft, category: e.target.value })
                    }
                    className="mt-1 w-full rounded-xl border border-pd-outline-variant bg-pd-surface-low px-3 py-2 text-sm text-pd-ink"
                  >
                    <option value="budget">₹50–₹80 Budget</option>
                    <option value="popup">Oats &amp; Bowls Pop-Up</option>
                  </select>
                </label>
                <label className="block font-semibold text-pd-ink-muted">
                  Closing Time
                  <input
                    value={newStallDraft.closingTime}
                    onChange={(e) =>
                      setNewStallDraft({ ...newStallDraft, closingTime: e.target.value })
                    }
                    className="mt-1 w-full rounded-xl border border-pd-outline-variant bg-pd-surface-low px-3 py-2 font-mono text-sm text-pd-ink"
                  />
                </label>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label className="block font-semibold text-pd-ink-muted">
                  Vendor UPI ID
                  <input
                    value={newStallDraft.upiId}
                    onChange={(e) =>
                      setNewStallDraft({ ...newStallDraft, upiId: e.target.value })
                    }
                    placeholder="name@upi"
                    className="mt-1 w-full rounded-xl border border-pd-outline-variant bg-pd-surface-low px-3 py-2 font-mono text-xs text-pd-ink"
                  />
                </label>
                <label className="block font-semibold text-pd-ink-muted">
                  WhatsApp Phone
                  <input
                    value={newStallDraft.phone}
                    onChange={(e) =>
                      setNewStallDraft({ ...newStallDraft, phone: e.target.value })
                    }
                    placeholder="919876543210"
                    className="mt-1 w-full rounded-xl border border-pd-outline-variant bg-pd-surface-low px-3 py-2 font-mono text-xs text-pd-ink"
                  />
                </label>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label className="block font-semibold text-pd-ink-muted">
                  FSSAI No. (Optional)
                  <input
                    value={newStallDraft.fssaiNumber}
                    onChange={(e) =>
                      setNewStallDraft({ ...newStallDraft, fssaiNumber: e.target.value })
                    }
                    placeholder="14-digit FSSAI"
                    className="mt-1 w-full rounded-xl border border-pd-outline-variant bg-pd-surface-low px-3 py-2 font-mono text-xs text-pd-ink"
                  />
                </label>
                <label className="block font-semibold text-pd-ink-muted">
                  Slot Cap (Trays)
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={newStallDraft.slotCapacity}
                    onChange={(e) =>
                      setNewStallDraft({
                        ...newStallDraft,
                        slotCapacity: e.target.value,
                      })
                    }
                    className="mt-1 w-full rounded-xl border border-pd-outline-variant bg-pd-surface-low px-3 py-2 font-mono text-sm font-bold text-pd-ink"
                  />
                </label>
              </div>
            </div>
            <button
              type="submit"
              className="mt-4 w-full rounded-full bg-pd-primary py-3 text-sm font-bold text-pd-on-primary hover:bg-pd-primary-container"
            >
              Add Stall (Pending Review)
            </button>
          </form>
        </div>
      )}

      {showBulkQr && (
        <BulkQrPrintModal stalls={stalls} onClose={() => setShowBulkQr(false)} />
      )}

      {qrStall && <QrStandeeModal stall={qrStall} onClose={() => setQrStall(null)} />}
    </div>
  );
}
