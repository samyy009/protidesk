import React, { useState } from 'react';
import { NavLink, Link, useNavigate } from 'react-router-dom';
import {
  Bell,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  X,
} from 'lucide-react';
import { getInitials } from '../../services/dashboardService';

/**
 * Shared ProtiDesk Stitch Dashboard Shell for both Admin Panel and Partner Hub.
 * Reproduces the exact collapsible desktop sidebar, mobile slide-over drawer,
 * sticky header, notification indicator, and profile badge.
 */
export default function DashboardShell({
  portalLabel = 'Admin Panel',
  portalAccent = 'primary', // 'primary' (Admin green) | 'secondary' (Partner orange)
  brandIcon: BrandIcon,
  brandTo = '/',
  navItems = [],
  pageTitle,
  pageSubtitle,
  headerActions = null,
  notifications = [],
  profileName = 'Account',
  profileSubtitle = '',
  onLogout,
  children,
}) {
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [navSearch, setNavSearch] = useState('');

  const trimmedSearch = navSearch.trim().toLowerCase();
  const searchMatches = trimmedSearch
    ? navItems.filter((item) =>
        String(item.label || '').toLowerCase().includes(trimmedSearch)
      )
    : [];

  const initials = getInitials(profileName);

  const handleCloseMobile = () => setMobileOpen(false);

  return (
    <div className="flex min-h-screen w-full overflow-x-hidden bg-light-surface font-body text-light-on-surface antialiased">
      {/* Mobile Sidebar Backdrop */}
      {mobileOpen && (
        <div
          onClick={handleCloseMobile}
          aria-hidden="true"
          className="fixed inset-0 z-40 bg-light-inverse-surface/50 lg:hidden"
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex shrink-0 flex-col justify-between border-r border-light-outline-variant/60 bg-light-surface-container-lowest transition-all duration-200 lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        } ${collapsed ? 'w-64 lg:w-20' : 'w-64'}`}
      >
        <div className="flex min-h-0 flex-1 flex-col gap-gutter-md overflow-y-auto p-gutter-md">
          {/* Brand + Collapse Toggle */}
          <div className="flex items-center justify-between gap-gutter-sm px-1 py-1">
            <Link
              to={brandTo}
              onClick={handleCloseMobile}
              className="flex min-w-0 items-center gap-gutter-sm focus:outline-none"
            >
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-light-primary text-light-on-primary shadow-sm">
                {BrandIcon && <BrandIcon className="h-5 w-5" strokeWidth={2.2} />}
              </div>
              <div className={`flex min-w-0 flex-col ${collapsed ? 'lg:hidden' : ''}`}>
                <span className="truncate font-headline text-title-lg leading-none text-light-on-surface">
                  ProtiDesk
                </span>
                <span
                  className={`font-label text-label-sm ${
                    portalAccent === 'secondary'
                      ? 'text-light-secondary'
                      : 'text-light-primary'
                  }`}
                >
                  {portalLabel}
                </span>
              </div>
            </Link>

            <button
              type="button"
              onClick={() => setCollapsed((prev) => !prev)}
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              className="hidden h-8 w-8 shrink-0 items-center justify-center rounded-md text-light-on-surface-variant hover:bg-light-surface-container-low lg:inline-flex"
            >
              {collapsed ? (
                <PanelLeftOpen className="h-[18px] w-[18px]" />
              ) : (
                <PanelLeftClose className="h-[18px] w-[18px]" />
              )}
            </button>

            <button
              type="button"
              onClick={handleCloseMobile}
              aria-label="Close navigation menu"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-light-on-surface-variant hover:bg-light-surface-container-low lg:hidden"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* Quick Search inside sidebar on mobile/tablet/small-laptop (<xl) */}
          <div className="relative xl:hidden">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-light-outline" />
            <input
              id="dashboard-sidebar-search"
              name="dashboardSidebarSearch"
              type="search"
              value={navSearch}
              onChange={(e) => setNavSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && searchMatches[0]) {
                  navigate(searchMatches[0].to);
                  setNavSearch('');
                  handleCloseMobile();
                } else if (e.key === 'Escape') {
                  setNavSearch('');
                }
              }}
              placeholder="Search pages..."
              aria-label="Search dashboard pages"
              className="w-full rounded-full border border-light-outline-variant/70 bg-light-surface-container-low py-1.5 pl-9 pr-3 font-body text-body-sm text-light-on-surface placeholder:text-light-outline focus:border-light-primary focus:bg-light-surface-container-lowest focus:outline-none focus:ring-2 focus:ring-light-primary/20"
            />
            {trimmedSearch && (
              <div className="mt-1.5 space-y-1 rounded-lg border border-light-outline-variant/60 bg-light-surface-container-lowest p-1.5">
                {searchMatches.length === 0 ? (
                  <p className="px-2.5 py-1.5 font-body text-body-sm text-light-on-surface-variant">
                    No matching page
                  </p>
                ) : (
                  searchMatches.map((m) => (
                    <button
                      key={m.to}
                      type="button"
                      onClick={() => {
                        navigate(m.to);
                        setNavSearch('');
                        handleCloseMobile();
                      }}
                      className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left font-label text-label-md text-light-on-surface hover:bg-fresh-tint/60 hover:text-light-primary"
                    >
                      {m.icon && <m.icon className="h-4 w-4 shrink-0" />}
                      <span className="truncate">{m.label}</span>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>

          {/* Navigation Links */}
          <nav aria-label={`${portalLabel} navigation`} className="flex flex-col gap-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  onClick={handleCloseMobile}
                  title={collapsed ? item.label : undefined}
                  className={({ isActive }) =>
                    `flex items-center justify-between gap-gutter-sm rounded-md px-3 py-2.5 font-label text-label-lg transition-colors duration-state-change ${
                      isActive
                        ? 'bg-fresh-tint text-light-primary'
                        : 'text-light-on-surface-variant hover:bg-light-surface-container-low hover:text-light-on-surface'
                    }`
                  }
                >
                  {({ isActive }) => (
                    <>
                      <span className="flex min-w-0 items-center gap-gutter-sm">
                        {Icon && (
                          <Icon
                            className="h-5 w-5 shrink-0"
                            strokeWidth={isActive ? 2.2 : 1.9}
                          />
                        )}
                        <span
                          className={`truncate ${collapsed ? 'lg:hidden' : ''}`}
                        >
                          {item.label}
                        </span>
                      </span>
                      {typeof item.badge === 'number' && item.badge > 0 && (
                        <span
                          className={`rounded-full bg-warm-tint px-2 py-0.5 font-label text-label-sm text-light-secondary tabular-nums ${
                            collapsed ? 'lg:hidden' : ''
                          }`}
                        >
                          {item.badge}
                        </span>
                      )}
                    </>
                  )}
                </NavLink>
              );
            })}
          </nav>
        </div>

        {/* Bottom Logout */}
        <div className="border-t border-light-surface-container p-gutter-md">
          <button
            type="button"
            onClick={onLogout}
            title={collapsed ? 'Logout' : undefined}
            className="flex w-full items-center gap-gutter-sm rounded-md px-3 py-2.5 font-label text-label-lg text-light-error transition-colors hover:bg-light-error-container/40"
          >
            <LogOut className="h-5 w-5 shrink-0" />
            <span className={`truncate ${collapsed ? 'lg:hidden' : ''}`}>
              Logout
            </span>
          </button>
        </div>
      </aside>

      {/* Main Workspace */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Sticky Header */}
        <header className="sticky top-0 z-30 flex items-center justify-between gap-gutter-md border-b border-light-outline-variant/60 bg-light-surface-container-lowest px-page-margin py-3 md:px-gutter-lg">
          <div className="flex min-w-0 items-center gap-gutter-sm">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-light-outline-variant text-light-on-surface hover:bg-light-surface-container-low lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <h1 className="truncate font-headline text-title-lg text-light-on-surface">
                {pageTitle}
              </h1>
              {pageSubtitle && (
                <p className="hidden truncate font-body text-body-sm text-light-on-surface-variant sm:block">
                  {pageSubtitle}
                </p>
              )}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-gutter-sm">
            {/* Quick Dashboard Search Bar (inline on xl+; sidebar handles <xl so tablet titles stay readable) */}
            <div className="relative hidden xl:block">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-light-outline" />
              <input
                id="dashboard-quick-search"
                name="dashboardSearch"
                type="search"
                value={navSearch}
                onChange={(e) => setNavSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && searchMatches[0]) {
                    navigate(searchMatches[0].to);
                    setNavSearch('');
                  } else if (e.key === 'Escape') {
                    setNavSearch('');
                  }
                }}
                placeholder="Search pages..."
                aria-label="Search dashboard pages"
                className="w-44 rounded-full border border-light-outline-variant/70 bg-light-surface-container-low py-1.5 pl-9 pr-3 font-body text-body-sm text-light-on-surface placeholder:text-light-outline focus:w-56 focus:border-light-primary focus:bg-light-surface-container-lowest focus:outline-none focus:ring-2 focus:ring-light-primary/20 transition-all"
              />
              {trimmedSearch && (
                <div className="absolute right-0 top-full z-40 mt-1.5 w-56 max-w-[calc(100vw-2rem)] rounded-lg border border-light-outline-variant/80 bg-light-surface-container-lowest p-1.5 shadow-lg">
                  {searchMatches.length === 0 ? (
                    <p className="px-2.5 py-2 font-body text-body-sm text-light-on-surface-variant">
                      No matching page
                    </p>
                  ) : (
                    searchMatches.map((m) => (
                      <button
                        key={m.to}
                        type="button"
                        onClick={() => {
                          navigate(m.to);
                          setNavSearch('');
                        }}
                        className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left font-label text-label-md text-light-on-surface hover:bg-fresh-tint/60 hover:text-light-primary"
                      >
                        {m.icon && <m.icon className="h-4 w-4 shrink-0" />}
                        <span className="truncate">{m.label}</span>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>

            {headerActions}

            <div className="relative">
              <button
                type="button"
                aria-label="View notifications"
                aria-expanded={notifOpen}
                onClick={() => setNotifOpen((prev) => !prev)}
                className="relative hidden h-10 w-10 items-center justify-center rounded-full bg-light-surface-container-low text-light-on-surface transition-colors duration-state-change hover:bg-fresh-tint sm:inline-flex"
              >
                <Bell className="h-5 w-5" />
                {notifications.length > 0 && (
                  <span className="absolute right-2.5 top-2.5 h-2 w-2 rounded-full bg-warm-orange" />
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 top-full z-40 mt-2 w-72 max-w-[calc(100vw-2rem)] rounded-xl border border-light-outline-variant/80 bg-light-surface-container-lowest p-3 shadow-lg">
                  <div className="flex items-center justify-between border-b border-light-surface-container pb-2">
                    <span className="font-label text-label-md text-light-on-surface">
                      Notifications
                    </span>
                    <button
                      type="button"
                      aria-label="Close notifications"
                      onClick={() => setNotifOpen(false)}
                      className="rounded-full p-1 text-light-outline hover:bg-light-surface-container-low"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                  {notifications.length === 0 ? (
                    <p className="py-4 text-center font-body text-body-sm text-light-on-surface-variant">
                      All caught up — no pending alerts.
                    </p>
                  ) : (
                    <ul className="mt-2 space-y-1.5">
                      {notifications.map((n) => (
                        <li key={n.id}>
                          <Link
                            to={n.to || brandTo}
                            onClick={() => setNotifOpen(false)}
                            className="block rounded-md px-2.5 py-2 transition-colors hover:bg-fresh-tint/50"
                          >
                            <p className="font-label text-label-md text-light-on-surface">
                              {n.title}
                            </p>
                            {n.desc && (
                              <p className="font-body text-body-sm text-light-on-surface-variant">
                                {n.desc}
                              </p>
                            )}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>

            <div className="flex items-center gap-gutter-sm border-l border-light-outline-variant/60 pl-2 sm:pl-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-light-primary font-label text-label-md text-light-on-primary">
                {initials}
              </div>
              <div className="hidden flex-col xl:flex">
                <span className="max-w-[140px] truncate font-label text-label-md leading-tight text-light-on-surface">
                  {profileName}
                </span>
                {profileSubtitle && (
                  <span className="font-body text-body-sm leading-tight text-light-on-surface-variant">
                    {profileSubtitle}
                  </span>
                )}
              </div>
            </div>
          </div>
        </header>

        {/* Page Body */}
        <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-gutter-lg p-page-margin md:p-gutter-lg">
          {children}
        </main>
      </div>
    </div>
  );
}
