import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  Clock,
  Globe,
  IndianRupee,
  LayoutDashboard,
  MapPin,
  Package,
  ReceiptText,
  RefreshCw,
  Settings,
  Store,
  Tag,
  UtensilsCrossed,
  WifiOff,
} from 'lucide-react';
import DashboardShell from '../../components/dashboard/DashboardShell';
import {
  DashboardLoading,
  DataStateNotice,
  EmptyStateCard,
} from '../../components/dashboard/DataStateNotice';
import { signOutAccount } from '../../services/authService';
import {
  adjustPartnerMenuStockAtomic,
  fetchPartnerDashboardBundle,
  fetchPartnerStallForUser,
  updatePartnerMenuItem,
  updatePartnerOrderStatus,
} from '../../services/dashboardService';
import { subscribeToProtiDeskRealtime } from '../../services/realtimeService';
import { playOrderChime } from '../../services/audioService';
import { flushOfflineQueue, getOfflineQueue } from '../../services/offlineSync';
import { LANGUAGES } from '../../i18n/translations';

const ROUTE_META = {
  '/partner': { title: 'Partner Dashboard' },
  '/partner/orders': {
    title: 'Orders & Pickup Queue',
    subtitle: 'Accept incoming orders, batch-prep by slot, and verify pickup codes',
  },
  '/partner/menu': {
    title: 'Menu Management',
    subtitle: 'Add dishes, update prices in ₹, and toggle live availability',
  },
  '/partner/inventory': {
    title: 'Inventory & Daily Stock',
    subtitle: 'Track portions prepared, walk-in buffers, sold today, and low-stock alerts',
  },
  '/partner/earnings': {
    title: 'Sales & Earnings',
    subtitle: 'Revenue breakdown, payouts, and order-level settlements',
  },
  '/partner/location': {
    title: 'Stall Location & Timings',
    subtitle: 'Manage your live pin, pickup landmark, and daily operating hours',
  },
  '/partner/clear-out': {
    title: 'Clear-Out Offers',
    subtitle: 'Instant 15–30% surplus discounts; larger discounts require Admin approval',
  },
  '/partner/requests': {
    title: 'Change Requests',
    subtitle: 'Track Menu, UPI, Location & Clear-Out edits submitted for Admin approval',
  },
  '/partner/analytics': {
    title: 'Stall Performance Analytics',
    subtitle: 'Best-selling dishes, peak demand windows, and sell-through efficiency',
  },
  '/partner/settings': {
    title: 'Partner Settings',
    subtitle: 'Stall profile, rain protocol (+1 pass rollover), QR standee, and alerts',
  },
};

