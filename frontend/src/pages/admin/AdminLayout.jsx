import React, { useEffect, useState } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  ClipboardCheck,
  FileCheck2,
  LayoutDashboard,
  Leaf,
  Map,
  ReceiptText,
  Recycle,
  Settings,
  ShieldCheck,
  Store,
  Users,
} from 'lucide-react';
import DashboardShell from '../../components/dashboard/DashboardShell';
import { signOutAccount } from '../../services/authService';
import { fetchAdminOverviewData } from '../../services/dashboardService';
import { subscribeToProtiDeskRealtime } from '../../services/realtimeService';

const ROUTE_META = {
  '/admin': {
    title: 'Marketplace Overview',
    subtitle: 'Operations · Live Supabase snapshot',
  },
  '/admin/applications': {
    title: 'Partner Applications',
    subtitle: 'Verify FSSAI details and onboard new local food vendors',
  },
  '/admin/requests': {
    title: 'Partner Change Requests',
    subtitle: 'Review and approve Menu, Pricing, UPI, Location & Clear-Out edits before they go live',
  },
  '/admin/partners': {
    title: 'Manage Partners & Stalls',
    subtitle: 'Monitor registered food partners, stall status, hygiene, and availability',
  },
  '/admin/stalls': {
    title: 'Manage Stalls',
    subtitle: 'Monitor stall availability, QR standees, and operational check-ins',
  },
  '/admin/orders': {
    title: 'Orders Management',
    subtitle: 'Track live marketplace orders across all vendors and zones',
  },
  '/admin/hygiene': {
    title: 'Hygiene & Compliance',
    subtitle: 'Daily stall checklists, uploaded hygiene photos, and inspection records',
  },
  '/admin/waste': {
    title: 'Waste Monitoring',
    subtitle: 'Track perishable surplus, clear-out discounts, and daily waste reduction',
  },
  '/admin/zones': {
    title: 'Zone Management',
    subtitle: 'Coverage areas, active stalls, and hyperlocal stall density',
  },
  '/admin/analytics': {
    title: 'Platform Analytics',
    subtitle: 'Revenue trends, buyer growth, partner performance, and category demand',
  },
  '/admin/settings': {
    title: 'Admin Settings',
    subtitle: 'Administrator profile, platform controls, and database readiness',
  },
};

export default function AdminLayout({ adminUser, onLogoutComplete }) {
  const location = useLocation();
  const navigate = useNavigate();
  const [pendingAppsCount, setPendingAppsCount] = useState(0);
  const [pendingChangesCount, setPendingChangesCount] = useState(0);
  const [headerActions, setHeaderActions] = useState(null);
  const [realtimeTick, setRealtimeTick] = useState(0);

  useEffect(() => {
    let active = true;
    let timer = null;
    const refreshBadges = () => {
      fetchAdminOverviewData()
        .then((res) => {
          if (active) {
            setPendingAppsCount(res.metrics.pendingApplications || 0);
            setPendingChangesCount(res.metrics.pendingChangeRequests || 0);
          }
        })
        .catch(() => {});
    };
    const scheduleSync = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        if (!active) return;
        refreshBadges();
        setRealtimeTick((t) => t + 1);
      }, 250);
    };
    refreshBadges();

    const unsub = subscribeToProtiDeskRealtime({
      channelName: 'admin-layout-badges',
      onStallChange: scheduleSync,
      onMenuItemChange: scheduleSync,
      onOrderChange: scheduleSync,
      onZoneChange: scheduleSync,
      onClearOutChange: scheduleSync,
      onChangeRequestChange: scheduleSync,
      onPartnerAppChange: scheduleSync,
      onHygieneChange: scheduleSync,
    });
    return () => {
      active = false;
      if (timer) clearTimeout(timer);
      unsub();
    };
  }, []);

  useEffect(() => {
    setHeaderActions(null);
  }, [location.pathname]);

  const meta = ROUTE_META[location.pathname] || ROUTE_META['/admin'];

  const navItems = [
    { to: '/admin', label: 'Overview', icon: LayoutDashboard, end: true },
    {
      to: '/admin/applications',
      label: 'Partner Applications',
      icon: ClipboardCheck,
      badge: pendingAppsCount,
    },
    {
      to: '/admin/requests',
      label: 'Change Requests',
      icon: FileCheck2,
      badge: pendingChangesCount,
    },
    { to: '/admin/partners', label: 'Manage Partners', icon: Users },
    { to: '/admin/stalls', label: 'Manage Stalls', icon: Store },
    { to: '/admin/orders', label: 'Orders', icon: ReceiptText },
    { to: '/admin/hygiene', label: 'Hygiene & Compliance', icon: ShieldCheck },
    { to: '/admin/waste', label: 'Waste Monitoring', icon: Recycle },
    { to: '/admin/zones', label: 'Zone Management', icon: Map },
    { to: '/admin/analytics', label: 'Analytics', icon: BarChart3 },
    { to: '/admin/settings', label: 'Settings', icon: Settings },
  ];

  const handleLogout = async () => {
    await signOutAccount();
    onLogoutComplete?.();
    navigate('/login', { replace: true });
  };

  const notifications = [
    ...(pendingChangesCount > 0
      ? [
          {
            id: 'pending-changes',
            title: `${pendingChangesCount} Partner Change Request${pendingChangesCount === 1 ? '' : 's'}`,
            desc: 'Menu, pricing, UPI & location edits awaiting approval',
            to: '/admin/requests',
          },
        ]
      : []),
    ...(pendingAppsCount > 0
      ? [
          {
            id: 'pending-apps',
            title: `${pendingAppsCount} Partner Application${pendingAppsCount === 1 ? '' : 's'}`,
            desc: 'New vendors awaiting verification',
            to: '/admin/applications',
          },
        ]
      : []),
  ];

  return (
    <DashboardShell
      portalLabel="Admin Panel"
      portalAccent="primary"
      brandIcon={Leaf}
      brandTo="/admin"
      navItems={navItems}
      pageTitle={meta.title}
      pageSubtitle={meta.subtitle}
      headerActions={headerActions}
      notifications={notifications}
      profileName={adminUser?.name || 'Platform Admin'}
      profileSubtitle="Platform Admin"
      onLogout={handleLogout}
    >
      <Outlet
        context={{
          adminUser,
          setHeaderActions,
          setPendingAppsCount,
          setPendingChangesCount,
          realtimeTick,
        }}
      />
    </DashboardShell>
  );
}
