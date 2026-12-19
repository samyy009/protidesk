import React, { useMemo, useState } from 'react';
import {
  MapPin,
  CloudRain,
  Sparkles,
  Power,
  Minus,
  Plus,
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
} from 'lucide-react';
import { MENU_TEMPLATES, SEASONAL_BENCHMARKS } from '../data/mockStalls';
import { playOrderChime, setAudioMuted, getAudioMuted } from '../services/audioService';
import { useT } from '../i18n/translations';
import QrStandeeModal from '../components/QrStandeeModal';

export default function PartnerApp({
  stalls,
  activeStallId,
  onSelectActiveStall,
  orders,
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
  onMarkOrderPickedUp,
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
  const [templateDraft, setTemplateDraft] = useState(MENU_TEMPLATES[0]);

  const totalPrepared = stall.items.reduce((sum, i) => sum + (i.prepared || 0), 0);
  const totalRemaining = stall.items.reduce((sum, i) => sum + (i.stock || 0), 0);
  const totalBuffer = stall.items.reduce((sum, i) => sum + (i.walkInBuffer || 0), 0);
  const totalSold = Math.max(0, totalPrepared - totalRemaining - totalBuffer);

  // Batch-Prep Summary grouped by pickup slot & item name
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

  return (
    <div className="space-y-4">
      {/* Status Bar: Stall Switcher + Offline Sync + Audio */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5 shadow-sm">
        <select
          value={stall.id}
          onChange={(e) => onSelectActiveStall(e.target.value)}
          className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-bold text-slate-800"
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
            className={`inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-bold ${
              !isOnline || offlineQueueCount > 0
                ? 'bg-amber-100 text-amber-800'
                : 'bg-emerald-50 text-emerald-700'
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
            className="rounded-lg border border-slate-200 p-1.5 text-slate-700 hover:bg-slate-100"
            title={muted ? 'Unmute chime' : 'Mute chime'}
          >
            {muted ? <VolumeX className="h-4 w-4 text-rose-500" /> : <Volume2 className="h-4 w-4 text-emerald-600" />}
          </button>
          <button
            onClick={() => playOrderChime('twoMinsAway')}
            className="rounded-lg border border-slate-200 px-2 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
          >
            {t('testChime')}
          </button>
        </div>
      </div>

      {/* Stall Control Header */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <span className="text-[11px] font-bold uppercase tracking-wide text-emerald-700">
              {t('partnerTitle')}
            </span>
            <h2 className="text-lg font-extrabold text-slate-900">{stall.name}</h2>
            <p className="text-xs text-slate-500">{stall.landmark}</p>
          </div>
          <button
            onClick={() => onToggleOpen(stall.id)}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-extrabold text-white shadow-sm ${
              stall.isOpen && !stall.emergencyClosed
                ? 'bg-emerald-600 hover:bg-emerald-700'
                : 'bg-rose-600 hover:bg-rose-700'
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

        {/* Emergency Close Banner */}
        {stall.emergencyClosed && (
          <div className="mt-3 flex items-center gap-2 rounded-lg bg-rose-600 px-3 py-2 text-xs font-bold text-white">
            <AlertOctagon className="h-4 w-4 shrink-0" />
            {t('emergencyClosedMsg')}
          </div>
        )}

        {/* Primary One-Hand Action Buttons */}
        <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
          <button
            onClick={() => onPinLocation(stall.id)}
            className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-bold text-slate-800 hover:bg-slate-100"
          >
            <MapPin className="h-4 w-4 shrink-0 text-emerald-600" />
            {t('pinLiveSpot')}
          </button>

          <button
            onClick={() => onToggleClearOut(stall.id)}
            className={`flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-xs font-bold transition ${
              stall.clearOutActive
                ? 'bg-rose-600 text-white'
                : 'border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'
            }`}
          >
            <Sparkles className="h-4 w-4 shrink-0" />
            {stall.clearOutActive ? t('clearOutActive') : t('startClearOut')}
          </button>

          <button
            onClick={() => onEmergencyClose(stall.id)}
            className={`flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-xs font-extrabold transition ${
              stall.emergencyClosed
                ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                : 'bg-slate-900 text-white hover:bg-rose-700'
            }`}
          >
            <AlertOctagon className="h-4 w-4 shrink-0" />
            {stall.emergencyClosed ? t('reopenStall') : t('emergencyClose')}
          </button>

          <button
            onClick={() => setShowQrModal(true)}
            className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100"
          >
            <QrCode className="h-4 w-4 shrink-0" />
            {t('printQrStandee')}
          </button>
        </div>

        {/* Rainy Season Protocol */}
        <div className="mt-4">
          <p className="mb-1.5 flex items-center gap-1.5 text-xs font-bold text-slate-600">
            <CloudRain className="h-4 w-4 text-blue-600" /> {t('rainProtocol')}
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
                className={`min-h-[40px] rounded-xl px-1.5 py-2 text-[11px] font-bold leading-tight transition sm:text-xs ${
                  stall.rainMode === m.id
                    ? m.id === 'PAUSED_RAIN'
                      ? 'bg-amber-600 text-white'
                      : 'bg-blue-600 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
          {stall.rainMode === 'PAUSED_RAIN' && (
            <p className="mt-1.5 text-[11px] font-semibold text-amber-700">
              Active 5-Day / 6-Day Routine Passes auto-extended by +1 day!
            </p>
          )}
        </div>
      </div>

      {/* Batch-Prep Summary View */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
            <Layers className="h-4 w-4 text-emerald-600" /> {t('batchPrepTitle')}
          </h3>
          <div className="flex items-center gap-1.5 text-[11px]">
            <label className="font-semibold text-slate-500">{t('slotCapTitle')}:</label>
            <input
              type="number"
              min={1}
              max={100}
              value={stall.slotCapacity || 15}
              onChange={(e) => onUpdateSlotCapacity(stall.id, Number(e.target.value) || 1)}
              className="w-12 rounded-md border border-slate-300 px-1.5 py-0.5 text-center font-bold"
            />
          </div>
        </div>

        <div className="mt-3 space-y-2">
          {Object.keys(batchSummary).length === 0 ? (
            <p className="text-xs text-slate-500">{t('noOrders')}</p>
          ) : (
            Object.entries(batchSummary).map(([slot, itemsObj]) => (
              <div
                key={slot}
                className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3"
              >
                <p className="text-xs font-black uppercase tracking-wide text-emerald-800">
                  {slot} Batch
                </p>
                <ul className="mt-1 space-y-1 text-xs text-slate-800">
                  {Object.entries(itemsObj).map(([itemName, info]) => {
                    const breakdown = [
                      info.regular > 0 ? `${info.regular} Regular` : null,
                      ...Object.entries(info.mods).map(([k, v]) => `${v} ${k}`),
                    ]
                      .filter(Boolean)
                      .join(', ');
                    return (
                      <li key={itemName} className="font-semibold">
                        <span className="font-black text-emerald-900">{info.total}×</span>{' '}
                        {itemName} — <span className="text-slate-600">{breakdown}</span>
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
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <h3 className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
          <BellRing className="h-4 w-4 text-emerald-600" /> {t('liveQueueTitle')}
        </h3>
        <div className="mt-3 space-y-2">
          {stallOrders.length === 0 ? (
            <p className="text-xs text-slate-500">{t('noOrders')}</p>
          ) : (
            stallOrders.map((ord) => (
              <div
                key={ord.id}
                className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3 ${
                  ord.twoMinsAway
                    ? 'border-amber-400 bg-amber-50 ring-2 ring-amber-200'
                    : 'border-slate-200 bg-slate-50'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <p className="text-sm font-extrabold text-slate-900">
                      #{ord.code} — {ord.qty}× {ord.itemName}
                    </p>
                    {ord.twoMinsAway && (
                      <span className="animate-pulse rounded-full bg-amber-500 px-2 py-0.5 text-[10px] font-black text-white">
                        2 MINS AWAY!
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500">
                    Slot {ord.slot} • {ord.routineType}
                    {ord.customizations?.length > 0
                      ? ` • ${ord.customizations.join(', ')}`
                      : ''}
                  </p>
                </div>

                <button
                  onClick={() => onMarkOrderPickedUp(ord.id)}
                  className="inline-flex min-h-[38px] shrink-0 items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
                >
                  <CheckCircle2 className="h-4 w-4" /> {t('markPickedUp')}
                </button>
              </div>
            ))
          )}
        </div>
      </div>

      {/* One-Tap Live Stock Counter + Stock Buffer Rule */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-extrabold text-slate-900">
              {t('stockCounterTitle')}
            </h3>
            <p className="text-xs text-slate-500">{t('stockCounterHint')}</p>
          </div>
          <button
            onClick={() => setShowOnboarding(true)}
            className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-2 text-xs font-bold text-white hover:bg-slate-800"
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
                className="rounded-xl border border-slate-200 bg-slate-50/70 p-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-extrabold text-slate-900">{item.name}</p>
                    <p className="text-xs text-slate-500">
                      ₹{item.price} • {item.season} • Listed cap: {listedMax}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      onClick={() => onUpdateStock(stall.id, item.id, -1)}
                      className="flex h-11 w-11 items-center justify-center rounded-xl bg-slate-200 text-slate-900 active:scale-95"
                      aria-label={`Decrease ${item.name} stock`}
                    >
                      <Minus className="h-5 w-5" />
                    </button>
                    <span
                      className={`w-9 text-center text-lg font-black ${
                        item.stock === 0 ? 'text-rose-600' : 'text-slate-900'
                      }`}
                    >
                      {item.stock}
                    </span>
                    <button
                      onClick={() => onUpdateStock(stall.id, item.id, 1)}
                      className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-600 text-white active:scale-95"
                      aria-label={`Increase ${item.name} stock`}
                    >
                      <Plus className="h-5 w-5" />
                    </button>
                  </div>
                </div>

                {/* Stock Buffer Rule Controls */}
                <div className="mt-2.5 grid grid-cols-3 gap-2 border-t border-slate-200/80 pt-2 text-[11px]">
                  <label className="flex flex-col font-semibold text-slate-600">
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
                      className="mt-0.5 rounded-md border border-slate-300 bg-white px-2 py-1 font-bold text-slate-900"
                    />
                  </label>
                  <label className="flex flex-col font-semibold text-slate-600">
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
                      className="mt-0.5 rounded-md border border-slate-300 bg-white px-2 py-1 font-bold text-slate-900"
                    />
                  </label>
                  <div className="flex flex-col justify-center rounded-md bg-emerald-50 px-2 py-1 text-center">
                    <span className="text-[10px] font-semibold text-emerald-700">
                      On App
                    </span>
                    <span className="text-sm font-black text-emerald-900">
                      {listedMax}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Today's Sold vs Unsold Tracker */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <h3 className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
          <BarChart3 className="h-4 w-4 text-emerald-600" /> {t('todayTracker')}
        </h3>
        <div className="mt-3 grid grid-cols-3 gap-2 text-center">
          <div className="rounded-xl bg-slate-50 p-3">
            <p className="text-[11px] font-semibold text-slate-500">{t('prepared')}</p>
            <p className="text-xl font-black text-slate-900">{totalPrepared}</p>
          </div>
          <div className="rounded-xl bg-emerald-50 p-3">
            <p className="text-[11px] font-semibold text-emerald-700">{t('sold')}</p>
            <p className="text-xl font-black text-emerald-700">{totalSold}</p>
          </div>
          <div className="rounded-xl bg-amber-50 p-3">
            <p className="text-[11px] font-semibold text-amber-700">{t('remaining')}</p>
            <p className="text-xl font-black text-amber-700">{totalRemaining}</p>
          </div>
        </div>
      </div>

      {/* Seasonal Analytics Card */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-extrabold text-slate-900">
            {t('seasonalAnalytics')}
          </h3>
          <div className="flex gap-1">
            {['SUMMER', 'WINTER', 'MONSOON'].map((season) => (
              <button
                key={season}
                onClick={() => setSeasonTab(season)}
                className={`rounded-md px-2 py-1 text-[10px] font-bold ${
                  seasonTab === season
                    ? 'bg-emerald-600 text-white'
                    : 'bg-slate-100 text-slate-600'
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
              <div key={row.item} className="rounded-lg bg-slate-50 p-2.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-slate-800">{row.item}</span>
                  <span className="font-black text-emerald-700">{pct}% sold</span>
                </div>
                <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-200">
                  <div
                    className={`h-full rounded-full ${
                      pct >= 80 ? 'bg-emerald-600' : pct >= 65 ? 'bg-amber-500' : 'bg-rose-500'
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <p className="mt-1 text-[11px] text-slate-500">
                  Prepared: {row.prepared} • Sold: {row.sold} • Unsold: {row.unsold}
                </p>
              </div>
            );
          })}
        </div>
      </div>

      {/* 2-Minute Menu Template Onboarding Drawer */}
      {showOnboarding && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-2 sm:items-center sm:p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-[11px] font-bold uppercase text-emerald-700">
                  2-Minute Stall Setup
                </p>
                <h3 className="text-lg font-extrabold text-slate-900">
                  Add from Menu Template
                </h3>
              </div>
              <button
                onClick={() => setShowOnboarding(false)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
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
                  className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${
                    templateDraft.name === tpl.name
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  {tpl.name}
                </button>
              ))}
            </div>

            <div className="mt-4 space-y-2.5 text-xs">
              <label className="block font-semibold text-slate-700">
                Item Name
                <input
                  value={templateDraft.name}
                  onChange={(e) =>
                    setTemplateDraft({ ...templateDraft, name: e.target.value })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </label>

              <div className="grid grid-cols-2 gap-2">
                <label className="block font-semibold text-slate-700">
                  Price (₹)
                  <input
                    type="number"
                    value={templateDraft.price}
                    onChange={(e) =>
                      setTemplateDraft({ ...templateDraft, price: e.target.value })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-bold"
                  />
                </label>
                <label className="block font-semibold text-slate-700">
                  Season Tag
                  <select
                    value={templateDraft.season}
                    onChange={(e) =>
                      setTemplateDraft({ ...templateDraft, season: e.target.value })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  >
                    <option value="ALL_YEAR">ALL_YEAR</option>
                    <option value="SUMMER">SUMMER</option>
                    <option value="WINTER">WINTER</option>
                    <option value="MONSOON">MONSOON</option>
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <label className="block font-semibold text-slate-700">
                  Total Prepared
                  <input
                    type="number"
                    value={templateDraft.prepared}
                    onChange={(e) =>
                      setTemplateDraft({ ...templateDraft, prepared: e.target.value })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-bold"
                  />
                </label>
                <label className="block font-semibold text-slate-700">
                  Walk-In Cash Buffer
                  <input
                    type="number"
                    value={templateDraft.walkInBuffer}
                    onChange={(e) =>
                      setTemplateDraft({ ...templateDraft, walkInBuffer: e.target.value })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-bold"
                  />
                </label>
              </div>

              <p className="rounded-lg bg-emerald-50 px-3 py-2 font-semibold text-emerald-800">
                Listed on ProtiDesk:{' '}
                <strong>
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
              className="mt-4 w-full rounded-xl bg-emerald-600 py-3 text-sm font-extrabold text-white hover:bg-emerald-700"
            >
              Add Item to {stall.name}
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
