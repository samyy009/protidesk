import React, { useMemo, useState } from 'react';
import {
  MapPin,
  CloudRain,
  Sparkles,
  Power,
  BellRing,
  BarChart3,
  AlertOctagon,
  PlusCircle,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  QrCode,
  CheckCircle2,
  X,
  Layers,
  RefreshCw,
  Store,
  Sunrise,
  Download,
  UserX,
  IndianRupee,
} from 'lucide-react';
import { MENU_TEMPLATES, SEASONAL_BENCHMARKS } from '../data/mockStalls';
import { playOrderChime, setAudioMuted, getAudioMuted } from '../services/audioService';
import {
  evaluateClearOutSuggestion,
  evaluateHygieneRenewal,
  computeMorningPrepForecast,
} from '../services/automationEngine';
import { downloadCsv } from '../utils/csv';
import { useT } from '../i18n/translations';
import QrStandeeModal from '../components/QrStandeeModal';

export default function PartnerApp({
  stalls,
  activeStallId,
  onSelectActiveStall,
  orders,
  passes = [],
  weather = null,
  lang,
  isOnline,
  offlineQueueCount,
  onFlushQueue,
  onUpdateStock,
  onUpdateBuffer,
  onUpdateSlotCapacity,
  onToggleOpen,
  onSetRainMode,
  onToggleClearOut,
  onEmergencyClose,
  onPinLocation,
  onMarkOrderReady,
  onMarkOrderPickedUp,
  onCancelNoShowOrder,
  onMorningStart,
  onAddMenuItem,
}) {
  const t = useT(lang);
  const stall = stalls.find((s) => s.id === activeStallId) || stalls[0];
  const stallOrders = orders.filter(
    (o) => o.stallId === stall.id && o.status !== 'PICKED_UP' && o.status !== 'CANCELLED'
  );

  const [muted, setMuted] = useState(() => getAudioMuted());
  const [seasonTab, setSeasonTab] = useState('SUMMER');
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [showQrModal, setShowQrModal] = useState(false);
  const [showMorningWizard, setShowMorningWizard] = useState(false);
  const [wizardItems, setWizardItems] = useState([]);
  const [templateDraft, setTemplateDraft] = useState(MENU_TEMPLATES[0]);

  const openMorningWizard = () => {
    setWizardItems(
      stall.items.map((i) => ({
        id: i.id,
        name: i.name,
        prepared: i.prepared || 20,
        walkInBuffer: i.walkInBuffer || 5,
      }))
    );
    setShowMorningWizard(true);
  };

  const handleConfirmMorningStart = () => {
    if (onMorningStart) {
      onMorningStart(stall.id, wizardItems);
    }
    setShowMorningWizard(false);
  };

  const handleExportSalesCsv = () => {
    const today = new Date().toISOString().slice(0, 10);
    const headers = [
      'Date',
      'Stall',
      'Item',
      'Price (INR)',
      'Season',
      'Prepared',
      'Walk-In Buffer',
      'Sold',
      'Remaining',
      'Est. Revenue (INR)',
    ];
    const rows = stall.items.map((item) => {
      const sold =
        typeof item.sold === 'number'
          ? item.sold
          : Math.max(0, (item.prepared || 0) - (item.stock || 0) - (item.walkInBuffer || 0));
      return [
        today,
        stall.name,
        item.name,
        item.price,
        item.season,
        item.prepared || 0,
        item.walkInBuffer || 0,
        sold,
        item.stock || 0,
        sold * (item.price || 0),
      ];
    });
    downloadCsv(`protidesk-sales-${stall.id}-${today}.csv`, headers, rows);
  };

  const totalPrepared = stall.items.reduce((sum, i) => sum + (i.prepared || 0), 0);
  const totalRemaining = stall.items.reduce((sum, i) => sum + (i.stock || 0), 0);
  const totalSold = stall.items.reduce(
    (sum, i) =>
      sum +
      (typeof i.sold === 'number'
        ? i.sold
        : Math.max(0, (i.prepared || 0) - (i.stock || 0) - (i.walkInBuffer || 0))),
    0
  );
  const grossSalesInr = stall.items.reduce((sum, i) => {
    const sold =
      typeof i.sold === 'number'
        ? i.sold
        : Math.max(0, (i.prepared || 0) - (i.stock || 0) - (i.walkInBuffer || 0));
    return sum + sold * (i.price || 0);
  }, 0);
  const totalPrepCostInr = stall.items.reduce(
    (sum, i) =>
      sum +
      (i.prepared || 0) *
        (typeof i.unitCost === 'number' ? i.unitCost : Math.round((i.price || 0) * 0.55)),
    0
  );
  const unsoldWasteLossInr = stall.items.reduce(
    (sum, i) =>
      sum +
      (i.stock || 0) *
        (typeof i.unitCost === 'number' ? i.unitCost : Math.round((i.price || 0) * 0.55)),
    0
  );
  const netProfitLossInr = grossSalesInr - totalPrepCostInr;
  const totalPendingOrders = stallOrders.reduce((sum, o) => sum + (o.qty || 1), 0);

  const batchSummary = useMemo(() => {
    const groups = {};
    stallOrders.forEach((ord) => {
      const slot = ord.slot || '08:30 AM';
      if (!groups[slot]) groups[slot] = {};
      if (!groups[slot][ord.itemName]) {
        groups[slot][ord.itemName] = { total: 0, regular: 0, mods: {} };
      }
      const g = groups[slot][ord.itemName];
      const q = ord.qty || 1;
      g.total += q;
      if (!ord.customizations || ord.customizations.length === 0) {
        g.regular += q;
      } else {
        const key = ord.customizations.join(' + ');
        g.mods[key] = (g.mods[key] || 0) + q;
      }
    });
    return groups;
  }, [stallOrders]);

  const handleAddTemplate = () => {
    const prepared = Math.max(0, Number(templateDraft.prepared) || 0);
    const buffer = Math.max(0, Math.min(prepared, Number(templateDraft.walkInBuffer) || 0));
    onAddMenuItem(stall.id, {
      id: `item-${Date.now()}`,
      name: templateDraft.name,
      price: Math.max(10, Number(templateDraft.price) || 50),
      tag: templateDraft.tag,
      season: templateDraft.season,
      prepared,
      walkInBuffer: buffer,
      stock: Math.max(0, prepared - buffer),
      sold: 0,
    });
    setShowOnboarding(false);
  };

  const seasonalData = SEASONAL_BENCHMARKS[seasonTab] || [];
  const clearOutHint = evaluateClearOutSuggestion(stall);
  const hygieneHint = evaluateHygieneRenewal(stall);
  const prepForecast = computeMorningPrepForecast(stall, passes);

  return (
    <div className="space-y-4">
      {/* Status Bar: Stall Switcher + Offline Sync + Audio */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-pd-outline-variant bg-pd-surface-lowest px-3 py-2.5 shadow-sm">
        <select
          value={stall.id}
          onChange={(e) => onSelectActiveStall(e.target.value)}
          className="min-w-0 flex-1 rounded-full border border-pd-outline-variant bg-pd-surface-low px-3 py-1.5 text-xs font-semibold text-pd-ink"
          aria-label="Select stall"
        >
          {stalls.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>

        <div className="flex items-center gap-1.5">
          <button
            onClick={onFlushQueue}
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1.5 text-[11px] font-semibold ${
              !isOnline || offlineQueueCount > 0
                ? 'bg-amber-100 text-amber-900'
                : 'bg-pd-secondary-container text-pd-on-secondary-container'
            }`}
            title="Sync status"
          >
            {isOnline ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
            {offlineQueueCount > 0
              ? `${t('offlineQueued')} (${offlineQueueCount})`
              : isOnline
              ? 'Synced'
              : 'Offline'}
            {offlineQueueCount > 0 && isOnline && <RefreshCw className="h-3 w-3" />}
          </button>

          <button
            onClick={() => {
              const next = !muted;
              setMuted(next);
              setAudioMuted(next);
              if (!next) playOrderChime('order');
            }}
            className="rounded-full border border-pd-outline-variant bg-pd-surface-low p-1.5 text-pd-ink hover:bg-pd-surface-container"
            title={muted ? 'Unmute chime' : 'Mute chime'}
          >
            {muted ? (
              <VolumeX className="h-4 w-4 text-pd-error" />
            ) : (
              <Volume2 className="h-4 w-4 text-pd-secondary" />
            )}
          </button>
          <button
            onClick={() => playOrderChime('twoMinsAway')}
            className="rounded-full border border-pd-outline-variant bg-pd-surface-low px-2.5 py-1.5 text-[11px] font-semibold text-pd-ink hover:bg-pd-surface-container"
          >
            {t('testChime')}
          </button>
        </div>
      </div>

      {/* Stall Control Header (Matches Stitch Partner Header) */}
      <div className="rounded-2xl border border-pd-outline-variant bg-pd-surface-lowest p-4 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-pd-secondary text-pd-on-secondary">
              <Store className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <span className="text-[11px] font-bold uppercase tracking-wide text-pd-secondary">
                {t('partnerTitle')}
              </span>
              <h2 className="font-headline text-lg font-bold leading-tight text-pd-ink">
                {stall.name}
              </h2>
              <p className="truncate text-xs text-pd-ink-muted">{stall.landmark}</p>
            </div>
          </div>
          <button
            onClick={() => onToggleOpen(stall.id)}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-4 py-2.5 text-xs font-bold text-white shadow-sm ${
              stall.isOpen && !stall.emergencyClosed
                ? 'bg-pd-secondary hover:opacity-90'
                : 'bg-pd-error hover:opacity-90'
            }`}
          >
            <Power className="h-4 w-4" />
            {stall.emergencyClosed
              ? t('reopenStall')
              : stall.isOpen
              ? t('stallOpen')
              : t('stallClosed')}
          </button>
        </div>

        {stall.emergencyClosed && (
          <div className="mt-3 flex items-center gap-2 rounded-xl bg-pd-error px-3 py-2 text-xs font-bold text-white">
            <AlertOctagon className="h-4 w-4 shrink-0" />
            {t('emergencyClosedMsg')}
          </div>
        )}

        {/* Primary One-Hand Action Pills */}
        <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
          <button
            onClick={openMorningWizard}
            className="flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-pd-primary px-4 py-2.5 text-xs font-bold text-pd-on-primary shadow-sm hover:bg-pd-primary-container sm:col-span-2"
          >
            <Sunrise className="h-4 w-4 shrink-0" />
            1-Tap Morning Start (GPS + Stock + Open)
          </button>

          <button
            onClick={() => onPinLocation(stall.id)}
            className="flex min-h-[44px] items-center justify-center gap-2 rounded-full border border-pd-outline-variant bg-pd-surface-low px-4 py-2.5 text-xs font-semibold text-pd-ink hover:bg-pd-surface-container"
          >
            <MapPin className="h-4 w-4 shrink-0 text-pd-primary" />
            {t('pinLiveSpot')}
          </button>

          <button
            onClick={() => onToggleClearOut(stall.id)}
            className={`flex min-h-[44px] items-center justify-center gap-2 rounded-full px-4 py-2.5 text-xs font-semibold transition ${
              stall.clearOutActive
                ? 'bg-pd-primary text-pd-on-primary'
                : 'border border-pd-primary/30 bg-pd-surface-container text-pd-primary hover:bg-pd-surface-high'
            }`}
          >
            <Sparkles className="h-4 w-4 shrink-0" />
            {stall.clearOutActive ? t('clearOutActive') : t('startClearOut')}
          </button>

          <button
            onClick={() => onEmergencyClose(stall.id)}
            className={`flex min-h-[44px] items-center justify-center gap-2 rounded-full px-4 py-2.5 text-xs font-bold transition ${
              stall.emergencyClosed
                ? 'bg-pd-secondary text-white hover:opacity-90'
                : 'bg-pd-error-container text-pd-on-error-container hover:opacity-90'
            }`}
          >
            <AlertOctagon className="h-4 w-4 shrink-0" />
            {stall.emergencyClosed ? t('reopenStall') : t('emergencyClose')}
          </button>

          <button
            onClick={() => setShowQrModal(true)}
            className="flex min-h-[44px] items-center justify-center gap-2 rounded-full border border-pd-secondary/40 bg-pd-secondary-container/40 px-4 py-2.5 text-xs font-semibold text-pd-on-secondary-container hover:bg-pd-secondary-container/60"
          >
            <QrCode className="h-4 w-4 shrink-0" />
            {t('printQrStandee')}
          </button>
        </div>

        {/* Rainy Season Protocol */}
        <div className="mt-4">
          <p className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-pd-ink-muted">
            <CloudRain className="h-4 w-4 text-pd-tertiary" /> {t('rainProtocol')}
          </p>
          <div className="grid grid-cols-3 gap-2">
            {[
              { id: 'NORMAL', label: t('rainNormal') },
              { id: 'SHELTER_DROP', label: t('rainShelter') },
              { id: 'PAUSED_RAIN', label: t('rainPause') },
            ].map((m) => (
              <button
                key={m.id}
                onClick={() => onSetRainMode(stall.id, m.id)}
                className={`min-h-[42px] rounded-full px-2 py-2 text-[11px] font-semibold leading-tight transition sm:text-xs ${
                  stall.rainMode === m.id
                    ? m.id === 'PAUSED_RAIN'
                      ? 'bg-pd-warning text-white'
                      : 'bg-pd-tertiary text-white'
                    : 'border border-pd-outline-variant bg-pd-surface-low text-pd-ink hover:bg-pd-surface-container'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
          {stall.rainMode === 'PAUSED_RAIN' && (
            <p className="mt-1.5 text-[11px] font-semibold text-amber-800">
              Active 5-Day / 6-Day Routine Passes auto-extended by +1 day!
            </p>
          )}
        </div>
      </div>

      {/* Zero-Touch Automation Smart Prompts */}
      {(weather?.rainModeRecommended && stall.rainMode === 'NORMAL') ||
      clearOutHint.shouldSuggest ||
      hygieneHint.isDue ? (
        <div className="space-y-2">
          {weather?.rainModeRecommended && stall.rainMode === 'NORMAL' && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-pd-tertiary/30 bg-pd-tertiary/10 px-4 py-3 text-xs text-pd-ink">
              <span className="font-semibold">
                <strong className="text-pd-tertiary">Rain Forecast:</strong>{' '}
                {weather.precipitationProb ?? 0}% chance next 3h. Switch to Shelter Drop?
              </span>
              <button
                onClick={() => onSetRainMode(stall.id, 'SHELTER_DROP')}
                className="rounded-full bg-pd-tertiary px-3.5 py-1.5 text-[11px] font-bold text-white"
              >
                Enable Shelter Drop
              </button>
            </div>
          )}

          {clearOutHint.shouldSuggest && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-pd-primary/30 bg-pd-surface-container px-4 py-3 text-xs text-pd-ink">
              <span className="font-semibold">
                <strong className="text-pd-primary">Clear-Out Auto-Alert:</strong>{' '}
                {clearOutHint.remainingStock} trays left · {clearOutHint.minsUntilClose}m to close.
              </span>
              <button
                onClick={() => onToggleClearOut(stall.id)}
                className="rounded-full bg-pd-primary px-3.5 py-1.5 text-[11px] font-bold text-white"
              >
                Activate -25%
              </button>
            </div>
          )}

          {hygieneHint.isDue && (
            <div className="rounded-2xl border border-pd-warning/40 bg-amber-50 px-4 py-2.5 text-xs font-semibold text-amber-950">
              Weekly Hygiene Check overdue
              {hygieneHint.daysAgo !== null ? ` (${hygieneHint.daysAgo} days ago)` : ''} —
              Ask Admin to refresh your Verified Clean badge.
            </div>
          )}
        </div>
      ) : null}

      {/* Next-Day Prep Forecast Card (Zero-Touch Automation) */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-pd-outline-variant bg-pd-surface-low px-4 py-3">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-wide text-pd-secondary">
            Tomorrow&apos;s Auto Prep Forecast
          </p>
          <p className="text-xs text-pd-ink-muted">
            {prepForecast.confirmedPasses} Routine Pass + {prepForecast.estimatedWalkIn} est.
            walk-in buffer
          </p>
        </div>
        <span className="rounded-full bg-pd-secondary-container px-3 py-1 font-mono text-sm font-bold text-pd-on-secondary-container tabular-nums">
          Prep {prepForecast.recommendedTotal} trays
        </span>
      </div>

      {/* Incoming 2 Mins Away Curbside Ping Banner (Stitch signature Terracotta alert) */}
      {stallOrders
        .filter((o) => o.twoMinsAway)
        .map((ping) => (
          <div
            key={ping.id}
            className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-pd-primary p-4 text-pd-on-primary shadow-sm"
          >
            <div className="flex items-center gap-3">
              <BellRing className="h-6 w-6 shrink-0 animate-pulse" />
              <div>
                <p className="font-mono text-xs font-bold tabular-nums">
                  2 MINS AWAY · Code #{ping.code}
                </p>
                <p className="text-xs text-pd-on-primary-container">
                  {ping.qty}× {ping.itemName}
                  {ping.customizations?.length > 0
                    ? ` (${ping.customizations.join(', ')})`
                    : ''}{' '}
                  · Curbside
                </p>
              </div>
            </div>
            <button
              onClick={() => onMarkOrderPickedUp(ping.id)}
              className="rounded-full bg-pd-surface-lowest px-4 py-2 text-xs font-bold text-pd-ink hover:bg-pd-surface-low"
            >
              Handed Off
            </button>
          </div>
        ))}

      {/* Giant One-Handed Live Stock Counter + Walk-In Buffer */}
      <div className="rounded-2xl border border-pd-outline-variant bg-pd-surface-lowest p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-headline text-base font-bold text-pd-ink">
              {t('stockCounterTitle')}
            </h3>
            <p className="text-xs text-pd-ink-muted">{t('stockCounterHint')}</p>
          </div>
          <button
            onClick={() => setShowOnboarding(true)}
            className="inline-flex items-center gap-1 rounded-full bg-pd-ink px-3.5 py-2 text-xs font-semibold text-pd-surface hover:opacity-90"
          >
            <PlusCircle className="h-4 w-4" /> {t('addFromTemplate')}
          </button>
        </div>

        <div className="mt-3 space-y-3">
          {stall.items.map((item) => {
            const listedMax = Math.max(0, (item.prepared || 0) - (item.walkInBuffer || 0));
            return (
              <div
                key={item.id}
                className="rounded-2xl border border-pd-outline-variant bg-pd-surface-low p-3.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-pd-ink">{item.name}</p>
                    <p className="font-mono text-xs text-pd-ink-muted tabular-nums">
                      ₹{item.price} · {item.season} · Cap {listedMax}
                    </p>
                  </div>
                  <span
                    className={`font-mono text-3xl font-bold tabular-nums ${
                      item.stock === 0 ? 'text-pd-error' : 'text-pd-ink'
                    }`}
                  >
                    {item.stock}
                  </span>
                </div>

                {/* Giant -1 / +1 / SOLD OUT pills (Matches Stitch Partner) */}
                <div className="mt-3 grid grid-cols-3 gap-2">
                  <button
                    onClick={() => onUpdateStock(stall.id, item.id, -1)}
                    className="min-h-[48px] rounded-full border border-pd-outline-variant bg-pd-surface-container font-headline text-xl font-bold text-pd-ink active:scale-95"
                    aria-label={`Decrease ${item.name} stock`}
                  >
                    -1
                  </button>
                  <button
                    onClick={() => onUpdateStock(stall.id, item.id, 1)}
                    className="min-h-[48px] rounded-full border border-pd-outline-variant bg-pd-surface-container font-headline text-xl font-bold text-pd-ink active:scale-95"
                    aria-label={`Increase ${item.name} stock`}
                  >
                    +1
                  </button>
                  <button
                    onClick={() => {
                      if (item.stock > 0) onUpdateStock(stall.id, item.id, -item.stock);
                    }}
                    className="min-h-[48px] rounded-full bg-pd-error-container text-xs font-bold text-pd-on-error-container hover:opacity-90 active:scale-95"
                  >
                    SOLD OUT
                  </button>
                </div>

                {/* Stock Buffer Rule Controls */}
                <div className="mt-3 grid grid-cols-3 gap-2 border-t border-pd-outline-variant/60 pt-2.5 text-[11px]">
                  <label className="flex flex-col font-semibold text-pd-ink-muted">
                    {t('prepared')}
                    <input
                      type="number"
                      min={0}
                      value={item.prepared || 0}
                      onChange={(e) =>
                        onUpdateBuffer(
                          stall.id,
                          item.id,
                          Number(e.target.value) || 0,
                          item.walkInBuffer || 0
                        )
                      }
                      className="mt-0.5 rounded-xl border border-pd-outline-variant bg-pd-surface-lowest px-2.5 py-1 font-mono font-bold text-pd-ink tabular-nums"
                    />
                  </label>
                  <label className="flex flex-col font-semibold text-pd-ink-muted">
                    {t('bufferLabel')}
                    <input
                      type="number"
                      min={0}
                      value={item.walkInBuffer || 0}
                      onChange={(e) =>
                        onUpdateBuffer(
                          stall.id,
                          item.id,
                          item.prepared || 0,
                          Number(e.target.value) || 0
                        )
                      }
                      className="mt-0.5 rounded-xl border border-pd-outline-variant bg-pd-surface-lowest px-2.5 py-1 font-mono font-bold text-pd-ink tabular-nums"
                    />
                  </label>
                  <div className="flex flex-col justify-center rounded-xl bg-pd-secondary-container/50 px-2 py-1 text-center">
                    <span className="text-[10px] font-semibold text-pd-on-secondary-container">
                      On App
                    </span>
                    <span className="font-mono text-sm font-bold text-pd-on-secondary-container tabular-nums">
                      {listedMax}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Batch-Prep Summary View */}
      <div className="rounded-2xl border border-pd-outline-variant bg-pd-surface-lowest p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 font-headline text-base font-bold text-pd-ink">
            <Layers className="h-4 w-4 text-pd-primary" /> {t('batchPrepTitle')}
          </h3>
          <span className="font-mono text-xs font-semibold text-pd-primary tabular-nums">
            {totalPendingOrders} bowls total
          </span>
        </div>

        <div className="mt-2 flex items-center gap-2 text-[11px]">
          <label className="font-semibold text-pd-ink-muted">{t('slotCapTitle')}:</label>
          <input
            type="number"
            min={1}
            max={100}
            value={stall.slotCapacity || 15}
            onChange={(e) => onUpdateSlotCapacity(stall.id, Number(e.target.value) || 1)}
            className="w-14 rounded-lg border border-pd-outline-variant bg-pd-surface-low px-2 py-0.5 text-center font-mono font-bold text-pd-ink"
          />
        </div>

        <div className="mt-3 space-y-2.5">
          {Object.keys(batchSummary).length === 0 ? (
            <p className="text-xs text-pd-ink-muted">{t('noOrders')}</p>
          ) : (
            Object.entries(batchSummary).map(([slot, itemsObj]) => (
              <div
                key={slot}
                className="rounded-2xl border border-pd-outline-variant bg-pd-surface-low p-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="rounded-lg bg-pd-primary px-2.5 py-1 font-mono text-xs font-bold text-pd-on-primary tabular-nums">
                    {slot}
                  </span>
                  <span className="text-[11px] font-bold text-pd-secondary">Prep now</span>
                </div>
                <ul className="mt-2 space-y-1 text-xs text-pd-ink">
                  {Object.entries(itemsObj).map(([itemName, info]) => {
                    const breakdown = [
                      info.regular > 0 ? `${info.regular}x Regular` : null,
                      ...Object.entries(info.mods).map(([k, v]) => `${v}x ${k}`),
                    ]
                      .filter(Boolean)
                      .join(' · ');
                    return (
                      <li key={itemName} className="font-semibold">
                        <span className="font-mono font-bold text-pd-primary tabular-nums">
                          {info.total}×
                        </span>{' '}
                        {itemName} —{' '}
                        <span className="font-normal text-pd-ink-muted">{breakdown}</span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Live Pickup Queue */}
      <div className="rounded-2xl border border-pd-outline-variant bg-pd-surface-lowest p-4 shadow-sm">
        <h3 className="flex items-center gap-2 font-headline text-base font-bold text-pd-ink">
          <BellRing className="h-4 w-4 text-pd-primary" /> {t('liveQueueTitle')}
        </h3>
        <div className="mt-3 space-y-2">
          {stallOrders.length === 0 ? (
            <p className="text-xs text-pd-ink-muted">{t('noOrders')}</p>
          ) : (
            stallOrders.map((ord) => (
              <div
                key={ord.id}
                className={`flex flex-wrap items-center justify-between gap-2 rounded-2xl border p-3 ${
                  ord.twoMinsAway
                    ? 'border-pd-primary bg-pd-surface-container ring-2 ring-pd-primary/20'
                    : 'border-pd-outline-variant bg-pd-surface-low'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <p className="font-mono text-sm font-bold text-pd-ink tabular-nums">
                      #{ord.code} — {ord.qty}× {ord.itemName}
                    </p>
                    {ord.twoMinsAway && (
                      <span className="rounded-full bg-pd-primary px-2 py-0.5 text-[10px] font-bold text-white">
                        2 MINS AWAY!
                      </span>
                    )}
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        ord.paymentStatus === 'CLAIMED_PAID'
                          ? 'bg-amber-100 text-amber-900'
                          : 'bg-pd-surface-container text-pd-ink-muted'
                      }`}
                    >
                      {ord.paymentStatus === 'CLAIMED_PAID'
                        ? 'Check UPI App'
                        : 'Pay at Pickup'}
                    </span>
                  </div>
                  <p className="text-xs text-pd-ink-muted">
                    Slot {ord.slot} · {ord.routineType}
                    {ord.customizations?.length > 0
                      ? ` · ${ord.customizations.join(', ')}`
                      : ''}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {onMarkOrderReady && ord.status === 'PREPPING' && (
                    <button
                      onClick={() => onMarkOrderReady(ord.id)}
                      className="inline-flex min-h-[38px] shrink-0 items-center gap-1 rounded-full bg-pd-primary px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-pd-primary-container active:scale-95"
                    >
                      Mark Ready
                    </button>
                  )}
                  <button
                    onClick={() => onMarkOrderPickedUp(ord.id)}
                    className="inline-flex min-h-[38px] shrink-0 items-center gap-1 rounded-full bg-pd-secondary px-3.5 py-1.5 text-xs font-semibold text-white transition hover:opacity-90 active:scale-95"
                  >
                    <CheckCircle2 className="h-4 w-4" /> {t('markPickedUp')}
                  </button>
                  {onCancelNoShowOrder && (
                    <button
                      onClick={() => onCancelNoShowOrder(ord.id)}
                      className="inline-flex min-h-[38px] shrink-0 items-center gap-1 rounded-full border border-pd-error/30 bg-pd-error-container px-3 py-1.5 text-[11px] font-bold text-pd-on-error-container transition hover:opacity-90 active:scale-95"
                      title="Mark buyer as no-show and return stock (+1)"
                    >
                      <UserX className="h-3.5 w-3.5" /> No-Show
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Today's Sold vs Unsold Tracker */}
      <div className="rounded-2xl border border-pd-outline-variant bg-pd-surface-lowest p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 font-headline text-base font-bold text-pd-ink">
            <BarChart3 className="h-4 w-4 text-pd-primary" /> {t('todayTracker')}
          </h3>
          <button
            onClick={handleExportSalesCsv}
            className="inline-flex items-center gap-1 rounded-full border border-pd-outline-variant bg-pd-surface-low px-3 py-1.5 text-[11px] font-semibold text-pd-ink hover:bg-pd-surface-container"
          >
            <Download className="h-3.5 w-3.5 text-pd-primary" /> Export Sales CSV
          </button>
        </div>
        <div className="mt-3 grid grid-cols-3 gap-2 text-center">
          <div className="rounded-2xl bg-pd-surface-low p-3">
            <p className="text-[11px] font-semibold text-pd-ink-muted">{t('prepared')}</p>
            <p className="font-mono text-2xl font-bold text-pd-ink tabular-nums">
              {totalPrepared}
            </p>
          </div>
          <div className="rounded-2xl bg-pd-secondary-container/45 p-3">
            <p className="text-[11px] font-semibold text-pd-on-secondary-container">
              {t('sold')}
            </p>
            <p className="font-mono text-2xl font-bold text-pd-on-secondary-container tabular-nums">
              {totalSold}
            </p>
          </div>
          <div className="rounded-2xl bg-pd-surface-container p-3">
            <p className="text-[11px] font-semibold text-pd-primary">{t('remaining')}</p>
            <p className="font-mono text-2xl font-bold text-pd-primary tabular-nums">
              {totalRemaining}
            </p>
          </div>
        </div>

        {/* Daily Profit / Loss & Waste Cost Breakdown */}
        <div className="mt-3 rounded-2xl border border-pd-outline-variant bg-pd-surface-low p-3">
          <div className="flex items-center justify-between gap-2">
            <p className="flex items-center gap-1 text-xs font-bold text-pd-ink">
              <IndianRupee className="h-3.5 w-3.5 text-pd-primary" /> Today&apos;s Profit / Loss
            </p>
            <span
              className={`rounded-full px-2.5 py-0.5 font-mono text-xs font-bold tabular-nums ${
                netProfitLossInr >= 0
                  ? 'bg-pd-secondary-container text-pd-on-secondary-container'
                  : 'bg-pd-error-container text-pd-on-error-container'
              }`}
            >
              {netProfitLossInr >= 0
                ? `+₹${netProfitLossInr} Profit`
                : `-₹${Math.abs(netProfitLossInr)} Loss`}
            </span>
          </div>
          <div className="mt-2 grid grid-cols-3 gap-2 text-center text-[11px]">
            <div>
              <span className="text-pd-ink-muted">Gross Sales</span>
              <p className="font-mono font-bold text-pd-ink tabular-nums">₹{grossSalesInr}</p>
            </div>
            <div>
              <span className="text-pd-ink-muted">Prep Cost</span>
              <p className="font-mono font-bold text-pd-ink tabular-nums">₹{totalPrepCostInr}</p>
            </div>
            <div>
              <span className="text-pd-ink-muted">Unsold Risk</span>
              <p className="font-mono font-bold text-pd-error tabular-nums">
                ₹{unsoldWasteLossInr}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Seasonal Analytics Card */}
      <div className="rounded-2xl border border-pd-outline-variant bg-pd-surface-lowest p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-headline text-base font-bold text-pd-ink">
            {t('seasonalAnalytics')}
          </h3>
          <div className="flex gap-1">
            {['SUMMER', 'WINTER', 'MONSOON'].map((season) => (
              <button
                key={season}
                onClick={() => setSeasonTab(season)}
                className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${
                  seasonTab === season
                    ? 'bg-pd-primary text-pd-on-primary'
                    : 'bg-pd-surface-low text-pd-ink-muted'
                }`}
              >
                {season}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-3 space-y-2.5">
          {seasonalData.map((row) => {
            const pct = Math.round((row.sold / Math.max(1, row.prepared)) * 100);
            return (
              <div key={row.item} className="rounded-xl bg-pd-surface-low p-3">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-pd-ink">{row.item}</span>
                  <span className="font-mono font-bold text-pd-secondary tabular-nums">
                    {pct}% sold
                  </span>
                </div>
                <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-pd-surface-high">
                  <div
                    className={`h-full rounded-full ${
                      pct >= 80
                        ? 'bg-pd-secondary'
                        : pct >= 65
                        ? 'bg-pd-warning'
                        : 'bg-pd-error'
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <p className="mt-1 font-mono text-[11px] text-pd-ink-muted tabular-nums">
                  Prepared: {row.prepared} · Sold: {row.sold} · Unsold: {row.unsold}
                </p>
              </div>
            );
          })}
        </div>
      </div>

      {/* 2-Minute Menu Template Onboarding Drawer */}
      {showOnboarding && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-pd-ink/50 p-2 sm:items-center sm:p-4">
          <div className="w-full max-w-md rounded-3xl border border-pd-outline-variant bg-pd-surface-lowest p-5 shadow-2xl">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-[11px] font-bold uppercase text-pd-primary">
                  2-Minute Stall Setup
                </p>
                <h3 className="font-headline text-lg font-bold text-pd-ink">
                  Add from Menu Template
                </h3>
              </div>
              <button
                onClick={() => setShowOnboarding(false)}
                className="rounded-full p-1.5 text-pd-ink-muted hover:bg-pd-surface-low"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-3 flex flex-wrap gap-1.5">
              {MENU_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.name}
                  type="button"
                  onClick={() => setTemplateDraft({ ...tpl })}
                  className={`rounded-full px-3 py-1 text-[11px] font-semibold ${
                    templateDraft.name === tpl.name
                      ? 'bg-pd-primary text-pd-on-primary'
                      : 'border border-pd-outline-variant bg-pd-surface-low text-pd-ink'
                  }`}
                >
                  {tpl.name}
                </button>
              ))}
            </div>

            <div className="mt-4 space-y-2.5 text-xs">
              <label className="block font-semibold text-pd-ink-muted">
                Item Name
                <input
                  value={templateDraft.name}
                  onChange={(e) =>
                    setTemplateDraft({ ...templateDraft, name: e.target.value })
                  }
                  className="mt-1 w-full rounded-xl border border-pd-outline-variant bg-pd-surface-low px-3 py-2 text-sm text-pd-ink"
                />
              </label>

              <div className="grid grid-cols-2 gap-2">
                <label className="block font-semibold text-pd-ink-muted">
                  Price (₹)
                  <input
                    type="number"
                    value={templateDraft.price}
                    onChange={(e) =>
                      setTemplateDraft({ ...templateDraft, price: e.target.value })
                    }
                    className="mt-1 w-full rounded-xl border border-pd-outline-variant bg-pd-surface-low px-3 py-2 font-mono text-sm font-bold text-pd-ink"
                  />
                </label>
                <label className="block font-semibold text-pd-ink-muted">
                  Season Tag
                  <select
                    value={templateDraft.season}
                    onChange={(e) =>
                      setTemplateDraft({ ...templateDraft, season: e.target.value })
                    }
                    className="mt-1 w-full rounded-xl border border-pd-outline-variant bg-pd-surface-low px-3 py-2 text-sm text-pd-ink"
                  >
                    <option value="ALL_YEAR">ALL_YEAR</option>
                    <option value="SUMMER">SUMMER</option>
                    <option value="WINTER">WINTER</option>
                    <option value="MONSOON">MONSOON</option>
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <label className="block font-semibold text-pd-ink-muted">
                  Total Prepared
                  <input
                    type="number"
                    value={templateDraft.prepared}
                    onChange={(e) =>
                      setTemplateDraft({ ...templateDraft, prepared: e.target.value })
                    }
                    className="mt-1 w-full rounded-xl border border-pd-outline-variant bg-pd-surface-low px-3 py-2 font-mono text-sm font-bold text-pd-ink"
                  />
                </label>
                <label className="block font-semibold text-pd-ink-muted">
                  Walk-In Cash Buffer
                  <input
                    type="number"
                    value={templateDraft.walkInBuffer}
                    onChange={(e) =>
                      setTemplateDraft({ ...templateDraft, walkInBuffer: e.target.value })
                    }
                    className="mt-1 w-full rounded-xl border border-pd-outline-variant bg-pd-surface-low px-3 py-2 font-mono text-sm font-bold text-pd-ink"
                  />
                </label>
              </div>

              <p className="rounded-xl bg-pd-secondary-container/45 px-3 py-2 font-semibold text-pd-on-secondary-container">
                Listed on ProtiDesk:{' '}
                <strong className="font-mono tabular-nums">
                  {Math.max(
                    0,
                    (Number(templateDraft.prepared) || 0) -
                      (Number(templateDraft.walkInBuffer) || 0)
                  )}{' '}
                  trays
                </strong>
              </p>
            </div>

            <button
              onClick={handleAddTemplate}
              className="mt-4 w-full rounded-full bg-pd-primary py-3 text-sm font-bold text-pd-on-primary hover:bg-pd-primary-container"
            >
              Add Item to {stall.name}
            </button>
          </div>
        </div>
      )}

      {showMorningWizard && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-pd-ink/50 p-2 sm:items-center sm:p-4">
          <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-3xl border border-pd-outline-variant bg-pd-surface-lowest p-5 shadow-2xl">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wide text-pd-primary">
                  1-Tap Daily Launch
                </p>
                <h3 className="font-headline text-lg font-bold text-pd-ink">
                  Morning Start Wizard
                </h3>
              </div>
              <button
                onClick={() => setShowMorningWizard(false)}
                className="rounded-full p-1.5 text-pd-ink-muted hover:bg-pd-surface-low"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="mt-1 text-xs text-pd-ink-muted">
              Confirm today&apos;s fresh batch &amp; cash walk-in buffer. Tapping Open will
              also refresh your GPS check-in pin.
            </p>

            <div className="mt-4 space-y-2.5">
              {wizardItems.map((wi) => (
                <div
                  key={wi.id}
                  className="rounded-2xl border border-pd-outline-variant bg-pd-surface-low p-3"
                >
                  <p className="text-xs font-bold text-pd-ink">{wi.name}</p>
                  <div className="mt-2 grid grid-cols-3 gap-2 text-[11px]">
                    <label className="font-semibold text-pd-ink-muted">
                      Prepared
                      <input
                        type="number"
                        min={0}
                        value={wi.prepared}
                        onChange={(e) =>
                          setWizardItems((prev) =>
                            prev.map((x) =>
                              x.id === wi.id
                                ? { ...x, prepared: Number(e.target.value) || 0 }
                                : x
                            )
                          )
                        }
                        className="mt-0.5 w-full rounded-lg border border-pd-outline-variant bg-pd-surface-lowest px-2 py-1 font-mono font-bold text-pd-ink"
                      />
                    </label>
                    <label className="font-semibold text-pd-ink-muted">
                      Cash Buffer
                      <input
                        type="number"
                        min={0}
                        value={wi.walkInBuffer}
                        onChange={(e) =>
                          setWizardItems((prev) =>
                            prev.map((x) =>
                              x.id === wi.id
                                ? { ...x, walkInBuffer: Number(e.target.value) || 0 }
                                : x
                            )
                          )
                        }
                        className="mt-0.5 w-full rounded-lg border border-pd-outline-variant bg-pd-surface-lowest px-2 py-1 font-mono font-bold text-pd-ink"
                      />
                    </label>
                    <div className="flex flex-col justify-center rounded-lg bg-pd-secondary-container/50 px-2 py-1 text-center">
                      <span className="text-[10px] font-semibold text-pd-on-secondary-container">
                        App Stock
                      </span>
                      <span className="font-mono text-sm font-bold text-pd-on-secondary-container tabular-nums">
                        {Math.max(0, (Number(wi.prepared) || 0) - (Number(wi.walkInBuffer) || 0))}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <button
              onClick={handleConfirmMorningStart}
              className="mt-4 flex w-full items-center justify-center gap-2 rounded-full bg-pd-secondary py-3 text-sm font-bold text-white hover:opacity-90"
            >
              <Sunrise className="h-4 w-4" /> Pin Spot &amp; Open Stall Now
            </button>
          </div>
        </div>
      )}

      {showQrModal && (
        <QrStandeeModal stall={stall} onClose={() => setShowQrModal(false)} />
      )}
    </div>
  );
}
