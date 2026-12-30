import React, { useEffect, useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import {
  ChevronRight,
  ClipboardCheck,
  Clock,
  FileCheck2,
  IndianRupee,
  Recycle,
  ShieldCheck,
  ShoppingBag,
  Store,
  UserCheck,
  Users,
} from 'lucide-react';
import {
  DashboardLoading,
  DataStateNotice,
  EmptyStateCard,
} from '../../components/dashboard/DataStateNotice';
import {
  fetchAdminOverviewData,
  formatINR,
  normalizeOrderStatus,
} from '../../services/dashboardService';

function getOrderBadgeClass(label) {
  if (label === 'Completed' || label === 'Ready for Pickup' || label === 'Accepted') {
    return 'bg-fresh-tint text-light-primary';
  }
  if (label === 'Cancelled') {
    return 'bg-light-error-container text-light-on-error-container';
  }
  return 'bg-warm-tint text-light-secondary';
}

export default function AdminOverviewPage() {
  const { realtimeTick = 0 } = useOutletContext() || {};
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    let active = true;
    fetchAdminOverviewData()
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (active && realtimeTick === 0) setErrorMsg(err.message || 'Failed to load overview metrics.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [realtimeTick]);

  if (loading) return <DashboardLoading label="Loading marketplace overview..." />;

  if (errorMsg) {
    return <DataStateNotice type="error" title="Could not load overview" description={errorMsg} />;
  }

  const m = data.metrics;
  const maxCount = Math.max(1, ...data.trend.map((d) => d.count));
  const avgOrders = Math.round(
    data.trend.reduce((sum, d) => sum + d.count, 0) / Math.max(1, data.trend.length)
  );

  const kpis = [
    {
      label: 'Total Registered Buyers',
      value: m.totalBuyers.toLocaleString('en-IN'),
      icon: UserCheck,
      tone: 'fresh',
      pill: 'Live DB',
    },
    {
      label: 'Active Partners',
      value: m.activePartners.toLocaleString('en-IN'),
      icon: Users,
      tone: 'fresh',
      pill: 'Verified',
    },
    {
      label: 'Active Food Stalls',
      value: m.activeStalls.toLocaleString('en-IN'),
      icon: Store,
      tone: 'fresh',
      pill: 'Approved',
    },
    {
      label: 'Total Orders',
      value: m.totalOrders.toLocaleString('en-IN'),
      icon: ShoppingBag,
      tone: 'warm',
      pill: 'All time',
    },
    {
      label: "Today's Revenue",
      value: formatINR(m.todayRevenue),
      icon: IndianRupee,
      tone: 'fresh',
      pill: 'Today',
    },
    {
      label: 'Pending Applications',
      value: m.pendingApplications.toLocaleString('en-IN'),
      icon: Clock,
      tone: 'warm',
      link: { to: '/admin/applications', label: 'Review queue' },
    },
  ];

  return (
    <>
      {data.missingMigrations?.length > 0 && (
        <DataStateNotice
          type="warning"
          title="Database migration pending"
          description={`Run backend/supabase/migrations/admin_partner_dashboards.sql in Supabase to enable: ${data.missingMigrations.join(', ')}.`}
        />
      )}

      {data.partialErrors?.length > 0 && (
        <DataStateNotice
          type="error"
          title="Some overview metrics could not load"
          description={data.partialErrors.join(' · ')}
        />
      )}

      {/* 6 Summary KPI Cards */}
      <section aria-label="Key metrics" className="grid grid-cols-1 gap-gutter-md sm:grid-cols-2 lg:grid-cols-3">
        {kpis.map((card) => {
          const Icon = card.icon;
          return (
            <article
              key={card.label}
              className="flex flex-col gap-gutter-sm rounded-lg border border-light-outline-variant/60 bg-light-surface-container-lowest p-gutter-md shadow-sm"
            >
              <div className="flex items-center justify-between gap-gutter-sm">
                <span className="font-label text-label-md text-light-on-surface-variant">
                  {card.label}
                </span>
                <span
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${
                    card.tone === 'warm'
                      ? 'bg-warm-tint text-light-secondary'
                      : 'bg-fresh-tint text-light-primary'
                  }`}
                >
                  <Icon className="h-[18px] w-[18px]" />
                </span>
              </div>
              <div className="flex items-baseline justify-between gap-gutter-sm">
                <span className="font-headline text-headline-lg-mobile text-light-on-surface tabular-nums md:text-headline-lg">
                  {card.value}
                </span>
                {card.link ? (
                  <Link
                    to={card.link.to}
                    className="font-label text-label-md text-light-primary hover:underline"
                  >
                    {card.link.label}
                  </Link>
                ) : (
                  <span className="rounded-full bg-fresh-tint px-2 py-0.5 font-label text-label-sm text-light-primary tabular-nums">
                    {card.pill}
                  </span>
                )}
              </div>
            </article>
          );
        })}
      </section>

      {/* Middle Row: Daily Order Volume Chart + Action Queue */}
      <div className="grid grid-cols-1 gap-gutter-lg lg:grid-cols-12">
        <section className="flex flex-col gap-gutter-md rounded-lg border border-light-outline-variant/60 bg-light-surface-container-lowest p-gutter-md shadow-sm sm:p-gutter-lg lg:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
            <div>
              <h2 className="font-headline text-title-lg text-light-on-surface">
                Daily Order Volume
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Last 7 days across all active zones
              </p>
            </div>
            <span className="rounded-full bg-fresh-tint px-3 py-1 font-label text-label-md text-light-primary tabular-nums">
              Avg {avgOrders} orders/day
            </span>
          </div>

          <div className="grid h-48 grid-cols-7 items-end gap-2 pt-gutter-md sm:gap-4">
            {data.trend.map((day, idx) => {
              const pct = day.count > 0 ? Math.max(12, Math.round((day.count / maxCount) * 100)) : 4;
              const isToday = idx === data.trend.length - 1;
              return (
                <div key={day.key} className="flex h-full flex-col items-center justify-end gap-1.5">
                  <span className="font-label text-label-sm text-light-on-surface-variant tabular-nums">
                    {day.count}
                  </span>
                  <div
                    className={`w-full max-w-[40px] rounded-t-md transition-all ${
                      isToday
                        ? 'bg-light-primary'
                        : day.count > 0
                        ? 'border border-light-primary/30 bg-fresh-tint'
                        : 'bg-light-surface-container'
                    }`}
                    style={{ height: `${pct}%` }}
                  />
                  <span className="font-label text-label-sm text-light-on-surface-variant">
                    {day.label}
                  </span>
                </div>
              );
            })}
          </div>
        </section>

        {/* Operational Action Queue */}
        <section className="flex flex-col gap-gutter-md rounded-lg border border-light-outline-variant/60 bg-light-surface-container-lowest p-gutter-md shadow-sm sm:p-gutter-lg lg:col-span-4">
          <h2 className="font-headline text-title-lg text-light-on-surface">Action Queue</h2>
          <div className="flex flex-col gap-gutter-sm">
            <Link
              to="/admin/applications"
              className="flex items-center justify-between gap-gutter-sm rounded-md bg-light-surface-container-low p-3 transition-colors duration-state-change hover:bg-fresh-tint/50"
            >
              <div className="flex min-w-0 items-center gap-gutter-sm">
                <ClipboardCheck className="h-5 w-5 shrink-0 text-light-secondary" />
                <div className="min-w-0">
                  <p className="truncate font-label text-label-lg text-light-on-surface tabular-nums">
                    {m.pendingApplications} partner applications
                  </p>
                  <p className="font-body text-body-sm text-light-on-surface-variant">
                    Awaiting FSSAI &amp; stall review
                  </p>
                </div>
              </div>
              <ChevronRight className="h-[18px] w-[18px] shrink-0 text-light-on-surface-variant" />
            </Link>

            <Link
              to="/admin/requests"
              className="flex items-center justify-between gap-gutter-sm rounded-md bg-light-surface-container-low p-3 transition-colors duration-state-change hover:bg-fresh-tint/50"
            >
              <div className="flex min-w-0 items-center gap-gutter-sm">
                <FileCheck2 className="h-5 w-5 shrink-0 text-light-secondary" />
                <div className="min-w-0">
                  <p className="truncate font-label text-label-lg text-light-on-surface tabular-nums">
                    {m.pendingChangeRequests || 0} partner change requests
                  </p>
                  <p className="font-body text-body-sm text-light-on-surface-variant">
                    Menu, pricing, UPI &amp; location edits
                  </p>
                </div>
              </div>
              <ChevronRight className="h-[18px] w-[18px] shrink-0 text-light-on-surface-variant" />
            </Link>

            <Link
              to="/admin/hygiene"
              className="flex items-center justify-between gap-gutter-sm rounded-md bg-light-surface-container-low p-3 transition-colors duration-state-change hover:bg-fresh-tint/50"
            >
              <div className="flex min-w-0 items-center gap-gutter-sm">
                <ShieldCheck className="h-5 w-5 shrink-0 text-light-primary" />
                <div className="min-w-0">
                  <p className="truncate font-label text-label-lg text-light-on-surface tabular-nums">
                    {m.pendingHygiene} hygiene photo audits
                  </p>
                  <p className="font-body text-body-sm text-light-on-surface-variant">
                    Pending verification
                  </p>
                </div>
              </div>
              <ChevronRight className="h-[18px] w-[18px] shrink-0 text-light-on-surface-variant" />
            </Link>

            <Link
              to="/admin/waste"
              className="flex items-center justify-between gap-gutter-sm rounded-md bg-light-surface-container-low p-3 transition-colors duration-state-change hover:bg-fresh-tint/50"
            >
              <div className="flex min-w-0 items-center gap-gutter-sm">
                <Recycle className="h-5 w-5 shrink-0 text-light-secondary" />
                <div className="min-w-0">
                  <p className="truncate font-label text-label-lg text-light-on-surface tabular-nums">
                    {m.activeClearOuts} active clear-out offers
                  </p>
                  <p className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
                    {m.totalSaved} portions rescued (7d)
                  </p>
                </div>
              </div>
              <ChevronRight className="h-[18px] w-[18px] shrink-0 text-light-on-surface-variant" />
            </Link>
          </div>
        </section>
      </div>

      {/* Recent Orders Table */}
      <section className="overflow-hidden rounded-lg border border-light-outline-variant/60 bg-light-surface-container-lowest shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-gutter-md border-b border-light-surface-container p-gutter-md sm:p-gutter-lg">
          <h2 className="font-headline text-title-lg text-light-on-surface">Recent Orders</h2>
          <Link
            to="/admin/orders"
            className="font-label text-label-lg text-light-primary hover:underline"
          >
            View all orders
          </Link>
        </div>

        {data.recentOrders.length === 0 ? (
          <div className="p-gutter-md">
            <EmptyStateCard
              icon={ShoppingBag}
              title="No orders yet"
              description="Orders placed by Buyers in Supabase will appear here automatically."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-light-surface-container bg-light-surface-container-low/60">
                  <th className="px-gutter-md py-3 font-label text-label-md text-light-on-surface-variant">Order Code</th>
                  <th className="px-gutter-md py-3 font-label text-label-md text-light-on-surface-variant">Buyer / Item</th>
                  <th className="px-gutter-md py-3 font-label text-label-md text-light-on-surface-variant">Stall</th>
                  <th className="px-gutter-md py-3 font-label text-label-md text-light-on-surface-variant">Amount</th>
                  <th className="px-gutter-md py-3 font-label text-label-md text-light-on-surface-variant">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-surface-container">
                {data.recentOrders.map((ord) => {
                  const statusLabel = normalizeOrderStatus(ord.status);
                  const total = (Number(ord.unit_price_inr) || 0) * (Number(ord.quantity) || 1);
                  return (
                    <tr key={ord.id}>
                      <td className="px-gutter-md py-3 font-mono text-mono-sm text-light-on-surface tabular-nums">
                        #{ord.pickup_code || String(ord.id).slice(0, 6)}
                      </td>
                      <td className="px-gutter-md py-3 font-body text-body-md text-light-on-surface">
                        {ord.buyer_name || ord.item_name}
                      </td>
                      <td className="px-gutter-md py-3 font-body text-body-md text-light-on-surface-variant">
                        {ord.stallName}
                      </td>
                      <td className="px-gutter-md py-3 font-body text-body-md text-light-on-surface tabular-nums">
                        {formatINR(total)}
                      </td>
                      <td className="px-gutter-md py-3">
                        <span
                          className={`rounded-full px-2.5 py-0.5 font-label text-label-sm ${getOrderBadgeClass(
                            statusLabel
                          )}`}
                        >
                          {statusLabel}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
