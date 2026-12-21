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
  Star,
  Ticket,
  AlertTriangle,
  Copy,
  Check,
  X,
  ArrowRight,
  ExternalLink,
  Smartphone,
  Flame,
  MessageCircle,
  Dumbbell,
  Briefcase,
  LocateFixed,
  Award,
} from 'lucide-react';
import StallMap from '../components/StallMap';
import { PICKUP_SLOTS, CUSTOMIZATION_OPTIONS } from '../data/mockStalls';
import { distanceMeters, formatDistance } from '../utils/geo';
import { loadLocalState, saveLocalState } from '../services/supabaseClient';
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
  userLocation = null,
  lang,
  onPlaceOrder,
  onTwoMinsAway,
  onActivatePass,
  onSaveUsual,
  onClaimOrderPaid,
  onRequestLiveLocation,
  onNotify,
  focusStallId = null,
}) {
  const t = useT(lang);
  const [routine, setRoutine] = useState('Office · Mon–Fri');
  const [filter, setFilter] = useState('ALL');
  const [selectedStallId, setSelectedStallId] = useState(focusStallId);

  const [customizing, setCustomizing] = useState(null);
  const [selectedMods, setSelectedMods] = useState([]);
  const [selectedSlot, setSelectedSlot] = useState('08:30 AM');
  const [saveAsUsualChecked, setSaveAsUsualChecked] = useState(false);

  const [upiOrder, setUpiOrder] = useState(null);
  const [copiedUpi, setCopiedUpi] = useState(false);
  const [proteinGoal, setProteinGoal] = useState(() =>
    loadLocalState('protidesk_protein_goal_v1', 100)
  );

  const handleSetProteinGoal = (goal) => {
    setProteinGoal(goal);
    saveLocalState('protidesk_protein_goal_v1', goal);
  };

  // Compute daily protein logged & savings vs. typical ₹45 delivery app fee
  const totalOrdersCount = orders.filter((o) => o.status !== 'CANCELLED').length;
  const estSavingsInr = totalOrdersCount * 45;
  const streakDays = Math.min(7, Math.max(1, totalOrdersCount));
  const loggedProteinGrams = useMemo(() => {
    const itemProteinMap = {};
    stalls.forEach((s) =>
      (s.items || []).forEach((i) => {
        itemProteinMap[i.id] = i.proteinGrams ?? 16;
        itemProteinMap[i.name] = i.proteinGrams ?? 16;
      })
    );
    return orders
      .filter((o) => o.status !== 'CANCELLED')
      .reduce(
        (sum, o) =>
          sum + (itemProteinMap[o.itemId] ?? itemProteinMap[o.itemName] ?? 16) * (o.qty || 1),
        0
      );
  }, [orders, stalls]);
  const proteinPct = Math.min(100, Math.round((loggedProteinGrams / Math.max(1, proteinGoal)) * 100));

  const buildWhatsAppLink = (stall, order) => {
    const phone = stall?.phone ? stall.phone.replace(/\D/g, '') : '';
    const msg = encodeURIComponent(
      `Hi ${stall?.name || 'Stall'}, ProtiDesk pickup #${order.code}: ${order.qty}x ${order.itemName} (Slot ${order.slot}).`
    );
    return phone ? `https://wa.me/${phone}?text=${msg}` : `https://wa.me/?text=${msg}`;
  };

  const visibleStalls = useMemo(() => {
    const base = stalls.filter((s) => s.approvalStatus !== 'SUSPENDED');
    if (focusStallId) return base.filter((s) => s.id === focusStallId);
    if (filter === 'ALL') return base;
    return base.filter((s) => s.category === filter);
  }, [stalls, filter, focusStallId]);

  const getSlotBookedCount = (stallId, slot) =>
    orders
      .filter((o) => o.stallId === stallId && o.slot === slot && o.status !== 'CANCELLED')
      .reduce((sum, o) => sum + (o.qty || 1), 0);

  const getNextOpenSlot = (stall) => {
    const cap = stall.slotCapacity || 15;
    return PICKUP_SLOTS.find((slot) => getSlotBookedCount(stall.id, slot) < cap) || null;
  };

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

    const best = candidates.find((s) => s.verifiedClean) || candidates[0] || null;
    if (!best) return null;
    return { closedStall: regularStall, recommended: best };
  }, [stalls, passes, focusStallId]);

  const activeOrder =
    orders.find((o) => o.status !== 'PICKED_UP' && o.status !== 'CANCELLED') || null;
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

    const created = onPlaceOrder(
      stall.id,
      item,
      routine,
      selectedMods,
      selectedSlot,
      finalPrice
    );
    setCustomizing(null);
    if (created) {
      setUpiOrder({ order: created, stall, amount: finalPrice });
    }
  };

  const handleReorderUsual = () => {
    if (!usual) return;
    const stall = stalls.find((s) => s.id === usual.stallId);
    const item = stall?.items.find((i) => i.id === usual.itemId);
    if (
      !stall ||
      !item ||
      !stall.isOpen ||
      stall.rainMode === 'PAUSED_RAIN' ||
      stall.emergencyClosed ||
      item.stock <= 0
    ) {
      return;
    }
    const finalPrice = stall.clearOutActive ? Math.round(item.price * 0.75) : item.price;
    const slot = getNextOpenSlot(stall) || usual.slot || '08:30 AM';
    const created = onPlaceOrder(
      stall.id,
      item,
      routine,
      usual.customizations || [],
      slot,
      finalPrice
    );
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

  const openStallCount = stalls.filter(
    (s) =>
      s.approvalStatus !== 'SUSPENDED' &&
      s.isOpen &&
      s.rainMode !== 'PAUSED_RAIN' &&
      !s.emergencyClosed
  ).length;

  const distanceOrigin = userLocation || officePin;

  const handleSimulateRushOrder = () => {
    const openStall =
      stalls.find(
        (s) =>
          s.approvalStatus !== 'SUSPENDED' &&
          s.isOpen &&
          s.rainMode !== 'PAUSED_RAIN' &&
          !s.emergencyClosed &&
          s.items.some((i) => i.stock > 0)
      ) || null;
    if (!openStall) {
      onNotify?.({
        type: 'warning',
        title: 'No Open Stalls Available',
        message: 'Open a stall in Partner App or Reset Demo Data in Admin Panel.',
      });
      return;
    }
    const item = openStall.items.find((i) => i.stock > 0);
    const slot = getNextOpenSlot(openStall) || '08:30 AM';
    const price = openStall.clearOutActive ? Math.round(item.price * 0.75) : item.price;
    const created = onPlaceOrder(openStall.id, item, routine, ['No Salt'], slot, price);
    if (created) {
      setUpiOrder({ order: created, stall: openStall, amount: price });
    }
  };

  return (
    <div className="space-y-5">
      {/* Attention-Grabbing Dual Audience Hero: Gym Members & Office Workers */}
      {!focusStallId && (
        <section className="relative overflow-hidden rounded-3xl border border-pd-primary/25 bg-gradient-to-br from-pd-primary via-pd-primary-container to-pd-primary p-4 text-pd-on-primary shadow-md">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-pd-secondary-container px-2.5 py-0.5 text-[10px] font-extrabold text-pd-on-secondary-container">
                <span className="h-2 w-2 animate-pulse rounded-full bg-pd-secondary" />
                {openStallCount} LIVE STALLS NOW
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-0.5 text-[10px] font-semibold">
                <Briefcase className="h-3 w-3" /> 5-Day Office
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-0.5 text-[10px] font-semibold">
                <Dumbbell className="h-3 w-3" /> 6-Day Gym
              </span>
            </div>

            {onRequestLiveLocation && (
              <button
                type="button"
                onClick={onRequestLiveLocation}
                className="inline-flex items-center gap-1 rounded-full bg-white/20 px-3 py-1 text-[11px] font-bold text-white transition hover:-translate-y-0.5 hover:bg-white/30 active:scale-95"
              >
                <LocateFixed className="h-3.5 w-3.5" />
                {userLocation ? 'Live GPS On' : 'Use Live GPS'}
              </button>
            )}
          </div>

          <h2 className="mt-3 font-headline text-xl font-extrabold leading-tight sm:text-2xl">
            10-Sec Morning Protein &amp; Clean Fuel — Outside Your Gate.
          </h2>
          <p className="mt-1 text-xs text-pd-on-primary-container">
            Skip ₹45 delivery fees &amp; late office cuts. Grab ₹50–₹180 fresh sprout bowls,
            boiled eggs &amp; overnight oats directly from verified street carts.
          </p>

          <div className="mt-3.5 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleSimulateRushOrder}
              className="inline-flex items-center gap-1.5 rounded-full bg-pd-surface-lowest px-4 py-2 text-xs font-extrabold text-pd-primary shadow-sm transition hover:-translate-y-0.5 hover:bg-pd-surface-low active:scale-95"
            >
              <Zap className="h-3.5 w-3.5 fill-current" /> Try 1-Tap Order Flow
            </button>
            <a
              href="#section-stalls"
              className="inline-flex items-center gap-1 rounded-full border border-white/40 bg-white/10 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-white/20"
            >
              Explore Map <ArrowRight className="h-3.5 w-3.5" />
            </a>
          </div>
        </section>
      )}

      {/* Rain Alert Banner */}
      {weather?.isRaining && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-pd-warning/40 bg-amber-50 p-3.5 text-amber-950">
          <CloudRain className="mt-0.5 h-5 w-5 shrink-0 text-pd-warning" />
          <div className="min-w-0">
            <p className="text-xs font-bold">{t('rainAlertTitle')}</p>
            <p className="text-xs leading-snug opacity-90">{t('rainAlertBody')}</p>
          </div>
        </div>
      )}

      {/* Smart Swap Banner */}
      {smartSwapInfo && (
        <div className="rounded-2xl border border-pd-primary/30 bg-pd-surface-container p-4 text-pd-ink shadow-sm">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-pd-primary">
                <AlertTriangle className="h-4 w-4 shrink-0" /> {t('smartSwapTitle')}
              </p>
              <p className="mt-1 text-xs text-pd-ink-muted">
                <strong className="text-pd-ink">{smartSwapInfo.closedStall.name}</strong> is
                closed/paused. Routine Pass protected (+1 day rollover).
              </p>
              <p className="mt-1 text-xs font-semibold text-pd-ink">
                Nearest open: {smartSwapInfo.recommended.name} (
                <span className="font-mono tabular-nums text-pd-secondary">
                  {formatDistance(smartSwapInfo.recommended.distance)}
                </span>
                )
              </p>
            </div>
            <Link
              to={`/stall/${smartSwapInfo.recommended.id}`}
              className="inline-flex shrink-0 items-center gap-1 rounded-full bg-pd-primary px-3.5 py-2 text-xs font-semibold text-pd-on-primary hover:bg-pd-primary-container"
            >
              {t('switchToStall')} <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      )}

      {/* Routine Segmented Toggle (Matches Stitch header) */}
      {!focusStallId && (
        <div
          className="grid grid-cols-2 rounded-full border border-pd-outline-variant bg-pd-surface-container p-1"
          role="tablist"
          aria-label="Routine Mode"
        >
          {['Office · Mon–Fri', 'Morning Gym · Mon–Sat'].map((mode) => (
            <button
              key={mode}
              type="button"
              role="tab"
              aria-selected={routine === mode}
              onClick={() => setRoutine(mode)}
              className={`rounded-full px-3 py-2 text-xs font-semibold transition ${
                routine === mode
                  ? 'bg-pd-surface-lowest text-pd-ink shadow-sm'
                  : 'text-pd-ink-muted hover:text-pd-ink'
              }`}
            >
              {mode}
            </button>
          ))}
        </div>
      )}

      {/* Active Order Handoff Card */}
      {activeOrder && (
        <div
          id="section-pickup"
          className={`scroll-mt-24 rounded-2xl border p-4 shadow-sm ${
            activeOrderStall?.emergencyClosed
              ? 'border-pd-error bg-pd-error-container text-pd-on-error-container'
              : 'border-pd-primary/25 bg-pd-primary text-pd-on-primary'
          }`}
        >
          {activeOrderStall?.emergencyClosed && (
            <p className="mb-2 flex items-center gap-1.5 rounded-full bg-pd-error px-3 py-1 text-xs font-bold text-white">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              Stall Emergency Closed — Please do not travel.
            </p>
          )}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <span
                className={`text-[11px] font-semibold uppercase tracking-wide ${
                  activeOrderStall?.emergencyClosed
                    ? 'text-pd-on-error-container'
                    : 'text-pd-on-primary-container'
                }`}
              >
                {t('expressPickupCode')}
              </span>
              <p className="font-mono text-3xl font-bold tracking-widest tabular-nums">
                #{activeOrder.code}
              </p>
              <p className="text-xs font-medium opacity-95">
                {activeOrder.qty}x {activeOrder.itemName} · Slot {activeOrder.slot}
              </p>
              {activeOrder.customizations?.length > 0 && (
                <p className="mt-0.5 text-[11px] opacity-85">
                  {activeOrder.customizations.join(', ')}
                </p>
              )}
            </div>

            <div className="flex flex-col gap-1.5">
              <button
                onClick={() => onTwoMinsAway(activeOrder.id)}
                disabled={activeOrder.twoMinsAway || activeOrderStall?.emergencyClosed}
                className={`flex items-center justify-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold shadow-sm transition ${
                  activeOrder.twoMinsAway
                    ? 'bg-pd-secondary-container text-pd-on-secondary-container'
                    : 'bg-pd-surface-lowest text-pd-ink hover:bg-pd-surface-low disabled:opacity-50'
                }`}
              >
                <Zap className="h-3.5 w-3.5" />
                {activeOrder.twoMinsAway ? t('vendorPinged') : t('twoMinsAway')}
              </button>
              {activeOrderStall && (
                <div className="flex gap-1.5">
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
                    className="flex flex-1 items-center justify-center gap-1 rounded-full border border-white/40 bg-white/15 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/25"
                  >
                    <Smartphone className="h-3.5 w-3.5" /> {t('payUpiPickup')}
                  </button>
                  <a
                    href={buildWhatsAppLink(activeOrderStall, activeOrder)}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center justify-center gap-1 rounded-full border border-white/40 bg-white/15 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/25"
                    title="Direct WhatsApp ping (low-4G fallback)"
                  >
                    <MessageCircle className="h-3.5 w-3.5" /> WA
                  </a>
                </div>
              )}
            </div>
          </div>
          <p className="mt-2.5 text-[11px] opacity-85">
            ₹0 platform fee · Pay directly via vendor UPI QR/ID at pickup.
          </p>

          {/* Swiggy-style 4-Step Live Order Timeline */}
          {!activeOrderStall?.emergencyClosed && (
            <div className="mt-3 grid grid-cols-4 gap-1.5 rounded-2xl bg-white/15 p-2.5 text-center text-[10px] font-bold">
              {[
                { key: 'PLACED', label: 'Placed', done: true },
                {
                  key: 'PREPPING',
                  label: 'Prepping',
                  done: ['PREPPING', 'READY', 'PICKED_UP'].includes(activeOrder.status),
                },
                {
                  key: 'READY',
                  label: 'Ready',
                  done: ['READY', 'PICKED_UP'].includes(activeOrder.status),
                },
                {
                  key: 'PICKED_UP',
                  label: 'Handed Off',
                  done: activeOrder.status === 'PICKED_UP',
                },
              ].map((step) => (
                <div key={step.key} className="flex flex-col items-center gap-1">
                  <span
                    className={`h-2 w-full rounded-full transition-all ${
                      step.done ? 'bg-pd-secondary-container' : 'bg-white/25'
                    }`}
                  />
                  <span className={step.done ? 'text-white' : 'text-white/60'}>
                    {step.label}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* My Usual · 2-Sec Reorder Card (Signature Stitch Component) */}
      {!focusStallId && usual && (
        <article className="w-full rounded-2xl border border-pd-outline-variant bg-pd-surface-low p-4 shadow-sm">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-1">
                <Star className="h-3.5 w-3.5 fill-pd-primary text-pd-primary" />
                <span className="text-[11px] font-bold uppercase tracking-wide text-pd-primary">
                  {t('myUsual')} · 2-Sec Reorder
                </span>
              </div>
              <h2 className="mt-1 font-headline text-lg font-bold text-pd-ink">
                {usual.itemName}
              </h2>
              <p className="truncate text-xs text-pd-ink-muted">
                {usual.stallName}
                {usual.customizations?.length > 0
                  ? ` · ${usual.customizations.join(', ')}`
                  : ''}
              </p>
            </div>
            <button
              disabled={!canReorderUsual}
              onClick={handleReorderUsual}
              className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1 rounded-full bg-pd-primary px-4 py-2 text-xs font-semibold text-pd-on-primary transition hover:bg-pd-primary-container disabled:bg-pd-outline-variant"
            >
              <Zap className="h-3.5 w-3.5 fill-current" />
              {canReorderUsual
                ? `Grab ₹${
                    usualStall.clearOutActive
                      ? Math.round(usualItem.price * 0.75)
                      : usualItem.price
                  }`
                : t('soldOut')}
            </button>
          </div>
          <div className="mt-3 flex items-center gap-1.5 border-t border-pd-outline-variant/60 pt-2 text-xs font-semibold text-pd-secondary">
            <span className="h-2 w-2 rounded-full bg-pd-secondary" />
            <span className="tabular-nums">
              {usualItem?.stock ?? 0} trays left · Express Pickup
            </span>
          </div>
        </article>
      )}

      {/* Goal & Budget Filter Chips (Stitch Horizontal Scroll Rail) */}
      {!focusStallId && (
        <div className="no-scrollbar flex items-center gap-2 overflow-x-auto pb-0.5">
          {[
            { id: 'ALL', label: 'All Stalls' },
            { id: 'budget', label: 'Budget ₹50–₹80' },
            { id: 'popup', label: 'Oats & Fruit Bowls' },
          ].map((f) => (
            <button
              key={f.id}
              onClick={() => setFilter(f.id)}
              className={`shrink-0 whitespace-nowrap rounded-full px-3.5 py-2 text-xs font-semibold transition ${
                filter === f.id
                  ? 'bg-pd-ink text-pd-surface'
                  : 'border border-pd-outline-variant bg-pd-surface-lowest text-pd-ink hover:bg-pd-surface-low'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      )}

      {/* Weekly Streak, Fee Savings & Daily Protein Goal Meter */}
      {!focusStallId && (
        <section className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <div className="flex items-center justify-between gap-2 rounded-2xl border border-pd-outline-variant bg-pd-surface-low p-3.5">
            <div>
              <p className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-pd-primary">
                <Flame className="h-3.5 w-3.5 fill-pd-primary" /> Routine Streak &amp; Savings
              </p>
              <p className="mt-1 font-headline text-base font-bold text-pd-ink">
                {streakDays}-Day Streak
              </p>
              <p className="text-[11px] text-pd-ink-muted">
                {totalOrdersCount} pickups · ₹0 delivery fees
              </p>
            </div>
            <div className="rounded-2xl bg-pd-secondary-container/55 px-3 py-2 text-right">
              <p className="font-mono text-base font-bold leading-none text-pd-on-secondary-container tabular-nums">
                ₹{estSavingsInr}
              </p>
              <p className="mt-0.5 text-[10px] font-semibold text-pd-on-secondary-container">
                saved
              </p>
            </div>
          </div>

          <div className="rounded-2xl border border-pd-outline-variant bg-pd-surface-lowest p-3.5">
            <div className="flex items-center justify-between gap-2">
              <p className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-pd-secondary">
                <Dumbbell className="h-3.5 w-3.5" /> Daily Protein Goal
              </p>
              <div className="flex gap-1">
                {[60, 100, 140].map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => handleSetProteinGoal(g)}
                    className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-bold ${
                      proteinGoal === g
                        ? 'bg-pd-secondary text-white'
                        : 'bg-pd-surface-low text-pd-ink-muted'
                    }`}
                  >
                    {g}g
                  </button>
                ))}
              </div>
            </div>
            <div className="mt-2 flex items-baseline justify-between">
              <span className="font-mono text-sm font-bold text-pd-ink tabular-nums">
                {loggedProteinGrams}g / {proteinGoal}g
              </span>
              <span className="font-mono text-xs font-bold text-pd-secondary tabular-nums">
                {proteinPct}%
              </span>
            </div>
            <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-pd-surface-container">
              <div
                className="h-full rounded-full bg-pd-secondary transition-all duration-300"
                style={{ width: `${proteinPct}%` }}
              />
            </div>
          </div>
        </section>
      )}

      {/* Weekly Routine Passes */}
      {!focusStallId && (
        <section
          id="section-passes"
          className="scroll-mt-24 rounded-2xl border border-pd-outline-variant bg-pd-surface-lowest p-4 shadow-sm"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-1.5 font-headline text-base font-bold text-pd-ink">
              <Ticket className="h-4 w-4 text-pd-primary" /> {t('routinePasses')}
            </h2>
            <span className="rounded-full bg-pd-secondary-container px-2.5 py-0.5 text-[10px] font-bold text-pd-on-secondary-container">
              +1 Rain Rollover
            </span>
          </div>

          <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {[
              {
                planType: 'OFFICE_5DAY',
                title: t('officePassTitle'),
                days: 5,
                desc: 'Mon–Fri Express Pickup · Direct UPI',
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
                  className={`rounded-2xl border p-3.5 ${
                    existing
                      ? 'border-pd-secondary/40 bg-pd-surface-low'
                      : 'border-pd-outline-variant bg-pd-surface'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-bold text-pd-ink">{plan.title}</p>
                      <p className="text-[11px] text-pd-ink-muted">{plan.desc}</p>
                    </div>
                    {existing && (
                      <div className="text-right">
                        <p className="font-mono text-xl font-bold leading-none text-pd-secondary tabular-nums">
                          {existing.remainingDays}
                        </p>
                        <p className="text-[10px] font-semibold text-pd-secondary">
                          {t('daysLeft')}
                        </p>
                      </div>
                    )}
                  </div>

                  {existing ? (
                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-1 text-[11px]">
                      <span className="font-medium text-pd-ink-muted">
                        {linkedStall?.name || existing.stallName} · {existing.slot}
                      </span>
                      {existing.rolloverDaysAdded > 0 && (
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 font-bold text-amber-900">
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
                      className="mt-3 w-full rounded-full bg-pd-primary py-2 text-xs font-semibold text-pd-on-primary hover:bg-pd-primary-container"
                    >
                      {t('activatePass')} ({plan.days} Days)
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Free OpenStreetMap 500m Zone Map */}
      <section id="section-stalls" className="scroll-mt-24">
        {!focusStallId && (
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-headline text-base font-bold text-pd-ink">
                {zone?.name || t('healthyStallsNear')}
              </h2>
              <span className="font-mono text-[11px] font-semibold text-pd-secondary tabular-nums">
                {zone?.radiusMeters || 500}m geofence ·{' '}
                {userLocation ? 'Centered on Your Live GPS' : 'Centered on Zone'}
              </span>
            </div>
            {onRequestLiveLocation && (
              <button
                type="button"
                onClick={onRequestLiveLocation}
                className="inline-flex items-center gap-1 rounded-full border border-pd-outline-variant bg-pd-surface-lowest px-3 py-1.5 text-xs font-semibold text-pd-primary transition hover:-translate-y-0.5 hover:bg-pd-surface-low hover:shadow-sm active:scale-95"
              >
                <LocateFixed className="h-3.5 w-3.5" />
                {userLocation ? 'Refresh Live GPS' : 'Pin My Live Spot'}
              </button>
            )}
          </div>
        )}
        <StallMap
          stalls={visibleStalls}
          zone={zone}
          officePin={officePin}
          gymPin={gymPin}
          userLocation={userLocation}
          onSelectStall={setSelectedStallId}
        />
      </section>

      {/* Stall Cards */}
      <div className="space-y-4">
        {visibleStalls.map((stall) => {
          const isPaused =
            !stall.isOpen || stall.rainMode === 'PAUSED_RAIN' || stall.emergencyClosed;
          const cap = stall.slotCapacity || 15;
          const dist = distanceOrigin
            ? distanceMeters(distanceOrigin.lat, distanceOrigin.lng, stall.lat, stall.lng)
            : null;
          const walkMins = dist !== null ? Math.max(1, Math.round(dist / 80)) : null;
          const hygieneScore = Object.values(stall.hygieneChecks || {}).filter(Boolean).length;

          return (
            <article
              key={stall.id}
              className={`rounded-2xl border bg-pd-surface-lowest p-4 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md ${
                selectedStallId === stall.id
                  ? 'border-pd-primary ring-2 ring-pd-primary/20'
                  : 'border-pd-outline-variant'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <h3 className="font-headline text-lg font-bold text-pd-ink">
                      {stall.name}
                    </h3>
                    {stall.verifiedClean && (
                      <span
                        title="Gloves, Covered Prep, Clean Pack & FSSAI audited"
                        className="inline-flex items-center gap-1 rounded-full bg-pd-secondary-container px-2.5 py-0.5 text-[11px] font-semibold text-pd-on-secondary-container"
                      >
                        <ShieldCheck className="h-3.5 w-3.5" /> {t('verifiedClean')} ({hygieneScore}/4)
                      </span>
                    )}
                  </div>
                  <p className="mt-1 flex flex-wrap items-center gap-1 text-xs text-pd-ink-muted">
                    <MapPin className="h-3.5 w-3.5 shrink-0 text-pd-primary" />
                    <span className="truncate">{stall.landmark}</span>
                    {dist !== null && (
                      <span className="font-mono font-semibold text-pd-secondary tabular-nums">
                        · {formatDistance(dist)} · {walkMins} min walk
                      </span>
                    )}
                  </p>
                  <p className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-pd-ink-muted">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5" /> {t('closesAt')} {stall.closingTime}
                    </span>
                    {!focusStallId && (
                      <Link
                        to={`/stall/${stall.id}`}
                        className="inline-flex items-center gap-0.5 font-semibold text-pd-primary hover:underline"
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
                  className="inline-flex shrink-0 items-center gap-1 rounded-full border border-pd-outline-variant bg-pd-surface-low px-3 py-1.5 text-xs font-semibold text-pd-ink hover:bg-pd-surface-container"
                >
                  <Navigation className="h-3.5 w-3.5 text-pd-primary" /> {t('directions')}
                </a>
              </div>

              {stall.emergencyClosed && (
                <div className="mt-3 flex items-center gap-1.5 rounded-xl bg-pd-error px-3 py-2 text-xs font-bold text-white">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  Emergency Close Active — Ordering frozen for this stall.
                </div>
              )}

              {stall.clearOutActive && !isPaused && (
                <div className="mt-3 flex items-center gap-1.5 rounded-xl bg-pd-surface-container px-3 py-1.5 text-xs font-bold text-pd-primary">
                  <Sparkles className="h-4 w-4 shrink-0" /> {t('clearOutBanner')}
                </div>
              )}

              {stall.rainMode === 'SHELTER_DROP' && stall.isOpen && !stall.emergencyClosed && (
                <div className="mt-3 rounded-xl bg-pd-tertiary/10 px-3 py-1.5 text-xs font-semibold text-pd-tertiary">
                  {t('rainModeBanner')}
                </div>
              )}

              {/* Slot Capacity Bar */}
              {!isPaused && (
                <div className="no-scrollbar mt-3 flex gap-1.5 overflow-x-auto pb-1">
                  {PICKUP_SLOTS.map((slot) => {
                    const booked = getSlotBookedCount(stall.id, slot);
                    const full = booked >= cap;
                    return (
                      <span
                        key={slot}
                        className={`shrink-0 rounded-full px-2.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums ${
                          full
                            ? 'bg-pd-error-container text-pd-on-error-container line-through'
                            : 'bg-pd-surface-low text-pd-ink-muted'
                        }`}
                      >
                        {slot} ({booked}/{cap})
                      </span>
                    );
                  })}
                </div>
              )}

              {isPaused ? (
                <div className="mt-3 rounded-xl bg-pd-surface-low p-3 text-xs font-medium text-pd-ink-muted">
                  {t('stallPausedMsg')}
                </div>
              ) : (
                <div className="mt-2 divide-y divide-pd-outline-variant/50">
                  {stall.items.map((item) => {
                    const finalPrice = stall.clearOutActive
                      ? Math.round(item.price * 0.75)
                      : item.price;
                    return (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-2 py-3"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              title={item.dietType === 'EGG' ? 'Contains Egg' : 'Pure Veg'}
                              className={`inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-sm border ${
                                item.dietType === 'EGG'
                                  ? 'border-amber-600'
                                  : 'border-pd-secondary'
                              }`}
                            >
                              <span
                                className={`h-1.5 w-1.5 rounded-full ${
                                  item.dietType === 'EGG' ? 'bg-amber-600' : 'bg-pd-secondary'
                                }`}
                              />
                            </span>
                            <p className="text-sm font-semibold text-pd-ink">{item.name}</p>
                            {item.bestseller && (
                              <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                                <Award className="h-2.5 w-2.5" /> Bestseller
                              </span>
                            )}
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-pd-ink-muted">
                            <span className="font-mono font-bold text-pd-ink tabular-nums">
                              ₹{finalPrice}
                            </span>
                            {stall.clearOutActive && (
                              <span className="font-mono text-pd-outline line-through tabular-nums">
                                ₹{item.price}
                              </span>
                            )}
                            <span>· {item.tag}</span>
                            {item.prepMins && (
                              <span className="font-semibold text-pd-primary">
                                · ⚡ Ready in {item.prepMins}m
                              </span>
                            )}
                            {item.proteinGrams && (
                              <span className="font-mono font-semibold text-pd-ink tabular-nums">
                                · {item.proteinGrams}g protein
                              </span>
                            )}
                            <span
                              className={`font-semibold tabular-nums ${
                                item.stock === 0
                                  ? 'text-pd-error'
                                  : item.stock <= 5
                                  ? 'text-pd-primary'
                                  : 'text-pd-secondary'
                              }`}
                            >
                              ·{' '}
                              {item.stock > 0
                                ? `${item.stock} trays ${t('left')}${
                                    item.stock <= 5 ? ' · Selling fast!' : ''
                                  }`
                                : t('soldOut')}
                            </span>
                          </div>
                        </div>

                        <button
                          disabled={item.stock <= 0}
                          onClick={() => openCustomizer(stall, item)}
                          className="min-h-[38px] shrink-0 rounded-full bg-pd-primary px-4 py-1.5 font-mono text-xs font-semibold text-pd-on-primary transition-all hover:-translate-y-0.5 hover:bg-pd-primary-container hover:shadow-sm active:scale-95 disabled:translate-y-0 disabled:bg-pd-surface-high disabled:text-pd-outline disabled:shadow-none"
                        >
                          {item.stock > 0 ? `Order ₹${finalPrice}` : t('soldOut')}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </article>
          );
        })}
      </div>

      {/* 1-Tap Bowl Customizer Modal */}
      {customizing && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-pd-ink/50 p-2 sm:items-center sm:p-4">
          <div className="w-full max-w-md rounded-3xl border border-pd-outline-variant bg-pd-surface-lowest p-5 shadow-2xl">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wide text-pd-primary">
                  1-Tap Bowl Customizer
                </p>
                <h3 className="font-headline text-lg font-bold text-pd-ink">
                  {customizing.item.name}
                </h3>
                <p className="text-xs text-pd-ink-muted">
                  {customizing.stall.name} ·{' '}
                  <strong className="font-mono tabular-nums text-pd-ink">
                    ₹
                    {customizing.stall.clearOutActive
                      ? Math.round(customizing.item.price * 0.75)
                      : customizing.item.price}
                  </strong>
                </p>
              </div>
              <button
                onClick={() => setCustomizing(null)}
                className="rounded-full p-1.5 text-pd-ink-muted hover:bg-pd-surface-low"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4">
              <p className="text-xs font-bold text-pd-ink">Quick Customizations</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {CUSTOMIZATION_OPTIONS.map((opt) => {
                  const active = selectedMods.includes(opt);
                  return (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => toggleMod(opt)}
                      className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                        active
                          ? 'bg-pd-primary text-pd-on-primary'
                          : 'border border-pd-outline-variant bg-pd-surface-low text-pd-ink hover:bg-pd-surface-container'
                      }`}
                    >
                      {active ? `✓ ${opt}` : opt}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="mt-4">
              <p className="text-xs font-bold text-pd-ink">Choose 15-Min Pickup Slot</p>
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
                      className={`rounded-2xl border px-2 py-2 font-mono text-xs font-semibold tabular-nums transition ${
                        full
                          ? 'border-pd-error/30 bg-pd-error-container text-pd-on-error-container line-through'
                          : selectedSlot === slot
                          ? 'border-pd-primary bg-pd-primary text-pd-on-primary'
                          : 'border-pd-outline-variant bg-pd-surface-low text-pd-ink hover:bg-pd-surface-container'
                      }`}
                    >
                      {slot}
                      <span className="block font-body text-[10px] font-medium opacity-85">
                        {full ? 'FULL' : `${cap - booked} left`}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <label className="mt-4 flex cursor-pointer items-center gap-2 rounded-2xl bg-pd-surface-low px-3.5 py-2.5 text-xs font-semibold text-pd-ink">
              <input
                type="checkbox"
                checked={saveAsUsualChecked}
                onChange={(e) => setSaveAsUsualChecked(e.target.checked)}
                className="h-4 w-4 rounded accent-pd-primary"
              />
              {t('saveMyUsual')} (for 2-sec reorder)
            </label>

            <button
              onClick={confirmCustomOrder}
              disabled={
                getSlotBookedCount(customizing.stall.id, selectedSlot) >=
                (customizing.stall.slotCapacity || 15)
              }
              className="mt-4 w-full rounded-full bg-pd-primary py-3 font-mono text-sm font-bold text-pd-on-primary shadow-sm transition hover:bg-pd-primary-container disabled:opacity-40"
            >
              Confirm Pickup · ₹
              {customizing.stall.clearOutActive
                ? Math.round(customizing.item.price * 0.75)
                : customizing.item.price}
            </button>
          </div>
        </div>
      )}

      {/* Direct UPI Pay Modal */}
      {upiOrder && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-pd-ink/60 p-2 sm:items-center sm:p-4">
          <div className="w-full max-w-sm rounded-3xl border border-pd-outline-variant bg-pd-surface-lowest p-5 text-center shadow-2xl">
            <div className="flex items-center justify-between">
              <span className="rounded-full bg-pd-secondary-container px-3 py-0.5 text-[11px] font-bold text-pd-on-secondary-container">
                Direct Vendor UPI (₹0 Fee)
              </span>
              <button
                onClick={() => setUpiOrder(null)}
                className="rounded-full p-1 text-pd-ink-muted hover:bg-pd-surface-low"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <p className="mt-3 text-[11px] font-bold uppercase tracking-wide text-pd-ink-muted">
              {t('expressPickupCode')}
            </p>
            <p className="font-mono text-4xl font-bold tracking-widest text-pd-primary tabular-nums">
              #{upiOrder.order.code}
            </p>
            <p className="mt-1 text-xs text-pd-ink-muted">
              {upiOrder.order.itemName} · Slot {upiOrder.order.slot}
            </p>

            <div className="mx-auto my-4 inline-flex flex-col items-center rounded-2xl border-2 border-pd-outline-variant bg-pd-surface-low p-3.5">
              <QRCodeSVG
                value={buildUpiLink(upiOrder.stall, upiOrder.amount, upiOrder.order.code)}
                size={156}
                level="M"
                fgColor="#261814"
              />
              <p className="mt-2 font-mono text-lg font-bold text-pd-ink tabular-nums">
                ₹{upiOrder.amount}
              </p>
            </div>

            <div className="flex items-center justify-between gap-2 rounded-full border border-pd-outline-variant bg-pd-surface-low px-4 py-2 text-xs">
              <span className="truncate font-mono font-semibold text-pd-ink">
                {upiOrder.stall.upiId}
              </span>
              <button
                onClick={() => copyUpi(upiOrder.stall.upiId)}
                className="inline-flex shrink-0 items-center gap-1 font-bold text-pd-primary"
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
              className="mt-3 flex w-full items-center justify-center gap-2 rounded-full bg-pd-primary py-3 text-sm font-semibold text-pd-on-primary hover:bg-pd-primary-container"
            >
              <Smartphone className="h-4 w-4" /> Open UPI App (GPay / PhonePe)
            </a>
            {onClaimOrderPaid && upiOrder.order.paymentStatus !== 'CLAIMED_PAID' && (
              <button
                type="button"
                onClick={() => {
                  onClaimOrderPaid(upiOrder.order.id);
                  setUpiOrder((prev) =>
                    prev
                      ? { ...prev, order: { ...prev.order, paymentStatus: 'CLAIMED_PAID' } }
                      : null
                  );
                }}
                className="mt-2 w-full rounded-full border border-pd-outline-variant bg-pd-surface-low py-2 text-xs font-bold text-pd-ink hover:bg-pd-surface-container"
              >
                I&apos;ve Paid via UPI (Notify Vendor)
              </button>
            )}
            {upiOrder.order.paymentStatus === 'CLAIMED_PAID' && (
              <p className="mt-2 rounded-full bg-amber-100 px-3 py-1.5 text-[11px] font-bold text-amber-900">
                Marked paid — vendor will verify in their UPI app at pickup.
              </p>
            )}
            <a
              href={buildWhatsAppLink(upiOrder.stall, upiOrder.order)}
              target="_blank"
              rel="noreferrer"
              className="mt-2 flex w-full items-center justify-center gap-2 rounded-full border border-pd-secondary/40 bg-pd-secondary-container/40 py-2.5 text-xs font-bold text-pd-on-secondary-container hover:bg-pd-secondary-container/60"
            >
              <MessageCircle className="h-4 w-4" /> Send Pickup Code on WhatsApp
            </a>
            <p className="mt-2 text-[11px] text-pd-ink-muted">
              Show pickup code <span className="font-mono font-semibold">#{upiOrder.order.code}</span>{' '}
              at {upiOrder.stall.name}.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
