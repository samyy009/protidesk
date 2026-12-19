import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import {
  MapPin,
  ShieldCheck,
  Clock,
  CloudRain,
  Navigation,
  Zap,
  Sparkles,
  Heart,
  Ticket,
  AlertTriangle,
  Copy,
  Check,
  X,
  ArrowRight,
  ExternalLink,
  Smartphone,
} from 'lucide-react';
import StallMap from '../components/StallMap';
import { PICKUP_SLOTS, CUSTOMIZATION_OPTIONS } from '../data/mockStalls';
import { distanceMeters, formatDistance } from '../utils/geo';
import { useT } from '../i18n/translations';

export default function BuyerApp({
  stalls,
  weather,
  orders,
  passes,
  usual,
  zone,
  officePin,
  gymPin,
  lang,
  onPlaceOrder,
  onTwoMinsAway,
  onActivatePass,
  onSaveUsual,
  focusStallId = null,
}) {
  const t = useT(lang);
  const [routine, setRoutine] = useState('5-Day Office (Mon-Fri)');
  const [filter, setFilter] = useState('ALL');
  const [selectedStallId, setSelectedStallId] = useState(focusStallId);

  // Bowl Customizer Modal state
  const [customizing, setCustomizing] = useState(null); // { stall, item }
  const [selectedMods, setSelectedMods] = useState([]);
  const [selectedSlot, setSelectedSlot] = useState('08:30 AM');
  const [saveAsUsualChecked, setSaveAsUsualChecked] = useState(false);

  // Direct UPI Pay Modal state
  const [upiOrder, setUpiOrder] = useState(null);
  const [copiedUpi, setCopiedUpi] = useState(false);

  const visibleStalls = useMemo(() => {
    const base = stalls.filter((s) => s.approvalStatus !== 'SUSPENDED');
    if (focusStallId) {
      return base.filter((s) => s.id === focusStallId);
    }
    if (filter === 'ALL') return base;
    return base.filter((s) => s.category === filter);
  }, [stalls, filter, focusStallId]);

  // Helper: count active orders in a stall's pickup slot
  const getSlotBookedCount = (stallId, slot) =>
    orders
      .filter((o) => o.stallId === stallId && o.slot === slot && o.status !== 'CANCELLED')
      .reduce((sum, o) => sum + (o.qty || 1), 0);

  const getNextOpenSlot = (stall) => {
    const cap = stall.slotCapacity || 15;
    return PICKUP_SLOTS.find((slot) => getSlotBookedCount(stall.id, slot) < cap) || null;
  };

  // Smart Swap detection: if buyer's active pass stall (or focused stall) is paused/closed
  const smartSwapInfo = useMemo(() => {
    const regularStallId = focusStallId || passes[0]?.stallId || stalls[0]?.id;
    const regularStall = stalls.find((s) => s.id === regularStallId);
    if (!regularStall) return null;

    const isClosed =
      !regularStall.isOpen ||
      regularStall.rainMode === 'PAUSED_RAIN' ||
      regularStall.emergencyClosed;
    if (!isClosed) return null;

    const candidates = stalls
      .filter(
        (s) =>
          s.id !== regularStall.id &&
          s.approvalStatus !== 'SUSPENDED' &&
          s.isOpen &&
          s.rainMode !== 'PAUSED_RAIN' &&
          !s.emergencyClosed
      )
      .map((s) => ({
        ...s,
        distance: distanceMeters(regularStall.lat, regularStall.lng, s.lat, s.lng),
      }))
      .sort((a, b) => a.distance - b.distance);

    const best =
      candidates.find((s) => s.verifiedClean) || candidates[0] || null;
    if (!best) return null;
    return { closedStall: regularStall, recommended: best };
  }, [stalls, passes, focusStallId]);

  const activeOrder = orders[0];
  const activeOrderStall = activeOrder
    ? stalls.find((s) => s.id === activeOrder.stallId)
    : null;

  const openCustomizer = (stall, item) => {
    const openSlot = getNextOpenSlot(stall) || '08:30 AM';
    setSelectedMods([]);
    setSelectedSlot(openSlot);
    setSaveAsUsualChecked(false);
    setCustomizing({ stall, item });
  };

  const toggleMod = (mod) => {
    setSelectedMods((prev) =>
      prev.includes(mod) ? prev.filter((m) => m !== mod) : [...prev, mod]
    );
  };

  const confirmCustomOrder = () => {
    if (!customizing) return;
    const { stall, item } = customizing;
    const finalPrice = stall.clearOutActive
      ? Math.round(item.price * 0.75)
      : item.price;

    if (saveAsUsualChecked) {
      onSaveUsual({
        stallId: stall.id,
        stallName: stall.name,
        itemId: item.id,
        itemName: item.name,
        customizations: selectedMods,
        slot: selectedSlot,
      });
    }

    const created = onPlaceOrder(stall.id, item, routine, selectedMods, selectedSlot, finalPrice);
    setCustomizing(null);
    if (created) {
      setUpiOrder({
        order: created,
        stall,
        amount: finalPrice,
      });
    }
  };

  const handleReorderUsual = () => {
    if (!usual) return;
    const stall = stalls.find((s) => s.id === usual.stallId);
    const item = stall?.items.find((i) => i.id === usual.itemId);
    if (!stall || !item || !stall.isOpen || stall.rainMode === 'PAUSED_RAIN' || stall.emergencyClosed || item.stock <= 0) {
      return;
    }
    const finalPrice = stall.clearOutActive ? Math.round(item.price * 0.75) : item.price;
    const slot = getNextOpenSlot(stall) || usual.slot || '08:30 AM';
    const created = onPlaceOrder(stall.id, item, routine, usual.customizations || [], slot, finalPrice);
    if (created) {
      setUpiOrder({ order: created, stall, amount: finalPrice });
    }
  };

  const buildUpiLink = (stall, amount, code) => {
    const pa = encodeURIComponent(stall?.upiId || 'protidesk@upi');
    const pn = encodeURIComponent(stall?.name || 'ProtiDesk Stall');
    const tn = encodeURIComponent(`ProtiDesk Pickup #${code}`);
    return `upi://pay?pa=${pa}&pn=${pn}&am=${amount}&cu=INR&tn=${tn}`;
  };

  const copyUpi = (upiId) => {
    navigator.clipboard?.writeText(upiId).catch(() => {});
    setCopiedUpi(true);
    setTimeout(() => setCopiedUpi(false), 1800);
  };

  const usualStall = usual ? stalls.find((s) => s.id === usual.stallId) : null;
  const usualItem = usualStall?.items.find((i) => i.id === usual?.itemId);
  const canReorderUsual = Boolean(
    usualStall &&
      usualItem &&
      usualStall.isOpen &&
      usualStall.rainMode !== 'PAUSED_RAIN' &&
      !usualStall.emergencyClosed &&
      usualItem.stock > 0 &&
      getNextOpenSlot(usualStall) !== null
  );

  return (
    <div className="space-y-4">
      {/* Rain Alert Banner */}
      {weather?.isRaining && (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          <CloudRain className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
          <div className="min-w-0">
            <p className="text-xs font-bold sm:text-sm">{t('rainAlertTitle')}</p>
            <p className="text-xs leading-snug">{t('rainAlertBody')}</p>
          </div>
        </div>
      )}

      {/* Smart Swap Banner */}
      {smartSwapInfo && (
        <div className="rounded-xl border border-orange-300 bg-orange-50 p-3.5 text-orange-950 shadow-sm">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wide text-orange-700">
                <AlertTriangle className="h-4 w-4 shrink-0" /> {t('smartSwapTitle')}
              </p>
              <p className="mt-1 text-xs text-orange-900">
                <strong>{smartSwapInfo.closedStall.name}</strong> is currently closed/paused.
                Your Routine Pass stays protected (+1 day rollover).
              </p>
              <p className="mt-1 text-xs font-semibold text-slate-900">
                Nearest open: {smartSwapInfo.recommended.name} (
                {formatDistance(smartSwapInfo.recommended.distance)})
              </p>
            </div>
            <Link
              to={`/stall/${smartSwapInfo.recommended.id}`}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-orange-600 px-3 py-2 text-xs font-bold text-white hover:bg-orange-700"
            >
              {t('switchToStall')} <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      )}

      {/* Active Order Handoff Card */}
      {activeOrder && (
        <div
          className={`rounded-xl border p-4 shadow-sm ${
            activeOrderStall?.emergencyClosed
              ? 'border-rose-300 bg-rose-50'
              : 'border-emerald-200 bg-emerald-50'
          }`}
        >
          {activeOrderStall?.emergencyClosed && (
            <p className="mb-2 flex items-center gap-1.5 rounded-lg bg-rose-600 px-2.5 py-1 text-xs font-bold text-white">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              Stall Emergency Closed — Please do not travel; contact vendor.
            </p>
          )}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <span className="text-[11px] font-bold uppercase tracking-wide text-emerald-700">
                {t('expressPickupCode')}
              </span>
              <p className="text-2xl font-black tracking-widest text-emerald-950">
                #{activeOrder.code}
              </p>
              <p className="text-xs font-medium text-emerald-900 sm:text-sm">
                {activeOrder.qty}x {activeOrder.itemName} • Slot {activeOrder.slot}
              </p>
              {activeOrder.customizations?.length > 0 && (
                <p className="mt-0.5 text-[11px] font-semibold text-emerald-700">
                  {activeOrder.customizations.join(', ')}
                </p>
              )}
            </div>

            <div className="flex flex-col gap-1.5">
              <button
                onClick={() => onTwoMinsAway(activeOrder.id)}
                disabled={activeOrder.twoMinsAway || activeOrderStall?.emergencyClosed}
                className={`flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold shadow-sm transition ${
                  activeOrder.twoMinsAway
                    ? 'bg-emerald-200 text-emerald-900'
                    : 'bg-emerald-600 text-white hover:bg-emerald-700 disabled:bg-slate-300'
                }`}
              >
                <Zap className="h-4 w-4" />
                {activeOrder.twoMinsAway ? t('vendorPinged') : t('twoMinsAway')}
              </button>
              {activeOrderStall && (
                <button
                  onClick={() =>
                    setUpiOrder({
                      order: activeOrder,
                      stall: activeOrderStall,
                      amount:
                        activeOrder.unitPrice * (activeOrder.qty || 1) ||
                        activeOrderStall.items[0]?.price ||
                        50,
                    })
                  }
                  className="flex items-center justify-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-3 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100"
                >
                  <Smartphone className="h-3.5 w-3.5" /> {t('payUpiPickup')}
                </button>
              )}
            </div>
          </div>
          <p className="mt-2 text-[11px] text-emerald-800">
            ₹0 platform fee: Pay directly via vendor UPI QR/ID at pickup.
          </p>
        </div>
      )}

      {/* Routine Selector (Only on Home Feed) */}
      {!focusStallId && (
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm">
          <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
            {t('routineMode')}
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {[
              '5-Day Office (Mon-Fri)',
              '6-Day Morning Gym (Mon-Sat)',
              '6-Day Evening Gym (Mon-Sat)',
              'Both Office + Gym',
            ].map((mode) => (
              <button
                key={mode}
                onClick={() => setRoutine(mode)}
                className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                  routine === mode
                    ? 'bg-emerald-600 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {mode}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* My Usual 1-Tap Quick Reorder */}
      {!focusStallId && usual && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-white p-3.5 shadow-sm">
          <div className="min-w-0">
            <p className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-wide text-emerald-700">
              <Heart className="h-3.5 w-3.5 fill-emerald-600 text-emerald-600" /> {t('myUsual')}
            </p>
            <p className="truncate text-sm font-bold text-slate-900">{usual.itemName}</p>
            <p className="truncate text-[11px] text-slate-500">
              {usual.stallName}
              {usual.customizations?.length > 0
                ? ` • ${usual.customizations.join(', ')}`
                : ''}
            </p>
          </div>
          <button
            disabled={!canReorderUsual}
            onClick={handleReorderUsual}
            className="shrink-0 rounded-lg bg-slate-900 px-3 py-2 text-xs font-bold text-white hover:bg-slate-800 disabled:bg-slate-300"
          >
            {canReorderUsual ? t('reorderUsual') : t('soldOut')}
          </button>
        </div>
      )}

      {/* Weekly Routine Passes (5-Day Office & 6-Day Gym) */}
      {!focusStallId && (
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
              <Ticket className="h-4 w-4 text-emerald-600" /> {t('routinePasses')}
            </h2>
            <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-blue-700">
              Auto +1 Rain Rollover
            </span>
          </div>

          <div className="mt-2.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {[
              {
                planType: 'OFFICE_5DAY',
                title: t('officePassTitle'),
                days: 5,
                desc: 'Mon–Fri Express Pickup • Direct UPI',
                defaultStallId: stalls[0]?.id,
              },
              {
                planType: 'GYM_6DAY',
                title: t('gymPassTitle'),
                days: 6,
                desc: 'Mon–Sat Pre/Post Workout Fuel',
                defaultStallId: stalls[1]?.id || stalls[0]?.id,
              },
            ].map((plan) => {
              const existing = passes.find(
                (p) => p.planType === plan.planType && p.status === 'ACTIVE'
              );
              const linkedStall = existing
                ? stalls.find((s) => s.id === existing.stallId)
                : stalls.find((s) => s.id === plan.defaultStallId);

              return (
                <div
                  key={plan.planType}
                  className={`rounded-xl border p-3 ${
                    existing
                      ? 'border-emerald-300 bg-emerald-50/70'
                      : 'border-slate-200 bg-slate-50'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-extrabold text-slate-900">{plan.title}</p>
                      <p className="text-[11px] text-slate-500">{plan.desc}</p>
                    </div>
                    {existing && (
                      <div className="text-right">
                        <p className="text-lg font-black leading-none text-emerald-700">
                          {existing.remainingDays}
                        </p>
                        <p className="text-[10px] font-semibold text-emerald-700">
                          {t('daysLeft')}
                        </p>
                      </div>
                    )}
                  </div>

                  {existing ? (
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-1 text-[11px]">
                      <span className="font-medium text-slate-700">
                        {linkedStall?.name || existing.stallName} • {existing.slot}
                      </span>
                      {existing.rolloverDaysAdded > 0 && (
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 font-bold text-amber-800">
                          +{existing.rolloverDaysAdded} rain rollover
                        </span>
                      )}
                    </div>
                  ) : (
                    <button
                      onClick={() =>
                        onActivatePass({
                          planType: plan.planType,
                          title: plan.title,
                          stallId: linkedStall?.id || 'stall-1',
                          stallName: linkedStall?.name || 'Local Stall',
                          slot: '08:30 AM',
                          totalDays: plan.days,
                        })
                      }
                      className="mt-2.5 w-full rounded-lg bg-emerald-600 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
                    >
                      {t('activatePass')} ({plan.days} Days)
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Free OpenStreetMap Discovery */}
      <div>
        {!focusStallId && (
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-slate-800">
              {t('healthyStallsNear')} (OSM)
            </h2>
            <div className="flex gap-1.5">
              {[
                { id: 'ALL', label: t('all') },
                { id: 'budget', label: t('budget') },
                { id: 'popup', label: t('popup') },
              ].map((f) => (
                <button
                  key={f.id}
                  onClick={() => setFilter(f.id)}
                  className={`rounded-md px-2.5 py-1 text-xs font-semibold ${
                    filter === f.id
                      ? 'bg-slate-900 text-white'
                      : 'border border-slate-200 bg-white text-slate-600'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>
        )}
        <StallMap
          stalls={visibleStalls}
          zone={zone}
          officePin={officePin}
          gymPin={gymPin}
          onSelectStall={setSelectedStallId}
        />
      </div>

      {/* Stall List */}
      <div className="space-y-4">
        {visibleStalls.map((stall) => {
          const isPaused =
            !stall.isOpen || stall.rainMode === 'PAUSED_RAIN' || stall.emergencyClosed;
          const cap = stall.slotCapacity || 15;
          const dist = officePin
            ? distanceMeters(officePin.lat, officePin.lng, stall.lat, stall.lng)
            : null;

          return (
            <div
              key={stall.id}
              className={`rounded-xl border bg-white p-4 shadow-sm transition ${
                selectedStallId === stall.id
                  ? 'border-emerald-500 ring-2 ring-emerald-100'
                  : 'border-slate-200'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <h3 className="text-base font-extrabold text-slate-900">
                      {stall.name}
                    </h3>
                    {stall.verifiedClean && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                        <ShieldCheck className="h-3 w-3" /> {t('verifiedClean')}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 flex items-center gap-1 text-xs text-slate-500">
                    <MapPin className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{stall.landmark}</span>
                    {dist !== null && (
                      <span className="shrink-0 font-semibold text-emerald-700">
                        • {formatDistance(dist)}
                      </span>
                    )}
                  </p>
                  <p className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5" /> {t('closesAt')} {stall.closingTime}
                    </span>
                    {!focusStallId && (
                      <Link
                        to={`/stall/${stall.id}`}
                        className="inline-flex items-center gap-0.5 font-semibold text-emerald-700 hover:underline"
                      >
                        QR Page <ExternalLink className="h-3 w-3" />
                      </Link>
                    )}
                  </p>
                </div>

                <a
                  href={`https://www.google.com/maps/dir/?api=1&destination=${stall.lat},${stall.lng}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Navigation className="h-3.5 w-3.5" /> {t('directions')}
                </a>
              </div>

              {stall.emergencyClosed && (
                <div className="mt-3 flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-2 text-xs font-bold text-white">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  Emergency Close Active — Ordering frozen for this stall.
                </div>
              )}

              {stall.clearOutActive && !isPaused && (
                <div className="mt-3 flex items-center gap-1.5 rounded-lg bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-700">
                  <Sparkles className="h-4 w-4 shrink-0" /> {t('clearOutBanner')}
                </div>
              )}

              {stall.rainMode === 'SHELTER_DROP' && stall.isOpen && !stall.emergencyClosed && (
                <div className="mt-3 rounded-lg bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-800">
                  {t('rainModeBanner')}
                </div>
              )}

              {/* Slot Capacity Bar */}
              {!isPaused && (
                <div className="mt-3 flex gap-1.5 overflow-x-auto pb-1">
                  {PICKUP_SLOTS.map((slot) => {
                    const booked = getSlotBookedCount(stall.id, slot);
                    const full = booked >= cap;
                    return (
                      <span
                        key={slot}
                        className={`shrink-0 rounded-md px-2 py-0.5 text-[10px] font-bold ${
                          full
                            ? 'bg-rose-100 text-rose-700 line-through'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {slot} ({booked}/{cap})
                      </span>
                    );
                  })}
                </div>
              )}

              {isPaused ? (
                <div className="mt-3 rounded-lg bg-slate-100 p-3 text-xs font-medium text-slate-600">
                  {t('stallPausedMsg')}
                </div>
              ) : (
                <div className="mt-2 divide-y divide-slate-100">
                  {stall.items.map((item) => {
                    const finalPrice = stall.clearOutActive
                      ? Math.round(item.price * 0.75)
                      : item.price;
                    return (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-2 py-2.5"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-slate-800">{item.name}</p>
                          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                            <span className="font-extrabold text-slate-900">
                              ₹{finalPrice}
                            </span>
                            {stall.clearOutActive && (
                              <span className="text-slate-400 line-through">
                                ₹{item.price}
                              </span>
                            )}
                            <span>• {item.tag}</span>
                            <span
                              className={
                                item.stock <= 5
                                  ? 'font-bold text-rose-600'
                                  : 'font-semibold text-emerald-700'
                              }
                            >
                              • {item.stock > 0 ? `${item.stock} ${t('left')}` : t('soldOut')}
                            </span>
                          </div>
                        </div>

                        <button
                          disabled={item.stock <= 0}
                          onClick={() => openCustomizer(stall, item)}
                          className="shrink-0 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:bg-slate-300"
                        >
                          {item.stock > 0 ? t('preOrder') : t('soldOut')}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* 1-Tap Bowl Customizer Modal */}
      {customizing && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-2 sm:items-center sm:p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wide text-emerald-700">
                  1-Tap Bowl Customizer
                </p>
                <h3 className="text-lg font-extrabold text-slate-900">
                  {customizing.item.name}
                </h3>
                <p className="text-xs text-slate-500">
                  {customizing.stall.name} •{' '}
                  <strong>
                    ₹
                    {customizing.stall.clearOutActive
                      ? Math.round(customizing.item.price * 0.75)
                      : customizing.item.price}
                  </strong>
                </p>
              </div>
              <button
                onClick={() => setCustomizing(null)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4">
              <p className="text-xs font-bold text-slate-700">Quick Customizations</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {CUSTOMIZATION_OPTIONS.map((opt) => {
                  const active = selectedMods.includes(opt);
                  return (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => toggleMod(opt)}
                      className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                        active
                          ? 'bg-emerald-600 text-white'
                          : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                      }`}
                    >
                      {active ? `✓ ${opt}` : opt}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="mt-4">
              <p className="text-xs font-bold text-slate-700">
                Choose 15-Min Pickup Slot
              </p>
              <div className="mt-2 grid grid-cols-3 gap-2">
                {PICKUP_SLOTS.map((slot) => {
                  const booked = getSlotBookedCount(customizing.stall.id, slot);
                  const cap = customizing.stall.slotCapacity || 15;
                  const full = booked >= cap;
                  return (
                    <button
                      key={slot}
                      type="button"
                      disabled={full}
                      onClick={() => setSelectedSlot(slot)}
                      className={`rounded-lg border px-2 py-2 text-xs font-bold transition ${
                        full
                          ? 'border-rose-200 bg-rose-50 text-rose-400 line-through'
                          : selectedSlot === slot
                          ? 'border-emerald-600 bg-emerald-600 text-white'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {slot}
                      <span className="block text-[10px] font-medium opacity-80">
                        {full ? 'FULL' : `${cap - booked} left`}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <label className="mt-4 flex cursor-pointer items-center gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700">
              <input
                type="checkbox"
                checked={saveAsUsualChecked}
                onChange={(e) => setSaveAsUsualChecked(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
              />
              {t('saveMyUsual')} (for 1-tap reorder)
            </label>

            <button
              onClick={confirmCustomOrder}
              disabled={getSlotBookedCount(customizing.stall.id, selectedSlot) >= (customizing.stall.slotCapacity || 15)}
              className="mt-4 w-full rounded-xl bg-emerald-600 py-3 text-sm font-extrabold text-white shadow-sm hover:bg-emerald-700 disabled:bg-slate-300"
            >
              Confirm Express Pickup • ₹
              {customizing.stall.clearOutActive
                ? Math.round(customizing.item.price * 0.75)
                : customizing.item.price}
            </button>
          </div>
        </div>
      )}

      {/* Direct UPI Pay Modal / Sheet */}
      {upiOrder && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/60 p-2 sm:items-center sm:p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white p-5 text-center shadow-2xl">
            <div className="flex items-center justify-between">
              <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
                Direct Vendor UPI (₹0 Fee)
              </span>
              <button
                onClick={() => setUpiOrder(null)}
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <p className="mt-3 text-xs font-bold uppercase tracking-wide text-slate-500">
              {t('expressPickupCode')}
            </p>
            <p className="text-4xl font-black tracking-widest text-emerald-700">
              #{upiOrder.order.code}
            </p>
            <p className="mt-1 text-xs text-slate-600">
              {upiOrder.order.itemName} • Slot {upiOrder.order.slot}
            </p>

            <div className="mx-auto my-4 inline-flex flex-col items-center rounded-xl border border-slate-200 bg-slate-50 p-3">
              <QRCodeSVG
                value={buildUpiLink(upiOrder.stall, upiOrder.amount, upiOrder.order.code)}
                size={156}
                level="M"
              />
              <p className="mt-2 text-lg font-black text-slate-900">
                ₹{upiOrder.amount}
              </p>
            </div>

            <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
              <span className="truncate font-mono font-semibold text-slate-700">
                {upiOrder.stall.upiId}
              </span>
              <button
                onClick={() => copyUpi(upiOrder.stall.upiId)}
                className="inline-flex shrink-0 items-center gap-1 font-bold text-emerald-700"
              >
                {copiedUpi ? (
                  <>
                    <Check className="h-3.5 w-3.5" /> Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" /> Copy
                  </>
                )}
              </button>
            </div>

            <a
              href={buildUpiLink(upiOrder.stall, upiOrder.amount, upiOrder.order.code)}
              className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 py-3 text-sm font-extrabold text-white hover:bg-emerald-700"
            >
              <Smartphone className="h-4 w-4" /> Open UPI App (GPay / PhonePe / Paytm)
            </a>
            <p className="mt-2 text-[11px] text-slate-500">
              Show pickup code #{upiOrder.order.code} at {upiOrder.stall.name}.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
