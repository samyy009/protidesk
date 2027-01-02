import React, { useEffect, useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import {
  AlertTriangle,
  IndianRupee,
  ShoppingBag,
  Tag,
  UtensilsCrossed,
} from 'lucide-react';
import { DataStateNotice } from '../../components/dashboard/DataStateNotice';
import {
  formatINR,
  getIstDateKey,
  normalizeOrderStatus,
  updatePartnerStall,
} from '../../services/dashboardService';
import { getItemImage } from '../../data/foodCatalog';
import { useT } from '../../i18n/translations';

export default function PartnerOverviewPage() {
  const { stall, setStall, bundle, setHeaderActions, lang = 'en' } = useOutletContext();
  const t = useT(lang);
  const [toggling, setToggling] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handleToggleOpen = async () => {
    setToggling(true);
    setErrorMsg('');
    try {
      const nextOpen = !stall.is_open;
      const updated = await updatePartnerStall(stall.id, {
        is_open: nextOpen,
        emergency_closed: false,
        last_checkin_at: new Date().toISOString(),
      });
      setStall(updated);
    } catch (err) {
      setErrorMsg(err.message || 'Could not update stall availability.');
    } finally {
      setToggling(false);
    }
  };

  useEffect(() => {
    setHeaderActions?.(
      <button
        type="button"
        disabled={toggling}
        aria-pressed={Boolean(stall.is_open)}
        onClick={handleToggleOpen}
        className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 font-label text-label-md transition-colors duration-state-change ${
          stall.is_open && !stall.emergency_closed
            ? 'bg-fresh-tint text-light-primary'
            : 'bg-warm-tint text-light-secondary'
        }`}
      >
        <span
          className={`h-2 w-2 rounded-full ${
            stall.is_open && !stall.emergency_closed ? 'bg-light-primary' : 'bg-light-secondary'
          }`}
        />
        <span className="hidden sm:inline">
          {stall.is_open && !stall.emergency_closed ? t('stallOpenLabel') : t('stallPausedChip')}
        </span>
      </button>
    );
    return () => setHeaderActions?.(null);
  }, [stall.is_open, stall.emergency_closed, toggling, setHeaderActions, lang]);

  const todayKey = getIstDateKey();

  const todayOrders = bundle.orders.filter(
    (o) => getIstDateKey(o.created_at) === todayKey && o.status !== 'CANCELLED'
  );
  const todayRevenue = todayOrders.reduce(
    (sum, o) => sum + (Number(o.unit_price_inr) || 0) * (Number(o.quantity) || 1),
    0
  );
  const activeMenuItems = bundle.menuItems.filter((m) => m.is_active);
  const lowStockCount = activeMenuItems.filter((m) => (m.daily_stock || 0) < 5).length;
  const activeQueue = bundle.orders.filter(
    (o) => !['PICKED_UP', 'COMPLETED', 'CANCELLED'].includes(String(o.status).toUpperCase())
  );
  const activeClearOutCount = bundle.clearOutOffers.filter((c) => c.is_active).length;

  // 7-day sales bars (IST calendar dates)
  const days = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const key = getIstDateKey(d);
    const label = i === 0 ? 'Today' : d.toLocaleDateString('en-IN', { weekday: 'short', timeZone: 'Asia/Kolkata' });
    const rev = bundle.orders
      .filter(
        (o) => getIstDateKey(o.created_at) === key && o.status !== 'CANCELLED'
      )
      .reduce((sum, o) => sum + (Number(o.unit_price_inr) || 0) * (Number(o.quantity) || 1), 0);
    days.push({ key, label, rev });
  }
  const weekTotal = days.reduce((s, d) => s + d.rev, 0);
  const maxRev = Math.max(1, ...days.map((d) => d.rev));

  // Top dishes by sold_qty
  const topDishes = [...activeMenuItems]
    .sort((a, b) => (Number(b.sold_qty) || 0) - (Number(a.sold_qty) || 0))
    .slice(0, 3);

  return (
    <>
      {errorMsg && <DataStateNotice type="error" title="Error" description={errorMsg} />}

      {/* 4 Summary KPI Cards */}
      <section aria-label="Today's summary" className="grid grid-cols-1 gap-gutter-md sm:grid-cols-2 xl:grid-cols-4">
        <article className="flex flex-col gap-gutter-sm rounded-lg border border-light-outline-variant/60 bg-light-surface-container-lowest p-gutter-md shadow-sm">
          <div className="flex items-center justify-between gap-gutter-sm">
            <span className="font-label text-label-md text-light-on-surface-variant">{t('todayOrders')}</span>
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-fresh-tint text-light-primary">
              <ShoppingBag className="h-[18px] w-[18px]" />
            </span>
          </div>
          <div className="flex items-baseline justify-between gap-gutter-sm">
            <span className="font-headline text-headline-lg-mobile text-light-on-surface tabular-nums md:text-headline-lg">
              {todayOrders.length}
            </span>
            <span className="rounded-full bg-fresh-tint px-2 py-0.5 font-label text-label-sm text-light-primary tabular-nums">
              {activeQueue.length} {t('activeCountSuffix')}
            </span>
          </div>
        </article>

        <article className="flex flex-col gap-gutter-sm rounded-lg border border-light-outline-variant/60 bg-light-surface-container-lowest p-gutter-md shadow-sm">
          <div className="flex items-center justify-between gap-gutter-sm">
            <span className="font-label text-label-md text-light-on-surface-variant">{t('todayRevenue')}</span>
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-fresh-tint text-light-primary">
              <IndianRupee className="h-[18px] w-[18px]" />
            </span>
          </div>
          <div className="flex items-baseline justify-between gap-gutter-sm">
            <span className="font-headline text-headline-lg-mobile text-light-on-surface tabular-nums md:text-headline-lg">
              {formatINR(todayRevenue)}
            </span>
            <span className="rounded-full bg-fresh-tint px-2 py-0.5 font-label text-label-sm text-light-primary">
              {t('liveBadge')}
            </span>
          </div>
        </article>

        <article className="flex flex-col gap-gutter-sm rounded-lg border border-light-outline-variant/60 bg-light-surface-container-lowest p-gutter-md shadow-sm">
          <div className="flex items-center justify-between gap-gutter-sm">
            <span className="font-label text-label-md text-light-on-surface-variant">{t('activeItems')}</span>
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-warm-tint text-light-secondary">
              <UtensilsCrossed className="h-[18px] w-[18px]" />
            </span>
          </div>
          <div className="flex items-baseline justify-between gap-gutter-sm">
            <span className="font-headline text-headline-lg-mobile text-light-on-surface tabular-nums md:text-headline-lg">
              {activeMenuItems.length}
            </span>
            <span className="rounded-full bg-warm-tint px-2 py-0.5 font-label text-label-sm text-light-secondary tabular-nums">
              {lowStockCount} {t('lowStockSuffix')}
            </span>
          </div>
        </article>

        <article className="flex flex-col gap-gutter-sm rounded-lg border border-light-outline-variant/60 bg-light-surface-container-lowest p-gutter-md shadow-sm">
          <div className="flex items-center justify-between gap-gutter-sm">
            <span className="font-label text-label-md text-light-on-surface-variant">{t('clearOutOffers')}</span>
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-fresh-tint text-light-primary">
              <Tag className="h-[18px] w-[18px]" />
            </span>
          </div>
          <div className="flex items-baseline justify-between gap-gutter-sm">
            <span className="font-headline text-headline-lg-mobile text-light-on-surface tabular-nums md:text-headline-lg">
              {activeClearOutCount}
            </span>
            <span className="rounded-full bg-fresh-tint px-2 py-0.5 font-label text-label-sm text-light-primary">
              {t('zeroFeeBadge')}
            </span>
          </div>
        </article>
      </section>

      {/* Middle Row: Daily Sales Chart + Live Order Queue */}
      <div className="grid grid-cols-1 gap-gutter-lg lg:grid-cols-12">
        <section className="flex flex-col gap-gutter-md rounded-lg border border-light-outline-variant/60 bg-light-surface-container-lowest p-gutter-md shadow-sm sm:p-gutter-lg lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
            <div>
              <h2 className="font-headline text-title-lg text-light-on-surface">
                {t('dailySalesOverview')}
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                {t('last7DaysRevenue')}
              </p>
            </div>
            <span className="rounded-full bg-fresh-tint px-3 py-1 font-label text-label-md text-light-primary tabular-nums">
              {formatINR(weekTotal)} {t('thisWeek')}
            </span>
          </div>

          <div className="no-scrollbar overflow-x-auto">
            <div className="min-w-[360px]">
              <div className="grid h-48 grid-cols-7 items-end gap-2 border-b border-light-outline-variant/40 pb-2 pt-4 sm:gap-gutter-sm">
                {days.map((d, idx) => {
                  const pct = d.rev > 0 ? Math.max(12, Math.round((d.rev / maxRev) * 100)) : 4;
                  return (
                    <div key={d.key} className="flex h-full flex-col items-center justify-end gap-1.5">
                      <span className="font-label text-[11px] text-light-on-surface-variant tabular-nums sm:text-label-sm">
                        {d.rev >= 1000 ? `₹${(d.rev / 1000).toFixed(1)}k` : formatINR(d.rev)}
                      </span>
                      <div
                        className={`w-full max-w-8 rounded-t-md ${
                          idx === 6
                            ? 'bg-light-primary'
                            : d.rev > 0
                            ? 'bg-light-primary/70'
                            : 'bg-light-surface-container'
                        }`}
                        style={{ height: `${pct}%` }}
                      />
                    </div>
                  );
                })}
              </div>
              <div className="grid grid-cols-7 gap-2 pt-1 text-center">
                {days.map((d, idx) => (
                  <span
                    key={d.key}
                    className={`font-label text-[11px] sm:text-label-sm ${
                      idx === 6 ? 'text-light-primary' : 'text-light-on-surface-variant'
                    }`}
                  >
                    {d.label}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Active Orders Queue */}
        <section className="flex flex-col gap-gutter-md rounded-lg border border-light-outline-variant/60 bg-light-surface-container-lowest p-gutter-md shadow-sm sm:p-gutter-lg lg:col-span-5">
          <div className="flex items-center justify-between gap-gutter-sm">
            <div>
              <h2 className="font-headline text-title-lg text-light-on-surface">
                {t('activeOrdersQueue')}
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
                {activeQueue.length} {t('ordersAwaitingAction')}
              </p>
            </div>
            <Link
              to="/partner/orders"
              className="font-label text-label-md text-light-primary hover:underline"
            >
              {t('manageAll')}
            </Link>
          </div>

          {activeQueue.length === 0 ? (
            <p className="rounded-md bg-light-surface-container-low p-6 text-center font-body text-body-md text-light-on-surface-variant">
              {t('noActiveOrders')}
            </p>
          ) : (
            <div className="flex flex-col gap-gutter-sm">
              {activeQueue.slice(0, 4).map((ord) => {
                const label = normalizeOrderStatus(ord.status);
                const total = (Number(ord.unit_price_inr) || 0) * (Number(ord.quantity) || 1);
                return (
                  <div
                    key={ord.id}
                    className="flex items-center justify-between gap-gutter-sm rounded-md bg-light-surface-container-low p-3"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-mono-sm text-light-on-surface tabular-nums">
                          #{ord.pickup_code}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 font-label text-label-sm ${
                            label === 'Ready for Pickup' || label === 'Accepted'
                              ? 'bg-fresh-tint text-light-primary'
                              : 'bg-warm-tint text-light-secondary'
                          }`}
                        >
                          {label}
                        </span>
                      </div>
                      <p className="mt-0.5 truncate font-body text-body-md text-light-on-surface">
                        {ord.quantity || 1}x {ord.item_name}
                        {ord.buyer_name ? ` · ${ord.buyer_name}` : ''}
                      </p>
                    </div>
                    <span className="shrink-0 font-label text-label-lg text-light-on-surface tabular-nums">
                      {formatINR(total)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Bottom Row: Low Stock Reminder & Top Selling Dishes */}
      <div className="grid grid-cols-1 gap-gutter-lg lg:grid-cols-12">
        <section className="flex flex-col justify-between gap-gutter-md rounded-lg border border-warm-orange/30 bg-warm-tint/70 p-gutter-md sm:p-gutter-lg lg:col-span-5">
          <div className="flex items-start gap-gutter-sm">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-light-surface-container-lowest text-light-secondary">
              <AlertTriangle className="h-5 w-5" />
            </span>
            <div>
              <h2 className="font-headline text-title-md text-light-on-surface">
                {t('lowStockTitle')}
              </h2>
              <p className="mt-1 font-body text-body-md text-light-on-surface-variant">
                {lowStockCount > 0
                  ? `${lowStockCount} active item(s) have fewer than 5 portions remaining. Restock or launch a clear-out offer before closing.`
                  : 'Stock levels look healthy! Launch a clear-out offer anytime to rescue surplus portions.'}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-gutter-sm">
            <Link
              to="/partner/inventory"
              className="rounded-full border border-light-outline-variant bg-light-surface-container-lowest px-4 py-2 font-label text-label-lg text-light-on-surface hover:bg-light-surface-container-low"
            >
              {t('updateStock')}
            </Link>
            <Link
              to="/partner/clear-out"
              className="rounded-full bg-light-secondary px-4 py-2 font-label text-label-lg text-light-on-secondary hover:opacity-90"
            >
              {t('launchClearOut')}
            </Link>
          </div>
        </section>

        <section className="flex flex-col gap-gutter-md rounded-lg border border-light-outline-variant/60 bg-light-surface-container-lowest p-gutter-md shadow-sm sm:p-gutter-lg lg:col-span-7">
          <div className="flex items-center justify-between gap-gutter-sm">
            <h2 className="font-headline text-title-lg text-light-on-surface">
              {t('topSellingDishes')}
            </h2>
            <Link
              to="/partner/analytics"
              className="font-label text-label-md text-light-primary hover:underline"
            >
              {t('fullAnalytics')}
            </Link>
          </div>

          {topDishes.length === 0 ? (
            <p className="rounded-md bg-light-surface-container-low p-6 text-center font-body text-body-md text-light-on-surface-variant">
              {t('addMenuTrack')}
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-gutter-sm sm:grid-cols-2">
              {topDishes.map((dish) => (
                <div
                  key={dish.id}
                  className="flex items-center gap-gutter-sm rounded-md border border-light-outline-variant/60 p-3"
                >
                  <img
                    src={getItemImage({ image: dish.image_url, name: dish.name })}
                    alt={dish.name}
                    className="h-12 w-12 shrink-0 rounded-md object-cover"
                  />
                  <div className="min-w-0">
                    <p className="font-label text-label-md leading-snug text-light-on-surface">
                      {dish.name}
                    </p>
                    <p className="font-body text-body-sm text-light-primary tabular-nums">
                      {dish.sold_qty || 0} {t('soldWord')} · {formatINR((dish.sold_qty || 0) * (dish.price_inr || 0))}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </>
  );
}
