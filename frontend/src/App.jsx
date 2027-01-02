import React, { useEffect, useState, useCallback, useRef } from 'react';
import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import {
  INITIAL_STALLS,
  INITIAL_ORDERS,
  INITIAL_PASSES,
  INITIAL_ZONES,
} from './data/mockStalls';
import { checkRainStatus } from './services/weatherService';
import {
  isProductionBuild,
  isSupabaseConfigMissingInProd,
  isSupabaseConfigured,
  generateUuid,
  fetchInitialProtiDeskData,
  mapDbStallToUi,
  mapDbMenuItemToUi,
  mapDbOrderToUi,
  mapDbPassToUi,
  placeOrderAtomicInSupabase,
  sendBuyerPingInSupabase,
  insertRoutinePassToSupabase,
  loadLocalState,
  saveLocalState,
  supabase,
} from './services/supabaseClient';
import { subscribeToProtiDeskRealtime } from './services/realtimeService';
import { fetchTrustedAccessProfile } from './services/authService';
import { playOrderChime } from './services/audioService';
import { LANGUAGES } from './i18n/translations';
import BuyerApp from './pages/buyer/BuyerApp';
import LandingPage from './pages/buyer/LandingPage';
import StallPage from './pages/buyer/StallPage';
import LoginPage from './pages/auth/LoginPage';
import RegisterPage from './pages/auth/RegisterPage';
import TermsPage from './pages/legal/TermsPage';
import PrivacyPage from './pages/legal/PrivacyPage';
import AdminLayout from './pages/admin/AdminLayout';
import AdminOverviewPage from './pages/admin/AdminOverviewPage';
import AdminApplicationsPage from './pages/admin/AdminApplicationsPage';
import AdminChangeRequestsPage from './pages/admin/AdminChangeRequestsPage';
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
import PartnerChangeRequestsPage from './pages/partner/PartnerChangeRequestsPage';
import PartnerAnalyticsPage from './pages/partner/PartnerAnalyticsPage';
import PartnerSettingsPage from './pages/partner/PartnerSettingsPage';
import AdminRouteGuard from './components/dashboard/AdminRouteGuard';
import PartnerRouteGuard from './components/dashboard/PartnerRouteGuard';
import AuthModal from './components/AuthModal';
import BottomNav from './components/BottomNav';
import ToastCenter from './components/ToastCenter';

function loadSafeArray(key, fallback) {
  const val = loadLocalState(key, fallback);
  return Array.isArray(val) ? val : fallback;
}

function loadSafeObject(key, fallback) {
  const val = loadLocalState(key, fallback);
  return val && typeof val === 'object' && !Array.isArray(val) ? val : fallback;
}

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

const useLiveDataOnly = isSupabaseConfigured || isProductionBuild;

function ProductionConfigError() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-light-surface p-6 text-light-on-surface">
      <div className="w-full max-w-md rounded-2xl border border-light-error/30 bg-light-surface-container-lowest p-8 text-center shadow-md">
        <h1 className="font-headline text-headline-md text-light-error">
          Service Configuration Error
        </h1>
        <p className="mt-3 font-body text-body-md text-light-on-surface-variant">
          ProtiDesk cannot start in production because the required Supabase
          environment variables (<code className="font-mono text-mono-sm">VITE_SUPABASE_URL</code>{' '}
          and <code className="font-mono text-mono-sm">VITE_SUPABASE_ANON_KEY</code>)
          are not configured.
        </p>
        <p className="mt-3 font-body text-body-sm text-light-on-surface-variant">
          Local demo accounts and mock data are disabled in production builds.
          Configure these variables in your hosting dashboard and redeploy.
        </p>
      </div>
    </div>
  );
}

export default function App() {
  if (isSupabaseConfigMissingInProd) {
    return <ProductionConfigError />;
  }
  return <AppContent />;
}

