import React, { useEffect, useMemo, useState } from 'react';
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
  Trash2,
  User,
  Utensils,
  X,
  Zap,
} from 'lucide-react';
import StitchBrandMark from '../../components/StitchBrandMark';
import StallMap from '../../components/StallMap';
import MyOrdersDrawer from '../../components/MyOrdersDrawer';
import AccountDeletionModal from '../../components/AccountDeletionModal';
import SupportContact from '../../components/SupportContact';
import {
  CUSTOMIZATION_OPTIONS,
  INITIAL_ZONES,
  PICKUP_SLOTS,
} from '../../data/mockStalls';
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
} from '../../data/foodCatalog';
import { distanceMeters, formatDistance } from '../../utils/geo';
import {
  isProductionBuild,
  isSupabaseConfigured,
  loadLocalState,
  saveLocalState,
} from '../../services/supabaseClient';
import { LANGUAGES, useT } from '../../i18n/translations';
import { getIstDateKey } from '../../services/dashboardService';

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
  stallsLoading = false,
  weather,
  orders = [],
  passes = [],
  usual,
  zones = [],
  zone,
  officePin,
  gymPin,
  userLocation = null,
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
  onPlaceOrder,
  onTwoMinsAway,
  onActivatePass,
  onSaveUsual,
  onClaimOrderPaid,
  focusStallId = null,
}) {
  const t = useT(lang);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('ALL');
  const [showMap, setShowMap] = useState(false);
  const [selectedStallId, setSelectedStallId] = useState(focusStallId);

  useEffect(() => {
    setSelectedStallId(focusStallId);
  }, [focusStallId]);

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
  const [deletionOpen, setDeletionOpen] = useState(false);
  const [proteinGoal, setProteinGoal] = useState(() =>
    loadLocalState('protidesk_protein_goal_v1', 100)
  );

  const isDrawerOpen = onSetOrdersDrawerOpen ? ordersDrawerOpen : internalOrdersOpen;
  const setDrawerOpen = onSetOrdersDrawerOpen || setInternalOrdersOpen;

  const isSignedIn =
    user && (user.mode === 'LOCAL_ACCOUNT' || user.mode === 'SUPABASE');

  const liveOnly = isSupabaseConfigured || isProductionBuild;
  const availableZones = liveOnly ? zones : INITIAL_ZONES;
  const activeAreaLabel =
    userArea || user?.area || zone?.name || (liveOnly ? 'Select your area' : 'Indiranagar, 100ft Rd');

  const handleSetProteinGoal = (goal) => {
    setProteinGoal(goal);
    saveLocalState('protidesk_protein_goal_v1', goal);
  };

  // Compute daily protein logged (IST today) & cumulative savings vs. ₹45 delivery fee
  const validOrders = useMemo(
    () => orders.filter((o) => o.status !== 'CANCELLED'),
    [orders]
  );
  const todayIstKey = getIstDateKey();
  const todayOrders = useMemo(
    () => validOrders.filter((o) => getIstDateKey(o.createdAt) === todayIstKey),
    [validOrders, todayIstKey]
  );
  const estSavingsInr = validOrders.length * 45;
  const streakDays = useMemo(() => {
    const distinctDays = new Set(validOrders.map((o) => getIstDateKey(o.createdAt)).filter(Boolean));
    return Math.min(7, distinctDays.size);
  }, [validOrders]);
  const loggedProteinGrams = useMemo(() => {
    const itemProteinMap = {};
    stalls.forEach((s) =>
      (s.items || []).forEach((i) => {
        itemProteinMap[i.id] = i.proteinGrams ?? 16;
        itemProteinMap[i.name] = i.proteinGrams ?? 16;
      })
    );
    return todayOrders.reduce(
      (sum, o) =>
        sum +
        (itemProteinMap[o.itemId] ?? itemProteinMap[o.itemName] ?? 16) *
          (o.qty || 1),
      0
    );
  }, [todayOrders, stalls]);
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
    const rawUpi = String(stall?.upiId || '').trim();
    if (!rawUpi) return '';
    const pa = encodeURIComponent(rawUpi);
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
        timeLabel: t('morningSlot'),
        timeTone: 'fresh',
        match: (i) => i.name.toLowerCase().includes('moong') || i.name.toLowerCase().includes('sprout'),
        slot: '08:30 AM',
      },
      {
        key: 'lunch',
        timeLabel: t('lunchSlot'),
        timeTone: 'fresh',
        match: (i) => i.name.toLowerCase().includes('paneer'),
        slot: '09:00 AM',
      },
      {
        key: 'evening',
        timeLabel: t('eveningSlot'),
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
              timeLabel: slots.length === 2 ? t('eveningSlot') : t('morningSlot'),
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

  const distanceRefPin =
    userLocation ||
    (zone?.centerLat && zone?.centerLng
      ? { lat: zone.centerLat, lng: zone.centerLng }
      : officePin);

  const focusedStall = focusStallId ? visibleStalls[0] : null;

  return (
    <div className="flex min-h-screen flex-col bg-light-surface pb-20 text-light-on-surface md:pb-0">
      {/* Sticky Top Header (Stitch Buyer Marketplace) */}
      <header className="no-print sticky top-0 z-30 border-b border-light-outline-variant/60 bg-light-surface-container-lowest">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-3 py-2.5 sm:px-page-margin sm:py-3 lg:flex-nowrap lg:gap-gutter-md lg:px-gutter-lg">
          {/* Brand (always Row 1 left) */}
          <div className="order-1 flex min-w-0 items-center gap-2 sm:gap-3">
            <StitchBrandMark to="/marketplace" showSubtitle={false} />

            {/* Desktop/Tablet inline Location Pill (moves to full-width Row 2 on <sm so Kannada/long names never crush to "T...") */}
            <div className="relative hidden sm:block">
              <button
                type="button"
                onClick={() => {
                  setLocationMenuOpen((prev) => !prev);
                  setProfileMenuOpen(false);
                }}
                className="inline-flex max-w-[200px] items-center gap-1.5 rounded-full bg-light-surface-container-low px-3 py-1.5 font-label text-label-md text-light-on-surface transition-colors duration-state-change hover:bg-light-surface-container lg:max-w-[180px] xl:max-w-[230px]"
                aria-expanded={locationMenuOpen}
                aria-label="Change neighbourhood location"
              >
                <MapPin className="h-4 w-4 shrink-0 text-light-primary" />
                <span className="truncate">{activeAreaLabel}</span>
                <ChevronDown className="h-3.5 w-3.5 shrink-0 text-light-on-surface-variant" />
              </button>

              {locationMenuOpen && (
                <div className="absolute left-0 top-full z-40 mt-2 w-72 max-w-[calc(100vw-2rem)] rounded-xl border border-light-outline-variant/80 bg-light-surface-container-lowest p-gutter-md shadow-lg">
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
                    {availableZones.length === 0 ? (
                      <p className="px-3 py-2 font-body text-body-sm text-light-on-surface-variant">
                        No active zones published yet.
                      </p>
                    ) : (
                      availableZones.map((z) => (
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
                      ))
                    )}
                  </div>
                  <form onSubmit={handleSaveCustomArea} className="mt-3 flex gap-1.5 border-t border-light-surface-container pt-3">
                    <input
                      id="custom-area-input"
                      name="customArea"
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

          {/* Mobile-only full-width Location Pill (prevents "T..." truncation on 360px) */}
          <div className="relative order-3 w-full sm:hidden">
            <button
              type="button"
              onClick={() => {
                setLocationMenuOpen((prev) => !prev);
                setProfileMenuOpen(false);
              }}
              className="inline-flex w-full items-center justify-between gap-1.5 rounded-full bg-light-surface-container-low px-3 py-1.5 font-label text-label-sm text-light-on-surface"
              aria-expanded={locationMenuOpen}
              aria-label="Change neighbourhood location"
            >
              <span className="flex min-w-0 items-center gap-1.5">
                <MapPin className="h-4 w-4 shrink-0 text-light-primary" />
                <span className="truncate">{activeAreaLabel}</span>
              </span>
              <ChevronDown className="h-3.5 w-3.5 shrink-0 text-light-on-surface-variant" />
            </button>

            {locationMenuOpen && (
              <div className="absolute left-0 right-0 top-full z-40 mt-2 rounded-xl border border-light-outline-variant/80 bg-light-surface-container-lowest p-gutter-md shadow-lg">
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
                  {availableZones.length === 0 ? (
                    <p className="px-3 py-2 font-body text-body-sm text-light-on-surface-variant">
                      No active zones published yet.
                    </p>
                  ) : (
                    availableZones.map((z) => (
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
                    ))
                  )}
                </div>
                <form onSubmit={handleSaveCustomArea} className="mt-3 flex gap-1.5 border-t border-light-surface-container pt-3">
                  <input
                    id="custom-area-input-mobile"
                    name="customArea"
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

          {/* Center: Search Bar (full-width Row 2 on mobile & tablet; inline on lg+ so never squeezed) */}
          <div className="order-4 w-full lg:order-2 lg:max-w-sm lg:flex-1 xl:max-w-lg">
            <div className="relative">
              <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-light-outline" />
              <input
                id="marketplace-search"
                name="search"
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  focusStallId ? t('searchDishPlaceholder') : t('searchPlaceholder')
                }
                aria-label={
                  focusStallId ? t('searchDishPlaceholder') : t('searchPlaceholder')
                }
                className="w-full rounded-full border border-light-outline-variant/60 bg-light-surface-container-low py-2 pl-10 pr-9 font-body text-body-sm text-light-on-surface placeholder:text-light-outline transition-colors duration-state-change focus:border-light-primary focus:bg-light-surface-container-lowest focus:outline-none focus:ring-2 focus:ring-light-primary/20 sm:py-2.5 sm:pl-11 sm:text-body-md"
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

          {/* Right: Language Toggle + My Orders Pill + Profile Icon */}
          <div className="order-2 flex shrink-0 items-center gap-2 lg:order-3">
            {onCycleLang && (
              <button
                type="button"
                onClick={onCycleLang}
                title="Switch language (English / Hindi / Kannada)"
                aria-label="Switch language"
                className="inline-flex h-9 shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-light-outline-variant bg-light-surface-container-low px-2.5 font-label text-label-sm text-light-on-surface transition-colors hover:bg-fresh-tint sm:px-3"
              >
                <Globe className="h-3.5 w-3.5 text-light-primary" />
                <span>{LANGUAGES.find((l) => l.id === lang)?.label || 'EN'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="hidden shrink-0 items-center gap-2 whitespace-nowrap rounded-full border border-light-outline-variant bg-light-surface-container-lowest px-4 py-2 font-label text-label-lg text-light-on-surface transition-colors duration-state-change hover:bg-light-surface-container-low md:inline-flex"
            >
              <ReceiptText className="h-4 w-4 shrink-0 text-light-primary" />
              <span>{t('myOrders')}</span>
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
                        setDeletionOpen(true);
                      }}
                      className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left font-body text-body-sm text-light-on-surface-variant hover:bg-light-surface-container-low"
                    >
                      <Trash2 className="h-4 w-4 text-light-error" />
                      Delete Account
                    </button>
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
              const dist = distanceRefPin
                ? distanceMeters(
                    distanceRefPin.lat,
                    distanceRefPin.lng,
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
                                {t('hygieneVerified')}
                              </span>
                            ) : (
                              <span className="badge-stitch-warning">{t('pendingCheck')}</span>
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
                            {isPaused ? t('closed') : t('openNow')}
                          </span>
                        </div>
                        <h1 className="font-headline text-headline-lg-mobile text-light-on-surface md:text-headline-lg">
                          {focusedStall.name}
                        </h1>
                        {(focusedStall.signatureDish || focusedStall.items?.[0]?.name) && (
                          <p className="font-body text-body-md text-light-on-surface-variant">
                            Signature: {focusedStall.signatureDish || focusedStall.items?.[0]?.name}
                          </p>
                        )}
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
                          <div className="flex flex-1 flex-wrap gap-1.5 py-0.5">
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
                      {t('freshMenuToday')}
                    </h2>
                    {isPaused ? (
                      <div className="rounded-xl border border-light-outline-variant/60 bg-light-surface-container-lowest p-gutter-lg font-body text-body-md text-light-on-surface-variant">
                        {t('stallPausedMsg')}
                      </div>
                    ) : (() => {
                      const filteredDishes = (focusedStall.items || []).filter((item) => {
                        if (!normalizedQuery) return true;
                        return `${item.name} ${item.description || ''} ${item.tag || ''}`
                          .toLowerCase()
                          .includes(normalizedQuery);
                      });
                      if (filteredDishes.length === 0) {
                        return (
                          <div className="rounded-xl border border-light-outline-variant/60 bg-light-surface-container-lowest p-gutter-lg text-center">
                            <p className="font-body text-body-md text-light-on-surface-variant">
                              {t('noDishesMatch')}
                            </p>
                            <button
                              type="button"
                              onClick={() => setSearchQuery('')}
                              className="btn-stitch-tertiary mt-3 px-4 py-1.5 text-label-md"
                            >
                              {t('clearFilters')}
                            </button>
                          </div>
                        );
                      }
                      return (
                      <div className="grid grid-cols-1 gap-gutter-lg sm:grid-cols-2 lg:grid-cols-3">
                        {filteredDishes.map((item) => {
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
                                    ? `${item.stock} ${t('left')}${
                                        item.stock <= 5 ? ` · ${t('hurryWord')}` : ''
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
                                    {item.stock > 0 ? t('addItem') : t('soldOut')}
                                  </button>
                                </div>
                              </div>
                            </article>
                          );
                        })}
                      </div>
                      );
                    })()}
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
                <span className="badge-stitch-success max-w-full rounded-2xl leading-snug">
                  <BadgeCheck className="h-4 w-4 shrink-0" />
                  <span className="tabular-nums">
                    {verifiedCount}{' '}
                    {verifiedCount === 1
                      ? t('verifiedStallSingular')
                      : t('verifiedStallPlural')}{' '}
                    {radiusLabel}
                  </span>
                </span>
                <h1 className="font-headline text-display-lg-mobile text-light-on-surface md:text-display-lg">
                  {t('heroTitle')}
                </h1>
                <p className="max-w-lg font-body text-body-lg text-light-on-surface-variant">
                  {t('heroSubtitle')}
                </p>
                <div className="pt-1">
                  <a href="#nearby-stalls" className="btn-stitch-primary">
                    <span>{t('exploreNearby')}</span>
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
                  {t('browseByCategory')}
                </h2>
                <span className="font-body text-body-sm text-light-on-surface-variant">
                  {t('freshlyPreparedDaily')}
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
                        {t(`cat_${cat.id}`)}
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
                    {t('clearFilters')}
                  </button>
                </div>
              )}
            </section>

            {/* Section 3: Nearby Food Stalls */}
            <section id="nearby-stalls" className="scroll-mt-24 space-y-gutter-md">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <h2 className="font-headline text-headline-md text-light-on-surface">
                    {t('nearbyStallsTitle')}
                  </h2>
                  <p className="mt-0.5 font-body text-body-md text-light-on-surface-variant">
                    {t('nearbyStallsSubPrefix')} {activeAreaLabel}{' '}
                    {t('nearbyStallsSubSuffix')}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowMap((prev) => !prev)}
                  className="btn-stitch-tertiary px-4 py-2 text-label-md"
                >
                  <MapPin className="h-4 w-4" />
                  <span>{showMap ? t('hideMap') : t('showMap')}</span>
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

              {stallsLoading && visibleStalls.length === 0 ? (
                <div className="grid grid-cols-1 gap-gutter-lg sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                  {[0, 1, 2, 3].map((idx) => (
                    <div
                      key={idx}
                      className="h-72 animate-pulse rounded-lg border border-light-outline-variant/60 bg-light-surface-container-low"
                    />
                  ))}
                </div>
              ) : visibleStalls.length === 0 ? (
                <div className="rounded-xl border border-light-outline-variant/60 bg-light-surface-container-lowest p-gutter-xl text-center">
                  <p className="font-headline text-title-lg text-light-on-surface">
                    {selectedCategory !== 'ALL' || normalizedQuery
                      ? 'No stalls match your current filter'
                      : 'No active stalls available yet'}
                  </p>
                  <p className="mt-1 font-body text-body-md text-light-on-surface-variant">
                    {selectedCategory !== 'ALL' || normalizedQuery
                      ? 'Try clearing your search or choosing another food category.'
                      : 'Approved neighbourhood food stalls will appear here automatically once live.'}
                  </p>
                  {(selectedCategory !== 'ALL' || normalizedQuery) && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedCategory('ALL');
                        setSearchQuery('');
                      }}
                      className="btn-stitch-primary mt-4"
                    >
                      {t('showAllStalls')}
                    </button>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-gutter-lg sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                  {visibleStalls.map((stall, idx) => {
                    const isPaused =
                      !stall.isOpen ||
                      stall.rainMode === 'PAUSED_RAIN' ||
                      stall.emergencyClosed;
                    const dist = distanceRefPin
                      ? distanceMeters(distanceRefPin.lat, distanceRefPin.lng, stall.lat, stall.lng)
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
                                {t('hygieneVerified')}
                              </span>
                            ) : stall.closingSoonLabel ? (
                              <span className="font-label text-label-sm text-light-secondary">
                                {stall.closingSoonLabel}
                              </span>
                            ) : (
                              <span className="badge-stitch-warning px-2 py-0.5">
                                {t('pendingCheck')}
                              </span>
                            )}

                            <span
                              className={`shrink-0 font-label text-label-sm ${
                                isPaused ? 'text-light-error' : 'text-light-primary'
                              }`}
                            >
                              {stall.emergencyClosed
                                ? t('closed')
                                : stall.rainMode === 'PAUSED_RAIN'
                                ? t('rainPause')
                                : stall.isOpen
                                ? t('openNow')
                                : t('closed')}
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
                              {t('viewMenu')}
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
                  {t('featuredItemsTitle')}
                </h2>
                <p className="mt-0.5 font-body text-body-md text-light-on-surface-variant">
                  {t('featuredItemsSub')}
                </p>
              </div>

              {featuredItems.length === 0 ? (
                <div className="rounded-xl border border-light-outline-variant/60 bg-light-surface-container-lowest p-gutter-lg text-center font-body text-body-md text-light-on-surface-variant">
                  No featured food items match your search.
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-gutter-lg sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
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
                              ? t('stallPausedLabel')
                              : item.stock > 0
                              ? `${item.stock} ${t('left')} · ${stall.name}`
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
                              <span>{item.stock > 0 && !isPaused ? t('addItem') : t('unavailable')}</span>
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
                    {t('myUsualRoutine')}
                  </h2>
                  <p className="font-body text-body-sm text-light-on-surface-variant">
                    {t('myUsualSub')}
                  </p>
                </div>
              </div>

              <div className="mt-gutter-md grid grid-cols-1 gap-gutter-md md:grid-cols-2 xl:grid-cols-3">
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
                      className="flex flex-col justify-between gap-3 rounded-lg border border-light-outline-variant/50 bg-light-surface-container-lowest p-gutter-md shadow-sm sm:flex-row sm:items-center md:last:col-span-2 xl:last:col-span-1"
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
                          <h3 className="line-clamp-2 font-headline text-title-lg leading-tight text-light-on-surface">
                            {card.item.name}
                          </h3>
                          <p className="flex items-center gap-1 font-body text-body-sm text-light-on-surface-variant tabular-nums">
                            <span className="truncate">{card.stall.name}</span>
                            <span className="shrink-0">· ₹{price}</span>
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={isPaused || card.item.stock <= 0}
                        onClick={() => handleQuickReorder(card)}
                        className="btn-stitch-primary w-full shrink-0 px-4 py-2 text-label-md sm:w-auto"
                      >
                        {t('reorder')}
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
                  <span className="badge-stitch-success">{t('rainRolloverBadge')}</span>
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
                            </span>
                            {existing.rolloverDaysAdded > 0 && (
                              <span className="badge-stitch-warning">
                                +{existing.rolloverDaysAdded} rain rollover
                              </span>
                            )}
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={!linkedStall?.id}
                            onClick={() =>
                              onActivatePass?.({
                                planType: plan.planType,
                                title: plan.title,
                                stallId: linkedStall.id,
                                stallName: linkedStall.name,
                                slot: '08:30 AM',
                                totalDays: plan.days,
                              })
                            }
                            className="btn-stitch-primary mt-3 w-full py-2 text-label-md disabled:opacity-50"
                          >
                            {linkedStall?.id
                              ? `${t('activatePass')} (${plan.days} ${t('daysWord')})`
                              : t('unavailable')}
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
                      {t('routineStreak')}
                    </p>
                    <p className="mt-1 font-headline text-title-lg text-light-on-surface tabular-nums">
                      {streakDays}{t('dayStreakSuffix')}
                    </p>
                    <p className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
                      {validOrders.length} {t('pickupsZeroFee')}
                    </p>
                  </div>
                  <div className="rounded-lg bg-light-surface-container-lowest px-3 py-2 text-right shadow-sm">
                    <p className="font-headline text-title-lg leading-none text-light-primary tabular-nums">
                      ₹{estSavingsInr}
                    </p>
                    <p className="font-label text-label-sm text-light-on-surface-variant">
                      {t('savedWord')}
                    </p>
                  </div>
                </div>

                <div className="rounded-xl border border-light-outline-variant/60 bg-light-surface-container-lowest p-gutter-md shadow-sm">
                  <div className="flex items-center justify-between gap-2">
                    <p className="flex items-center gap-1.5 font-label text-label-sm uppercase tracking-wide text-light-primary">
                      <Dumbbell className="h-3.5 w-3.5" />
                      {t('dailyProteinGoal')}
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
              {t('footerRegister')}
            </Link>
            <Link to="/login" className="text-light-primary hover:underline">
              {t('footerLogin')}
            </Link>
            <span className="text-light-outline-variant">|</span>
            <Link to="/terms" className="hover:text-light-on-surface">
              {t('footerTerms')}
            </Link>
            <Link to="/privacy" className="hover:text-light-on-surface">
              {t('footerPrivacy')}
            </Link>
            <SupportContact compact subject="ProtiDesk Buyer Support" />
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
              <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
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
          <div className="max-h-[92vh] w-full max-w-sm overflow-y-auto rounded-xl border border-light-outline-variant/80 bg-light-surface-container-lowest p-gutter-lg text-center shadow-2xl">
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

            {(() => {
              const upiUrl = buildUpiLink(upiOrder.stall, upiOrder.amount, upiOrder.order.code);
              if (!upiUrl) {
                return (
                  <div className="my-4 rounded-lg border border-light-secondary/30 bg-warm-tint p-4 text-center">
                    <p className="font-label text-label-md text-light-secondary">
                      Pay at Stall Counter
                    </p>
                    <p className="mt-1 font-body text-body-sm text-light-on-surface-variant">
                      This stall has not configured a UPI ID yet. Pay ₹{upiOrder.amount} directly on pickup.
                    </p>
                  </div>
                );
              }
              return (
                <>
                  <div className="mx-auto my-4 inline-flex flex-col items-center rounded-lg border border-light-outline-variant bg-light-surface-container-low p-3.5">
                    <QRCodeSVG value={upiUrl} size={156} level="M" fgColor="#191C1B" />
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

                  <a href={upiUrl} className="btn-stitch-primary mt-3 w-full py-3">
                    <Smartphone className="h-4 w-4" />
                    Open UPI App (GPay / PhonePe)
                  </a>
                </>
              );
            })()}

            {onClaimOrderPaid &&
              upiOrder.stall.upiId &&
              upiOrder.order.paymentStatus !== 'CLAIMED_PAID' && (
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
      {/* Account Deletion Request Modal */}
      <AccountDeletionModal
        isOpen={deletionOpen}
        onClose={() => setDeletionOpen(false)}
        user={user}
      />
    </div>
  );
}
