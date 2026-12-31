import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { AlertTriangle, Ban, CheckCircle2, Package, RefreshCw } from 'lucide-react';
import {
  DataStateNotice,
  EmptyStateCard,
} from '../../components/dashboard/DataStateNotice';
import {
  adjustPartnerMenuStockAtomic,
  archiveAndResetMorningStock,
} from '../../services/dashboardService';
import { enqueueOfflineAction } from '../../services/offlineSync';

function getStockStatus(qty) {
  if (qty <= 0) return 'Out of Stock';
  if (qty < 5) return 'Low Stock';
  return 'In Stock';
}

export default function PartnerInventoryPage() {
  const { stall, bundle, setBundle, setHeaderActions, setOfflineQueueCount } = useOutletContext();
  const [filter, setFilter] = useState('ALL');
  const [busyId, setBusyId] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');

  const menuItemsRef = useRef(bundle.menuItems);
  menuItemsRef.current = bundle.menuItems;

  const handleResetMorningStock = useCallback(async () => {
    if (!window.confirm('Archive today\'s prepared/sold stats to seasonal logs and reset stock from prepared quantities (minus walk-in buffer)?')) return;
    setErrorMsg('');
    try {
      const { loggedCount, updates } = await archiveAndResetMorningStock(
        stall.id,
        menuItemsRef.current,
        stall.rain_mode === 'PAUSED_RAIN' ? 'RAIN' : 'CLEAR'
      );
      setBundle((prev) => ({
        ...prev,
        menuItems: prev.menuItems.map((m) => updates.find((u) => u.id === m.id) || m),
      }));
      if (loggedCount > 0) {
        setErrorMsg('');
      }
    } catch (err) {
      setErrorMsg(err.message || 'Could not archive & reset morning stock.');
    }
  }, [setBundle, stall.id, stall.rain_mode]);

  useEffect(() => {
    setHeaderActions?.(
      <button
        type="button"
        onClick={handleResetMorningStock}
        className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-light-primary px-4 py-2 font-label text-label-md text-light-on-primary hover:opacity-90"
      >
        <RefreshCw className="h-[18px] w-[18px]" />
        <span className="hidden sm:inline">Reset Morning Stock</span>
      </button>
    );
    return () => setHeaderActions?.(null);
  }, [handleResetMorningStock, setHeaderActions]);

  const counts = useMemo(() => {
    let inStock = 0;
    let low = 0;
    let out = 0;
    bundle.menuItems.forEach((m) => {
      const s = getStockStatus(m.daily_stock || 0);
      if (s === 'In Stock') inStock++;
      else if (s === 'Low Stock') low++;
      else out++;
    });
    return { inStock, low, out };
  }, [bundle.menuItems]);

  const filtered = useMemo(() => {
    if (filter === 'ALL') return bundle.menuItems;
    return bundle.menuItems.filter((m) => getStockStatus(m.daily_stock || 0) === filter);
  }, [bundle.menuItems, filter]);

  const handleAdjust = async (item, delta) => {
    setBusyId(item.id);
    setErrorMsg('');
    const nextStock = Math.max(0, (item.daily_stock || 0) + delta);
    setBundle((prev) => ({
      ...prev,
      menuItems: prev.menuItems.map((m) => (m.id === item.id ? { ...m, daily_stock: nextStock } : m)),
    }));
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      const q = enqueueOfflineAction({ type: 'STOCK_UPDATE', itemId: item.id, delta });
      setOfflineQueueCount?.(q.length);
      setBusyId(null);
      return;
    }
    try {
      const res = await adjustPartnerMenuStockAtomic(item.id, delta);
      if (typeof res?.daily_stock === 'number') {
        setBundle((prev) => ({
          ...prev,
          menuItems: prev.menuItems.map((m) =>
            m.id === item.id ? { ...m, daily_stock: res.daily_stock } : m
          ),
        }));
      }
    } catch (err) {
      if (err?.code === 'MIGRATION_REQUIRED') {
        setErrorMsg(err.message);
        setBusyId(null);
        return;
      }
      const q = enqueueOfflineAction({ type: 'STOCK_UPDATE', itemId: item.id, delta });
      setOfflineQueueCount?.(q.length);
      setErrorMsg(`${err.message || 'Weak signal'} — queued locally for conflict-free delta sync.`);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <>
      {errorMsg && <DataStateNotice type="error" title="Stock update failed" description={errorMsg} />}

      {/* Summary Cards */}
      <section aria-label="Stock summary" className="grid grid-cols-1 gap-gutter-md sm:grid-cols-3">
        <article className="flex items-center justify-between rounded-lg border border-light-outline-variant/60 bg-light-surface-container-lowest p-gutter-md shadow-sm">
          <div>
            <span className="font-label text-label-md text-light-on-surface-variant">In Stock</span>
            <p className="mt-1 font-headline text-headline-lg-mobile text-light-primary tabular-nums md:text-headline-lg">
              {counts.inStock} Dishes
            </p>
          </div>
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-fresh-tint text-light-primary">
            <CheckCircle2 className="h-5 w-5" />
          </span>
        </article>
        <article className="flex items-center justify-between rounded-lg border border-light-outline-variant/60 bg-light-surface-container-lowest p-gutter-md shadow-sm">
          <div>
            <span className="font-label text-label-md text-light-on-surface-variant">Low Stock (&lt;5 left)</span>
            <p className="mt-1 font-headline text-headline-lg-mobile text-light-secondary tabular-nums md:text-headline-lg">
              {counts.low} Dishes
            </p>
          </div>
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-warm-tint text-light-secondary">
            <AlertTriangle className="h-5 w-5" />
          </span>
        </article>
        <article className="flex items-center justify-between rounded-lg border border-light-outline-variant/60 bg-light-surface-container-lowest p-gutter-md shadow-sm">
          <div>
            <span className="font-label text-label-md text-light-on-surface-variant">Out of Stock</span>
            <p className="mt-1 font-headline text-headline-lg-mobile text-light-error tabular-nums md:text-headline-lg">
              {counts.out} Dishes
            </p>
          </div>
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-light-error-container text-light-on-error-container">
            <Ban className="h-5 w-5" />
          </span>
        </article>
      </section>

      {/* Stock Table */}
      <section className="overflow-hidden rounded-lg border border-light-outline-variant/60 bg-light-surface-container-lowest shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-gutter-sm border-b border-light-surface-container p-gutter-md">
          <h2 className="font-headline text-title-lg text-light-on-surface">
            Portion Stock Tracker
          </h2>
          <div className="flex items-center gap-2">
            {['ALL', 'Low Stock', 'Out of Stock'].map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFilter(f)}
                className={`rounded-full px-3 py-1.5 font-label text-label-md ${
                  filter === f
                    ? 'bg-light-primary text-light-on-primary'
                    : 'bg-light-surface-container-low text-light-on-surface-variant'
                }`}
              >
                {f === 'ALL' ? 'All' : f}
              </button>
            ))}
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="p-gutter-md">
            <EmptyStateCard
              icon={Package}
              title="No matching inventory items"
              description="Add menu items to start tracking live portion quantities."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead className="bg-light-surface-container-low font-label text-label-md text-light-on-surface-variant">
                <tr>
                  <th className="px-gutter-md py-3">Item</th>
                  <th className="px-gutter-md py-3">Prepared</th>
                  <th className="px-gutter-md py-3">Buffer</th>
                  <th className="px-gutter-md py-3">Sold</th>
                  <th className="px-gutter-md py-3">Remaining</th>
                  <th className="px-gutter-md py-3">Status</th>
                  <th className="px-gutter-md py-3 text-right">Quick Adjust</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-surface-container">
                {filtered.map((item) => {
                  const qty = item.daily_stock || 0;
                  const status = getStockStatus(qty);
                  return (
                    <tr key={item.id}>
                      <td className="px-gutter-md py-3.5">
                        <p className="font-label text-label-lg text-light-on-surface">{item.name}</p>
                        <p className="font-body text-body-sm text-light-on-surface-variant">
                          {item.category || 'Sprouts & Salads'}
                        </p>
                      </td>
                      <td className="px-gutter-md py-3.5 font-body text-body-md tabular-nums">
                        {item.prepared_qty || 0}
                      </td>
                      <td className="px-gutter-md py-3.5 font-body text-body-md text-light-on-surface-variant tabular-nums">
                        {item.walk_in_buffer || 0}
                      </td>
                      <td className="px-gutter-md py-3.5 font-body text-body-md tabular-nums">
                        {item.sold_qty || 0}
                      </td>
                      <td className="px-gutter-md py-3.5">
                        <span
                          className={`font-label text-label-lg tabular-nums ${
                            status === 'Out of Stock'
                              ? 'text-light-error'
                              : status === 'Low Stock'
                              ? 'text-light-secondary'
                              : 'text-light-on-surface'
                          }`}
                        >
                          {qty}
                        </span>
                      </td>
                      <td className="px-gutter-md py-3.5">
                        <span
                          className={`rounded-full px-2.5 py-0.5 font-label text-label-sm ${
                            status === 'Out of Stock'
                              ? 'bg-light-error-container text-light-on-error-container'
                              : status === 'Low Stock'
                              ? 'bg-warm-tint text-light-secondary'
                              : 'bg-fresh-tint text-light-primary'
                          }`}
                        >
                          {status}
                        </span>
                      </td>
                      <td className="px-gutter-md py-3.5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={busyId === item.id || qty <= 0}
                            onClick={() => handleAdjust(item, -1)}
                            className="h-8 w-8 rounded-full border border-light-outline-variant font-label text-label-lg hover:bg-light-surface-container-low disabled:opacity-40"
                          >
                            -1
                          </button>
                          <button
                            type="button"
                            disabled={busyId === item.id}
                            onClick={() => handleAdjust(item, 5)}
                            className="h-8 rounded-full bg-fresh-tint px-3 font-label text-label-md text-light-primary hover:opacity-90 disabled:opacity-40"
                          >
                            +5
                          </button>
                          {qty > 0 && (
                            <button
                              type="button"
                              disabled={busyId === item.id}
                              onClick={() => handleAdjust(item, -qty)}
                              className="h-8 rounded-full bg-light-error-container px-2.5 font-label text-label-sm text-light-on-error-container hover:opacity-90 disabled:opacity-40"
                            >
                              Out
                            </button>
                          )}
                        </div>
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
