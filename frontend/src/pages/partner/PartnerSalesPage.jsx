import React, { useEffect, useMemo } from 'react';
import { useOutletContext } from 'react-router-dom';
import { Download, Landmark, ReceiptText } from 'lucide-react';
import { downloadCsv } from '../../utils/csv';
import { EmptyStateCard } from '../../components/dashboard/DataStateNotice';
import { formatDateTime, formatINR, getIstDateKey } from '../../services/dashboardService';

export default function PartnerSalesPage() {
  const { stall, bundle, setHeaderActions } = useOutletContext();

  const validOrders = useMemo(
    () => bundle.orders.filter((o) => o.status !== 'CANCELLED'),
    [bundle.orders]
  );
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const weekStart = new Date(todayStart);
  weekStart.setDate(weekStart.getDate() - 6);
  const monthStart = new Date(todayStart);
  monthStart.setDate(monthStart.getDate() - 29);

  const sumRev = (list) =>
    list.reduce((sum, o) => sum + (Number(o.unit_price_inr) || 0) * (Number(o.quantity) || 1), 0);

  const todaySales = sumRev(validOrders.filter((o) => new Date(o.created_at) >= todayStart));
  const weeklySales = sumRev(validOrders.filter((o) => new Date(o.created_at) >= weekStart));
  const monthlySales = sumRev(validOrders.filter((o) => new Date(o.created_at) >= monthStart));
  const avgOrderValue = validOrders.length > 0 ? Math.round(sumRev(validOrders) / validOrders.length) : 0;

  useEffect(() => {
    setHeaderActions?.(
      <button
        type="button"
        onClick={() => {
          const today = getIstDateKey();
          downloadCsv(
            `protidesk-partner-sales-${stall.id}-${today}.csv`,
            ['Order Code', 'Date', 'Item', 'Qty', 'Method', 'Amount (INR)', 'Status'],
            validOrders.map((o) => [
              o.pickup_code,
              formatDateTime(o.created_at),
              o.item_name,
              o.quantity || 1,
              o.payment_method || 'UPI',
              (Number(o.unit_price_inr) || 0) * (Number(o.quantity) || 1),
              o.status,
            ])
          );
        }}
        className="inline-flex items-center gap-1.5 rounded-full bg-fresh-tint px-3.5 py-1.5 font-label text-label-md text-light-primary hover:opacity-90"
      >
        <Download className="h-4 w-4" /> Export CSV
      </button>
    );
    return () => setHeaderActions?.(null);
  }, [stall.id, validOrders, setHeaderActions]);

  return (
    <>
      {/* 5 Financial KPI Cards */}
      <section aria-label="Earnings summary" className="grid grid-cols-1 gap-gutter-md sm:grid-cols-2 lg:grid-cols-5">
        <article className="rounded-lg border border-light-outline-variant/60 bg-light-surface-container-lowest p-gutter-md shadow-sm">
          <span className="font-label text-label-md text-light-on-surface-variant">Today&apos;s Sales</span>
          <p className="mt-1 font-headline text-headline-lg-mobile text-light-on-surface tabular-nums md:text-headline-lg">
            {formatINR(todaySales)}
          </p>
          <span className="font-label text-label-sm text-light-primary">Live total</span>
        </article>
        <article className="rounded-lg border border-light-outline-variant/60 bg-light-surface-container-lowest p-gutter-md shadow-sm">
          <span className="font-label text-label-md text-light-on-surface-variant">Weekly Sales</span>
          <p className="mt-1 font-headline text-headline-lg-mobile text-light-on-surface tabular-nums md:text-headline-lg">
            {formatINR(weeklySales)}
          </p>
          <span className="font-label text-label-sm text-light-primary">Last 7 days</span>
        </article>
        <article className="rounded-lg border border-light-outline-variant/60 bg-light-surface-container-lowest p-gutter-md shadow-sm">
          <span className="font-label text-label-md text-light-on-surface-variant">Monthly Sales</span>
          <p className="mt-1 font-headline text-headline-lg-mobile text-light-on-surface tabular-nums md:text-headline-lg">
            {formatINR(monthlySales)}
          </p>
          <span className="font-label text-label-sm text-light-primary">Last 30 days</span>
        </article>
        <article className="rounded-lg border border-light-outline-variant/60 bg-light-surface-container-lowest p-gutter-md shadow-sm">
          <span className="font-label text-label-md text-light-on-surface-variant">Total Orders</span>
          <p className="mt-1 font-headline text-headline-lg-mobile text-light-on-surface tabular-nums md:text-headline-lg">
            {validOrders.length}
          </p>
          <span className="font-label text-label-sm text-light-on-surface-variant">Non-cancelled</span>
        </article>
        <article className="rounded-lg border border-light-outline-variant/60 bg-light-surface-container-lowest p-gutter-md shadow-sm">
          <span className="font-label text-label-md text-light-on-surface-variant">Avg Order Value</span>
          <p className="mt-1 font-headline text-headline-lg-mobile text-light-on-surface tabular-nums md:text-headline-lg">
            {formatINR(avgOrderValue)}
          </p>
          <span className="font-label text-label-sm text-light-secondary">Per pickup</span>
        </article>
      </section>

      {/* Direct UPI Payout Banner */}
      <section className="flex flex-col justify-between gap-gutter-md rounded-lg border border-light-primary/30 bg-fresh-tint/70 p-gutter-md sm:flex-row sm:items-center sm:p-gutter-lg">
        <div className="flex items-center gap-gutter-sm">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-light-primary text-light-on-primary">
            <Landmark className="h-[22px] w-[22px]" />
          </span>
          <div>
            <h2 className="font-headline text-title-md text-light-on-surface">
              Direct Settlement Details
            </h2>
            <p className="font-body text-body-md text-light-on-surface-variant">
              UPI ID: <strong className="font-mono">{stall.upi_id || 'Not configured'}</strong> · 0% platform fee on clear-out offers
            </p>
          </div>
        </div>
        <span className="shrink-0 rounded-full bg-light-surface-container-lowest px-3.5 py-1.5 font-label text-label-md text-light-primary">
          {stall.upi_id ? 'UPI Linked' : 'Add UPI in Settings'}
        </span>
      </section>

      {/* Recent Order Settlements Table */}
      <section className="overflow-hidden rounded-lg border border-light-outline-variant/60 bg-light-surface-container-lowest shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-gutter-sm border-b border-light-surface-container p-gutter-md">
          <h2 className="font-headline text-title-lg text-light-on-surface">
            Recent Order Settlements
          </h2>
          <span className="font-label text-label-md text-light-on-surface-variant">
            Showing latest stall orders
          </span>
        </div>

        {validOrders.length === 0 ? (
          <div className="p-gutter-md">
            <EmptyStateCard
              icon={ReceiptText}
              title="No completed sales yet"
              description="Order settlements will populate automatically as orders arrive."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead className="bg-light-surface-container-low font-label text-label-md text-light-on-surface-variant">
                <tr>
                  <th className="px-gutter-md py-3">Order Code</th>
                  <th className="px-gutter-md py-3">Time</th>
                  <th className="px-gutter-md py-3">Items</th>
                  <th className="px-gutter-md py-3">Method</th>
                  <th className="px-gutter-md py-3">Amount</th>
                  <th className="px-gutter-md py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-surface-container">
                {validOrders.slice(0, 20).map((o) => {
                  const total = (Number(o.unit_price_inr) || 0) * (Number(o.quantity) || 1);
                  const isDone = o.status === 'PICKED_UP' || o.status === 'COMPLETED';
                  return (
                    <tr key={o.id}>
                      <td className="px-gutter-md py-3 font-mono text-mono-sm tabular-nums">
                        #{o.pickup_code}
                      </td>
                      <td className="px-gutter-md py-3 font-body text-body-sm text-light-on-surface-variant tabular-nums">
                        {formatDateTime(o.created_at)}
                      </td>
                      <td className="px-gutter-md py-3 font-body text-body-md">
                        {o.quantity || 1}x {o.item_name}
                      </td>
                      <td className="px-gutter-md py-3 font-body text-body-md text-light-on-surface-variant">
                        {o.payment_method || 'UPI'}
                      </td>
                      <td className="px-gutter-md py-3 font-label text-label-lg tabular-nums">
                        {formatINR(total)}
                      </td>
                      <td className="px-gutter-md py-3">
                        <span
                          className={`rounded-full px-2.5 py-0.5 font-label text-label-sm ${
                            isDone
                              ? 'bg-fresh-tint text-light-primary'
                              : 'bg-warm-tint text-light-secondary'
                          }`}
                        >
                          {isDone ? 'Settled' : 'Pending Pickup'}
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
