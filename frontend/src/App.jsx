import React, { useEffect, useState, useCallback } from 'react';
import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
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
import AdminLayout from './pages/admin/AdminLayout';
import AdminOverviewPage from './pages/admin/AdminOverviewPage';
import AdminApplicationsPage from './pages/admin/AdminApplicationsPage';
import AdminPartnersPage from './pages/admin/AdminPartnersPage';
import AdminOrdersPage from './pages/admin/AdminOrdersPage';
import AdminHygienePage from './pages/admin/AdminHygienePage';
import AdminWastePage from './pages/admin/AdminWastePage';
import AdminZonesPage from './pages/admin/AdminZonesPage';
import AdminAnalyticsPage from './pages/admin/AdminAnalyticsPage';
import AdminSettingsPage from './pages/admin/AdminSettingsPage';
import PartnerLayout from './pages/partner/PartnerLayout';
import PartnerOverviewPage from './pages/partner/PartnerOverviewPage';
import PartnerOrdersPage from './pages/partner/PartnerOrdersPage';
import PartnerMenuPage from './pages/partner/PartnerMenuPage';
import PartnerInventoryPage from './pages/partner/PartnerInventoryPage';
import PartnerSalesPage from './pages/partner/PartnerSalesPage';
import PartnerLocationPage from './pages/partner/PartnerLocationPage';
import PartnerClearOutPage from './pages/partner/PartnerClearOutPage';
import PartnerAnalyticsPage from './pages/partner/PartnerAnalyticsPage';
import PartnerSettingsPage from './pages/partner/PartnerSettingsPage';
import AdminRouteGuard from './components/dashboard/AdminRouteGuard';
import PartnerRouteGuard from './components/dashboard/PartnerRouteGuard';
import AuthModal from './components/AuthModal';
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
  const isAdminRoute =
    location.pathname === '/admin' || location.pathname.startsWith('/admin/');
  const isPartnerRoute =
    location.pathname === '/partner' || location.pathname.startsWith('/partner/');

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

  // Stitch Admin Panel Routes (/admin/*) — unified login at /login
  if (isAdminRoute) {
    return (
      <Routes>
        <Route path="/admin/login" element={<Navigate to="/login" replace />} />
        <Route
          path="/admin"
          element={
            <AdminRouteGuard onUserVerified={setUser}>
              {(verifiedAdmin) => (
                <AdminLayout
                  adminUser={verifiedAdmin}
                  onLogoutComplete={() => setUser(DEFAULT_GUEST_USER)}
                />
              )}
            </AdminRouteGuard>
          }
        >
          <Route index element={<AdminOverviewPage />} />
          <Route path="applications" element={<AdminApplicationsPage />} />
          <Route path="partners" element={<AdminPartnersPage mode="partners" />} />
          <Route path="stalls" element={<AdminPartnersPage mode="stalls" />} />
          <Route path="orders" element={<AdminOrdersPage />} />
          <Route path="hygiene" element={<AdminHygienePage />} />
          <Route path="waste" element={<AdminWastePage />} />
          <Route path="zones" element={<AdminZonesPage />} />
          <Route path="analytics" element={<AdminAnalyticsPage />} />
          <Route path="settings" element={<AdminSettingsPage />} />
          <Route path="*" element={<Navigate to="/admin" replace />} />
        </Route>
      </Routes>
    );
  }

  // Stitch Partner Hub Routes (/partner/*) — unified login at /login
  if (isPartnerRoute) {
    return (
      <Routes>
        <Route path="/partner/login" element={<Navigate to="/login" replace />} />
        <Route
          path="/partner"
          element={
            <PartnerRouteGuard onUserVerified={setUser}>
              {(verifiedPartner) => (
                <PartnerLayout
                  partnerUser={verifiedPartner}
                  onLogoutComplete={() => setUser(DEFAULT_GUEST_USER)}
                />
              )}
            </PartnerRouteGuard>
          }
        >
          <Route index element={<PartnerOverviewPage />} />
          <Route path="orders" element={<PartnerOrdersPage />} />
          <Route path="menu" element={<PartnerMenuPage />} />
          <Route path="inventory" element={<PartnerInventoryPage />} />
          <Route path="earnings" element={<PartnerSalesPage />} />
          <Route path="location" element={<PartnerLocationPage />} />
          <Route path="clear-out" element={<PartnerClearOutPage />} />
          <Route path="analytics" element={<PartnerAnalyticsPage />} />
          <Route path="settings" element={<PartnerSettingsPage />} />
          <Route path="*" element={<Navigate to="/partner" replace />} />
        </Route>
      </Routes>
    );
  }

  // Fallback for unknown routes
  return <Navigate to="/" replace />;
}
