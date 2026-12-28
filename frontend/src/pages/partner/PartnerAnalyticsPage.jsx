import React, { useEffect, useMemo } from 'react';
import { useOutletContext } from 'react-router-dom';
import { formatINR } from '../../services/dashboardService';

export default function PartnerAnalyticsPage() {
  const { bundle, setHeaderActions } = useOutletContext();

  const stats = useMemo(() => {
    const validOrders = bundle.orders.filter((o) => o.status !== 'CANCELLED');
    const byItem = {};
    validOrders.forEach((o) => {
      const name = o.item_name || 'Item';
      if (!byItem[name]) byItem[name] = { name, orders: 0, revenue: 0 };
      const qty = Number(o.quantity) || 1;
      byItem[name].orders += qty;
      byItem[name].revenue += (Number(o.unit_price_inr) || 0) * qty;
    });
    const bestSellers = Object.values(byItem)
      .sort((a, b) => b.orders - a.orders)
      .slice(0, 6);

    const totalPrepared = bundle.menuItems.reduce((s, m) => s + (Number(m.prepared_qty) || 0), 0);
    const totalSold = bundle.menuItems.reduce((s, m) => s + (Number(m.sold_qty) || 0), 0);
    const sellThrough =
      totalPrepared > 0 ? ((totalSold / totalPrepared) * 100).toFixed(1) : '0.0';

    // Peak demand windows based on order timestamps
    const buckets = [
      { key: 'morning', label: '6:00 AM – 11:00 AM', desc: 'Morning commute & breakfast rush', count: 0, tone: 'fresh' },
      { key: 'lunch', label: '11:00 AM – 3:30 PM', desc: 'Office lunch bowls & salads', count: 0, tone: 'neutral' },
      { key: 'evening', label: '3:30 PM – 9:30 PM', desc: 'Post-work snacks & clear-out deals', count: 0, tone: 'warm' },
    ];
    validOrders.forEach((o) => {
      const hour = new Date(o.created_at).getHours();
      if (hour < 11) buckets[0].count += 1;
      else if (hour < 16) buckets[1].count += 1;
      else buckets[2].count += 1;
    });
    const totalBucket = buckets.reduce((s, b) => s + b.count, 0) || 1;

    return {
      bestSellers,
      sellThrough,
      peakHours: buckets.map((b) => ({
        ...b,
        pct: Math.round((b.count / totalBucket) * 100),
      })),
    };
  }, [bundle.orders, bundle.menuItems]);

  useEffect(() => {
    setHeaderActions?.(
      <span className="shrink-0 rounded-full bg-fresh-tint px-3.5 py-1.5 font-label text-label-md text-light-primary tabular-nums">
        {stats.sellThrough}% Sell-Through
      </span>
    );
    return () => setHeaderActions?.(null);
  }, [stats.sellThrough, setHeaderActions]);

  const maxOrders = Math.max(1, ...stats.bestSellers.map((b) => b.orders));

  return (
    <div className="grid grid-cols-1 gap-gutter-lg lg:grid-cols-12">
      {/* Best-Selling Items */}
      <section className="flex flex-col gap-gutter-md rounded-lg border border-light-outline-variant/60 bg-light-surface-container-lowest p-gutter-md shadow-sm sm:p-gutter-lg lg:col-span-7">
        <h2 className="font-headline text-title-lg text-light-on-surface">
          Best-Selling Items
        </h2>
        {stats.bestSellers.length === 0 ? (
          <p className="py-8 text-center font-body text-body-md text-light-on-surface-variant">
            No order history recorded for this stall yet.
          </p>
        ) : (
          <div className="flex flex-col gap-gutter-md">
            {stats.bestSellers.map((item, idx) => {
              const pct = Math.max(8, Math.round((item.orders / maxOrders) * 100));
              return (
                <div key={item.name}>
                  <div className="mb-1 flex justify-between gap-2 font-label text-label-md">
                    <span className="truncate text-light-on-surface">{item.name}</span>
                    <span className="shrink-0 text-light-primary tabular-nums">
                      {item.orders} orders · {formatINR(item.revenue)}
                    </span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-light-surface-container-low">
                    <div
                      className={`h-full rounded-full ${
                        idx < 2
                          ? 'bg-light-primary'
                          : idx === 2
                          ? 'bg-warm-orange'
                          : 'bg-light-primary/60'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Peak Demand Hours */}
      <section className="flex flex-col gap-gutter-md rounded-lg border border-light-outline-variant/60 bg-light-surface-container-lowest p-gutter-md shadow-sm sm:p-gutter-lg lg:col-span-5">
        <h2 className="font-headline text-title-lg text-light-on-surface">
          Peak Demand Hours
        </h2>
        <div className="flex flex-col gap-gutter-sm">
          {stats.peakHours.map((slot) => (
            <div
              key={slot.key}
              className={`flex items-center justify-between gap-2 rounded-md p-3 ${
                slot.tone === 'fresh'
                  ? 'bg-fresh-tint/70'
                  : slot.tone === 'warm'
                  ? 'bg-warm-tint/70'
                  : 'bg-light-surface-container-low'
              }`}
            >
              <div>
                <p className="font-label text-label-lg text-light-on-surface">{slot.label}</p>
                <p className="font-body text-body-sm text-light-on-surface-variant">{slot.desc}</p>
              </div>
              <span
                className={`shrink-0 font-label text-label-md tabular-nums ${
                  slot.tone === 'fresh'
                    ? 'text-light-primary'
                    : slot.tone === 'warm'
                    ? 'text-light-secondary'
                    : 'text-light-on-surface'
                }`}
              >
                {slot.pct}% of orders
              </span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