function AppContent() {
  const location = useLocation();
  const isBuyerRoute =
    location.pathname === '/marketplace' ||
    location.pathname === '/buyer' ||
    location.pathname.startsWith('/stall/');
  const isAdminRoute =
    location.pathname === '/admin' || location.pathname.startsWith('/admin/');
  const isPartnerRoute =
    location.pathname === '/partner' || location.pathname.startsWith('/partner/');

  const [stalls, setStalls] = useState(() =>
    useLiveDataOnly ? [] : loadSafeArray(STORAGE_KEYS.stalls, INITIAL_STALLS)
  );
  const [orders, setOrders] = useState(() =>
    useLiveDataOnly ? [] : loadSafeArray(STORAGE_KEYS.orders, INITIAL_ORDERS)
  );
  const [passes, setPasses] = useState(() =>
    useLiveDataOnly ? [] : loadSafeArray(STORAGE_KEYS.passes, INITIAL_PASSES)
  );
  const [zones, setZones] = useState(() =>
    useLiveDataOnly ? [] : INITIAL_ZONES
  );
  const [zone, setZone] = useState(() =>
    useLiveDataOnly ? null : loadSafeObject(STORAGE_KEYS.zone, INITIAL_ZONES[0])
  );
  const [userArea, setUserArea] = useState(() =>
    useLiveDataOnly ? '' : loadLocalState(STORAGE_KEYS.area, INITIAL_ZONES[0].name)
  );
  const [usual, setUsual] = useState(() =>
    loadLocalState(STORAGE_KEYS.usual, null)
  );
  const [user, setUser] = useState(() =>
    loadSafeObject(STORAGE_KEYS.user, DEFAULT_GUEST_USER)
  );
  const [officePin, setOfficePin] = useState(() =>
    loadSafeObject(STORAGE_KEYS.officePin, { lat: 12.9719, lng: 77.6412 })
  );
  const [gymPin, setGymPin] = useState(() =>
    loadSafeObject(STORAGE_KEYS.gymPin, { lat: 12.9728, lng: 77.6425 })
  );
  const [lang, setLang] = useState(() =>
    loadLocalState(STORAGE_KEYS.lang, 'en')
  );
  const [weather, setWeather] = useState({
    isRaining: false,
    precipitation: 0,
    precipitationProb: 0,
    rainModeRecommended: false,
  });
  const [liveUserLocation, setLiveUserLocation] = useState(null);
  const [toasts, setToasts] = useState([]);
  const [stallsLoading, setStallsLoading] = useState(isSupabaseConfigured);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [ordersDrawerOpen, setOrdersDrawerOpen] = useState(false);

  const stallsRef = useRef(stalls);
  const selfOrderIdsRef = useRef(new Set());
  const rainToastShownRef = useRef('');
  useEffect(() => {
    stallsRef.current = stalls;
  }, [stalls]);

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const pushToast = useCallback(({ type = 'info', title, message }) => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [{ id, type, title, message }, ...prev].slice(0, 4));
    setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 4800);
  }, []);

  // Always scroll to top when navigating between pages (fixes View Menu / dish click staying scrolled down)
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  }, [location.pathname]);

  // Persist mock/demo state only in local dev without Supabase; purge stale mock keys in live mode
  useEffect(() => {
    if (useLiveDataOnly) {
      try {
        localStorage.removeItem(STORAGE_KEYS.stalls);
        localStorage.removeItem(STORAGE_KEYS.orders);
        localStorage.removeItem(STORAGE_KEYS.passes);
        localStorage.removeItem(STORAGE_KEYS.zone);
      } catch {
        // ignore storage errors
      }
    }
  }, []);

  useEffect(() => {
    if (!useLiveDataOnly) saveLocalState(STORAGE_KEYS.stalls, stalls);
  }, [stalls]);
  useEffect(() => {
    if (!useLiveDataOnly) saveLocalState(STORAGE_KEYS.orders, orders);
  }, [orders]);
  useEffect(() => {
    if (!useLiveDataOnly) saveLocalState(STORAGE_KEYS.passes, passes);
  }, [passes]);
  useEffect(() => {
    if (!useLiveDataOnly && zone) saveLocalState(STORAGE_KEYS.zone, zone);
  }, [zone]);
  useEffect(() => saveLocalState(STORAGE_KEYS.area, userArea), [userArea]);
  useEffect(() => saveLocalState(STORAGE_KEYS.usual, usual), [usual]);
  useEffect(() => saveLocalState(STORAGE_KEYS.user, user), [user]);
  useEffect(() => saveLocalState(STORAGE_KEYS.officePin, officePin), [officePin]);
  useEffect(() => saveLocalState(STORAGE_KEYS.gymPin, gymPin), [gymPin]);
  useEffect(() => saveLocalState(STORAGE_KEYS.lang, lang), [lang]);

  // Free Open-Meteo weather check (once per zone change; rain toast shown at most once per zone)
  useEffect(() => {
    if (!zone?.centerLat || !zone?.centerLng) return;
    const zoneKey = `${zone.centerLat},${zone.centerLng}`;
    checkRainStatus(zone.centerLat, zone.centerLng).then((w) => {
      setWeather(w);
      if (w.rainModeRecommended && isBuyerRoute && rainToastShownRef.current !== zoneKey) {
        rainToastShownRef.current = zoneKey;
        pushToast({
          type: 'warning',
          title: 'Rain Warning in Your Zone',
          message: `Rain risk ${w.precipitationProb ?? 0}% — Vendors may switch to Shelter Drop (+1 pass rollover if paused).`,
        });
      }
    });
  }, [zone?.centerLat, zone?.centerLng, pushToast, isBuyerRoute]);

  // Network offline alert
  useEffect(() => {
    const onOffline = () => {
      pushToast({
        type: 'warning',
        title: 'You Are Offline',
        message: 'Browsing cached stalls. Live orders sync once 4G returns.',
      });
    };
    window.addEventListener('offline', onOffline);
    return () => window.removeEventListener('offline', onOffline);
  }, [pushToast]);

  // Hydrate initial PostgreSQL data when Supabase is configured
  const hydrateFromSupabase = useCallback(
    async ({ silent = false } = {}) => {
      if (!isSupabaseConfigured) {
        if (!silent) setStallsLoading(false);
        return;
      }
      try {
        const res = await fetchInitialProtiDeskData();
        if (!res) return;
        setZones(Array.isArray(res.zones) ? res.zones : []);
        if (res.zone) {
          setZone((prev) =>
            prev?.id && res.zones?.some((z) => z.id === prev.id) ? prev : res.zone
          );
        } else {
          setZone(null);
        }
        setStalls(Array.isArray(res.stalls) ? res.stalls : []);
        if (res.hasSession) {
          setOrders(Array.isArray(res.orders) ? res.orders : []);
          setPasses(Array.isArray(res.passes) ? res.passes : []);
        } else {
          setOrders([]);
          setPasses([]);
        }
      } catch (err) {
        if (!silent) {
          pushToast({
            type: 'error',
            title: 'Could Not Load Live Data',
            message: err?.message || 'Unable to reach Supabase right now. Please refresh.',
          });
        }
      } finally {
        if (!silent) setStallsLoading(false);
      }
    },
    [pushToast]
  );

  useEffect(() => {
    hydrateFromSupabase();
  }, [hydrateFromSupabase]);

  // Keep user session & live DB orders/passes synced across login/logout without manual reload
  // Skip INITIAL_SESSION because mount effect above already hydrated once.
  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) return;
    let active = true;
    const initialAuthUidRef = { current: null };
    supabase.auth.getSession().then(({ data }) => {
      initialAuthUidRef.current = data?.session?.user?.id || null;
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active || event === 'INITIAL_SESSION' || event === 'PASSWORD_RECOVERY') return;
      if (event === 'SIGNED_OUT') {
        initialAuthUidRef.current = null;
        setUser(DEFAULT_GUEST_USER);
        setOrders([]);
        setPasses([]);
        hydrateFromSupabase({ silent: true });
        return;
      }
      if (
        (event === 'SIGNED_IN' || event === 'USER_UPDATED') &&
        session?.user &&
        !(event === 'SIGNED_IN' && initialAuthUidRef.current === session.user.id)
      ) {
        initialAuthUidRef.current = session.user.id;
        fetchTrustedAccessProfile(session.user.id)
          .then((profile) => {
            if (!active || !profile) return;
            setUser({
              id: profile.id,
              authUid: session.user.id,
              name: profile.full_name || session.user.email?.split('@')[0] || 'ProtiDesk User',
              email: profile.email || session.user.email,
              phone: profile.phone || '',
              role: profile.role || 'BUYER',
              partnerStatus: profile.partner_status || null,
              isSuspended: Boolean(profile.is_suspended),
              mode: 'SUPABASE',
            });
          })
          .catch(() => {})
          .finally(() => {
            if (active) hydrateFromSupabase({ silent: true });
          });
      }
    });

    return () => {
      active = false;
      subscription?.unsubscribe();
    };
  }, [hydrateFromSupabase]);

  // Supabase Realtime subscriptions (buyer/public live catalog & order tracker)
  useEffect(() => {
    const unsubscribe = subscribeToProtiDeskRealtime({
      channelName: 'app-buyer-sync',
      onClearOutChange: () => {
        hydrateFromSupabase({ silent: true });
      },
      onZoneChange: () => {
        hydrateFromSupabase({ silent: true });
      },
      onStallChange: (payload) => {
        if (payload.eventType === 'DELETE') {
          const oldId = payload.old?.id;
          if (!oldId) return;
          setStalls((prev) => prev.filter((s) => s.id !== oldId));
          return;
        }
        const rec = payload.new;
        if (!rec?.id) return;
        setStalls((prev) => {
          const exists = prev.some((s) => s.id === rec.id);
          if (!exists && payload.eventType === 'INSERT') {
            return [...prev, mapDbStallToUi(rec, [])];
          }
          return prev.map((s) => {
            if (s.id !== rec.id) return s;
            const mapped = mapDbStallToUi(rec, []);
            return { ...s, ...mapped, items: s.items };
          });
        });
      },
      onMenuItemChange: (payload) => {
        if (payload.eventType === 'DELETE') {
          const oldId = payload.old?.id;
          if (!oldId) return;
          setStalls((prev) =>
            prev.map((s) => ({ ...s, items: s.items.filter((i) => i.id !== oldId) }))
          );
          return;
        }
        const rec = payload.new;
        if (!rec?.id) return;
        setStalls((prev) =>
          prev.map((s) => {
            if (s.id !== rec.stall_id) return s;
            if (rec.is_active === false) {
              return { ...s, items: s.items.filter((i) => i.id !== rec.id) };
            }
            const mapped = mapDbMenuItemToUi(rec);
            const exists = s.items.some((i) => i.id === rec.id);
            if (!exists) {
              return { ...s, items: [...s.items, mapped] };
            }
            return {
              ...s,
              items: s.items.map((i) => (i.id === rec.id ? { ...i, ...mapped } : i)),
            };
          })
        );
      },
      onOrderChange: (payload) => {
        if (payload.eventType === 'DELETE') {
          const oldId = payload.old?.id;
          if (!oldId) return;
          setOrders((prev) => prev.filter((o) => o.id !== oldId));
          return;
        }
        const rec = payload.new;
        if (!rec?.id) return;
        const mapped = mapDbOrderToUi(rec);
        setOrders((prev) => {
          const exists = prev.some((o) => o.id === mapped.id);
          if (exists) {
            return prev.map((o) => (o.id === mapped.id ? mapped : o));
          }
          return [mapped, ...prev];
        });

        // Skip duplicate chime/toast when this tab just placed the order
        if (payload.eventType === 'INSERT' && !selfOrderIdsRef.current.has(mapped.id)) {
          if (isBuyerRoute) {
            pushToast({
              type: 'live',
              title: `Order #${mapped.code} Active`,
              message: `${mapped.qty}x ${mapped.itemName} · Slot ${mapped.slot}`,
            });
          }
        } else if (payload.eventType === 'UPDATE' && mapped.status === 'READY' && isBuyerRoute) {
          playOrderChime('order');
          pushToast({
            type: 'success',
            title: `Order #${mapped.code} Ready!`,
            message: `${mapped.itemName} is packed and ready for pickup.`,
          });
        }
      },
      onPassChange: (payload) => {
        const rec = payload.new;
        if (!rec?.id) return;
        setPasses((prev) => {
          const exists = prev.some((p) => p.id === rec.id);
          if (exists) {
            return prev.map((p) =>
              p.id === rec.id
                ? {
                    ...p,
                    remainingDays: rec.remaining_days ?? p.remainingDays,
                    rolloverDaysAdded: rec.rollover_days_added ?? p.rolloverDaysAdded,
                    status: rec.status ?? p.status,
                  }
                : p
            );
          }
          return [mapDbPassToUi(rec, stallsRef.current), ...prev];
        });
      },
    });
    return unsubscribe;
  }, [pushToast, isBuyerRoute, hydrateFromSupabase]);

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
      .filter(
        (o) =>
          o.stallId === stallId &&
          o.slot === slot &&
          !['CANCELLED'].includes(String(o.status).toUpperCase())
      )
      .reduce((sum, o) => sum + (o.qty || 1), 0);
    const slotCap = targetStall?.slotCapacity || 15;

    if (
      !targetStall ||
      !targetStall.isOpen ||
      targetStall.rainMode === 'PAUSED_RAIN' ||
      targetStall.emergencyClosed
    ) {
      pushToast({
        type: 'warning',
        title: 'Stall Currently Closed',
        message: 'Check the Smart Swap banner for the nearest open verified stall.',
      });
      return null;
    }

    if (item.stock <= 0) {
      pushToast({
        type: 'error',
        title: 'Tray Sold Out',
        message: `${item.name} just sold out! Pick another tray or nearby stall.`,
      });
      return null;
    }

    if (slotBooked >= slotCap) {
      pushToast({
        type: 'warning',
        title: 'Pickup Slot Full',
        message: `${slot} reached its ${slotCap}-tray capacity. Pick the next open slot.`,
      });
      return null;
    }

    if ((isSupabaseConfigured || isProductionBuild) && user?.mode !== 'SUPABASE') {
      pushToast({
        type: 'warning',
        title: 'Sign In Required',
        message: 'Please sign in to your ProtiDesk account to place a live pickup order.',
      });
      return null;
    }

    const prevStock = item.stock;
    const prevSold = item.sold || 0;
    const prevSavedCount = targetStall.clearOutSavedCount || 0;
    const nextStock = Math.max(0, prevStock - 1);
    const nextSold = prevSold + 1;

    setStalls((prev) =>
      prev.map((s) =>
        s.id === stallId
          ? {
              ...s,
              clearOutSavedCount: s.clearOutActive ? prevSavedCount + 1 : prevSavedCount,
              items: s.items.map((i) =>
                i.id === item.id ? { ...i, stock: nextStock, sold: nextSold } : i
              ),
            }
          : s
      )
    );

    const code = String(Math.floor(1000 + Math.random() * 9000));
    const newOrder = {
      id: generateUuid(),
      buyerId: user?.mode === 'SUPABASE' ? user.id : null,
      code,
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
      isLocalPreview: user?.mode !== 'SUPABASE',
      createdAt: new Date().toISOString(),
    };

    selfOrderIdsRef.current.add(newOrder.id);
    setOrders((prev) => [newOrder, ...prev]);

    if (user?.mode === 'SUPABASE') {
      pushToast({
        type: 'info',
        title: `Confirming #${code}...`,
        message: `Reserving ${item.name} · ${slot} on server.`,
      });
      placeOrderAtomicInSupabase(newOrder)
        .then((res) => {
          const confirmedPrice = res?.result?.unit_price_inr ?? unitPrice;
          const remainingStock =
            typeof res?.result?.remaining_stock === 'number'
              ? res.result.remaining_stock
              : nextStock;
          setOrders((prev) =>
            prev.map((o) =>
              o.id === newOrder.id ? { ...o, unitPrice: confirmedPrice } : o
            )
          );
          playOrderChime('order');
          pushToast({
            type: 'success',
            title: `Pickup Code #${code} Confirmed`,
            message: `${item.name} · ${slot} at ${targetStall.name}`,
          });
          if (remainingStock > 0 && remainingStock <= 3) {
            pushToast({
              type: 'warning',
              title: 'Low Stock Warning',
              message: `Only ${remainingStock} ${item.name} left at ${targetStall.name}!`,
            });
          }
        })
        .catch((err) => {
          // Roll back optimistic UI update cleanly on server rejection
          selfOrderIdsRef.current.delete(newOrder.id);
          setOrders((prev) => prev.filter((o) => o.id !== newOrder.id));
          setStalls((prev) =>
            prev.map((s) =>
              s.id === stallId
                ? {
                    ...s,
                    clearOutSavedCount: prevSavedCount,
                    items: s.items.map((i) =>
                      i.id === item.id ? { ...i, stock: prevStock, sold: prevSold } : i
                    ),
                  }
                : s
            )
          );
          pushToast({
            type: 'error',
            title: 'Order Not Confirmed',
            message: err?.message || 'Could not confirm order on server. Stock restored.',
          });
        });
    } else if (isSupabaseConfigured || isProductionBuild) {
      pushToast({
        type: 'warning',
        title: 'Order Not Placed',
        message: 'Sign in with your Supabase account to place a live order.',
      });
      return null;
    } else {
      playOrderChime('order');
      pushToast({
        type: 'success',
        title: `Pickup Code #${code} Confirmed`,
        message: `${item.name} · ${slot} at ${targetStall.name}`,
      });
      if (nextStock > 0 && nextStock <= 3) {
        pushToast({
          type: 'warning',
          title: 'Low Stock Warning',
          message: `Only ${nextStock} ${item.name} left at ${targetStall.name}!`,
        });
      }
    }
    return newOrder;
  };

  const handleTwoMinsAway = (orderId) => {
    const ord = orders.find((o) => o.id === orderId);
    setOrders((prev) =>
      prev.map((o) => (o.id === orderId ? { ...o, twoMinsAway: true } : o))
    );
    if (user?.mode === 'SUPABASE') {
      sendBuyerPingInSupabase(orderId, false).catch((err) => {
        setOrders((prev) =>
          prev.map((o) => (o.id === orderId ? { ...o, twoMinsAway: false } : o))
        );
        pushToast({
          type: 'error',
          title: 'Ping Failed',
          message: err?.message || 'Could not reach vendor.',
        });
      });
    }
    playOrderChime('twoMinsAway');
    pushToast({
      type: 'live',
      title: '2-Min Drive-By Ping Sent!',
      message: ord
        ? `Stall alerted for Code #${ord.code} — tray ready at curb.`
        : 'Vendor alerted with audio chime!',
    });
  };

  const handleMarkOrderPaidClaim = (orderId) => {
    setOrders((prev) =>
      prev.map((o) =>
        o.id === orderId ? { ...o, paymentStatus: 'CLAIMED_PAID' } : o
      )
    );
    if (user?.mode === 'SUPABASE') {
      sendBuyerPingInSupabase(orderId, true).catch((err) => {
        setOrders((prev) =>
          prev.map((o) =>
            o.id === orderId ? { ...o, paymentStatus: 'PAY_AT_PICKUP' } : o
          )
        );
        pushToast({
          type: 'error',
          title: 'Could Not Record Payment Claim',
          message: err?.message || 'Please show UPI receipt at pickup.',
        });
      });
    }
  };

  const handleRequestLiveLocation = () => {
    if (!navigator.geolocation) {
      setLiveUserLocation({ lat: officePin.lat, lng: officePin.lng });
      pushToast({
        type: 'info',
        title: 'Demo Live GPS Enabled',
        message: 'Centered on your zone (browser GPS unavailable).',
      });
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords = {
          lat: Number(pos.coords.latitude.toFixed(5)),
          lng: Number(pos.coords.longitude.toFixed(5)),
        };
        setLiveUserLocation(coords);
        pushToast({
          type: 'live',
          title: 'Live GPS Active',
          message: `Showing walking distance from your live spot (${coords.lat}, ${coords.lng}).`,
        });
      },
      () => {
        setLiveUserLocation({ lat: officePin.lat, lng: officePin.lng });
        pushToast({
          type: 'warning',
          title: 'GPS Permission Denied — Using Pinned Office Gate',
          message: 'Allow location permission for real live coordinates.',
        });
      }
    );
  };

  const handleActivatePass = (plan) => {
    if (useLiveDataOnly && user?.mode !== 'SUPABASE') {
      pushToast({
        type: 'warning',
        title: 'Sign In Required',
        message: 'Please sign in to activate a weekly routine pass.',
      });
      return;
    }
    if (!plan?.stallId) {
      pushToast({
        type: 'warning',
        title: 'No Active Stall Available',
        message: 'A live approved stall is required before activating a pass.',
      });
      return;
    }
    const newPass = {
      id: generateUuid(),
      ...plan,
      buyerId: user?.mode === 'SUPABASE' ? user.id : null,
      remainingDays: plan.totalDays,
      rolloverDaysAdded: 0,
      status: 'ACTIVE',
      createdAt: new Date().toISOString(),
    };
    setPasses((prev) => [newPass, ...prev]);
    if (user?.mode === 'SUPABASE') {
      insertRoutinePassToSupabase(newPass).catch((err) => {
        setPasses((prev) => prev.filter((p) => p.id !== newPass.id));
        pushToast({
          type: 'error',
          title: 'Could Not Activate Pass',
          message: err?.message || 'Please try again after signing in.',
        });
      });
    }
    pushToast({
      type: 'success',
      title: `${plan.title} Activated!`,
      message: `${plan.totalDays} days linked to ${plan.stallName} (+1 Rain Rollover protected).`,
    });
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

  const handleGuardLogout = useCallback(() => {
    setUser(DEFAULT_GUEST_USER);
  }, []);

  const activeOrdersCount = orders.filter(
    (o) => !['PICKED_UP', 'COMPLETED', 'CANCELLED'].includes(String(o.status).toUpperCase())
  ).length;

  const buyerProps = {
    stalls,
    stallsLoading,
    weather,
    orders,
    passes,
    usual,
    zones,
    zone,
    officePin,
    gymPin,
    userLocation: liveUserLocation,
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
    onRequestLiveLocation: handleRequestLiveLocation,
    onNotify: pushToast,
  };

  return (
    <>
      <Routes>
        <Route
          path="/"
          element={<LandingPage stalls={stalls} stallsLoading={stallsLoading} />}
        />
        <Route path="/login" element={<LoginPage onAuthSuccess={setUser} />} />
        <Route
          path="/reset-password"
          element={<LoginPage onAuthSuccess={setUser} forceRecovery />}
        />
        <Route
          path="/register"
          element={<RegisterPage onAuthSuccess={setUser} onSaveArea={setUserArea} />}
        />

        <Route path="/terms" element={<TermsPage />} />
        <Route path="/privacy" element={<PrivacyPage />} />
        <Route path="/marketplace" element={<BuyerApp {...buyerProps} />} />
        <Route path="/buyer" element={<Navigate to="/marketplace" replace />} />
        <Route path="/stall/:id" element={<StallPage {...buyerProps} />} />

        <Route path="/admin/login" element={<Navigate to="/login" replace />} />
        <Route
          path="/admin"
          element={
            <AdminRouteGuard onUserVerified={setUser}>
              {(verifiedAdmin) => (
                <AdminLayout
                  adminUser={verifiedAdmin}
                  lang={lang}
                  onCycleLang={handleCycleLang}
                  onLogoutComplete={handleGuardLogout}
                />
              )}
            </AdminRouteGuard>
          }
        >
          <Route index element={<AdminOverviewPage />} />
          <Route path="applications" element={<AdminApplicationsPage />} />
          <Route path="requests" element={<AdminChangeRequestsPage />} />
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

        <Route path="/partner/login" element={<Navigate to="/login" replace />} />
        <Route
          path="/partner"
          element={
            <PartnerRouteGuard onUserVerified={setUser}>
              {(verifiedPartner) => (
                <PartnerLayout
                  partnerUser={verifiedPartner}
                  lang={lang}
                  onCycleLang={handleCycleLang}
                  onLogoutComplete={handleGuardLogout}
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
          <Route path="requests" element={<PartnerChangeRequestsPage />} />
          <Route path="analytics" element={<PartnerAnalyticsPage />} />
          <Route path="settings" element={<PartnerSettingsPage />} />
          <Route path="*" element={<Navigate to="/partner" replace />} />
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>

      {isBuyerRoute && (
        <>
          <BottomNav
            hasActiveOrder={activeOrdersCount > 0}
            activeOrdersCount={activeOrdersCount}
            onOpenOrders={() => setOrdersDrawerOpen(true)}
            user={user}
            onOpenProfile={() => setAuthModalOpen(true)}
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
      )}

      {!isAdminRoute && !isPartnerRoute && (
        <ToastCenter toasts={toasts} onDismiss={dismissToast} />
      )}
    </>
  );
}
