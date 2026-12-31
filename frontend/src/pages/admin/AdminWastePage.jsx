import React, { useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { Recycle } from 'lucide-react';
import {
  DashboardLoading,
  DataStateNotice,
  EmptyStateCard,
} from '../../components/dashboard/DataStateNotice';
import { fetchAdminWasteData, formatINR } from '../../services/dashboardService';

export default function AdminWastePage() {
  const { realtimeTick = 0 } = useOutletContext() || {};
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    let active = true;
    fetchAdminWasteData()
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (active && realtimeTick === 0) setErrorMsg(err.message || 'Could not load waste monitoring data.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [realtimeTick]);

  if (loading) return <DashboardLoading label="Loading waste monitoring metrics..." />;
  if (errorMsg) return <DataStateNotice type="error" title="Error" description={errorMsg} />;

  const activeOffers = data.offers.filter((o) => o.is_active);
  const maxUnsold = Math.max(1, ...data.trend.map((t) => t.unsold));
  const totalSurplusPool = data.totalSaved + data.totalUnsoldReported;
  const rescuedPct =
    totalSurplusPool > 0 ? Math.round((data.totalSaved / totalSurplusPool) * 100) : 0;

  return (
    <>
      {data.migrationMissing && (
        <DataStateNotice
          type="warning"
          title="clear_out_offers table missing"
          description="Run backend/supabase/migrations/admin_partner_dashboards.sql in Supabase to track clear-out deals."
        />
      )}

      {/* Waste Summary Cards */}
      <section className="grid grid-cols-1 gap-gutter-md sm:grid-cols-3">
        <article className="flex flex-col gap-1 rounded-lg border border-light-outline-variant/60 bg-light-surface-container-lowest p-gutter-md shadow-sm">
          <span className="font-label text-label-md text-light-on-surface-variant">
            Unsold Reported (7 Days)
          </span>
          <div className="flex items-baseline justify-between gap-2">
            <span className="font-headline text-headline-lg-mobile text-light-on-surface tabular-nums md:text-headline-lg">
              {data.totalUnsoldReported} units
            </span>
            <span className="rounded-full bg-fresh-tint px-2 py-0.5 font-label text-label-sm text-light-primary tabular-nums">
              {rescuedPct}% rescued
            </span>
          </div>
        </article>

        <article className="flex flex-col gap-1 rounded-lg border border-light-outline-variant/60 bg-light-surface-container-lowest p-gutter-md shadow-sm">
          <span className="font-label text-label-md text-light-on-surface-variant">
            Live Remaining Stock
          </span>
          <div className="flex items-baseline justify-between gap-2">
            <span className="font-headline text-headline-lg-mobile text-light-secondary tabular-nums md:text-headline-lg">
              {data.liveStockPortions ?? data.unsoldPortions} portions
            </span>
            <span className="rounded-full bg-warm-tint px-2 py-0.5 font-label text-label-sm text-light-secondary tabular-nums">
              Across {data.stallsWithStock} stalls
            </span>
          </div>
        </article>

        <article className="flex flex-col gap-1 rounded-lg border border-light-outline-variant/60 bg-light-surface-container-lowest p-gutter-md shadow-sm">
          <span className="font-label text-label-md text-light-on-surface-variant">
            Active Clear-Out Discounts
          </span>
          <div className="flex items-baseline justify-between gap-2">
            <span className="font-headline text-headline-lg-mobile text-light-primary tabular-nums md:text-headline-lg">
              {activeOffers.length} offers
            </span>
            <span className="rounded-full bg-fresh-tint px-2 py-0.5 font-label text-label-sm text-light-primary tabular-nums">
              {data.totalSaved} rescued
            </span>
          </div>
        </article>
      </section>

      {/* Daily Waste Trend Chart */}
      <section className="flex flex-col gap-gutter-md rounded-lg border border-light-outline-variant/60 bg-light-surface-container-lowest p-gutter-md shadow-sm sm:p-gutter-lg">
        <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
          <div>
            <h2 className="font-headline text-title-lg text-light-on-surface">
              Daily Unsold Trend (portions)
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Derived from `daily_inventory_logs` across the last 7 days
            </p>
          </div>
          <span className="rounded-full bg-fresh-tint px-3 py-1 font-label text-label-md text-light-primary tabular-nums">
            {rescuedPct}% surplus rescued
          </span>
        </div>

        <div className="grid h-44 grid-cols-7 items-end gap-2 pt-gutter-md sm:gap-4">
          {data.trend.map((day, idx) => {
            const pct =
              day.unsold > 0 ? Math.max(12, Math.round((day.unsold / maxUnsold) * 100)) : 4;
            const isRecent = idx >= data.trend.length - 2;
            return (
              <div key={day.key} className="flex h-full flex-col items-center justify-end gap-1.5">
                <span className="font-label text-label-sm text-light-on-surface-variant tabular-nums">
                  {day.unsold}
                </span>
                <div
                  className={`w-full max-w-[36px] rounded-t-md ${
                    isRecent
                      ? 'bg-light-primary'
                      : day.unsold > 0
                      ? 'border border-light-secondary/40 bg-warm-tint'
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

      {/* Active Clear-Out Offers Table */}
      <section className="overflow-hidden rounded-lg border border-light-outline-variant/60 bg-light-surface-container-lowest shadow-sm">
        <div className="border-b border-light-surface-container p-gutter-md sm:p-gutter-lg">
          <h2 className="font-headline text-title-lg text-light-on-surface">
            Clear-Out Offers &amp; Unsold Stock
          </h2>
        </div>

        {data.offers.length === 0 ? (
          <div className="p-gutter-md">
            <EmptyStateCard
              icon={Recycle}
              title="No clear-out offers active"
              description="Discounted surplus items published by Partners will be monitored here."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-light-surface-container bg-light-surface-container-low/60">
                  <th className="px-gutter-md py-3 font-label text-label-md text-light-on-surface-variant">Stall</th>
                  <th className="px-gutter-md py-3 font-label text-label-md text-light-on-surface-variant">Item</th>
                  <th className="px-gutter-md py-3 font-label text-label-md text-light-on-surface-variant">Remaining</th>
                  <th className="px-gutter-md py-3 font-label text-label-md text-light-on-surface-variant">Clear-Out Price</th>
                  <th className="px-gutter-md py-3 font-label text-label-md text-light-on-surface-variant">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-surface-container">
                {data.offers.map((offer) => (
                  <tr key={offer.id}>
                    <td className="px-gutter-md py-3 font-body text-body-md text-light-on-surface">
                      {offer.stallName}
                    </td>
                    <td className="px-gutter-md py-3 font-body text-body-md text-light-on-surface-variant">
                      {offer.item_name}
                    </td>
                    <td className="px-gutter-md py-3 font-body text-body-md text-light-on-surface tabular-nums">
                      {offer.remaining_qty} bowls
                    </td>
                    <td className="px-gutter-md py-3 font-body text-body-md text-light-primary tabular-nums">
                      {formatINR(offer.discount_price_inr)} ({offer.discount_pct}% off)
                    </td>
                    <td className="px-gutter-md py-3">
                      <span
                        className={`rounded-full px-2.5 py-0.5 font-label text-label-sm ${
                          offer.is_active
                            ? 'bg-fresh-tint text-light-primary'
                            : 'bg-warm-tint text-light-secondary'
                        }`}
                      >
                        {offer.is_active ? 'Active' : 'Paused'}
                      </span>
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
