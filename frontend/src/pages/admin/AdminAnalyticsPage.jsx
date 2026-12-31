import React, { useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { BarChart3, Download } from 'lucide-react';
import { downloadCsv } from '../../utils/csv';
import {
  DashboardLoading,
  DataStateNotice,
  EmptyStateCard,
} from '../../components/dashboard/DataStateNotice';
import { fetchAdminAnalyticsData, formatINR } from '../../services/dashboardService';

const BAR_COLORS = [
  'bg-light-primary',
  'bg-light-primary-container',
  'bg-light-secondary',
  'bg-warm-orange',
  'bg-light-outline',
];

export default function AdminAnalyticsPage() {
  const { setHeaderActions, realtimeTick = 0 } = useOutletContext() || {};
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    let active = true;
    fetchAdminAnalyticsData()
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (active && realtimeTick === 0) setErrorMsg(err.message || 'Could not load analytics.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [realtimeTick]);

  useEffect(() => {
    if (!data) return;
    setHeaderActions?.(
      <button
        type="button"
        onClick={() => {
          const today = new Date().toISOString().slice(0, 10);
          downloadCsv(
            `protidesk-admin-analytics-${today}.csv`,
            ['Stall', 'Orders (30d)', 'Revenue (INR)', 'Hygiene Score', 'Waste Rescued'],
            data.topPartners.map((p) => [p.stallName, p.orders, p.revenue, `${p.hygieneScore}%`, p.saved])
          );
        }}
        className="inline-flex items-center gap-1.5 rounded-full border border-light-outline-variant bg-light-surface-container-lowest px-3.5 py-2 font-label text-label-md text-light-on-surface hover:bg-fresh-tint"
      >
        <Download className="h-4 w-4 text-light-primary" /> Export CSV
      </button>
    );
    return () => setHeaderActions?.(null);
  }, [data, setHeaderActions]);

  if (loading) return <DashboardLoading label="Loading marketplace analytics..." />;
  if (errorMsg) return <DataStateNotice type="error" title="Error" description={errorMsg} />;

  const maxRev = Math.max(1, ...data.weekly.map((w) => w.revenue));

  return (
    <>
      {/* Top Analytics Charts */}
      <div className="grid grid-cols-1 gap-gutter-lg lg:grid-cols-2">
        {/* Revenue Trends */}
        <section className="flex flex-col gap-gutter-md rounded-lg border border-light-outline-variant/60 bg-light-surface-container-lowest p-gutter-md shadow-sm sm:p-gutter-lg">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-headline text-title-lg text-light-on-surface">
                Revenue Trends (₹)
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Gross order volume over last 7 weeks
              </p>
            </div>
            <span className="rounded-full bg-fresh-tint px-2.5 py-1 font-label text-label-md text-light-primary tabular-nums">
              {formatINR(data.totalRevenue30d)} (30d)
            </span>
          </div>

          <div className="grid h-40 grid-cols-7 items-end gap-2 pt-gutter-sm">
            {data.weekly.map((w, idx) => {
              const pct = w.revenue > 0 ? Math.max(12, Math.round((w.revenue / maxRev) * 100)) : 4;
              return (
                <div key={w.label} className="flex h-full flex-col items-center justify-end gap-1">
                  <div
                    className={`w-full max-w-[32px] rounded-t-md ${
                      idx >= 5
                        ? 'bg-light-primary'
                        : w.revenue > 0
                        ? 'border border-light-primary/30 bg-fresh-tint'
                        : 'bg-light-surface-container'
                    }`}
                    style={{ height: `${pct}%` }}
                  />
                  <span className="font-label text-label-sm text-light-on-surface-variant">
                    {w.label}
                  </span>
                </div>
              );
            })}
          </div>
        </section>

        {/* Popular Food Categories */}
        <section className="flex flex-col gap-gutter-md rounded-lg border border-light-outline-variant/60 bg-light-surface-container-lowest p-gutter-md shadow-sm sm:p-gutter-lg">
          <div>
            <h2 className="font-headline text-title-lg text-light-on-surface">
              Popular Food Categories
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Share of orders over the last 30 days
            </p>
          </div>

          {data.categories.length === 0 ? (
            <p className="py-8 text-center font-body text-body-md text-light-on-surface-variant">
              No completed category orders yet.
            </p>
          ) : (
            <div className="flex flex-col gap-3">
              {data.categories.map((cat, idx) => (
                <div key={cat.name} className="flex flex-col gap-1">
                  <div className="flex justify-between gap-2">
                    <span className="font-label text-label-md text-light-on-surface">
                      {cat.name.replace(/_/g, ' ')}
                    </span>
                    <span className="font-label text-label-md text-light-primary tabular-nums">
                      {cat.pct}%
                    </span>
                  </div>
                  <div className="h-2.5 overflow-hidden rounded-full bg-light-surface-container">
                    <div
                      className={`h-full rounded-full ${BAR_COLORS[idx % BAR_COLORS.length]}`}
                      style={{ width: `${cat.pct}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Top Partner Performance Table */}
      <section className="overflow-hidden rounded-lg border border-light-outline-variant/60 bg-light-surface-container-lowest shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-light-surface-container p-gutter-md sm:p-gutter-lg">
          <h2 className="font-headline text-title-lg text-light-on-surface">
            Top Partner Performance
          </h2>
          <span className="font-label text-label-md text-light-primary tabular-nums">
            Total Orders (30d): {data.totalOrders30d}
          </span>
        </div>

        {data.topPartners.length === 0 ? (
          <div className="p-gutter-md">
            <EmptyStateCard
              icon={BarChart3}
              title="No partner performance data yet"
              description="Once buyers place orders through stalls, partner rankings will appear here."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-light-surface-container bg-light-surface-container-low/60">
                  <th className="px-gutter-md py-3 font-label text-label-md text-light-on-surface-variant">Stall</th>
                  <th className="px-gutter-md py-3 font-label text-label-md text-light-on-surface-variant">Orders (30d)</th>
                  <th className="px-gutter-md py-3 font-label text-label-md text-light-on-surface-variant">Revenue</th>
                  <th className="px-gutter-md py-3 font-label text-label-md text-light-on-surface-variant">Hygiene Score</th>
                  <th className="px-gutter-md py-3 font-label text-label-md text-light-on-surface-variant">Waste Rescued</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-surface-container">
                {data.topPartners.map((p) => (
                  <tr key={p.stallId}>
                    <td className="px-gutter-md py-3 font-body text-body-md font-medium text-light-on-surface">
                      {p.stallName}
                    </td>
                    <td className="px-gutter-md py-3 font-body text-body-md text-light-on-surface tabular-nums">
                      {p.orders}
                    </td>
                    <td className="px-gutter-md py-3 font-body text-body-md text-light-on-surface tabular-nums">
                      {formatINR(p.revenue)}
                    </td>
                    <td className="px-gutter-md py-3 font-body text-body-md text-light-primary tabular-nums">
                      {p.hygieneScore ? `${p.hygieneScore}%` : 'Pending'}
                    </td>
                    <td className="px-gutter-md py-3 font-body text-body-md text-light-on-surface-variant tabular-nums">
                      {p.saved} portions
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
