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
  generateUuid,
  fetchInitialProtiDeskData,
  mapDbStallToUi,
  mapDbMenuItemToUi,
  mapDbOrderToUi,
  mapDbPassToUi,
  insertOrderToSupabase,
  updateOrderInSupabase,
  insertRoutinePassToSupabase,
  insertStallWithItemsToSupabase,
  insertMenuItemToSupabase,
  upsertZoneToSupabase,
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
import BuyerApp from './pages/BuyerApp';
import LandingPage from './pages/LandingPage';
import StallPage from './pages/StallPage';
import LoginPage from './pages/LoginPage';
import RegisterPage from './pages/RegisterPage';
import PartnerApp from './pages/PartnerApp';
import AdminPanel from './pages/AdminPanel';
import AuthModal from './components/AuthModal';
import RoleGuard from './components/RoleGuard';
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
    loadSafeArray(STORAGE_KEYS.stalls, INITIAL_STALLS)
  );
  const [orders, setOrders] = useState(() =>
    loadSafeArray(STORAGE_KEYS.orders, INITIAL_ORDERS)
  );
  const [passes, setPasses] = useState(() =>
    loadSafeArray(STORAGE_KEYS.passes, INITIAL_PASSES)
  );
  const [zone, setZone] = useState(() =>
    loadSafeObject(STORAGE_KEYS.zone, INITIAL_ZONES[0])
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
    loadSafeObject(STORAGE_KEYS.user, {
      id: 'demo-buyer',
      name: 'Guest',
      role: 'BUYER',
      routineMode: 'OFFICE_5DAY',
      mode: 'LOCAL_DEMO',
    })
  );
  const [officePin, setOfficePin] = useState(() =>
    loadSafeObject(STORAGE_KEYS.officePin, { lat: 12.9356, lng: 77.6248 })
  );
  const [gymPin, setGymPin] = useState(() =>
    loadSafeObject(STORAGE_KEYS.gymPin, { lat: 12.9364, lng: 77.6261 })
  );
  const [lang, setLang] = useState(() =>
    loadLocalState(STORAGE_KEYS.lang, 'en')
  );
  const [activePartnerStallId, setActivePartnerStallId] = useState(
    stalls[0]?.id || 'stall-1'
  );
  const [weather, setWeather] = useState({
    isRaining: false,
    precipitation: 0,
    precipitationProb: 0,
    rainModeRecommended: false,
  });
  const [liveUserLocation, setLiveUserLocation] = useState(null);
  const [toasts, setToasts] = useState([]);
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

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const pushToast = useCallback(
    ({ type = 'info', title, message }) => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [{ id, type, title, message }, ...prev].slice(0, 4));
      setTimeout(() => {
        setToasts((prev) => prev.filter((item) => item.id !== id));
      }, 4800);
    },
    []
  );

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

  // Free Open-Meteo weather check + warning popup if high rain chance
  useEffect(() => {
    checkRainStatus(zone.centerLat, zone.centerLng).then((w) => {
      setWeather(w);
      if (w.rainModeRecommended) {
        pushToast({
          type: 'warning',
          title: 'Rain Warning in Your Zone',
          message: `Rain risk ${w.precipitationProb ?? 0}% — Vendors may switch to Shelter Drop (+1 pass rollover if paused).`,
        });
      }
    });
  }, [zone.centerLat, zone.centerLng, pushToast]);

  // Flush offline queue handler
  const handleFlushQueue = useCallback(async () => {
    if (!navigator.onLine) return;
    const { synced, remaining } = await flushOfflineQueue(async (action) => {
      if (action.type === 'STOCK_UPDATE') {
        await syncStockUpdateToSupabase(action.itemId, action.nextStock);
      } else if (action.type === 'ORDER_PICKED_UP') {
        await syncOrderStatusToSupabase(action.orderId, 'PICKED_UP');
      }
    });
    setOfflineQueueCount(remaining.length);
    if (synced > 0) {
      pushToast({
        type: 'success',
        title: 'Offline Changes Synced',
        message: `${synced} queued action(s) synced cleanly.`,
      });
    }
  }, [pushToast]);

  // Network online/offline listeners
  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
      handleFlushQueue();
    };
    const onOffline = () => {
      setIsOnline(false);
      pushToast({
        type: 'warning',
        title: 'You Are Offline',
        message: 'Changes are safely saved locally and queued for auto-sync.',
      });
    };

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [handleFlushQueue]);

  // Hydrate initial PostgreSQL data when Supabase is configured
  useEffect(() => {
    if (!isSupabaseConfigured) return;
    let cancelled = false;
    fetchInitialProtiDeskData()
      .then((res) => {
        if (cancelled || !res) return;
        if (res.zone) setZone(res.zone);
        if (res.stalls.length > 0) {
          setStalls(res.stalls);
          setActivePartnerStallId((prev) =>
            res.stalls.some((s) => s.id === prev) ? prev : res.stalls[0].id
          );
          setOrders(res.orders);
          setPasses(res.passes);
          pushToast({
            type: 'live',
            title: 'PostgreSQL Connected',
            message: `Synced ${res.stalls.length} stall(s) and ${res.orders.length} order(s) from Supabase.`,
          });
        } else {
          pushToast({
            type: 'warning',
            title: 'Supabase Connected (0 Stalls in DB)',
            message: 'Showing local dummy data. Run supabase/seed.sql in SQL Editor to preload sample stalls.',
          });
        }
      })
      .catch((err) => {
        if (cancelled) return;
        pushToast({
          type: 'warning',
          title: 'Supabase Read Fallback',
          message: `${err?.message || 'Using local cache'}. Check schema.sql & .env.`,
        });
      });
    return () => {
      cancelled = true;
    };
  }, [pushToast]);

  // Supabase Realtime subscriptions (graceful no-op in local mode)
  useEffect(() => {
    const unsubscribe = subscribeToProtiDeskRealtime({
      onStatus: setRealtimeStatus,
      onStallChange: (payload) => {
        const rec = payload.new;
        if (!rec?.id) return;
        setStalls((prev) => {
          const exists = prev.some((s) => s.id === rec.id);
          if (!exists && payload.eventType === 'INSERT') {
            return [...prev, mapDbStallToUi(rec, [])];
          }
          return prev.map((s) =>
            s.id === rec.id
              ? {
                  ...s,
                  name: rec.name ?? s.name,
                  landmark: rec.landmark ?? s.landmark,
                  approvalStatus: rec.approval_status ?? s.approvalStatus,
                  verifiedClean: rec.verified_clean ?? s.verifiedClean,
                  isOpen: rec.is_open ?? s.isOpen,
                  rainMode: rec.rain_mode ?? s.rainMode,
                  clearOutActive: rec.clear_out_active ?? s.clearOutActive,
                  emergencyClosed: rec.emergency_closed ?? s.emergencyClosed,
                  lat: rec.lat ?? s.lat,
                  lng: rec.lng ?? s.lng,
                  lastCheckinAt: rec.last_checkin_at ?? s.lastCheckinAt,
                }
              : s
          );
        });
      },
      onMenuItemChange: (payload) => {
        const rec = payload.new;
        if (!rec?.id) return;
        setStalls((prev) =>
          prev.map((s) => {
            if (s.id !== rec.stall_id) return s;
            const exists = s.items.some((i) => i.id === rec.id);
            if (!exists && payload.eventType === 'INSERT') {
              return { ...s, items: [...s.items, mapDbMenuItemToUi(rec)] };
            }
            return {
              ...s,
              items: s.items.map((i) =>
                i.id === rec.id
                  ? {
                      ...i,
                      stock: rec.daily_stock ?? i.stock,
                      sold: rec.sold_qty ?? i.sold,
                      prepared: rec.prepared_qty ?? i.prepared,
                      walkInBuffer: rec.walk_in_buffer ?? i.walkInBuffer,
                    }
                  : i
              ),
            };
          })
        );
      },
      onOrderChange: (payload) => {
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
        if (payload.eventType === 'INSERT') {
          playOrderChime('order');
          pushToast({
            type: 'live',
            title: `New Live Order #${mapped.code}`,
            message: `${mapped.qty}x ${mapped.itemName} · Slot ${mapped.slot}`,
          });
        } else if (payload.eventType === 'UPDATE' && rec.two_mins_away) {
          playOrderChime('twoMinsAway');
          pushToast({
            type: 'live',
            title: `2 Mins Away · #${mapped.code}`,
            message: `Commuter approaching for ${mapped.itemName}!`,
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
          return [mapDbPassToUi(rec, stalls), ...prev];
        });
      },
    });
    return unsubscribe;
  }, [pushToast]);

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

    const nextStock = Math.max(0, item.stock - 1);
    const nextSold = (item.sold || 0) + 1;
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
                  ? { ...i, stock: nextStock, sold: nextSold }
                  : i
              ),
            }
          : s
      )
    );

    const code = String(Math.floor(1000 + Math.random() * 9000));
    const newOrder = {
      id: generateUuid(),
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
      createdAt: new Date().toISOString(),
    };

    setOrders((prev) => [newOrder, ...prev]);
    insertOrderToSupabase(newOrder).catch(() => {});
    syncStockUpdateToSupabase(item.id, nextStock, nextSold).catch(() => {});
    playOrderChime('order');
    pushToast({
      type: 'success',
      title: `Pickup Code #${code} Confirmed`,
      message: `${item.name} · ${slot} at ${targetStall.name}`,
    });
    if (nextStock > 0 && nextStock <= 3) {
      pushToast({
        type: 'warning',
        title: `Low Stock Warning`,
        message: `Only ${nextStock} ${item.name} left at ${targetStall.name}!`,
      });
    }
    return newOrder;
  };

  const handleTwoMinsAway = (orderId) => {
    const ord = orders.find((o) => o.id === orderId);
    setOrders((prev) =>
      prev.map((o) => (o.id === orderId ? { ...o, twoMinsAway: true } : o))
    );
    updateOrderInSupabase(orderId, { two_mins_away: true }).catch(() => {});
    playOrderChime('twoMinsAway');
    pushToast({
      type: 'live',
      title: '2-Min Drive-By Ping Sent!',
      message: ord
        ? `Stall alerted for Code #${ord.code} — tray ready at curb.`
        : 'Vendor alerted with audio chime!',
    });
  };

  const handleMarkOrderReady = (orderId) => {
    const ord = orders.find((o) => o.id === orderId);
    setOrders((prev) =>
      prev.map((o) => (o.id === orderId ? { ...o, status: 'READY' } : o))
    );
    syncOrderStatusToSupabase(orderId, 'READY').catch(() => {});
    pushToast({
      type: 'success',
      title: ord ? `Order #${ord.code} Ready!` : 'Order Marked Ready',
      message: 'Buyer stepper updated to Ready at Stall.',
    });
  };

  const handleMarkOrderPickedUp = (orderId) => {
    const ord = orders.find((o) => o.id === orderId);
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
    pushToast({
      type: 'success',
      title: ord ? `Order #${ord.code} Handed Off` : 'Order Handed Off',
      message: 'Completed pickup logged cleanly.',
    });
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
              items: s.items.map((i) => {
                if (i.id !== target.itemId && i.name !== target.itemName) return i;
                const nextStock = i.stock + qtyBack;
                const nextSold = Math.max(0, (i.sold || 0) - qtyBack);
                syncStockUpdateToSupabase(i.id, nextStock, nextSold).catch(() => {});
                return { ...i, stock: nextStock, sold: nextSold };
              }),
            }
          : s
      )
    );

    syncOrderStatusToSupabase(orderId, 'CANCELLED').catch(() => {});
    pushToast({
      type: 'warning',
      title: `No-Show Reclaimed (+${qtyBack} Stock)`,
      message: `Order #${target.code} cancelled — tray returned to live inventory.`,
    });
  };

  const handleMarkOrderPaidClaim = (orderId) => {
    setOrders((prev) =>
      prev.map((o) =>
        o.id === orderId ? { ...o, paymentStatus: 'CLAIMED_PAID' } : o
      )
    );
    updateOrderInSupabase(orderId, { payment_status: 'CLAIMED_PAID' }).catch(() => {});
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
                const nextStock = Math.max(0, safePrepared - safeBuffer);
                syncStockUpdateToSupabase(item.id, nextStock, 0, safePrepared, safeBuffer).catch(
                  () => {}
                );
                return {
                  ...item,
                  prepared: safePrepared,
                  walkInBuffer: safeBuffer,
                  stock: nextStock,
                  sold: 0,
                };
              }),
            }
          : s
      )
    );
    syncStallPatchToSupabase(stallId, {
      is_open: true,
      emergency_closed: false,
      last_checkin_at: now,
    }).catch(() => {});
    handlePinLocation(stallId);
  };

  const handleAddStall = (newStall) => {
    const normalized = {
      ...newStall,
      id: generateUuid(),
      items: (newStall.items || []).map((item) => ({ ...item, id: generateUuid() })),
    };
    setStalls((prev) => [...prev, normalized]);
    insertStallWithItemsToSupabase(normalized).catch(() => {});
    pushToast({
      type: 'success',
      title: 'Stall Added (Pending Review)',
      message: `${normalized.name} added to stall directory.`,
    });
  };

  const handleResetDemoData = () => {
    setStalls(INITIAL_STALLS);
    setOrders(INITIAL_ORDERS);
    setPasses(INITIAL_PASSES);
    setZone(INITIAL_ZONES[0]);
    setUserArea(INITIAL_ZONES[0].name);
    setUsual(null);
    setLiveUserLocation(null);
    pushToast({
      type: 'info',
      title: 'Demo Data Reset',
      message: 'All stalls, orders, and passes restored to clean dummy state.',
    });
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
    const currentItem = stalls
      .find((s) => s.id === stallId)
      ?.items.find((i) => i.id === itemId);
    const nextStock = Math.min(currentItem?.stock ?? listedCap, listedCap);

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
                      stock: nextStock,
                    }
                  : i
              ),
            }
          : s
      )
    );
    syncStockUpdateToSupabase(
      itemId,
      nextStock,
      currentItem?.sold,
      safePrepared,
      safeBuffer
    ).catch(() => {});
  };

  const handleUpdateSlotCapacity = (stallId, slotCapacity) => {
    const safe = Math.max(1, Math.min(100, slotCapacity));
    setStalls((prev) =>
      prev.map((s) => (s.id === stallId ? { ...s, slotCapacity: safe } : s))
    );
    syncStallPatchToSupabase(stallId, { slot_capacity: safe }).catch(() => {});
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
      pushToast({
        type: 'warning',
        title: 'Rain Pause Enabled (+1 Day Rollover)',
        message: 'Active Routine Passes extended +1 day & Smart Swap shown to buyers.',
      });
    } else {
      syncStallPatchToSupabase(stallId, {
        rain_mode: mode,
        is_open: true,
      }).catch(() => {});
      pushToast({
        type: 'info',
        title: mode === 'SHELTER_DROP' ? 'Shelter Drop Mode On' : 'Normal Stall Mode On',
        message:
          mode === 'SHELTER_DROP'
            ? 'Orders routed to covered Gym/Office reception handoff.'
            : 'Regular stall pickup resumed.',
      });
    }
  };

  const handleToggleClearOut = (stallId) => {
    const target = stalls.find((s) => s.id === stallId);
    const nextClearOut = !target?.clearOutActive;
    setStalls((prev) =>
      prev.map((s) =>
        s.id === stallId ? { ...s, clearOutActive: nextClearOut } : s
      )
    );
    syncStallPatchToSupabase(stallId, { clear_out_active: nextClearOut }).catch(() => {});
    pushToast({
      type: nextClearOut ? 'live' : 'info',
      title: nextClearOut ? '25% Morning Clear-Out Active!' : 'Clear-Out Ended',
      message: nextClearOut
        ? 'Nearby office & gym commuters now see 25% OFF on remaining bowls.'
        : 'Prices restored to regular rates.',
    });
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
    pushToast({
      type: nextEmergency ? 'error' : 'success',
      title: nextEmergency ? 'Emergency Close Triggered' : 'Stall Resumed',
      message: nextEmergency
        ? 'New orders frozen immediately and active buyers alerted.'
        : 'Stall is open for Express Pickup again.',
    });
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
      pushToast({
        type: 'success',
        title: 'Live Stall Location Pinned',
        message: `Updated to ${cleanLat}, ${cleanLng} on the OpenStreetMap discovery map.`,
      });
    };

    if (!navigator.geolocation) {
      const target = stalls.find((s) => s.id === stallId);
      if (target) {
        updateCoords(
          target.lat + 0.0005,
          target.lng + 0.0004,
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
      },
      () => {
        const target = stalls.find((s) => s.id === stallId);
        if (target) {
          updateCoords(
            target.lat + 0.0004,
            target.lng + 0.0003,
            'Relocated Spot (Fallback Pin)'
          );
        }
        pushToast({
          type: 'warning',
          title: 'Browser GPS Blocked — Used Zone Fallback Pin',
          message: 'Allow location access in browser settings for real street GPS.',
        });
      }
    );
  };

  const handleRequestLiveLocation = () => {
    if (!navigator.geolocation) {
      setLiveUserLocation({ lat: officePin.lat, lng: officePin.lng });
      pushToast({
        type: 'info',
        title: 'Demo Live GPS Enabled',
        message: 'Centered on Tech Park Gate 2 zone (browser GPS unavailable).',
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

  const handleAddMenuItem = (stallId, newItem) => {
    const normalizedItem = { ...newItem, id: generateUuid() };
    setStalls((prev) =>
      prev.map((s) =>
        s.id === stallId ? { ...s, items: [...s.items, normalizedItem] } : s
      )
    );
    insertMenuItemToSupabase(stallId, normalizedItem).catch(() => {});
  };

  const handleActivatePass = (plan) => {
    const newPass = {
      id: generateUuid(),
      ...plan,
      remainingDays: plan.totalDays,
      rolloverDaysAdded: 0,
      status: 'ACTIVE',
      createdAt: new Date().toISOString(),
    };
    setPasses((prev) => [newPass, ...prev]);
    insertRoutinePassToSupabase(newPass).catch(() => {});
    pushToast({
      type: 'success',
      title: `${plan.title} Activated!`,
      message: `${plan.totalDays} days linked to ${plan.stallName} (+1 Rain Rollover protected).`,
    });
  };

  const handleUpdateStallAdmin = (stallId, patch) => {
    setStalls((prev) =>
      prev.map((s) => (s.id === stallId ? { ...s, ...patch } : s))
    );
    const dbPatch = {};
    if (patch.approvalStatus !== undefined) dbPatch.approval_status = patch.approvalStatus;
    if (patch.verifiedClean !== undefined) dbPatch.verified_clean = patch.verifiedClean;
    if (patch.fssaiNumber !== undefined) dbPatch.fssai_number = patch.fssaiNumber;
    if (patch.hygieneLastCheckedAt !== undefined) {
      dbPatch.hygiene_last_checked_at = patch.hygieneLastCheckedAt;
    }
    if (patch.hygieneChecks) {
      dbPatch.hygiene_gloves = Boolean(patch.hygieneChecks.gloves);
      dbPatch.hygiene_covered_prep = Boolean(patch.hygieneChecks.coveredPrep);
      dbPatch.hygiene_clean_packaging = Boolean(patch.hygieneChecks.cleanPackaging);
      dbPatch.hygiene_fssai_verified = Boolean(patch.hygieneChecks.fssaiVerified);
    }
    if (Object.keys(dbPatch).length > 0) {
      syncStallPatchToSupabase(stallId, dbPatch).catch(() => {});
    }
  };

  const handleForceCloseStall = (stallId) => {
    const now = new Date().toISOString();
    setStalls((prev) =>
      prev.map((s) =>
        s.id === stallId
          ? { ...s, isOpen: false, lastCheckinAt: now }
          : s
      )
    );
    syncStallPatchToSupabase(stallId, { is_open: false, last_checkin_at: now }).catch(
      () => {}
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
      <ToastCenter toasts={toasts} onDismiss={dismissToast} />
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
                  onMarkOrderReady={handleMarkOrderReady}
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
                  onUpdateZone={(nextZone) => {
                    setZone(nextZone);
                    upsertZoneToSupabase(nextZone).catch(() => {});
                  }}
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
