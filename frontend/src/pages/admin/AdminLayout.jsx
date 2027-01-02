import React, { useEffect, useState } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  ClipboardCheck,
  FileCheck2,
  Globe,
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
import { LANGUAGES } from '../../i18n/translations';

const ADMIN_I18N = {
  en: {
    portal: 'Admin Panel',
    overview: 'Overview',
    applications: 'Partner Applications',
    requests: 'Change Requests',
    partners: 'Manage Partners',
    stalls: 'Manage Stalls',
    orders: 'Orders',
    hygiene: 'Hygiene & Compliance',
    waste: 'Waste Monitoring',
    zones: 'Zone Management',
    analytics: 'Analytics',
    settings: 'Settings',
  },
  hi: {
    portal: 'एडमिन पैनल',
    overview: 'सारांश',
    applications: 'पार्टनर आवेदन',
    requests: 'बदलाव अनुरोध',
    partners: 'पार्टनर प्रबंधन',
    stalls: 'स्टॉल प्रबंधन',
    orders: 'ऑर्डर',
    hygiene: 'स्वच्छता जांच',
    waste: 'बर्बादी निगरानी',
    zones: 'ज़ोन प्रबंधन',
    analytics: 'विश्लेषण',
    settings: 'सेटिंग्स',
  },
  kn: {
    portal: 'ಅಡ್ಮಿನ್ ಪ್ಯಾನೆಲ್',
    overview: 'ಸಾರಾಂಶ',
    applications: 'ಪಾರ್ಟ್ನರ್ ಅರ್ಜಿಗಳು',
    requests: 'ಬದಲಾವಣೆ ವಿನಂತಿ',
    partners: 'ಪಾರ್ಟ್ನರ್ ನಿರ್ವಹಣೆ',
    stalls: 'ಸ್ಟಾಲ್ ನಿರ್ವಹಣೆ',
    orders: 'ಆರ್ಡರ್‌ಗಳು',
    hygiene: 'ಸ್ವಚ್ಛತಾ ಪರಿಶೀಲನೆ',
    waste: 'ತ್ಯಾಜ್ಯ ಮೇಲ್ವಿಚಾರಣೆ',
    zones: 'ವಲಯ ನಿರ್ವಹಣೆ',
    analytics: 'ವಿಶ್ಲೇಷಣೆ',
    settings: 'ಸೆಟ್ಟಿಂಗ್‌ಗಳು',
  },
};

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

export default function AdminLayout({ adminUser, lang = 'en', onCycleLang, onLogoutComplete }) {
  const location = useLocation();
  const navigate = useNavigate();
  const [pendingAppsCount, setPendingAppsCount] = useState(0);
  const [pendingChangesCount, setPendingChangesCount] = useState(0);
  const [overviewData, setOverviewData] = useState(null);
  const [overviewLoading, setOverviewLoading] = useState(true);
  const [overviewError, setOverviewError] = useState('');
  const [headerActions, setHeaderActions] = useState(null);
  const [realtimeTick, setRealtimeTick] = useState(0);

  useEffect(() => {
    let active = true;
    let timer = null;
    const refreshBadges = (silent = false) => {
      fetchAdminOverviewData()
        .then((res) => {
          if (active) {
            setOverviewData(res);
            setOverviewError('');
            setPendingAppsCount(res.metrics.pendingApplications || 0);
            setPendingChangesCount(res.metrics.pendingChangeRequests || 0);
          }
        })
        .catch((err) => {
          if (active && !silent) {
            setOverviewError(err.message || 'Failed to load overview metrics.');
          }
        })
        .finally(() => {
          if (active) setOverviewLoading(false);
        });
    };
    const scheduleSync = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        if (!active) return;
        refreshBadges(true);
        setRealtimeTick((t) => t + 1);
      }, 250);
    };
    refreshBadges(false);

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
  const at = ADMIN_I18N[lang] || ADMIN_I18N.en;
  const currentLang = LANGUAGES.find((l) => l.id === lang) || LANGUAGES[0];
  const localizedTitle =
    location.pathname === '/admin'
      ? at.overview
      : location.pathname === '/admin/applications'
      ? at.applications
      : location.pathname === '/admin/requests'
      ? at.requests
      : location.pathname === '/admin/partners'
      ? at.partners
      : location.pathname === '/admin/stalls'
      ? at.stalls
      : location.pathname === '/admin/orders'
      ? at.orders
      : location.pathname === '/admin/hygiene'
      ? at.hygiene
      : location.pathname === '/admin/waste'
      ? at.waste
      : location.pathname === '/admin/zones'
      ? at.zones
      : location.pathname === '/admin/analytics'
      ? at.analytics
      : location.pathname === '/admin/settings'
      ? at.settings
      : meta.title;

  const navItems = [
    { to: '/admin', label: at.overview, icon: LayoutDashboard, end: true },
    {
      to: '/admin/applications',
      label: at.applications,
      icon: ClipboardCheck,
      badge: pendingAppsCount,
    },
    {
      to: '/admin/requests',
      label: at.requests,
      icon: FileCheck2,
      badge: pendingChangesCount,
    },
    { to: '/admin/partners', label: at.partners, icon: Users },
    { to: '/admin/stalls', label: at.stalls, icon: Store },
    { to: '/admin/orders', label: at.orders, icon: ReceiptText },
    { to: '/admin/hygiene', label: at.hygiene, icon: ShieldCheck },
    { to: '/admin/waste', label: at.waste, icon: Recycle },
    { to: '/admin/zones', label: at.zones, icon: Map },
    { to: '/admin/analytics', label: at.analytics, icon: BarChart3 },
    { to: '/admin/settings', label: at.settings, icon: Settings },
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
      portalLabel={at.portal}
      portalAccent="primary"
      brandIcon={Leaf}
      brandTo="/admin"
      navItems={navItems}
      pageTitle={localizedTitle}
      pageSubtitle={meta.subtitle}
      headerActions={combinedHeaderActions}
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
          overviewData,
          overviewLoading,
          overviewError,
          lang,
        }}
      />
    </DashboardShell>
  );
}