export default function PartnerLayout({
  partnerUser,
  lang = 'en',
  onCycleLang,
  onLogoutComplete,
}) {
  const location = useLocation();
  const navigate = useNavigate();
  const [stall, setStall] = useState(null);
  const [bundle, setBundle] = useState({
    orders: [],
    menuItems: [],
    clearOutOffers: [],
    clearOutMissing: false,
    changeRequests: [],
    changeRequestsMissing: false,
  });
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [headerActions, setHeaderActions] = useState(null);
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [offlineQueueCount, setOfflineQueueCount] = useState(() => getOfflineQueue().length);
  const [flushing, setFlushing] = useState(false);

  const loadPartnerData = useCallback(async () => {
    if (!partnerUser?.id) return;
    setErrorMsg('');
    try {
      const ownStall = await fetchPartnerStallForUser(partnerUser.id);
      setStall(ownStall);
      if (ownStall?.id) {
        const res = await fetchPartnerDashboardBundle(ownStall.id);
        setBundle(res);
      }
    } catch (err) {
      setErrorMsg(err.message || 'Could not load your stall data.');
    } finally {
      setLoading(false);
    }
  }, [partnerUser?.id]);

  const handleFlushQueue = useCallback(async () => {
    if (!navigator.onLine) return;
    setFlushing(true);
    try {
      const { synced, remaining } = await flushOfflineQueue(async (action) => {
        if (action.type === 'STOCK_UPDATE') {
          if (typeof action.delta === 'number') {
            await adjustPartnerMenuStockAtomic(action.itemId, action.delta);
          } else {
            await updatePartnerMenuItem(action.itemId, { daily_stock: Math.max(0, action.nextStock) });
          }
        } else if (action.type === 'ORDER_PICKED_UP') {
          try {
            await updatePartnerOrderStatus(action.orderId, 'PICKED_UP', action.currentStatus || null);
          } catch (err) {
            // Order already finalized/cancelled remotely; drop conflicting replay rather than retrying forever
            if (/INVALID_STATUS_TRANSITION|Cannot change order from/i.test(err?.message || '')) {
              return;
            }
            throw err;
          }
        }
      });
      setOfflineQueueCount(remaining.length);
      if (synced > 0) {
        await loadPartnerData();
      }
    } finally {
      setFlushing(false);
    }
  }, [loadPartnerData]);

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

  const stallIdRef = useRef(null);
  const reloadTimerRef = useRef(null);
  useEffect(() => {
    stallIdRef.current = stall?.id || null;
  }, [stall?.id]);

  useEffect(() => {
    loadPartnerData();
    const reloadIfOwnStall = (payload) => {
      const targetId =
        payload?.new?.stall_id || payload?.old?.stall_id || payload?.new?.id || payload?.old?.id;
      if (!stallIdRef.current || !targetId || targetId === stallIdRef.current) {
        if (reloadTimerRef.current) clearTimeout(reloadTimerRef.current);
        reloadTimerRef.current = setTimeout(() => {
          loadPartnerData();
        }, 250);
      }
    };
    const unsub = subscribeToProtiDeskRealtime({
      channelName: 'partner-hub-sync',
      onClearOutChange: reloadIfOwnStall,
      onChangeRequestChange: reloadIfOwnStall,
      onStallChange: reloadIfOwnStall,
      onMenuItemChange: reloadIfOwnStall,
      onOrderChange: (payload) => {
        const targetStallId = payload?.new?.stall_id || payload?.old?.stall_id;
        if (!stallIdRef.current || targetStallId === stallIdRef.current) {
          if (payload.eventType === 'INSERT') {
            playOrderChime('order');
          } else if (
            payload.eventType === 'UPDATE' &&
            payload.new?.two_mins_away &&
            !payload.old?.two_mins_away
          ) {
            playOrderChime('twoMinsAway');
          }
        }
        reloadIfOwnStall(payload);
      },
    });
    return () => {
      if (reloadTimerRef.current) clearTimeout(reloadTimerRef.current);
      unsub();
    };
  }, [loadPartnerData]);

  useEffect(() => {
    setHeaderActions(null);
  }, [location.pathname]);

  const activeOrderCount = bundle.orders.filter(
    (o) => !['PICKED_UP', 'COMPLETED', 'CANCELLED'].includes(String(o.status).toUpperCase())
  ).length;
  const pendingChangeCount = (bundle.changeRequests || []).filter(
    (r) => r.status === 'PENDING'
  ).length;

  const currentLang = LANGUAGES.find((l) => l.id === lang) || LANGUAGES[0];

  const meta = ROUTE_META[location.pathname] || ROUTE_META['/partner'];
  const subtitle =
    location.pathname === '/partner'
      ? stall
        ? `${stall.name}${stall.landmark ? ` · ${stall.landmark}` : ''}`
        : 'Approved Partner Account'
      : meta.subtitle;

  const navItems = [
    { to: '/partner', label: 'Dashboard', icon: LayoutDashboard, end: true },
    { to: '/partner/orders', label: 'Orders', icon: ReceiptText, badge: activeOrderCount },
    { to: '/partner/menu', label: 'Menu Management', icon: UtensilsCrossed },
    { to: '/partner/inventory', label: 'Inventory / Stock', icon: Package },
    { to: '/partner/earnings', label: 'Sales & Earnings', icon: IndianRupee },
    { to: '/partner/location', label: 'Stall Location', icon: MapPin },
    { to: '/partner/clear-out', label: 'Clear-Out Offers', icon: Tag },
    {
      to: '/partner/requests',
      label: 'Change Requests',
      icon: Clock,
      badge: pendingChangeCount,
    },
    { to: '/partner/analytics', label: 'Analytics', icon: BarChart3 },
    { to: '/partner/settings', label: 'Settings', icon: Settings },
  ];

  const handleLogout = async () => {
    await signOutAccount();
    onLogoutComplete?.();
    navigate('/login', { replace: true });
  };

  const lowStockCount = bundle.menuItems.filter(
    (m) => m.is_active && (m.daily_stock || 0) < 5
  ).length;
  const notifications = [
    ...(activeOrderCount > 0
      ? [
          {
            id: 'active-orders',
            title: `${activeOrderCount} Active Order${activeOrderCount === 1 ? '' : 's'}`,
            desc: 'Awaiting pickup or preparation',
            to: '/partner/orders',
          },
        ]
      : []),
    ...(pendingChangeCount > 0
      ? [
          {
            id: 'pending-reqs',
            title: `${pendingChangeCount} Change Request${pendingChangeCount === 1 ? '' : 's'} Pending`,
            desc: 'Waiting for Admin approval',
            to: '/partner/requests',
          },
        ]
      : []),
    ...(lowStockCount > 0
      ? [
          {
            id: 'low-stock',
            title: `${lowStockCount} Low Stock Item${lowStockCount === 1 ? '' : 's'}`,
            desc: 'Update daily portion counts',
            to: '/partner/inventory',
          },
        ]
      : []),
  ];

  const combinedHeaderActions = (
    <div className="flex items-center gap-2">
      {headerActions}
      {onCycleLang && (
        <button
          type="button"
          onClick={onCycleLang}
          title="Switch language (English / Hindi / Kannada)"
          className="inline-flex h-9 items-center gap-1 rounded-full border border-light-outline-variant bg-light-surface-container-low px-3 font-label text-label-sm text-light-on-surface hover:bg-fresh-tint"
        >
          <Globe className="h-3.5 w-3.5 text-light-primary" />
          <span className="hidden sm:inline">{currentLang.label}</span>
        </button>
      )}
    </div>
  );

  return (
    <DashboardShell
      portalLabel="Partner Hub"
      portalAccent="secondary"
      brandIcon={Store}
      brandTo="/partner"
      navItems={navItems}
      pageTitle={meta.title}
      pageSubtitle={subtitle}
      headerActions={combinedHeaderActions}
      notifications={notifications}
      profileName={partnerUser?.name || 'Partner'}
      profileSubtitle={stall?.verified_clean ? 'Hygiene Verified' : 'Approved Partner'}
      onLogout={handleLogout}
    >
      {(!isOnline || offlineQueueCount > 0) && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-light-secondary/30 bg-warm-tint px-4 py-2.5 text-body-sm text-light-secondary">
          <span className="inline-flex items-center gap-2 font-medium">
            <WifiOff className="h-4 w-4 shrink-0" />
            {!isOnline
              ? `Offline — ${offlineQueueCount} queued change(s) saved safely on phone.`
              : `${offlineQueueCount} offline change(s) ready to sync.`}
          </span>
          {isOnline && offlineQueueCount > 0 && (
            <button
              type="button"
              disabled={flushing}
              onClick={handleFlushQueue}
              className="inline-flex items-center gap-1 rounded-full bg-light-secondary px-3 py-1 font-label text-label-sm text-white hover:opacity-90 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${flushing ? 'animate-spin' : ''}`} />
              {flushing ? 'Syncing...' : 'Sync Now'}
            </button>
          )}
        </div>
      )}

      {loading ? (
        <DashboardLoading label="Loading your stall workspace..." />
      ) : errorMsg ? (
        <DataStateNotice type="error" title="Could not load stall" description={errorMsg} />
      ) : !stall ? (
        <EmptyStateCard
          icon={Store}
          title="No stall linked yet"
          description="Your partner account is approved, but no stall record is linked to your user ID yet. Ask a ProtiDesk Admin to assign your stall."
        />
      ) : (
        <Outlet
          context={{
            partnerUser,
            stall,
            setStall,
            bundle,
            setBundle,
            reload: loadPartnerData,
            setHeaderActions,
            isOnline,
            lang,
            setOfflineQueueCount,
            flushQueue: handleFlushQueue,
          }}
        />
      )}
    </DashboardShell>
  );
}
