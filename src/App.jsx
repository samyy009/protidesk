import React, { useEffect, useState, useCallback } from 'react';
import { Routes, Route, NavLink, Navigate } from 'react-router-dom';
import { User, Globe, Database } from 'lucide-react';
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
import StallPage from './pages/StallPage';
import PartnerApp from './pages/PartnerApp';
import AdminPanel from './pages/AdminPanel';
import AuthModal from './components/AuthModal';
import RoleGuard from './components/RoleGuard';

const STORAGE_KEYS = {
  stalls: 'protidesk_stalls_v2',
  orders: 'protidesk_orders_v2',
  passes: 'protidesk_passes_v2',
  zone: 'protidesk_zone_v2',
  usual: 'protidesk_usual_v2',
  user: 'protidesk_user_v2',
  officePin: 'protidesk_office_pin_v2',
  gymPin: 'protidesk_gym_pin_v2',
  lang: 'protidesk_lang_v2',
};

export default function App() {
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
  const [usual, setUsual] = useState(() =>
    loadLocalState(STORAGE_KEYS.usual, null)
  );
  const [user, setUser] = useState(() =>
    loadLocalState(STORAGE_KEYS.user, {
      id: 'demo-buyer',
      name: 'Guest',
      role: 'BUYER',
      routineMode: 'OFFICE_5DAY',
      mode: 'LOCAL_DEMO',
    })
  );
  const [officePin, setOfficePin] = useState(() =>
    loadLocalState(STORAGE_KEYS.officePin, { lat: 12.9356, lng: 77.6248 })
  );
  const [gymPin, setGymPin] = useState(() =>
    loadLocalState(STORAGE_KEYS.gymPin, { lat: 12.9364, lng: 77.6261 })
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

  const t = useT(lang);

  // Persist to localStorage for offline/demo resilience
  useEffect(() => saveLocalState(STORAGE_KEYS.stalls, stalls), [stalls]);
  useEffect(() => saveLocalState(STORAGE_KEYS.orders, orders), [orders]);
  useEffect(() => saveLocalState(STORAGE_KEYS.passes, passes), [passes]);
  useEffect(() => saveLocalState(STORAGE_KEYS.zone, zone), [zone]);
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
    if (
      !targetStall ||
      !targetStall.isOpen ||
      targetStall.rainMode === 'PAUSED_RAIN' ||
      targetStall.emergencyClosed ||
      item.stock <= 0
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

  const handleUpdateStock = (stallId, itemId, delta) => {
    let computedStock = 0;
    setStalls((prev) =>
      prev.map((s) =>
        s.id === stallId
          ? {
              ...s,
              items: s.items.map((i) => {
                if (i.id !== itemId) return i;
                computedStock = Math.max(0, i.stock + delta);
                return { ...i, stock: computedStock };
              }),
            }
          : s
      )
    );

    if (!navigator.onLine) {
      const q = enqueueOfflineAction({
        type: 'STOCK_UPDATE',
        stallId,
        itemId,
        nextStock: computedStock,
      });
      setOfflineQueueCount(q.length);
    } else {
      syncStockUpdateToSupabase(itemId, computedStock).catch(() => {
        const q = enqueueOfflineAction({
          type: 'STOCK_UPDATE',
          stallId,
          itemId,
          nextStock: computedStock,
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
    setStalls((prev) =>
      prev.map((s) => {
        if (s.id !== stallId) return s;
        const nextOpen = s.emergencyClosed ? true : !s.isOpen;
        syncStallPatchToSupabase(stallId, {
          is_open: nextOpen,
          emergency_closed: false,
          last_checkin_at: new Date().toISOString(),
        }).catch(() => {});
        return {
          ...s,
          isOpen: nextOpen,
          emergencyClosed: false,
          rainMode: nextOpen && s.rainMode === 'PAUSED_RAIN' ? 'NORMAL' : s.rainMode,
          lastCheckinAt: nextOpen ? new Date().toISOString() : s.lastCheckinAt,
        };
      })
    );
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
      // Automatic +1 day rollover for all active Routine Passes linked to this stall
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
    setStalls((prev) =>
      prev.map((s) => {
        if (s.id !== stallId) return s;
        const nextEmergency = !s.emergencyClosed;
        if (nextEmergency) playOrderChime('emergency');
        syncStallPatchToSupabase(stallId, {
          emergency_closed: nextEmergency,
          is_open: !nextEmergency,
        }).catch(() => {});
        return {
          ...s,
          emergencyClosed: nextEmergency,
          isOpen: !nextEmergency,
        };
      })
    );
  };

  const handlePinLocation = (stallId) => {
    const updateCoords = (lat, lng, label) => {
      setStalls((prev) =>
        prev.map((s) =>
          s.id === stallId
            ? {
                ...s,
                lat: Number(lat.toFixed(5)),
                lng: Number(lng.toFixed(5)),
                landmark: label,
                lastCheckinAt: new Date().toISOString(),
              }
            : s
        )
      );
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

  const handleCycleLang = () => {
    const idx = LANGUAGES.findIndex((l) => l.id === lang);
    const next = LANGUAGES[(idx + 1) % LANGUAGES.length];
    setLang(next.id);
  };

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
    onPlaceOrder: handlePlaceOrder,
    onTwoMinsAway: handleTwoMinsAway,
    onActivatePass: handleActivatePass,
    onSaveUsual: setUsual,
  };

  const navClass = ({ isActive }) =>
    `rounded-md px-2.5 py-1.5 text-[11px] font-bold transition sm:px-3 sm:text-xs ${
      isActive ? 'bg-white text-emerald-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'
    }`;

  return (
    <div className="min-h-screen overflow-x-hidden bg-slate-50 pb-14">
      <header className="no-print sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-2xl flex-wrap items-center justify-between gap-2 px-3 py-2.5 sm:px-4">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h1 className="text-base font-black tracking-tight text-emerald-700 sm:text-lg">
                ProtiDesk
              </h1>
              <span
                className={`inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[9px] font-bold ${
                  realtimeStatus === 'LIVE'
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-slate-100 text-slate-600'
                }`}
                title="Data sync mode"
              >
                <Database className="h-2.5 w-2.5" />
                {realtimeStatus === 'LIVE' ? 'LIVE' : 'LOCAL'}
              </span>
            </div>
            <p className="truncate text-[10px] font-semibold text-slate-500">
              {t('tagline')}
            </p>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              onClick={handleCycleLang}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-slate-100"
              title="Switch language (EN / HI / KN)"
            >
              <Globe className="h-3.5 w-3.5 text-emerald-600" />
              {LANGUAGES.find((l) => l.id === lang)?.label}
            </button>

            <button
              onClick={() => setAuthModalOpen(true)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-slate-100"
              title="Sign in & onboarding"
            >
              <User className="h-3.5 w-3.5 text-emerald-600" />
              <span className="hidden sm:inline">{user?.role || 'Guest'}</span>
            </button>
          </div>

          <nav className="flex w-full rounded-lg bg-slate-100 p-0.5 sm:w-auto">
            <NavLink to="/" end className={navClass}>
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

      <main className="mx-auto max-w-2xl px-3 pt-4 sm:px-4">
        <Routes>
          <Route path="/" element={<BuyerApp {...buyerProps} />} />
          <Route path="/stall/:id" element={<StallPage {...buyerProps} />} />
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
                />
              </RoleGuard>
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>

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
