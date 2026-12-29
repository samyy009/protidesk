import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  Clock,
  IndianRupee,
  LayoutDashboard,
  MapPin,
  Package,
  ReceiptText,
  Settings,
  Store,
  Tag,
  UtensilsCrossed,
} from 'lucide-react';
import DashboardShell from '../../components/dashboard/DashboardShell';
import {
  DashboardLoading,
  DataStateNotice,
  EmptyStateCard,
} from '../../components/dashboard/DataStateNotice';
import { signOutAccount } from '../../services/authService';
import {
  fetchPartnerDashboardBundle,
  fetchPartnerStallForUser,
} from '../../services/dashboardService';
import { subscribeToProtiDeskRealtime } from '../../services/realtimeService';

const ROUTE_META = {
  '/partner': {
    title: 'Partner Dashboard',
  },
  '/partner/orders': {
    title: 'Orders & Pickup Queue',
    subtitle: 'Accept incoming orders, track preparation, and verify pickup codes',
  },
  '/partner/menu': {
    title: 'Menu Management',
    subtitle: 'Add dishes, update prices in ₹, and toggle live availability',
  },
  '/partner/inventory': {
    title: 'Inventory & Daily Stock',
    subtitle: 'Track portions prepared, sold today, and low-stock alerts',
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
    subtitle: 'Propose surplus discounts before closing (Admin approves before going live)',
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
    subtitle: 'Stall profile, rain protocol, QR standee, and alert preferences',
  },
};

export default function PartnerLayout({ partnerUser, onLogoutComplete }) {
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

  const stallIdRef = useRef(null);
  const reloadTimerRef = useRef(null);
  useEffect(() => {
    stallIdRef.current = stall?.id || null;
  }, [stall?.id]);

  useEffect(() => {
    loadPartnerData();
    const reloadIfOwnStall = (payload) => {
      const targetId = payload?.new?.stall_id || payload?.old?.stall_id || payload?.new?.id || payload?.old?.id;
      if (!stallIdRef.current || !targetId || targetId === stallIdRef.current) {
        if (reloadTimerRef.current) clearTimeout(reloadTimerRef.current);
        reloadTimerRef.current = setTimeout(() => {
          loadPartnerData();
        }, 250);
      }
    };
    const unsub = subscribeToProtiDeskRealtime({
      channelName: 'partner-hub-sync',
      onChangeRequestChange: reloadIfOwnStall,
      onStallChange: reloadIfOwnStall,
      onMenuItemChange: reloadIfOwnStall,
      onOrderChange: reloadIfOwnStall,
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

  return (
    <DashboardShell
      portalLabel="Partner Hub"
      portalAccent="secondary"
      brandIcon={Store}
      brandTo="/partner"
      navItems={navItems}
      pageTitle={meta.title}
      pageSubtitle={subtitle}
      headerActions={headerActions}
      notifications={notifications}
      profileName={partnerUser?.name || 'Partner'}
      profileSubtitle={stall?.verified_clean ? 'Hygiene Verified' : 'Approved Partner'}
      onLogout={handleLogout}
    >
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
          }}
        />
      )}
    </DashboardShell>
  );
}
