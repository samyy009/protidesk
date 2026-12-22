import React, { useEffect, useState, useCallback } from 'react';
import { Routes, Route, NavLink, Navigate, useLocation } from 'react-router-dom';
import { User, Globe, Database, Zap } from 'lucide-react';
import {
  INITIAL_STALLS,
  INITIAL_ORDERS,
  INITIAL_PASSES,
  INITIAL_ZONES,
} from './data/mockStalls';
import { checkRainStatus } from './services/weatherService';
import {
  isSupabaseConfigured,
  loadLocalState,
  saveLocalState,
  supabase,
  syncStockUpdateToSupabase,
  syncOrderStatusToSupabase,
  syncStallPatchToSupabase,
  triggerRainRolloverRPC,
} from './services/supabaseClient';
import { subscribeToProtiDeskRealtime } from './services/realtimeService';
import {
  enqueueOfflineAction,
  flushOfflineQueue,
  getOfflineQueue,
} from './services/offlineSync';
import { playOrderChime } from './services/audioService';
import { LANGUAGES, useT } from './i18n/translations';
import BuyerApp from './pages/buyer/BuyerApp';
import LandingPage from './pages/buyer/LandingPage';
import StallPage from './pages/buyer/StallPage';
import LoginPage from './pages/auth/LoginPage';
import RegisterPage from './pages/auth/RegisterPage';
import PartnerApp from './pages/partner/PartnerApp';
import AdminPanel from './pages/admin/AdminPanel';
import AuthModal from './components/AuthModal';
import RoleGuard from './components/RoleGuard';
import BottomNav from './components/BottomNav';

const STORAGE_KEYS = {
  stalls: 'protidesk_stalls_v3',
  orders: 'protidesk_orders_v3',
  passes: 'protidesk_passes_v3',
  zone: 'protidesk_zone_v3',
  area: 'protidesk_user_area_v1',
  usual: 'protidesk_usual_v2',
  user: 'protidesk_user_v2',
  officePin: 'protidesk_office_pin_v2',
  gymPin: 'protidesk_gym_pin_v2',
  lang: 'protidesk_lang_v2',
};

const DEFAULT_GUEST_USER = {
  id: 'demo-buyer',
  name: 'Guest',
  role: 'BUYER',
  routineMode: 'OFFICE_5DAY',
  mode: 'LOCAL_DEMO',
};

