import React, { useState } from 'react';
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
} from 'lucide-react';
import StallMap from '../components/StallMap';
import QrStandeeModal from '../components/QrStandeeModal';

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
}) {
  const [qrStall, setQrStall] = useState(null);
  const [draftZone, setDraftZone] = useState(zone);

  // Aggregate waste reduction & order metrics
  const totalPrepared = stalls.reduce(
    (sum, s) => sum + s.items.reduce((is, i) => is + (i.prepared || 0), 0),
    0
  );
  const totalRemaining = stalls.reduce(
    (sum, s) => sum + s.items.reduce((is, i) => is + (i.stock || 0), 0),
    0
  );
  const totalSold = Math.max(0, totalPrepared - totalRemaining);
  const totalUnsoldSaved = stalls.reduce(
    (sum, s) => sum + (s.clearOutSavedCount || 0),
    0
  );
  const activePasses = passes.filter((p) => p.status === 'ACTIVE').length;

  // Dead-Man's Switch: flag open stalls that haven't checked in within 30 mins
  const nowMs = Date.now();
  const staleStalls = stalls.filter((s) => {
    if (!s.isOpen) return false;
    if (!s.lastCheckinAt) return true;
    const minsAgo = (nowMs - new Date(s.lastCheckinAt).getTime()) / 60000;
    return minsAgo > 30;
  });

  const handleSaveZone = (e) => {
    e.preventDefault();
    onUpdateZone({
      ...draftZone,
      centerLat: Number(draftZone.centerLat),
      centerLng: Number(draftZone.centerLng),
      radiusMeters: Math.max(100, Number(draftZone.radiusMeters) || 500),
    });
  };

  return (
    <div className="space-y-5">
      <div>
        <span className="text-[11px] font-bold uppercase tracking-wide text-indigo-700">
          Zone Operations Console
        </span>
        <h2 className="text-xl font-black text-slate-900">ProtiDesk Admin Panel</h2>
      </div>

      {/* Platform-Wide Waste Reduction & Order Dashboard */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
          <p className="text-[11px] font-semibold text-slate-500">Bowls Prepared</p>
          <p className="mt-1 text-2xl font-black text-slate-900">{totalPrepared}</p>
        </div>
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 shadow-sm">
          <p className="text-[11px] font-semibold text-emerald-700">Total Sold</p>
          <p className="mt-1 text-2xl font-black text-emerald-800">{totalSold}</p>
        </div>
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 shadow-sm">
          <p className="text-[11px] font-semibold text-rose-700">Saved via Clear-Out</p>
          <p className="mt-1 text-2xl font-black text-rose-800">{totalUnsoldSaved}</p>
        </div>
        <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-3 shadow-sm">
          <p className="text-[11px] font-semibold text-indigo-700">Active Passes</p>
          <p className="mt-1 text-2xl font-black text-indigo-800">{activePasses}</p>
        </div>
      </div>

      {/* Dead-Man's Switch Monitor */}
      <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 shadow-sm">
        <h3 className="flex items-center gap-2 text-sm font-extrabold text-amber-950">
          <AlertTriangle className="h-4 w-4 text-amber-600" />
          Dead-Man&apos;s Switch Monitor (&gt;30 min missed check-in)
        </h3>
        {staleStalls.length === 0 ? (
          <p className="mt-2 text-xs font-medium text-emerald-800">
            All open stalls checked in within the last 30 minutes.
          </p>
        ) : (
          <div className="mt-2.5 space-y-2">
            {staleStalls.map((s) => {
              const minsAgo = s.lastCheckinAt
                ? Math.round((nowMs - new Date(s.lastCheckinAt).getTime()) / 60000)
                : null;
              return (
                <div
                  key={s.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-white p-3"
                >
                  <div>
                    <p className="text-sm font-bold text-slate-900">{s.name}</p>
                    <p className="flex items-center gap-1 text-xs text-amber-800">
                      <Clock className="h-3.5 w-3.5" />
                      Scheduled {s.scheduledOpenTime} • Last check-in:{' '}
                      {minsAgo !== null ? `${minsAgo} min ago` : 'Never'}
                    </p>
                  </div>
                  <button
                    onClick={() => onForceCloseStall(s.id)}
                    className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-700"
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
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <h3 className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
          <MapPin className="h-4 w-4 text-emerald-600" /> Hyperlocal Zone &amp; Geofence
          Manager
        </h3>
        <form onSubmit={handleSaveZone} className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-4">
          <input
            type="text"
            value={draftZone.name}
            onChange={(e) => setDraftZone({ ...draftZone, name: e.target.value })}
            placeholder="Zone name"
            className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold sm:col-span-2"
          />
          <input
            type="number"
            step="0.0001"
            value={draftZone.centerLat}
            onChange={(e) => setDraftZone({ ...draftZone, centerLat: e.target.value })}
            placeholder="Center Lat"
            className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs font-mono"
          />
          <input
            type="number"
            step="0.0001"
            value={draftZone.centerLng}
            onChange={(e) => setDraftZone({ ...draftZone, centerLng: e.target.value })}
            placeholder="Center Lng"
            className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs font-mono"
          />
          <div className="flex items-center gap-2 sm:col-span-4">
            <label className="text-xs font-semibold text-slate-600">Radius (m):</label>
            <input
              type="number"
              min={100}
              max={5000}
              step={50}
              value={draftZone.radiusMeters}
              onChange={(e) => setDraftZone({ ...draftZone, radiusMeters: e.target.value })}
              className="w-24 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-bold"
            />
            <button
              type="submit"
              className="ml-auto rounded-lg bg-emerald-600 px-4 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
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
        <h3 className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
          <TrendingUp className="h-4 w-4 text-emerald-600" /> Stall Approval &amp; Hygiene
          Audit ({stalls.length})
        </h3>

        {stalls.map((stall) => {
          const checks = stall.hygieneChecks || {
            gloves: false,
            coveredPrep: false,
            cleanPackaging: false,
            fssaiVerified: false,
          };

          return (
            <div
              key={stall.id}
              className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <h4 className="text-base font-extrabold text-slate-900">
                      {stall.name}
                    </h4>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        stall.category === 'budget'
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-purple-100 text-purple-800'
                      }`}
                    >
                      {stall.category === 'budget' ? '₹50–₹80 Budget' : 'Oats & Bowls Pop-Up'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500">{stall.landmark}</p>
                  <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                    UPI: {stall.upiId}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <select
                    value={stall.approvalStatus || 'ACTIVE'}
                    onChange={(e) =>
                      onUpdateStallAdmin(stall.id, { approvalStatus: e.target.value })
                    }
                    className={`rounded-lg border px-2 py-1.5 text-xs font-bold ${
                      stall.approvalStatus === 'ACTIVE'
                        ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                        : stall.approvalStatus === 'SUSPENDED'
                        ? 'border-rose-300 bg-rose-50 text-rose-800'
                        : 'border-amber-300 bg-amber-50 text-amber-800'
                    }`}
                  >
                    <option value="PENDING">Pending</option>
                    <option value="ACTIVE">Active</option>
                    <option value="SUSPENDED">Suspended</option>
                  </select>

                  <button
                    onClick={() => setQrStall(stall)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100"
                  >
                    <QrCode className="h-3.5 w-3.5" /> QR
                  </button>
                </div>
              </div>

              <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                <label className="text-xs font-semibold text-slate-600">
                  FSSAI Registration No.
                  <input
                    type="text"
                    value={stall.fssaiNumber || ''}
                    onChange={(e) =>
                      onUpdateStallAdmin(stall.id, { fssaiNumber: e.target.value })
                    }
                    placeholder="Enter 14-digit FSSAI"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono text-xs"
                  />
                </label>

                <div className="flex items-end">
                  <button
                    onClick={() =>
                      onUpdateStallAdmin(stall.id, {
                        verifiedClean: !stall.verifiedClean,
                      })
                    }
                    className={`flex w-full items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-extrabold transition ${
                      stall.verifiedClean
                        ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                        : 'border border-slate-300 bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    <ShieldCheck className="h-4 w-4" />
                    {stall.verifiedClean
                      ? 'Verified Clean Stall: ON'
                      : 'Mark Verified Clean'}
                  </button>
                </div>
              </div>

              {/* Weekly Hygiene Photo Check Checklist */}
              <div className="mt-3 border-t border-slate-100 pt-2.5">
                <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-500">
                  Weekly Hygiene Check
                </p>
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
                          })
                        }
                        className={`flex items-center gap-1.5 rounded-lg border px-2 py-1.5 text-left text-[11px] font-semibold transition ${
                          checked
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                            : 'border-slate-200 bg-white text-slate-500'
                        }`}
                      >
                        {checked ? (
                          <CheckSquare className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                        ) : (
                          <Square className="h-3.5 w-3.5 shrink-0 text-slate-400" />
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

      {qrStall && <QrStandeeModal stall={qrStall} onClose={() => setQrStall(null)} />}
    </div>
  );
}
