import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import {
  AlertTriangle,
  Apple,
  ArrowDown,
  ArrowRight,
  BadgeCheck,
  Check,
  ChevronDown,
  Clock,
  CloudRain,
  Coffee,
  Copy,
  Dumbbell,
  Flame,
  Globe,
  LogOut,
  MapPin,
  MessageCircle,
  Navigation,
  Plus,
  ReceiptText,
  Repeat,
  Salad,
  Search,
  Smartphone,
  Sparkles,
  Sun,
  Ticket,
  User,
  Utensils,
  X,
  Zap,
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
import StitchBrandMark from '../components/StitchBrandMark';
import StallMap from '../components/StallMap';
import MyOrdersDrawer from '../components/MyOrdersDrawer';
import {
  CUSTOMIZATION_OPTIONS,
  INITIAL_ZONES,
  PICKUP_SLOTS,
} from '../data/mockStalls';
import {
  FOOD_CATEGORIES,
  HERO_IMAGE,
  getItemImage,
  getStallDistanceLabel,
  getStallImage,
  getStallPrepTime,
  getStallStartingPrice,
  itemMatchesCategory,
  stallMatchesCategory,
} from '../data/foodCatalog';
import { distanceMeters, formatDistance } from '../utils/geo';
import { loadLocalState, saveLocalState } from '../services/supabaseClient';
import { LANGUAGES, useT } from '../i18n/translations';

const CATEGORY_ICONS = {
  Dumbbell,
  Apple,
  Salad,
  Sun,
  Coffee,
  Utensils,
};

export default function BuyerApp({
  stalls = [],
  weather,
  orders = [],
  passes = [],
  usual,
  zone,
  officePin,
  gymPin,
  lang = 'en',
  user,
  userArea = '',
  ordersDrawerOpen = false,
  onSetOrdersDrawerOpen,
  onCycleLang,
  onLogout,
  onUpdateZone,
  onSaveArea,
  onOpenAuthModal,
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
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('ALL');
  const [showMap, setShowMap] = useState(false);
  const [selectedStallId, setSelectedStallId] = useState(focusStallId);

  const [locationMenuOpen, setLocationMenuOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [areaDraft, setAreaDraft] = useState('');

  const [customizing, setCustomizing] = useState(null);
  const [selectedMods, setSelectedMods] = useState([]);
  const [selectedSlot, setSelectedSlot] = useState('08:30 AM');
  const [saveAsUsualChecked, setSaveAsUsualChecked] = useState(false);

  const [upiOrder, setUpiOrder] = useState(null);
  const [copiedUpi, setCopiedUpi] = useState(false);
  const [internalOrdersOpen, setInternalOrdersOpen] = useState(false);
  const [proteinGoal, setProteinGoal] = useState(() =>
    loadLocalState('protidesk_protein_goal_v1', 100)
  );

  const isDrawerOpen = onSetOrdersDrawerOpen ? ordersDrawerOpen : internalOrdersOpen;
  const setDrawerOpen = onSetOrdersDrawerOpen || setInternalOrdersOpen;

  const isSignedIn =
    user && (user.mode === 'LOCAL_ACCOUNT' || user.mode === 'SUPABASE');

  const activeAreaLabel =
    userArea || user?.area || zone?.name || 'Indiranagar, 100ft Rd';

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
          sum +
          (itemProteinMap[o.itemId] ?? itemProteinMap[o.itemName] ?? 16) *
            (o.qty || 1),
        0
      );
  }, [orders, stalls]);
  const proteinPct = Math.min(
    100,
    Math.round((loggedProteinGrams / Math.max(1, proteinGoal)) * 100)
  );

  const buildWhatsAppLink = (stall, order) => {
    const phone = stall?.phone ? stall.phone.replace(/\D/g, '') : '';
    const msg = encodeURIComponent(
      `Hi ${stall?.name || 'Stall'}, ProtiDesk pickup #${order.code}: ${order.qty || 1}x ${order.itemName} (Slot ${order.slot}).`
    );
    return phone ? `https://wa.me/${phone}?text=${msg}` : `https://wa.me/?text=${msg}`;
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

  const activeOrders = useMemo(
    () => orders.filter((o) => o.status !== 'PICKED_UP' && o.status !== 'CANCELLED'),
    [orders]
  );

  const nonSuspendedStalls = useMemo(
    () => stalls.filter((s) => s.approvalStatus !== 'SUSPENDED'),
    [stalls]
  );

  const verifiedCount = useMemo(
    () => nonSuspendedStalls.filter((s) => s.verifiedClean).length,
    [nonSuspendedStalls]
  );

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const visibleStalls = useMemo(() => {
    if (focusStallId) {
      return nonSuspendedStalls.filter((s) => s.id === focusStallId);
    }
    return nonSuspendedStalls.filter((stall) => {
      const catMatch = stallMatchesCategory(stall, selectedCategory);
      if (!catMatch) return false;
      if (!normalizedQuery) return true;
      const inStall = `${stall.name} ${stall.signatureDish || ''} ${stall.landmark || ''}`
        .toLowerCase()
        .includes(normalizedQuery);
      const inItems = (stall.items || []).some((item) =>
        `${item.name} ${item.description || ''} ${item.tag || ''}`
          .toLowerCase()
          .includes(normalizedQuery)
      );
      return inStall || inItems;
    });
  }, [nonSuspendedStalls, focusStallId, selectedCategory, normalizedQuery]);

  // Featured Food Items — prioritize Stitch featured items, filtered by search/category
  const featuredItems = useMemo(() => {
    const all = [];
    nonSuspendedStalls.forEach((stall) => {
      (stall.items || []).forEach((item) => {
        all.push({ stall, item });
      });
    });

    const filtered = all.filter(({ stall, item }) => {
      if (!itemMatchesCategory(item, selectedCategory)) return false;
      if (!normalizedQuery) return true;
      return `${item.name} ${item.description || ''} ${item.tag || ''} ${stall.name}`
        .toLowerCase()
        .includes(normalizedQuery);
    });

    const featuredFirst = [
      ...filtered.filter((entry) => entry.item.featured),
      ...filtered.filter((entry) => !entry.item.featured),
    ];

    return featuredFirst.slice(0, normalizedQuery || selectedCategory !== 'ALL' ? 8 : 4);
  }, [nonSuspendedStalls, selectedCategory, normalizedQuery]);

  // My Usual Routine cards — Stitch 3-slot daily habit section wired to real stalls
  const routineCards = useMemo(() => {
    const slots = [];
    if (usual) {
      const uStall = stalls.find((s) => s.id === usual.stallId);
      const uItem = uStall?.items?.find((i) => i.id === usual.itemId);
      if (uStall && uItem) {
        slots.push({
          key: 'saved-usual',
          timeLabel: `My Usual · ${usual.slot || '8:30 AM'}`,
          timeTone: 'fresh',
          stall: uStall,
          item: uItem,
          slot: usual.slot || '08:30 AM',
          customizations: usual.customizations || [],
        });
      }
    }

    const presets = [
      {
        key: 'morning',
        timeLabel: 'Morning · 8:30 AM',
        timeTone: 'fresh',
        match: (i) => i.name.toLowerCase().includes('moong') || i.name.toLowerCase().includes('sprout'),
        slot: '08:30 AM',
      },
      {
        key: 'lunch',
        timeLabel: 'Lunch · 1:00 PM',
        timeTone: 'fresh',
        match: (i) => i.name.toLowerCase().includes('paneer'),
        slot: '09:00 AM',
      },
      {
        key: 'evening',
        timeLabel: 'Evening · 5:00 PM',
        timeTone: 'warm',
        match: (i) => i.name.toLowerCase().includes('fruit') || i.name.toLowerCase().includes('chia'),
        slot: '09:30 AM',
      },
    ];

    presets.forEach((preset) => {
      if (slots.length >= 3) return;
      for (const stall of nonSuspendedStalls) {
        const found = (stall.items || []).find(preset.match);
        if (found && !slots.some((s) => s.item.id === found.id)) {
          slots.push({
            key: preset.key,
            timeLabel: preset.timeLabel,
            timeTone: preset.timeTone,
            stall,
            item: found,
            slot: preset.slot,
            customizations: [],
          });
          break;
        }
      }
    });

    // Ensure 3 cards if demo data was modified
    if (slots.length < 3) {
      for (const stall of nonSuspendedStalls) {
        for (const item of stall.items || []) {
          if (slots.length >= 3) break;
          if (!slots.some((s) => s.item.id === item.id)) {
            slots.push({
              key: `fallback-${item.id}`,
              timeLabel: slots.length === 2 ? 'Evening · 5:00 PM' : 'Morning · 8:30 AM',
              timeTone: slots.length === 2 ? 'warm' : 'fresh',
              stall,
              item,
              slot: '08:30 AM',
              customizations: [],
            });
          }
        }
      }
    }

    return slots.slice(0, 3);
  }, [nonSuspendedStalls, stalls, usual]);

  const getSlotBookedCount = (stallId, slot) =>
    orders
      .filter(
        (o) => o.stallId === stallId && o.slot === slot && o.status !== 'CANCELLED'
      )
      .reduce((sum, o) => sum + (o.qty || 1), 0);

  const getNextOpenSlot = (stall) => {
    const cap = stall.slotCapacity || 15;
    return (
      PICKUP_SLOTS.find((slot) => getSlotBookedCount(stall.id, slot) < cap) || null
    );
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

    if (saveAsUsualChecked && onSaveUsual) {
      onSaveUsual({
        stallId: stall.id,
        stallName: stall.name,
        itemId: item.id,
        itemName: item.name,
        customizations: selectedMods,
        slot: selectedSlot,
      });
    }

    const created = onPlaceOrder?.(
      stall.id,
      item,
      selectedSlot,
      selectedMods,
      selectedSlot,
      finalPrice
    );
    setCustomizing(null);
    if (created) {
      setUpiOrder({ order: created, stall, amount: finalPrice });
    }
  };

  const handleQuickReorder = (card) => {
    const { stall, item, customizations = [], slot } = card;
    const isPaused =
      !stall.isOpen || stall.rainMode === 'PAUSED_RAIN' || stall.emergencyClosed;
    if (isPaused || item.stock <= 0) return;

    const finalPrice = stall.clearOutActive
      ? Math.round(item.price * 0.75)
      : item.price;
    const openSlot = getNextOpenSlot(stall) || slot || '08:30 AM';
    const created = onPlaceOrder?.(
      stall.id,
      item,
      card.timeLabel || 'Routine Reorder',
      customizations,
      openSlot,
      finalPrice
    );
    if (created) {
      setUpiOrder({ order: created, stall, amount: finalPrice });
    }
  };

  const handleToggleCategory = (catId) => {
    setSelectedCategory((prev) => (prev === catId ? 'ALL' : catId));
  };

  const handleSaveCustomArea = (e) => {
    e.preventDefault();
    if (areaDraft.trim() && onSaveArea) {
      onSaveArea(areaDraft.trim());
    }
    setAreaDraft('');
    setLocationMenuOpen(false);
  };

  const radiusLabel =
    (zone?.radiusMeters || 1000) >= 1000
      ? `${((zone?.radiusMeters || 1000) / 1000).toFixed(0)} km`
      : `${zone?.radiusMeters || 500} m`;

  const focusedStall = focusStallId ? visibleStalls[0] : null;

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
    <div className="flex min-h-screen flex-col bg-light-surface pb-20 text-light-on-surface md:pb-0">
      {/* Sticky Top Header (Stitch Buyer Marketplace) */}
      <header className="no-print sticky top-0 z-30 border-b border-light-outline-variant/60 bg-light-surface-container-lowest">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2.5 px-page-margin py-3 md:flex-nowrap md:gap-gutter-md md:px-gutter-lg">
          {/* Left: Brand + Location Pill */}
          <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3 md:flex-none">
            <StitchBrandMark to="/marketplace" showSubtitle={false} />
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

            <div className="relative min-w-0 flex-1 sm:flex-none">
              <button
                type="button"
                onClick={() => {
                  setLocationMenuOpen((prev) => !prev);
                  setProfileMenuOpen(false);
                }}
                className="inline-flex w-full max-w-[165px] items-center gap-1 rounded-full bg-light-surface-container-low px-2.5 py-1.5 font-label text-label-sm text-light-on-surface transition-colors duration-state-change hover:bg-light-surface-container sm:w-auto sm:max-w-[230px] sm:gap-1.5 sm:px-3 sm:text-label-md"
                aria-expanded={locationMenuOpen}
                aria-label="Change neighbourhood location"
              >
                <MapPin className="h-4 w-4 shrink-0 text-light-primary" />
                <span className="truncate">{activeAreaLabel}</span>
                <ChevronDown className="h-3.5 w-3.5 shrink-0 text-light-on-surface-variant" />
              </button>

              {locationMenuOpen && (
                <div className="fixed left-4 right-4 top-16 z-40 rounded-xl border border-light-outline-variant/80 bg-light-surface-container-lowest p-gutter-md shadow-lg sm:absolute sm:left-0 sm:right-auto sm:top-full sm:mt-2 sm:w-72">
                  <div className="flex items-center justify-between">
                    <p className="font-label text-label-md text-light-on-surface">
                      Your Neighbourhood
                    </p>
                    <button
                      type="button"
                      onClick={() => setLocationMenuOpen(false)}
                      className="rounded-full p-1 text-light-outline hover:bg-light-surface-container-low"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                  <div className="mt-2 space-y-1.5">
                    {INITIAL_ZONES.map((z) => (
                      <button
                        key={z.id}
                        type="button"
                        onClick={() => {
                          onUpdateZone?.(z);
                          onSaveArea?.(z.name);
                          setLocationMenuOpen(false);
                        }}
                        className={`flex w-full items-center justify-between rounded-md px-3 py-2 text-left font-body text-body-sm transition-colors ${
                          zone?.id === z.id
                            ? 'bg-fresh-tint font-medium text-light-primary'
                            : 'hover:bg-light-surface-container-low text-light-on-surface'
                        }`}
                      >
                        <span className="truncate">{z.name}</span>
                        {zone?.id === z.id && <Check className="h-4 w-4 shrink-0" />}
                      </button>
                    ))}
                  </div>
                  <form onSubmit={handleSaveCustomArea} className="mt-3 flex gap-1.5 border-t border-light-surface-container pt-3">
                    <input
                      type="text"
                      value={areaDraft}
                      onChange={(e) => setAreaDraft(e.target.value)}
                      placeholder="Set custom area..."
                      className="input-stitch py-1.5 text-body-sm"
                    />
                    <button
                      type="submit"
                      className="btn-stitch-primary shrink-0 px-3 py-1.5 text-label-sm"
                    >
                      Save
                    </button>
                  </form>
                  {onOpenAuthModal && (
                    <button
                      type="button"
                      onClick={() => {
                        setLocationMenuOpen(false);
                        onOpenAuthModal();
                      }}
                      className="mt-2 w-full rounded-full border border-light-outline-variant px-3 py-1.5 font-label text-label-sm text-light-primary hover:bg-fresh-tint"
                    >
                      Pin Office Gate &amp; Gym on Map
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Center: Search Bar */}
          {!focusStallId && (
            <div className="order-3 w-full md:order-2 md:max-w-md lg:max-w-lg">
              <div className="relative">
                <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-light-outline" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search sprouts, paneer bowls, stalls..."
                  aria-label="Search food or stalls"
                  className="w-full rounded-full border border-light-outline-variant/60 bg-light-surface-container-low py-2.5 pl-11 pr-9 font-body text-body-md text-light-on-surface placeholder:text-light-outline transition-colors duration-state-change focus:border-light-primary focus:bg-light-surface-container-lowest focus:outline-none focus:ring-2 focus:ring-light-primary/20"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-0.5 text-light-outline hover:text-light-on-surface"
                    aria-label="Clear search"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Right: My Orders Pill + Profile Icon */}
          <div className="order-2 flex items-center gap-2.5 md:order-3">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="hidden items-center gap-2 rounded-full border border-light-outline-variant bg-light-surface-container-lowest px-4 py-2 font-label text-label-lg text-light-on-surface transition-colors duration-state-change hover:bg-light-surface-container-low md:inline-flex"
            >
              <ReceiptText className="h-4 w-4 text-light-primary" />
              <span>My Orders</span>
              {activeOrders.length > 0 && (
                <span className="badge-stitch-numeric">{activeOrders.length}</span>
              )}
            </button>

            <div className="relative">
              {isSignedIn ? (
                <button
                  type="button"
                  onClick={() => {
                    setProfileMenuOpen((prev) => !prev);
                    setLocationMenuOpen(false);
                  }}
                  className="flex h-10 w-10 items-center justify-center rounded-full border border-light-outline-variant/60 bg-fresh-tint font-headline text-title-md text-light-primary transition-colors hover:bg-light-surface-variant"
                  aria-label="Account menu"
                  title={user.name || 'Account'}
                >
                  {(user.name || 'U').charAt(0).toUpperCase()}
                </button>
              ) : (
                <Link
                  to="/login"
                  className="flex h-10 w-10 items-center justify-center rounded-full border border-light-outline-variant/60 bg-fresh-tint text-light-primary transition-colors hover:bg-light-surface-variant"
                  aria-label="Log in to ProtiDesk"
                  title="Log in"
                >
                  <User className="h-5 w-5" />
                </Link>
              )}

              {profileMenuOpen && isSignedIn && (
                <div className="absolute right-0 top-full z-40 mt-2 w-60 rounded-xl border border-light-outline-variant/80 bg-light-surface-container-lowest p-3 shadow-lg">
                  <div className="border-b border-light-surface-container pb-2.5">
                    <p className="truncate font-headline text-title-md text-light-on-surface">
                      {user.name}
                    </p>
                    <p className="truncate font-body text-body-sm text-light-on-surface-variant">
                      {user.email || user.phone || 'Buyer Account'}
                    </p>
                  </div>
                  <div className="mt-2 space-y-1">
                    {onOpenAuthModal && (
                      <button
                        type="button"
                        onClick={() => {
                          setProfileMenuOpen(false);
                          onOpenAuthModal();
                        }}
                        className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left font-body text-body-sm text-light-on-surface hover:bg-light-surface-container-low"
                      >
                        <MapPin className="h-4 w-4 text-light-primary" />
                        Routine &amp; Pin Setup
                      </button>
                    )}
                    {onCycleLang && (
                      <button
                        type="button"
                        onClick={onCycleLang}
                        className="flex w-full items-center justify-between rounded-md px-2.5 py-2 text-left font-body text-body-sm text-light-on-surface hover:bg-light-surface-container-low"
                      >
                        <span className="flex items-center gap-2">
                          <Globe className="h-4 w-4 text-light-primary" />
                          Language
                        </span>
                        <span className="font-label text-label-sm text-light-primary">
                          {LANGUAGES.find((l) => l.id === lang)?.label || 'EN'}
                        </span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setProfileMenuOpen(false);
                        onLogout?.();
                      }}
                      className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left font-body text-body-sm text-light-error hover:bg-light-error-container/40"
                    >
                      <LogOut className="h-4 w-4" />
                      Log out
                    </button>
                  </div>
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
      </header>

      {/* Main Content */}
      <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-gutter-xl px-page-margin py-gutter-lg md:px-gutter-lg">
        {/* Rain Alert Banner */}
        {weather?.isRaining && (
          <div className="flex items-start gap-3 rounded-xl border border-light-secondary/30 bg-warm-tint p-gutter-md text-light-on-surface">
            <CloudRain className="mt-0.5 h-5 w-5 shrink-0 text-light-secondary" />
            <div className="min-w-0">
              <p className="font-label text-label-lg text-light-secondary">
                {t('rainAlertTitle')}
              </p>
              <p className="mt-0.5 font-body text-body-sm text-light-on-surface-variant">
                {t('rainAlertBody')}
              </p>
            </div>
          </div>
        )}

        {/* Smart Swap Banner */}
        {smartSwapInfo && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-light-secondary/30 bg-warm-tint p-gutter-md">
            <div className="min-w-0">
              <p className="flex items-center gap-1.5 font-label text-label-md text-light-secondary">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                {t('smartSwapTitle')}
              </p>
              <p className="mt-1 font-body text-body-sm text-light-on-surface-variant">
                <strong className="text-light-on-surface">
                  {smartSwapInfo.closedStall.name}
                </strong>{' '}
                is closed or paused. Routine Pass protected (+1 day rollover). Nearest open:{' '}
                <strong className="text-light-on-surface">
                  {smartSwapInfo.recommended.name}
                </strong>{' '}
                ({formatDistance(smartSwapInfo.recommended.distance)}).
              </p>
            </div>
            <Link
              to={`/stall/${smartSwapInfo.recommended.id}`}
              className="btn-stitch-primary shrink-0 px-4 py-2 text-label-md"
            >
              {t('switchToStall')}
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        )}

        {/* ================= FOCUSED STALL MENU VIEW (/stall/:id) ================= */}
        {focusStallId && focusedStall ? (
          <section className="space-y-gutter-lg">
            {(() => {
              const isPaused =
                !focusedStall.isOpen ||
                focusedStall.rainMode === 'PAUSED_RAIN' ||
                focusedStall.emergencyClosed;
              const cap = focusedStall.slotCapacity || 15;
              const dist = officePin
                ? distanceMeters(
                    officePin.lat,
                    officePin.lng,
                    focusedStall.lat,
                    focusedStall.lng
                  )
                : null;

              return (
                <>
                  <div className="grid grid-cols-1 overflow-hidden rounded-xl border border-light-outline-variant/60 bg-light-surface-container-lowest shadow-sm lg:grid-cols-12">
                    <div className="h-56 w-full sm:h-72 lg:col-span-5 lg:h-full">
                      <img
                        src={getStallImage(focusedStall, 0)}
                        alt={focusedStall.name}
                        className="h-full w-full object-cover"
                      />
                    </div>
                    <div className="flex flex-col justify-between gap-4 p-gutter-lg lg:col-span-7">
                      <div className="space-y-2.5">
                        <div className="flex flex-wrap items-center gap-2">
                          {focusedStall.verifiedClean ? (
                            <span className="badge-stitch-success">
                              <BadgeCheck className="h-4 w-4" />
                              Hygiene Verified
                            </span>
                          ) : (
                            <span className="badge-stitch-warning">Hygiene check pending</span>
                          )}
                          <span
                            className={`inline-flex items-center gap-1.5 font-label text-label-sm ${
                              isPaused ? 'text-light-error' : 'text-light-primary'
                            }`}
                          >
                            <span
                              className={`h-2 w-2 rounded-full ${
                                isPaused ? 'bg-light-error' : 'bg-light-primary'
                              }`}
                            />
                            {isPaused ? 'Closed / Paused' : 'Open now'}
                          </span>
                        </div>
                        <h1 className="font-headline text-headline-lg-mobile text-light-on-surface md:text-headline-lg">
                          {focusedStall.name}
                        </h1>
                        <p className="font-body text-body-md text-light-on-surface-variant">
                          {focusedStall.signatureDish || focusedStall.landmark}
                        </p>
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-body text-body-sm text-light-on-surface-variant tabular-nums">
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="h-4 w-4 text-light-primary" />
                            {focusedStall.landmark} ·{' '}
                            {getStallDistanceLabel(focusedStall, dist)}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-4 w-4 text-light-secondary" />
                            Closes at {focusedStall.closingTime} ·{' '}
                            {getStallPrepTime(focusedStall)}
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2.5">
                        <a
                          href={`https://www.google.com/maps/dir/?api=1&destination=${focusedStall.lat},${focusedStall.lng}`}
                          target="_blank"
                          rel="noreferrer"
                          className="btn-stitch-tertiary"
                        >
                          <Navigation className="h-4 w-4" />
                          {t('directions')}
                        </a>
                        {!isPaused && (
                          <div className="no-scrollbar flex flex-1 gap-1.5 overflow-x-auto py-0.5">
                            {PICKUP_SLOTS.map((slot) => {
                              const booked = getSlotBookedCount(focusedStall.id, slot);
                              const full = booked >= cap;
                              return (
                                <span
                                  key={slot}
                                  className={`shrink-0 rounded-full px-2.5 py-1 font-mono text-mono-sm tabular-nums ${
                                    full
                                      ? 'bg-light-error-container text-light-on-error-container line-through'
                                      : 'bg-light-surface-container-low text-light-on-surface-variant'
                                  }`}
                                >
                                  {slot} ({booked}/{cap})
                                </span>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {focusedStall.emergencyClosed && (
                    <div className="flex items-center gap-2 rounded-xl bg-light-error px-gutter-md py-3 font-label text-label-lg text-white">
                      <AlertTriangle className="h-5 w-5 shrink-0" />
                      Emergency Close Active — Ordering frozen for this stall.
                    </div>
                  )}

                  {focusedStall.clearOutActive && !isPaused && (
                    <div className="flex items-center gap-2 rounded-xl border border-light-secondary/30 bg-warm-tint px-gutter-md py-3 font-label text-label-lg text-light-secondary">
                      <Sparkles className="h-5 w-5 shrink-0" />
                      {t('clearOutBanner')}
                    </div>
                  )}

                  {focusedStall.rainMode === 'SHELTER_DROP' &&
                    focusedStall.isOpen &&
                    !focusedStall.emergencyClosed && (
                      <div className="rounded-xl border border-light-outline-variant bg-fresh-tint/60 px-gutter-md py-3 font-body text-body-md text-light-primary">
                        {t('rainModeBanner')}
                      </div>
                    )}

                  {/* Full Stall Menu */}
                  <div className="space-y-gutter-md">
                    <h2 className="font-headline text-headline-md text-light-on-surface">
                      Fresh Menu Today
                    </h2>
                    {isPaused ? (
                      <div className="rounded-xl border border-light-outline-variant/60 bg-light-surface-container-lowest p-gutter-lg font-body text-body-md text-light-on-surface-variant">
                        {t('stallPausedMsg')}
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 gap-gutter-lg sm:grid-cols-2 lg:grid-cols-3">
                        {(focusedStall.items || []).map((item) => {
                          const finalPrice = focusedStall.clearOutActive
                            ? Math.round(item.price * 0.75)
                            : item.price;
                          return (
                            <article
                              key={item.id}
                              className="flex flex-col overflow-hidden rounded-lg border border-light-outline-variant/60 bg-light-surface-container-lowest shadow-sm transition-shadow duration-state-change hover:shadow-md"
                            >
                              <div className="h-44 w-full overflow-hidden bg-light-surface-container-low">
                                <img
                                  src={getItemImage(item)}
                                  alt={item.name}
                                  className="h-full w-full object-cover"
                                />
                              </div>
                              <div className="flex flex-1 flex-col gap-2 p-gutter-md">
                                <div className="flex items-start justify-between gap-2">
                                  <h3 className="font-headline text-title-lg text-light-on-surface">
                                    {item.name}
                                  </h3>
                                  {item.proteinGrams && (
                                    <span className="badge-stitch-success shrink-0 tabular-nums">
                                      {item.proteinGrams}g P
                                    </span>
                                  )}
                                </div>
                                <p className="line-clamp-2 font-body text-body-sm text-light-on-surface-variant">
                                  {item.description || `${item.tag} · Prepared fresh daily.`}
                                </p>
                                <p
                                  className={`font-label text-label-sm tabular-nums ${
                                    item.stock === 0
                                      ? 'text-light-error'
                                      : item.stock <= 5
                                      ? 'text-light-secondary'
                                      : 'text-light-primary'
                                  }`}
                                >
                                  {item.stock > 0
                                    ? `${item.stock} trays left${
                                        item.stock <= 5 ? ' · Hurry' : ''
                                      }`
                                    : t('soldOut')}
                                </p>
                                <div className="mt-auto flex items-center justify-between border-t border-light-surface-container pt-3">
                                  <div className="flex items-baseline gap-1.5">
                                    <span className="font-headline text-title-lg text-light-on-surface tabular-nums">
                                      ₹{finalPrice}
                                    </span>
                                    {focusedStall.clearOutActive && (
                                      <span className="font-body text-body-sm text-light-outline line-through tabular-nums">
                                        ₹{item.price}
                                      </span>
                                    )}
                                  </div>
                                  <button
                                    type="button"
                                    disabled={item.stock <= 0}
                                    onClick={() => openCustomizer(focusedStall, item)}
                                    className="btn-stitch-secondary px-3.5 py-1.5 text-label-md"
                                  >
                                    <Plus className="h-4 w-4" />
                                    {item.stock > 0 ? 'Add' : 'Sold Out'}
                                  </button>
                                </div>
                              </div>
                            </article>
                          );
                        })}
                      </div>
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
                </>
              );
            })()}
          </section>
        ) : (
          /* ================= BUYER MARKETPLACE HOMEPAGE (/) ================= */
          <>
            {/* Section 1: Hero Banner */}
            <section className="grid grid-cols-1 items-center overflow-hidden rounded-xl border border-light-outline-variant/60 bg-light-surface-container-lowest shadow-sm lg:grid-cols-12">
              <div className="space-y-4 p-gutter-lg md:p-gutter-xl lg:col-span-6">
                <span className="badge-stitch-success">
                  <BadgeCheck className="h-4 w-4" />
                  <span className="tabular-nums">
                    {verifiedCount} verified stall{verifiedCount === 1 ? '' : 's'} within{' '}
                    {radiusLabel}
                  </span>
                </span>
                <h1 className="font-headline text-display-lg-mobile text-light-on-surface md:text-display-lg">
                  Healthy food, just around your corner.
                </h1>
                <p className="max-w-lg font-body text-body-lg text-light-on-surface-variant">
                  Discover fresh, affordable meals from trusted local vendors.
                </p>
                <div className="pt-1">
                  <a href="#nearby-stalls" className="btn-stitch-primary">
                    <span>Explore Nearby Food</span>
                    <ArrowDown className="h-4 w-4" />
                  </a>
                </div>
              </div>
              <div className="h-56 w-full overflow-hidden bg-fresh-tint sm:h-72 lg:col-span-6 lg:h-full lg:min-h-[300px]">
                <img
                  src={HERO_IMAGE}
                  alt="Healthy Indian street food bowls including sprouts chaat, grilled paneer bowl, fruit cup, and green smoothie"
                  className="h-full w-full object-cover"
                />
              </div>
            </section>

            {/* Section 2: Browse by Category */}
            <section aria-labelledby="categories-heading" className="space-y-gutter-md">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2
                  id="categories-heading"
                  className="font-headline text-headline-md text-light-on-surface"
                >
                  Browse by category
                </h2>
                <span className="font-body text-body-sm text-light-on-surface-variant">
                  Freshly prepared daily
                </span>
              </div>

              <div className="grid grid-cols-2 gap-gutter-md sm:grid-cols-3 lg:grid-cols-6">
                {FOOD_CATEGORIES.map((cat) => {
                  const Icon = CATEGORY_ICONS[cat.icon] || Salad;
                  const active = selectedCategory === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => handleToggleCategory(cat.id)}
                      className={`flex flex-col items-center gap-gutter-sm rounded-lg border p-gutter-md text-center transition-all duration-state-change ${
                        active
                          ? 'border-2 border-light-primary bg-fresh-tint/40 shadow-sm'
                          : 'border-light-outline-variant/60 bg-light-surface-container-lowest shadow-sm hover:border-light-primary/60 hover:shadow-md'
                      }`}
                    >
                      <span
                        className={`flex h-12 w-12 items-center justify-center rounded-full ${
                          cat.tone === 'fresh'
                            ? 'bg-fresh-tint text-light-primary'
                            : 'bg-warm-tint text-light-secondary'
                        }`}
                      >
                        <Icon className="h-5 w-5" />
                      </span>
                      <span className="font-label text-label-md text-light-on-surface">
                        {cat.label}
                      </span>
                    </button>
                  );
                })}
              </div>

              {(selectedCategory !== 'ALL' || normalizedQuery) && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-fresh-tint/50 px-gutter-md py-2.5">
                  <p className="font-body text-body-sm text-light-on-surface">
                    Showing{' '}
                    <strong className="tabular-nums">{visibleStalls.length}</strong>{' '}
                    stall{visibleStalls.length === 1 ? '' : 's'}
                    {selectedCategory !== 'ALL' && (
                      <>
                        {' '}
                        in{' '}
                        <strong>
                          {FOOD_CATEGORIES.find((c) => c.id === selectedCategory)?.label}
                        </strong>
                      </>
                    )}
                    {normalizedQuery && (
                      <>
                        {' '}
                        matching <strong>&ldquo;{searchQuery}&rdquo;</strong>
                      </>
                    )}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedCategory('ALL');
                      setSearchQuery('');
                    }}
                    className="font-label text-label-sm text-light-primary hover:underline"
                  >
                    Clear filters
                  </button>
                </div>
              )}
            </section>

            {/* Section 3: Nearby Food Stalls */}
            <section id="nearby-stalls" className="scroll-mt-24 space-y-gutter-md">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <h2 className="font-headline text-headline-md text-light-on-surface">
                    Nearby Food Stalls
                  </h2>
                  <p className="mt-0.5 font-body text-body-md text-light-on-surface-variant">
                    Independent vendors around {activeAreaLabel} ready for pickup or
                    quick delivery
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowMap((prev) => !prev)}
                  className="btn-stitch-tertiary px-4 py-2 text-label-md"
                >
                  <MapPin className="h-4 w-4" />
                  <span>{showMap ? 'Hide Map' : 'Show Map'}</span>
                </button>
              </div>

              {showMap && (
                <div className="rounded-xl border border-light-outline-variant/60 bg-light-surface-container-lowest p-3 shadow-sm">
                  <StallMap
                    stalls={visibleStalls}
                    zone={zone}
                    officePin={officePin}
                    gymPin={gymPin}
                    onSelectStall={setSelectedStallId}
                    heightClass="h-[260px]"
                  />
                </div>
              )}

              {visibleStalls.length === 0 ? (
                <div className="rounded-xl border border-light-outline-variant/60 bg-light-surface-container-lowest p-gutter-xl text-center">
                  <p className="font-headline text-title-lg text-light-on-surface">
                    No stalls match your current filter
                  </p>
                  <p className="mt-1 font-body text-body-md text-light-on-surface-variant">
                    Try clearing your search or choosing another food category.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedCategory('ALL');
                      setSearchQuery('');
                    }}
                    className="btn-stitch-primary mt-4"
                  >
                    Show All Stalls
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-gutter-lg sm:grid-cols-2 lg:grid-cols-4">
                  {visibleStalls.map((stall, idx) => {
                    const isPaused =
                      !stall.isOpen ||
                      stall.rainMode === 'PAUSED_RAIN' ||
                      stall.emergencyClosed;
                    const dist = officePin
                      ? distanceMeters(officePin.lat, officePin.lng, stall.lat, stall.lng)
                      : null;
                    const startPrice = getStallStartingPrice(stall);

                    return (
                      <article
                        key={stall.id}
                        className={`flex flex-col overflow-hidden rounded-lg border bg-light-surface-container-lowest shadow-sm transition-shadow duration-state-change hover:shadow-md ${
                          selectedStallId === stall.id
                            ? 'border-light-primary ring-2 ring-light-primary/20'
                            : 'border-light-outline-variant/60'
                        }`}
                      >
                        <div className="relative h-44 w-full overflow-hidden bg-light-surface-container-low">
                          <img
                            src={getStallImage(stall, idx)}
                            alt={stall.name}
                            className="h-full w-full object-cover transition-transform duration-300 hover:scale-[1.03]"
                          />
                          {stall.clearOutActive && !isPaused && (
                            <span className="absolute left-3 top-3 inline-flex items-center gap-1 rounded-full bg-light-secondary px-2.5 py-1 font-label text-label-sm text-white shadow-sm">
                              <Sparkles className="h-3.5 w-3.5" />
                              25% OFF
                            </span>
                          )}
                        </div>

                        <div className="flex flex-1 flex-col gap-1.5 p-gutter-md">
                          {/* Status Row */}
                          <div className="flex items-center justify-between gap-2">
                            {stall.verifiedClean ? (
                              <span className="badge-stitch-success px-2 py-0.5">
                                <BadgeCheck className="h-3.5 w-3.5" />
                                Hygiene Verified
                              </span>
                            ) : stall.closingSoonLabel ? (
                              <span className="font-label text-label-sm text-light-secondary">
                                {stall.closingSoonLabel}
                              </span>
                            ) : (
                              <span className="badge-stitch-warning px-2 py-0.5">
                                Pending check
                              </span>
                            )}

                            <span
                              className={`shrink-0 font-label text-label-sm ${
                                isPaused ? 'text-light-error' : 'text-light-primary'
                              }`}
                            >
                              {stall.emergencyClosed
                                ? 'Closed'
                                : stall.rainMode === 'PAUSED_RAIN'
                                ? 'Rain Pause'
                                : stall.isOpen
                                ? 'Open now'
                                : 'Closed'}
                            </span>
                          </div>

                          <h3 className="mt-1 font-headline text-title-lg text-light-on-surface">
                            {stall.name}
                          </h3>
                          <p className="truncate font-body text-body-md text-light-on-surface-variant">
                            {stall.signatureDish || stall.items?.[0]?.name || stall.landmark}
                          </p>
                          <p className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
                            {getStallDistanceLabel(stall, dist)} · {getStallPrepTime(stall)}
                          </p>

                          <div className="mt-auto flex items-center justify-between border-t border-light-surface-container pt-3">
                            <span className="font-headline text-title-lg text-light-on-surface tabular-nums">
                              ₹{startPrice}
                            </span>
                            <Link
                              to={`/stall/${stall.id}`}
                              className="btn-stitch-tertiary px-3.5 py-1.5 text-label-md"
                            >
                              View Menu
                            </Link>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Section 4: Featured Food Items */}
            <section className="space-y-gutter-md">
              <div>
                <h2 className="font-headline text-headline-md text-light-on-surface">
                  Featured Food Items
                </h2>
                <p className="mt-0.5 font-body text-body-md text-light-on-surface-variant">
                  Popular, pocket-friendly picks loved by neighbours today
                </p>
              </div>

              {featuredItems.length === 0 ? (
                <div className="rounded-xl border border-light-outline-variant/60 bg-light-surface-container-lowest p-gutter-lg text-center font-body text-body-md text-light-on-surface-variant">
                  No featured food items match your search.
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-gutter-lg sm:grid-cols-2 lg:grid-cols-4">
                  {featuredItems.map(({ stall, item }) => {
                    const isPaused =
                      !stall.isOpen ||
                      stall.rainMode === 'PAUSED_RAIN' ||
                      stall.emergencyClosed;
                    const finalPrice = stall.clearOutActive
                      ? Math.round(item.price * 0.75)
                      : item.price;

                    return (
                      <article
                        key={`${stall.id}-${item.id}`}
                        className="flex flex-col overflow-hidden rounded-lg border border-light-outline-variant/60 bg-light-surface-container-lowest shadow-sm transition-shadow duration-state-change hover:shadow-md"
                      >
                        <div className="h-44 w-full overflow-hidden bg-light-surface-container-low">
                          <img
                            src={getItemImage(item)}
                            alt={item.name}
                            className="h-full w-full object-cover"
                          />
                        </div>
                        <div className="flex flex-1 flex-col gap-1.5 p-gutter-md">
                          <h3 className="font-headline text-title-lg text-light-on-surface">
                            {item.name}
                          </h3>
                          <p className="line-clamp-2 font-body text-body-sm text-light-on-surface-variant">
                            {item.description ||
                              `${stall.name} · ${item.proteinGrams || 14}g protein`}
                          </p>
                          <p
                            className={`mt-0.5 font-label text-label-sm tabular-nums ${
                              item.stock === 0 || isPaused
                                ? 'text-light-error'
                                : item.stock <= 5
                                ? 'text-light-secondary'
                                : 'text-light-primary'
                            }`}
                          >
                            {isPaused
                              ? 'Stall paused'
                              : item.stock > 0
                              ? `${item.stock} left · ${stall.name}`
                              : t('soldOut')}
                          </p>
                          <div className="mt-auto flex items-center justify-between border-t border-light-surface-container pt-3">
                            <div className="flex items-baseline gap-1.5">
                              <span className="font-headline text-title-lg text-light-on-surface tabular-nums">
                                ₹{finalPrice}
                              </span>
                              {stall.clearOutActive && (
                                <span className="font-body text-body-sm text-light-outline line-through tabular-nums">
                                  ₹{item.price}
                                </span>
                              )}
                            </div>
                            <button
                              type="button"
                              disabled={item.stock <= 0 || isPaused}
                              onClick={() => openCustomizer(stall, item)}
                              className="btn-stitch-secondary px-3.5 py-1.5 text-label-md"
                            >
                              <Plus className="h-4 w-4" />
                              <span>{item.stock > 0 && !isPaused ? 'Add' : 'Unavailable'}</span>
                            </button>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Section 5: My Usual Routine */}
            <section
              id="my-routine"
              className="rounded-xl border border-light-outline-variant/60 bg-fresh-tint/50 p-gutter-md sm:p-gutter-lg"
            >
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-light-primary text-light-on-primary">
                  <Repeat className="h-5 w-5" />
                </span>
                <div>
                  <h2 className="font-headline text-headline-md text-light-on-surface">
                    My Usual Routine
                  </h2>
                  <p className="font-body text-body-sm text-light-on-surface-variant">
                    Stick to your healthy habit — reorder your regular meals in one tap.
                  </p>
                </div>
              </div>

              <div className="mt-gutter-md grid grid-cols-1 gap-gutter-md md:grid-cols-3">
                {routineCards.map((card) => {
                  const isPaused =
                    !card.stall.isOpen ||
                    card.stall.rainMode === 'PAUSED_RAIN' ||
                    card.stall.emergencyClosed;
                  const price = card.stall.clearOutActive
                    ? Math.round(card.item.price * 0.75)
                    : card.item.price;

                  return (
                    <article
                      key={card.key}
                      className="flex items-center justify-between gap-3 rounded-lg border border-light-outline-variant/50 bg-light-surface-container-lowest p-gutter-md shadow-sm"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <img
                          src={getItemImage(card.item)}
                          alt={card.item.name}
                          className="h-16 w-16 shrink-0 rounded-md object-cover"
                        />
                        <div className="min-w-0">
                          <p
                            className={`font-label text-label-sm ${
                              card.timeTone === 'warm'
                                ? 'text-light-secondary'
                                : 'text-light-primary'
                            }`}
                          >
                            {card.timeLabel}
                          </p>
                          <h3 className="truncate font-headline text-title-lg leading-tight text-light-on-surface">
                            {card.item.name}
                          </h3>
                          <p className="truncate font-body text-body-sm text-light-on-surface-variant tabular-nums">
                            {card.stall.name} · ₹{price}
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={isPaused || card.item.stock <= 0}
                        onClick={() => handleQuickReorder(card)}
                        className="btn-stitch-primary shrink-0 px-4 py-2 text-label-md"
                      >
                        Reorder
                      </button>
                    </article>
                  );
                })}
              </div>
            </section>

            {/* Section 6: Preserved Weekly Routine Passes & Daily Protein Goal (Stitch styled) */}
            <section
              id="section-passes"
              className="grid scroll-mt-24 grid-cols-1 gap-gutter-lg lg:grid-cols-12"
            >
              {/* Weekly Routine Passes */}
              <div className="rounded-xl border border-light-outline-variant/60 bg-light-surface-container-lowest p-gutter-md shadow-sm sm:p-gutter-lg lg:col-span-8">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="flex items-center gap-2 font-headline text-headline-md text-light-on-surface">
                    <Ticket className="h-5 w-5 text-light-primary" />
                    {t('routinePasses')}
                  </h2>
                  <span className="badge-stitch-success">+1 Rain Rollover</span>
                </div>

                <div className="mt-gutter-md grid grid-cols-1 gap-gutter-md sm:grid-cols-2">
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
                        className={`rounded-lg border p-gutter-md ${
                          existing
                            ? 'border-light-primary/40 bg-fresh-tint/40'
                            : 'border-light-outline-variant/60 bg-light-surface'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="font-headline text-title-lg text-light-on-surface">
                              {plan.title}
                            </p>
                            <p className="font-body text-body-sm text-light-on-surface-variant">
                              {plan.desc}
                            </p>
                          </div>
                          {existing && (
                            <div className="text-right">
                              <p className="font-headline text-headline-md leading-none text-light-primary tabular-nums">
                                {existing.remainingDays}
                              </p>
                              <p className="font-label text-label-sm text-light-primary">
                                {t('daysLeft')}
                              </p>
                            </div>
                          )}
                        </div>

                        {existing ? (
                          <div className="mt-3 flex flex-wrap items-center justify-between gap-1 font-body text-body-sm text-light-on-surface-variant">
                            <span className="truncate">
                              {linkedStall?.name || existing.stallName} · {existing.slot}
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
                            {existing.rolloverDaysAdded > 0 && (
                              <span className="badge-stitch-warning">
                                +{existing.rolloverDaysAdded} rain rollover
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
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              onActivatePass?.({
                                planType: plan.planType,
                                title: plan.title,
                                stallId: linkedStall?.id || 'stall-1',
                                stallName: linkedStall?.name || 'Local Stall',
                                slot: '08:30 AM',
                                totalDays: plan.days,
                              })
                            }
                            className="btn-stitch-primary mt-3 w-full py-2 text-label-md"
                          >
                            {t('activatePass')} ({plan.days} Days)
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Streak, Savings & Daily Protein Goal */}
              <div className="flex flex-col gap-gutter-md lg:col-span-4">
                <div className="flex items-center justify-between gap-3 rounded-xl border border-light-outline-variant/60 bg-fresh-tint/40 p-gutter-md shadow-sm">
                  <div>
                    <p className="flex items-center gap-1 font-label text-label-sm uppercase tracking-wide text-light-primary">
                      <Flame className="h-3.5 w-3.5" />
                      Routine Streak
                    </p>
                    <p className="mt-1 font-headline text-title-lg text-light-on-surface tabular-nums">
                      {streakDays}-Day Streak
                    </p>
                    <p className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
                      {totalOrdersCount} pickups · ₹0 delivery fee
                    </p>
                  </div>
                  <div className="rounded-lg bg-light-surface-container-lowest px-3 py-2 text-right shadow-sm">
                    <p className="font-headline text-title-lg leading-none text-light-primary tabular-nums">
                      ₹{estSavingsInr}
                    </p>
                    <p className="font-label text-label-sm text-light-on-surface-variant">
                      saved
                    </p>
                  </div>
                </div>

                <div className="rounded-xl border border-light-outline-variant/60 bg-light-surface-container-lowest p-gutter-md shadow-sm">
                  <div className="flex items-center justify-between gap-2">
                    <p className="flex items-center gap-1.5 font-label text-label-sm uppercase tracking-wide text-light-primary">
                      <Dumbbell className="h-3.5 w-3.5" />
                      Daily Protein Goal
                    </p>
                    <div className="flex gap-1">
                      {[60, 100, 140].map((g) => (
                        <button
                          key={g}
                          type="button"
                          onClick={() => handleSetProteinGoal(g)}
                          className={`rounded-full px-2 py-0.5 font-mono text-mono-sm tabular-nums transition-colors ${
                            proteinGoal === g
                              ? 'bg-light-primary text-light-on-primary'
                              : 'bg-light-surface-container-low text-light-on-surface-variant hover:bg-fresh-tint'
                          }`}
                          disabled={item.stock <= 0}
                          onClick={() => openCustomizer(stall, item)}
                          className="min-h-[38px] shrink-0 rounded-full bg-pd-primary px-4 py-1.5 font-mono text-xs font-semibold text-pd-on-primary transition-all hover:-translate-y-0.5 hover:bg-pd-primary-container hover:shadow-sm active:scale-95 disabled:translate-y-0 disabled:bg-pd-surface-high disabled:text-pd-outline disabled:shadow-none"
                        >
                          {g}g
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="mt-2.5 flex items-baseline justify-between font-mono text-body-sm tabular-nums">
                    <span className="font-semibold text-light-on-surface">
                      {loggedProteinGrams}g / {proteinGoal}g
                    </span>
                    <span className="font-semibold text-light-primary">{proteinPct}%</span>
                  </div>
                  <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-light-surface-container">
                    <div
                      className="h-full rounded-full bg-light-primary transition-all duration-300"
                      style={{ width: `${proteinPct}%` }}
                    />
                  </div>
                </div>
              </div>
            </section>
          </>
        )}
      </main>

      {/* Desktop Footer */}
      <footer className="no-print mt-gutter-lg hidden border-t border-light-outline-variant/60 bg-light-surface-container-lowest md:block">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-gutter-lg py-gutter-lg">
          <p className="font-body text-body-sm text-light-on-surface-variant">
            <strong className="font-label text-light-on-surface">ProtiDesk</strong> —
            Hyperlocal healthy street food from trusted neighbourhood vendors.
          </p>
          <div className="flex flex-wrap items-center gap-5 font-label text-label-md text-light-on-surface-variant">
            <Link to="/register" className="text-light-primary hover:underline">
              Register
            </Link>
            <Link to="/login" className="text-light-primary hover:underline">
              Login
            </Link>
            <span className="text-light-outline-variant">|</span>
            <Link to="/partner" className="hover:text-light-on-surface">
              Partner
            </Link>
            <Link to="/admin" className="hover:text-light-on-surface">
              Admin
            </Link>
            {onCycleLang && (
              <button
                type="button"
                onClick={onCycleLang}
                className="inline-flex items-center gap-1 rounded-full border border-light-outline-variant px-2.5 py-1 text-label-sm hover:bg-light-surface-container-low"
              >
                <Globe className="h-3.5 w-3.5 text-light-primary" />
                {LANGUAGES.find((l) => l.id === lang)?.label || 'EN'}
              </button>
            )}
          </div>
        </div>
      </footer>

      {/* My Orders Slide-Over Drawer */}
      <MyOrdersDrawer
        isOpen={isDrawerOpen}
        onClose={() => setDrawerOpen(false)}
        orders={orders}
        stalls={stalls}
        onTwoMinsAway={onTwoMinsAway}
        onOpenUpi={(payload) => {
          setDrawerOpen(false);
          setUpiOrder(payload);
        }}
        buildWhatsAppLink={buildWhatsAppLink}
      />

      {/* 1-Tap Bowl Customizer Modal (Stitch styled) */}
      {customizing && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-light-on-surface/45 p-2 sm:items-center sm:p-4">
          <div className="w-full max-w-md rounded-xl border border-light-outline-variant/80 bg-light-surface-container-lowest p-gutter-lg shadow-2xl">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="font-label text-label-sm uppercase tracking-wide text-light-primary">
                  Customize Your Bowl
                </p>
                <h3 className="font-headline text-title-lg text-light-on-surface">
                  {customizing.item.name}
                </h3>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  {customizing.stall.name} ·{' '}
                  <strong className="font-mono font-semibold text-light-on-surface tabular-nums">
                    ₹
                    {customizing.stall.clearOutActive
                      ? Math.round(customizing.item.price * 0.75)
                      : customizing.item.price}
                  </strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCustomizing(null)}
                className="rounded-full p-1.5 text-light-outline hover:bg-light-surface-container-low"
                aria-label="Close customizer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4">
              <p className="font-label text-label-md text-light-on-surface">
                Quick Customizations
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {CUSTOMIZATION_OPTIONS.map((opt) => {
                  const active = selectedMods.includes(opt);
                  return (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => toggleMod(opt)}
                      className={`rounded-full px-3.5 py-1.5 font-label text-label-sm transition-colors ${
                        active
                          ? 'bg-light-primary text-light-on-primary'
                          : 'border border-light-outline-variant bg-light-surface-container-low text-light-on-surface hover:bg-fresh-tint'
                      }`}
                    >
                      {active ? `✓ ${opt}` : opt}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="mt-4">
              <p className="font-label text-label-md text-light-on-surface">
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
                      className={`rounded-lg border px-2 py-2 font-mono text-mono-sm tabular-nums transition-colors ${
                        full
                          ? 'border-light-error/30 bg-light-error-container text-light-on-error-container line-through'
                          : selectedSlot === slot
                          ? 'border-light-primary bg-light-primary text-light-on-primary'
                          : 'border-light-outline-variant bg-light-surface-container-low text-light-on-surface hover:bg-fresh-tint'
                      }`}
                    >
                      {slot}
                      <span className="block font-body text-[11px] opacity-85">
                        {full ? 'FULL' : `${cap - booked} left`}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <label className="mt-4 flex cursor-pointer items-center gap-2 rounded-lg bg-fresh-tint/60 px-3.5 py-2.5 font-body text-body-sm font-medium text-light-on-surface">
              <input
                type="checkbox"
                checked={saveAsUsualChecked}
                onChange={(e) => setSaveAsUsualChecked(e.target.checked)}
                className="h-4 w-4 rounded accent-light-primary"
              />
              {t('saveMyUsual')} (for 1-tap reorder)
            </label>

            <button
              type="button"
              onClick={confirmCustomOrder}
              disabled={
                getSlotBookedCount(customizing.stall.id, selectedSlot) >=
                (customizing.stall.slotCapacity || 15)
              }
              className="btn-stitch-primary mt-4 w-full py-3 tabular-nums"
            >
              Confirm Pickup · ₹
              {customizing.stall.clearOutActive
                ? Math.round(customizing.item.price * 0.75)
                : customizing.item.price}
            </button>
          </div>
        </div>
      )}

      {/* Direct Vendor UPI Pay Modal (Stitch styled) */}
      {upiOrder && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-light-on-surface/50 p-2 sm:items-center sm:p-4">
          <div className="w-full max-w-sm rounded-xl border border-light-outline-variant/80 bg-light-surface-container-lowest p-gutter-lg text-center shadow-2xl">
            <div className="flex items-center justify-between">
              <span className="badge-stitch-success">Direct Vendor UPI (₹0 Fee)</span>
              <button
                type="button"
                onClick={() => setUpiOrder(null)}
                className="rounded-full p-1 text-light-outline hover:bg-light-surface-container-low"
                aria-label="Close payment modal"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <p className="mt-3 font-label text-label-sm uppercase tracking-wide text-light-on-surface-variant">
              {t('expressPickupCode')}
            </p>
            <p className="font-mono text-4xl font-semibold tracking-widest text-light-primary tabular-nums">
              #{upiOrder.order.code}
            </p>
            <p className="mt-1 font-body text-body-sm text-light-on-surface-variant">
              {upiOrder.order.itemName} · Slot {upiOrder.order.slot}
            </p>

            <div className="mx-auto my-4 inline-flex flex-col items-center rounded-lg border border-light-outline-variant bg-light-surface-container-low p-3.5">
              <QRCodeSVG
                value={buildUpiLink(upiOrder.stall, upiOrder.amount, upiOrder.order.code)}
                size={156}
                level="M"
                fgColor="#191C1B"
              />
              <p className="mt-2 font-headline text-title-lg text-light-on-surface tabular-nums">
                ₹{upiOrder.amount}
              </p>
            </div>

            <div className="flex items-center justify-between gap-2 rounded-full border border-light-outline-variant bg-light-surface-container-low px-4 py-2 font-mono text-mono-sm">
              <span className="truncate text-light-on-surface">
                {upiOrder.stall.upiId}
              </span>
              <button
                type="button"
                onClick={() => copyUpi(upiOrder.stall.upiId)}
                className="inline-flex shrink-0 items-center gap-1 font-label text-label-sm text-light-primary"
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
              className="btn-stitch-primary mt-3 w-full py-3"
            >
              <Smartphone className="h-4 w-4" />
              Open UPI App (GPay / PhonePe)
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
                className="btn-stitch-tertiary mt-2 w-full py-2 text-label-md"
              >
                I&apos;ve Paid via UPI (Notify Vendor)
              </button>
            )}

            {upiOrder.order.paymentStatus === 'CLAIMED_PAID' && (
              <p className="mt-2 rounded-full bg-warm-tint px-3 py-1.5 font-label text-label-sm text-light-secondary">
                Marked paid — vendor will verify at pickup.
              </p>
            )}

            <a
              href={buildWhatsAppLink(upiOrder.stall, upiOrder.order)}
              target="_blank"
              rel="noreferrer"
              className="mt-2 flex w-full items-center justify-center gap-2 rounded-full border border-light-primary/30 bg-fresh-tint py-2.5 font-label text-label-md text-light-primary hover:bg-light-surface-variant"
            >
              <MessageCircle className="h-4 w-4" />
              Send Pickup Code on WhatsApp
            </a>
            <p className="mt-2 font-body text-body-sm text-light-on-surface-variant">
              Show pickup code{' '}
              <span className="font-mono font-semibold text-light-on-surface">
                #{upiOrder.order.code}
              </span>{' '}
              at {upiOrder.stall.name}.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