export default function App() {
  const location = useLocation();
  const isLandingRoute = location.pathname === '/';
  const isAuthRoute =
    location.pathname === '/login' || location.pathname === '/register';
  const isBuyerRoute =
    location.pathname === '/marketplace' ||
    location.pathname === '/buyer' ||
    location.pathname.startsWith('/stall/');

  const [stalls, setStalls] = useState(() =>
    loadLocalState(STORAGE_KEYS.stalls, INITIAL_STALLS)
  );
  const [orders, setOrders] = useState(() =>
    loadLocalState(STORAGE_KEYS.orders, INITIAL_ORDERS)
  );
  const [passes, setPasses] = useState(() =>
    loadLocalState(STORAGE_KEYS.passes, INITIAL_PASSES)
  );
  const [zone, setZone] = useState(() =>
    loadLocalState(STORAGE_KEYS.zone, INITIAL_ZONES[0])
  );
  const [userArea, setUserArea] = useState(() =>
    loadLocalState(STORAGE_KEYS.area, INITIAL_ZONES[0].name)
  );
  const [usual, setUsual] = useState(() =>
    loadLocalState(STORAGE_KEYS.usual, null)
  );
  const [user, setUser] = useState(() =>
    loadLocalState(STORAGE_KEYS.user, DEFAULT_GUEST_USER)
  );
  const [officePin, setOfficePin] = useState(() =>
    loadLocalState(STORAGE_KEYS.officePin, { lat: 12.9719, lng: 77.6412 })
  );
  const [gymPin, setGymPin] = useState(() =>
    loadLocalState(STORAGE_KEYS.gymPin, { lat: 12.9728, lng: 77.6425 })
  );
  const [lang, setLang] = useState(() =>
    loadLocalState(STORAGE_KEYS.lang, 'en')
  );
  const [activePartnerStallId, setActivePartnerStallId] = useState(
    stalls[0]?.id || 'stall-1'
  );
  const [weather, setWeather] = useState({ isRaining: false, precipitation: 0 });
  const [realtimeStatus, setRealtimeStatus] = useState(
    isSupabaseConfigured ? 'CONNECTING' : 'LOCAL'
  );
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [offlineQueueCount, setOfflineQueueCount] = useState(
    () => getOfflineQueue().length
  );
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [ordersDrawerOpen, setOrdersDrawerOpen] = useState(false);

  const t = useT(lang);

  // Persist to localStorage for offline/demo resilience
  useEffect(() => saveLocalState(STORAGE_KEYS.stalls, stalls), [stalls]);
  useEffect(() => saveLocalState(STORAGE_KEYS.orders, orders), [orders]);
  useEffect(() => saveLocalState(STORAGE_KEYS.passes, passes), [passes]);
  useEffect(() => saveLocalState(STORAGE_KEYS.zone, zone), [zone]);
  useEffect(() => saveLocalState(STORAGE_KEYS.area, userArea), [userArea]);
  useEffect(() => saveLocalState(STORAGE_KEYS.usual, usual), [usual]);
  useEffect(() => saveLocalState(STORAGE_KEYS.user, user), [user]);
  useEffect(() => saveLocalState(STORAGE_KEYS.officePin, officePin), [officePin]);
  useEffect(() => saveLocalState(STORAGE_KEYS.gymPin, gymPin), [gymPin]);
  useEffect(() => saveLocalState(STORAGE_KEYS.lang, lang), [lang]);

  // Free Open-Meteo weather check
  useEffect(() => {
    checkRainStatus(zone.centerLat, zone.centerLng).then(setWeather);
  }, [zone.centerLat, zone.centerLng]);

  // Flush offline queue handler
  const handleFlushQueue = useCallback(async () => {
    if (!navigator.onLine) return;
    const { remaining } = await flushOfflineQueue(async (action) => {
      if (action.type === 'STOCK_UPDATE') {
        await syncStockUpdateToSupabase(action.itemId, action.nextStock);
      } else if (action.type === 'ORDER_PICKED_UP') {
        await syncOrderStatusToSupabase(action.orderId, 'PICKED_UP');
      }
    });
    setOfflineQueueCount(remaining.length);
  }, []);

  // Network online/offline listeners
  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
      handleFlushQueue();
    };
    const onOffline = () => setIsOnline(false);

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [handleFlushQueue]);

  // Supabase Realtime subscriptions (graceful no-op in local mode)
  useEffect(() => {
    const unsubscribe = subscribeToProtiDeskRealtime({
      onStatus: setRealtimeStatus,
      onStallChange: (payload) => {
        const rec = payload.new;
        if (!rec?.id) return;
        setStalls((prev) =>
          prev.map((s) =>
            s.id === rec.id
              ? {
                  ...s,
                  isOpen: rec.is_open ?? s.isOpen,
                  rainMode: rec.rain_mode ?? s.rainMode,
                  clearOutActive: rec.clear_out_active ?? s.clearOutActive,
                  emergencyClosed: rec.emergency_closed ?? s.emergencyClosed,
                  lat: rec.lat ?? s.lat,
                  lng: rec.lng ?? s.lng,
                }
              : s
          )
        );
      },
      onMenuItemChange: (payload) => {
        const rec = payload.new;
        if (!rec?.id) return;
        setStalls((prev) =>
          prev.map((s) =>
            s.id === rec.stall_id
              ? {
                  ...s,
                  items: s.items.map((i) =>
                    i.id === rec.id
                      ? { ...i, stock: rec.daily_stock ?? i.stock }
                      : i
                  ),
                }
              : s
          )
        );
      },
      onOrderChange: (payload) => {
        const rec = payload.new;
        if (!rec?.id) return;
        if (payload.eventType === 'INSERT') {
          playOrderChime('order');
        } else if (payload.eventType === 'UPDATE' && rec.two_mins_away) {
          playOrderChime('twoMinsAway');
        }
      },
    });
    return unsubscribe;
  }, []);

  // Actions
  const handlePlaceOrder = (
    stallId,
    item,
    routineType,
    customizations = [],
    slot = '08:30 AM',
    unitPrice = item.price
  ) => {
    const targetStall = stalls.find((s) => s.id === stallId);
    const slotBooked = orders
      .filter((o) => o.stallId === stallId && o.slot === slot && o.status !== 'CANCELLED')
      .reduce((sum, o) => sum + (o.qty || 1), 0);
    const slotCap = targetStall?.slotCapacity || 15;

    if (
      !targetStall ||
      !targetStall.isOpen ||
      targetStall.rainMode === 'PAUSED_RAIN' ||
      targetStall.emergencyClosed ||
      item.stock <= 0 ||
      slotBooked >= slotCap
    ) {
      return null;
    }

    setStalls((prev) =>
      prev.map((s) =>
        s.id === stallId
          ? {
              ...s,
              clearOutSavedCount: s.clearOutActive
                ? (s.clearOutSavedCount || 0) + 1
                : s.clearOutSavedCount || 0,
              items: s.items.map((i) =>
                i.id === item.id
                  ? { ...i, stock: Math.max(0, i.stock - 1), sold: (i.sold || 0) + 1 }
                  : i
              ),
            }
          : s
      )
    );

    const newOrder = {
      id: `ORD-${Date.now()}`,
      code: String(Math.floor(1000 + Math.random() * 9000)),
      stallId,
      itemId: item.id,
      itemName: item.name,
      unitPrice,
      qty: 1,
      slot,
      routineType,
      customizations,
      paymentStatus: 'PAY_AT_PICKUP',
      status: 'PREPPING',
      twoMinsAway: false,
      createdAt: new Date().toISOString(),
    };

    setOrders((prev) => [newOrder, ...prev]);
    playOrderChime('order');
    return newOrder;
  };

  const handleTwoMinsAway = (orderId) => {
    setOrders((prev) =>
      prev.map((o) => (o.id === orderId ? { ...o, twoMinsAway: true } : o))
    );
    playOrderChime('twoMinsAway');
  };

  const handleMarkOrderPickedUp = (orderId) => {
    setOrders((prev) =>
      prev.map((o) => (o.id === orderId ? { ...o, status: 'PICKED_UP' } : o))
    );

    if (!navigator.onLine) {
      const q = enqueueOfflineAction({ type: 'ORDER_PICKED_UP', orderId });
      setOfflineQueueCount(q.length);
    } else {
      syncOrderStatusToSupabase(orderId, 'PICKED_UP').catch(() => {
        const q = enqueueOfflineAction({ type: 'ORDER_PICKED_UP', orderId });
        setOfflineQueueCount(q.length);
      });
    }
  };

  const handleCancelNoShowOrder = (orderId) => {
    const target = orders.find((o) => o.id === orderId);
    if (!target || target.status === 'CANCELLED' || target.status === 'PICKED_UP') return;

    setOrders((prev) =>
      prev.map((o) =>
        o.id === orderId ? { ...o, status: 'CANCELLED', cancelReason: 'NO_SHOW' } : o
      )
    );

    const qtyBack = target.qty || 1;
    setStalls((prev) =>
      prev.map((s) =>
        s.id === target.stallId
          ? {
              ...s,
              items: s.items.map((i) =>
                i.id === target.itemId || i.name === target.itemName
                  ? {
                      ...i,
                      stock: i.stock + qtyBack,
                      sold: Math.max(0, (i.sold || 0) - qtyBack),
                    }
                  : i
              ),
            }
          : s
      )
    );

    syncOrderStatusToSupabase(orderId, 'CANCELLED').catch(() => {});
  };

  const handleMarkOrderPaidClaim = (orderId) => {
    setOrders((prev) =>
      prev.map((o) =>
        o.id === orderId ? { ...o, paymentStatus: 'CLAIMED_PAID' } : o
      )
    );
  };

  const handleMorningStart = (stallId, itemUpdates) => {
    const now = new Date().toISOString();
    setStalls((prev) =>
      prev.map((s) =>
        s.id === stallId
          ? {
              ...s,
              isOpen: true,
              emergencyClosed: false,
              rainMode: s.rainMode === 'PAUSED_RAIN' ? 'NORMAL' : s.rainMode,
              lastCheckinAt: now,
              items: s.items.map((item) => {
                const upd = itemUpdates.find((u) => u.id === item.id);
                if (!upd) return item;
                const safePrepared = Math.max(0, Number(upd.prepared) || 0);
                const safeBuffer = Math.max(
                  0,
                  Math.min(safePrepared, Number(upd.walkInBuffer) || 0)
                );
                return {
                  ...item,
                  prepared: safePrepared,
                  walkInBuffer: safeBuffer,
                  stock: Math.max(0, safePrepared - safeBuffer),
                  sold: 0,
                };
              }),
            }
          : s
      )
    );
    handlePinLocation(stallId);
  };

  const handleAddStall = (newStall) => {
    setStalls((prev) => [...prev, newStall]);
  };

  const handleResetDemoData = () => {
    setStalls(INITIAL_STALLS);
    setOrders(INITIAL_ORDERS);
    setPasses(INITIAL_PASSES);
    setZone(INITIAL_ZONES[0]);
    setUserArea(INITIAL_ZONES[0].name);
    setUsual(null);
  };

  const handleUpdateStock = (stallId, itemId, delta) => {
    const targetStall = stalls.find((s) => s.id === stallId);
    const targetItem = targetStall?.items.find((i) => i.id === itemId);
    if (!targetItem) return;

    const nextStock = Math.max(0, targetItem.stock + delta);
    const soldDelta = delta < 0 ? Math.max(0, targetItem.stock - nextStock) : 0;

    setStalls((prev) =>
      prev.map((s) =>
        s.id === stallId
          ? {
              ...s,
              items: s.items.map((i) =>
                i.id === itemId
                  ? {
                      ...i,
                      stock: nextStock,
                      sold: (i.sold || 0) + soldDelta,
                    }
                  : i
              ),
            }
          : s
      )
    );

    if (!navigator.onLine) {
      const q = enqueueOfflineAction({
        type: 'STOCK_UPDATE',
        stallId,
        itemId,
        nextStock,
      });
      setOfflineQueueCount(q.length);
    } else {
      syncStockUpdateToSupabase(itemId, nextStock).catch(() => {
        const q = enqueueOfflineAction({
          type: 'STOCK_UPDATE',
          stallId,
          itemId,
          nextStock,
        });
        setOfflineQueueCount(q.length);
      });
    }
  };

  const handleUpdateBuffer = (stallId, itemId, prepared, walkInBuffer) => {
    const safePrepared = Math.max(0, prepared);
    const safeBuffer = Math.max(0, Math.min(safePrepared, walkInBuffer));
    const listedCap = Math.max(0, safePrepared - safeBuffer);

    setStalls((prev) =>
      prev.map((s) =>
        s.id === stallId
          ? {
              ...s,
              items: s.items.map((i) =>
                i.id === itemId
                  ? {
                      ...i,
                      prepared: safePrepared,
                      walkInBuffer: safeBuffer,
                      stock: Math.min(i.stock, listedCap),
                    }
                  : i
              ),
            }
          : s
      )
    );
  };

  const handleUpdateSlotCapacity = (stallId, slotCapacity) => {
    const safe = Math.max(1, Math.min(100, slotCapacity));
    setStalls((prev) =>
      prev.map((s) => (s.id === stallId ? { ...s, slotCapacity: safe } : s))
    );
  };

  const handleToggleOpen = (stallId) => {
    const target = stalls.find((s) => s.id === stallId);
    if (!target) return;

    const nextOpen = target.emergencyClosed ? true : !target.isOpen;
    const now = new Date().toISOString();

    setStalls((prev) =>
      prev.map((s) =>
        s.id === stallId
          ? {
              ...s,
              isOpen: nextOpen,
              emergencyClosed: false,
              rainMode: nextOpen && s.rainMode === 'PAUSED_RAIN' ? 'NORMAL' : s.rainMode,
              lastCheckinAt: nextOpen ? now : s.lastCheckinAt,
            }
          : s
      )
    );

    syncStallPatchToSupabase(stallId, {
      is_open: nextOpen,
      emergency_closed: false,
      last_checkin_at: nextOpen ? now : target.lastCheckinAt,
    }).catch(() => {});
  };

  const handleSetRainMode = (stallId, mode) => {
    setStalls((prev) =>
      prev.map((s) =>
        s.id === stallId
          ? {
              ...s,
              rainMode: mode,
              isOpen: mode !== 'PAUSED_RAIN',
              lastCheckinAt: new Date().toISOString(),
            }
          : s
      )
    );

    if (mode === 'PAUSED_RAIN') {
      setPasses((prev) =>
        prev.map((p) =>
          p.stallId === stallId && p.status === 'ACTIVE'
            ? {
                ...p,
                remainingDays: p.remainingDays + 1,
                rolloverDaysAdded: (p.rolloverDaysAdded || 0) + 1,
              }
            : p
        )
      );
      triggerRainRolloverRPC(stallId).catch(() => {});
    } else {
      syncStallPatchToSupabase(stallId, {
        rain_mode: mode,
        is_open: true,
      }).catch(() => {});
    }
  };

  const handleToggleClearOut = (stallId) => {
    setStalls((prev) =>
      prev.map((s) =>
        s.id === stallId ? { ...s, clearOutActive: !s.clearOutActive } : s
      )
    );
  };

  const handleEmergencyClose = (stallId) => {
    const target = stalls.find((s) => s.id === stallId);
    if (!target) return;

    const nextEmergency = !target.emergencyClosed;
    setStalls((prev) =>
      prev.map((s) =>
        s.id === stallId
          ? {
              ...s,
              emergencyClosed: nextEmergency,
              isOpen: !nextEmergency,
            }
          : s
      )
    );

    if (nextEmergency) playOrderChime('emergency');
    syncStallPatchToSupabase(stallId, {
      emergency_closed: nextEmergency,
      is_open: !nextEmergency,
    }).catch(() => {});
  };

  const handlePinLocation = (stallId) => {
    const updateCoords = (lat, lng, label) => {
      const cleanLat = Number(lat.toFixed(5));
      const cleanLng = Number(lng.toFixed(5));
      const now = new Date().toISOString();
      setStalls((prev) =>
        prev.map((s) =>
          s.id === stallId
            ? {
                ...s,
                lat: cleanLat,
                lng: cleanLng,
                landmark: label,
                lastCheckinAt: now,
              }
            : s
        )
      );
      syncStallPatchToSupabase(stallId, {
        location: `SRID=4326;POINT(${cleanLng} ${cleanLat})`,
        landmark: label,
        last_checkin_at: now,
      }).catch(() => {});
    };

    if (!navigator.geolocation) {
      const target = stalls.find((s) => s.id === stallId);
      if (target) {
        updateCoords(
          target.lat + 0.0008,
          target.lng + 0.0006,
          'Relocated Spot (Demo GPS Check-In)'
        );
      }
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        updateCoords(
          pos.coords.latitude,
          pos.coords.longitude,
          'Updated via Live GPS Pin Today'
        );
        alert('Today’s live stall location updated on the map!');
      },
      () => {
        alert('Location permission blocked. Please allow GPS access in your browser.');
      }
    );
  };

  const handleAddMenuItem = (stallId, newItem) => {
    setStalls((prev) =>
      prev.map((s) =>
        s.id === stallId ? { ...s, items: [...s.items, newItem] } : s
      )
    );
  };

  const handleActivatePass = (plan) => {
    const newPass = {
      id: `PASS-${Date.now()}`,
      ...plan,
      remainingDays: plan.totalDays,
      rolloverDaysAdded: 0,
      status: 'ACTIVE',
      createdAt: new Date().toISOString(),
    };
    setPasses((prev) => [newPass, ...prev]);
  };

  const handleUpdateStallAdmin = (stallId, patch) => {
    setStalls((prev) =>
      prev.map((s) => (s.id === stallId ? { ...s, ...patch } : s))
    );
  };

  const handleForceCloseStall = (stallId) => {
    setStalls((prev) =>
      prev.map((s) =>
        s.id === stallId
          ? { ...s, isOpen: false, lastCheckinAt: new Date().toISOString() }
          : s
      )
    );
  };

  const handleUnlockRole = (role) => {
    setUser((prev) => ({ ...prev, role }));
  };

  const handleLogout = async () => {
    if (supabase) {
      await supabase.auth.signOut().catch(() => {});
    }
    setUser(DEFAULT_GUEST_USER);
  };

  const handleCycleLang = () => {
    const idx = LANGUAGES.findIndex((l) => l.id === lang);
    const next = LANGUAGES[(idx + 1) % LANGUAGES.length];
    setLang(next.id);
  };

  const activeOrdersCount = orders.filter(
    (o) => o.status !== 'PICKED_UP' && o.status !== 'CANCELLED'
  ).length;

  const buyerProps = {
    stalls,
    weather,
    orders,
    passes,
    usual,
    zone,
    officePin,
    gymPin,
    lang,
    user,
    userArea,
    ordersDrawerOpen,
    onSetOrdersDrawerOpen: setOrdersDrawerOpen,
    onCycleLang: handleCycleLang,
    onLogout: handleLogout,
    onUpdateZone: setZone,
    onSaveArea: setUserArea,
    onOpenAuthModal: () => setAuthModalOpen(true),
    onPlaceOrder: handlePlaceOrder,
    onTwoMinsAway: handleTwoMinsAway,
    onActivatePass: handleActivatePass,
    onSaveUsual: setUsual,
    onClaimOrderPaid: handleMarkOrderPaidClaim,
  };

  // Standalone Stitch Landing Page (/)
  if (isLandingRoute) {
    return (
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    );
  }

  // Standalone Stitch Auth Routes (/login, /register)
  if (isAuthRoute) {
    return (
      <Routes>
        <Route
          path="/login"
          element={<LoginPage onAuthSuccess={setUser} />}
        />
        <Route
          path="/register"
          element={
            <RegisterPage
              onAuthSuccess={setUser}
              onSaveArea={setUserArea}
            />
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    );
  }

  // Stitch Buyer Marketplace / User Dashboard Routes (/marketplace, /buyer, /stall/:id)
  if (isBuyerRoute) {
    return (
      <>
        <Routes>
          <Route path="/marketplace" element={<BuyerApp {...buyerProps} />} />
          <Route path="/buyer" element={<Navigate to="/marketplace" replace />} />
          <Route path="/stall/:id" element={<StallPage {...buyerProps} />} />
          <Route path="*" element={<Navigate to="/marketplace" replace />} />
        </Routes>

        <BottomNav
          hasActiveOrder={activeOrdersCount > 0}
          activeOrdersCount={activeOrdersCount}
          onOpenOrders={() => setOrdersDrawerOpen(true)}
        />

        <AuthModal
          isOpen={authModalOpen}
          onClose={() => setAuthModalOpen(false)}
          user={user}
          onAuthSuccess={setUser}
          stalls={stalls}
          officePin={officePin}
          gymPin={gymPin}
          onSavePins={(off, gym) => {
            if (off) setOfficePin(off);
            if (gym) setGymPin(gym);
          }}
        />
      </>
    );
  }

  // Preserved Legacy Shell for Out-of-Scope Partner & Admin Routes
  const navClass = ({ isActive }) =>
    `flex-1 text-center rounded-full px-3 py-1.5 text-xs font-semibold transition sm:flex-none ${
      isActive
        ? 'bg-pd-surface-lowest text-pd-ink shadow-sm'
        : 'text-pd-ink-muted hover:text-pd-ink'
    }`;

  return (
    <div className="min-h-screen overflow-x-hidden bg-pd-bg pb-24 text-pd-ink md:pb-16">
      <header className="no-print sticky top-0 z-30 border-b border-pd-outline-variant bg-pd-surface/95 backdrop-blur">
        <div className="mx-auto flex max-w-2xl flex-wrap items-center justify-between gap-2.5 px-4 py-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-pd-primary text-pd-on-primary shadow-sm">
              <Zap className="h-4 w-4 fill-current" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h1 className="font-headline text-base font-bold tracking-tight text-pd-primary sm:text-lg">
                  ProtiDesk
                </h1>
                <span
                  className={`inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[9px] font-bold ${
                    realtimeStatus === 'LIVE'
                      ? 'bg-pd-secondary-container text-pd-on-secondary-container'
                      : 'bg-pd-surface-container text-pd-ink-muted'
                  }`}
                  title="Data sync mode"
                >
                  <Database className="h-2.5 w-2.5" />
                  {realtimeStatus === 'LIVE' ? 'LIVE' : 'LOCAL'}
                </span>
              </div>
              <p className="truncate text-[11px] font-medium text-pd-ink-muted">
                {lang === 'en' ? (
                  <>
                    <span className="font-semibold text-pd-secondary">Gym Fuel.</span> Desk Ready.
                  </>
                ) : (
                  t('tagline')
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              onClick={handleCycleLang}
              className="inline-flex h-9 items-center gap-1 rounded-full border border-pd-outline-variant bg-pd-surface-lowest px-3 text-xs font-semibold text-pd-ink hover:bg-pd-surface-low"
              title="Switch language (EN / HI / KN)"
            >
              <Globe className="h-3.5 w-3.5 text-pd-primary" />
              {LANGUAGES.find((l) => l.id === lang)?.label}
            </button>

            <button
              onClick={() => setAuthModalOpen(true)}
              className="inline-flex h-9 items-center gap-1 rounded-full border border-pd-outline-variant bg-pd-surface-lowest px-3 text-xs font-semibold text-pd-ink hover:bg-pd-surface-low"
              title="Sign in & onboarding"
            >
              <User className="h-3.5 w-3.5 text-pd-primary" />
              <span className="hidden sm:inline">{user?.role || 'Guest'}</span>
            </button>
          </div>

          <nav className="flex w-full rounded-full border border-pd-outline-variant bg-pd-surface-container p-1 sm:w-auto">
            <NavLink to="/marketplace" className={navClass}>
              {t('buyerTab')}
            </NavLink>
            <NavLink to="/partner" className={navClass}>
              {t('partnerTab')}
            </NavLink>
            <NavLink to="/admin" className={navClass}>
              {t('adminTab')}
            </NavLink>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-2xl px-4 pt-4">
        <Routes>
          <Route
            path="/partner"
            element={
              <RoleGuard
                requiredRole="VENDOR"
                user={user}
                onUnlockRole={handleUnlockRole}
              >
                <PartnerApp
                  stalls={stalls}
                  activeStallId={activePartnerStallId}
                  onSelectActiveStall={setActivePartnerStallId}
                  orders={orders}
                  passes={passes}
                  weather={weather}
                  lang={lang}
                  isOnline={isOnline}
                  offlineQueueCount={offlineQueueCount}
                  onFlushQueue={handleFlushQueue}
                  onUpdateStock={handleUpdateStock}
                  onUpdateBuffer={handleUpdateBuffer}
                  onUpdateSlotCapacity={handleUpdateSlotCapacity}
                  onToggleOpen={handleToggleOpen}
                  onSetRainMode={handleSetRainMode}
                  onToggleClearOut={handleToggleClearOut}
                  onEmergencyClose={handleEmergencyClose}
                  onPinLocation={handlePinLocation}
                  onMarkOrderPickedUp={handleMarkOrderPickedUp}
                  onCancelNoShowOrder={handleCancelNoShowOrder}
                  onMorningStart={handleMorningStart}
                  onAddMenuItem={handleAddMenuItem}
                />
              </RoleGuard>
            }
          />
          <Route
            path="/admin"
            element={
              <RoleGuard
                requiredRole="ADMIN"
                user={user}
                onUnlockRole={handleUnlockRole}
              >
                <AdminPanel
                  stalls={stalls}
                  passes={passes}
                  zone={zone}
                  onUpdateZone={setZone}
                  onUpdateStallAdmin={handleUpdateStallAdmin}
                  onForceCloseStall={handleForceCloseStall}
                  onAddStall={handleAddStall}
                  onResetDemoData={handleResetDemoData}
                />
              </RoleGuard>
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>

      <footer className="no-print mx-auto mt-8 max-w-2xl px-4 text-center">
        <div className="rounded-2xl border border-pd-outline-variant/60 bg-pd-surface-low px-4 py-3 text-[11px] leading-relaxed text-pd-ink-muted">
          <strong className="text-pd-ink">Platform Bridge Notice:</strong> ProtiDesk is a
          ₹0 hyperlocal connector between independent local stalls and commuters/gym-goers.
          Food preparation, hygiene compliance, pricing, and direct UPI payments are
          handled directly between the buyer and the vendor.
        </div>
      </footer>

      <BottomNav hasActiveOrder={activeOrdersCount > 0} />

      <AuthModal
        isOpen={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        user={user}
        onAuthSuccess={setUser}
        stalls={stalls}
        officePin={officePin}
        gymPin={gymPin}
        onSavePins={(off, gym) => {
          if (off) setOfficePin(off);
          if (gym) setGymPin(gym);
        }}
      />
    </div>
  );
}
