import React, { useEffect, useMemo, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { ReceiptText, Search } from 'lucide-react';
import {
  DataStateNotice,
  EmptyStateCard,
} from '../../components/dashboard/DataStateNotice';
import {
  formatDateTime,
  formatINR,
  normalizeOrderStatus,
  rejectPartnerOrderAtomic,
  updatePartnerOrderStatus,
  verifyPartnerOrderUpiPayment,
} from '../../services/dashboardService';

const STATUS_TABS = [
  'All Orders',
  'New Order',
  'Accepted',
  'Preparing',
  'Ready for Pickup',
  'Completed',
  'Cancelled',
];

function badgeStyle(label) {
  if (label === 'Accepted' || label === 'Ready for Pickup') {
    return 'bg-fresh-tint text-light-primary';
  }
  if (label === 'New Order' || label === 'Preparing') {
    return 'bg-warm-tint text-light-secondary';
  }
  if (label === 'Cancelled') {
    return 'bg-light-error-container text-light-on-error-container';
  }
  return 'bg-light-surface-container text-light-on-surface-variant';
}

export default function PartnerOrdersPage() {
  const { stall, bundle, setBundle, reload, setHeaderActions } = useOutletContext();
  const [activeTab, setActiveTab] = useState('All Orders');
  const [query, setQuery] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    setHeaderActions?.(
      <span
        className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 font-label text-label-md ${
          stall.is_open ? 'bg-fresh-tint text-light-primary' : 'bg-warm-tint text-light-secondary'
        }`}
      >
        <span
          className={`h-2 w-2 rounded-full ${
            stall.is_open ? 'bg-light-primary' : 'bg-light-secondary'
          }`}
        />
        <span>{stall.is_open ? 'Stall Open' : 'Stall Paused'}</span>
      </span>
    );
    return () => setHeaderActions?.(null);
  }, [stall.is_open, setHeaderActions]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return bundle.orders.filter((ord) => {
      const label = normalizeOrderStatus(ord.status);
      const matchTab = activeTab === 'All Orders' || label === activeTab;
      const matchText =
        !q ||
        `${ord.pickup_code} ${ord.buyer_name || ''} ${ord.item_name} ${ord.id}`
          .toLowerCase()
          .includes(q);
      return matchTab && matchText;
    });
  }, [bundle.orders, activeTab, query]);

  const batchSummary = useMemo(() => {
    const groups = new Map();
    bundle.orders
      .filter((o) => !['PICKED_UP', 'COMPLETED', 'CANCELLED'].includes(String(o.status).toUpperCase()))
      .forEach((o) => {
        const slot = o.slot_time || 'Unscheduled';
        if (!groups.has(slot)) groups.set(slot, { slot, totalQty: 0, items: new Map() });
        const g = groups.get(slot);
        const qty = Number(o.quantity) || 1;
        g.totalQty += qty;
        const modLabel =
          Array.isArray(o.customizations) && o.customizations.length > 0
            ? ` (${o.customizations.join(', ')})`
            : '';
        const key = `${o.item_name}${modLabel}`;
        g.items.set(key, (g.items.get(key) || 0) + qty);
      });
    return [...groups.values()].sort((a, b) => a.slot.localeCompare(b.slot));
  }, [bundle.orders]);

  const handleTransition = async (orderId, nextDbStatus, currentStatus) => {
    setBusyId(orderId);
    setErrorMsg('');
    try {
      if (nextDbStatus === 'CANCELLED') {
        const res = await rejectPartnerOrderAtomic(orderId);
        setBundle((prev) => ({
          ...prev,
          orders: prev.orders.map((o) => (o.id === orderId ? { ...o, status: 'CANCELLED' } : o)),
        }));
        if (res?.restored_qty > 0 && reload) await reload();
        return;
      }
      const updated = await updatePartnerOrderStatus(orderId, nextDbStatus, currentStatus);
      setBundle((prev) => ({
        ...prev,
        orders: prev.orders.map((o) => (o.id === orderId ? { ...o, ...updated } : o)),
      }));
    } catch (err) {
      setErrorMsg(err.message || 'Could not update order status.');
    } finally {
      setBusyId(null);
    }
  };

  const handleVerifyPayment = async (ord) => {
    const utr = window.prompt('Enter optional UPI UTR / Ref number (6–32 chars), or leave blank:', '');
    if (utr === null) return;
    setBusyId(ord.id);
    setErrorMsg('');
    try {
      const res = await verifyPartnerOrderUpiPayment(ord.id, utr);
      setBundle((prev) => ({
        ...prev,
        orders: prev.orders.map((o) =>
          o.id === ord.id
            ? {
                ...o,
                payment_status: 'PAID',
                payment_utr: res?.payment_utr || o.payment_utr || null,
                payment_verified_at: res?.verified_at || new Date().toISOString(),
              }
            : o
        ),
      }));
    } catch (err) {
      setErrorMsg(err.message || 'Could not verify UPI payment.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <>
      {errorMsg && <DataStateNotice type="error" title="Update failed" description={errorMsg} />}

      {/* Batch-Prep Summary by Pickup Slot */}
      {batchSummary.length > 0 && (
        <section className="rounded-lg border border-light-primary/25 bg-fresh-tint/45 p-gutter-md">
          <p className="mb-2 font-label text-label-md uppercase tracking-wide text-light-primary">
            Batch-Prep Summary (Active Slots)
          </p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {batchSummary.map((slotGroup) => (
              <div
                key={slotGroup.slot}
                className="rounded-md bg-light-surface-container-lowest p-3 shadow-sm"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-mono-sm font-semibold text-light-on-surface">
                    {slotGroup.slot}
                  </span>
                  <span className="rounded-full bg-fresh-tint px-2 py-0.5 font-label text-label-sm text-light-primary tabular-nums">
                    {slotGroup.totalQty} tray{slotGroup.totalQty === 1 ? '' : 's'}
                  </span>
                </div>
                <p className="mt-1 font-body text-body-sm text-light-on-surface-variant">
                  {[...slotGroup.items.entries()].map(([name, qty]) => `${qty}× ${name}`).join(' · ')}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Filter Tabs & Search */}
      <div className="flex flex-col justify-between gap-gutter-md md:flex-row md:items-center">
        <div className="no-scrollbar flex items-center gap-2 overflow-x-auto pb-1">
          {STATUS_TABS.map((tab) => {
            const active = activeTab === tab;
            return (
              <button
                key={tab}
                type="button"
                onClick={() => setActiveTab(tab)}
                className={`whitespace-nowrap rounded-full px-3.5 py-2 font-label text-label-md transition-colors ${
                  active
                    ? 'bg-light-primary text-light-on-primary'
                    : 'border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface-variant hover:bg-light-surface-container-low'
                }`}
              >
                {tab === 'All Orders' ? `All Orders (${bundle.orders.length})` : tab}
              </button>
            );
          })}
        </div>

        <div className="relative w-full shrink-0 md:w-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-light-on-surface-variant" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search pickup code or buyer..."
            className="w-full rounded-md border border-light-outline-variant bg-light-surface-container-lowest py-2 pl-9 pr-3 font-body text-body-md text-light-on-surface focus:border-light-primary focus:outline-none focus:ring-2 focus:ring-light-primary/20"
          />
        </div>
      </div>

      {/* Orders Grid */}
      {filtered.length === 0 ? (
        <EmptyStateCard
          icon={ReceiptText}
          title="No orders found"
          description="Incoming pickup orders for your stall will appear here in real time."
        />
      ) : (
        <section aria-label="Orders list" className="grid grid-cols-1 gap-gutter-md md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((ord) => {
            const label = normalizeOrderStatus(ord.status);
            const total = (Number(ord.unit_price_inr) || 0) * (Number(ord.quantity) || 1);
            const isHighlighted = label === 'New Order';
            const isReady = label === 'Ready for Pickup';

            return (
              <article
                key={ord.id}
                className={`flex flex-col justify-between gap-gutter-md rounded-lg border bg-light-surface-container-lowest p-gutter-md shadow-sm ${
                  isHighlighted
                    ? 'border-warm-orange/50'
                    : isReady
                    ? 'border-light-primary/40'
                    : label === 'Cancelled'
                    ? 'border-light-outline-variant/60 opacity-80'
                    : 'border-light-outline-variant/60'
                }`}
              >
                <div className="flex flex-col gap-gutter-sm">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className={`rounded-sm px-2.5 py-1 font-mono text-mono-sm tabular-nums ${
                          isReady
                            ? 'bg-fresh-tint text-light-primary'
                            : 'bg-light-surface-container text-light-on-surface'
                        }`}
                      >
                        #{ord.pickup_code}
                      </span>
                      <span className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
                        {formatDateTime(ord.created_at)}
                      </span>
                    </div>
                    <span className={`rounded-full px-2.5 py-0.5 font-label text-label-sm ${badgeStyle(label)}`}>
                      {label}
                    </span>
                  </div>

                  <div className="pt-1">
                    <p className="font-headline text-title-md text-light-on-surface">
                      {ord.buyer_name || 'Walk-in / App Buyer'}
                    </p>
                    <p className="font-body text-body-sm text-light-on-surface-variant">
                      {ord.payment_method || 'UPI'} · Slot {ord.slot_time}
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      {ord.payment_status === 'PAID' ? (
                        <span className="rounded-full bg-fresh-tint px-2 py-0.5 font-label text-label-sm text-light-primary">
                          Verified Paid{ord.payment_utr ? ` · ${ord.payment_utr}` : ''}
                        </span>
                      ) : ord.payment_status === 'CLAIMED_PAID' || ord.payment_status === 'UPI_CLAIMED' ? (
                        <span className="rounded-full bg-warm-tint px-2 py-0.5 font-label text-label-sm text-light-secondary">
                          Buyer Claimed Paid
                        </span>
                      ) : (
                        <span className="rounded-full bg-light-surface-container px-2 py-0.5 font-label text-label-sm text-light-on-surface-variant">
                          Pay at Pickup
                        </span>
                      )}
                      {label !== 'Cancelled' && ord.payment_status !== 'PAID' && (
                        <button
                          type="button"
                          disabled={busyId === ord.id}
                          onClick={() => handleVerifyPayment(ord)}
                          className="font-label text-label-sm text-light-primary hover:underline disabled:opacity-50"
                        >
                          Verify Paid
                        </button>
                      )}
                    </div>
                  </div>

                  <ul className="flex flex-col gap-1 border-t border-light-surface-container pt-2 font-body text-body-md text-light-on-surface">
                    <li className="flex justify-between gap-2">
                      <span>
                        {ord.quantity || 1}x {ord.item_name}
                      </span>
                      <span className="tabular-nums">{formatINR(total)}</span>
                    </li>
                    {Array.isArray(ord.customizations) && ord.customizations.length > 0 && (
                      <li className="font-body text-body-sm text-light-on-surface-variant">
                        Note: {ord.customizations.join(', ')}
                      </li>
                    )}
                  </ul>
                </div>

                <div className="flex items-center justify-between gap-2 border-t border-light-surface-container pt-3">
                  <span className="font-headline text-title-md text-light-on-surface tabular-nums">
                    {formatINR(total)}
                  </span>
                  <div className="flex items-center gap-2">
                    {label === 'New Order' && (
                      <>
                        <button
                          type="button"
                          disabled={busyId === ord.id}
                          onClick={() => handleTransition(ord.id, 'CANCELLED', ord.status)}
                          className="rounded-full border border-light-error px-3 py-1.5 font-label text-label-md text-light-error hover:bg-light-error-container/30 disabled:opacity-50"
                        >
                          Reject &amp; Restore
                        </button>
                        <button
                          type="button"
                          disabled={busyId === ord.id}
                          onClick={() => handleTransition(ord.id, 'ACCEPTED', ord.status)}
                          className="rounded-full bg-light-primary px-4 py-1.5 font-label text-label-md text-light-on-primary hover:opacity-90 disabled:opacity-50"
                        >
                          Accept
                        </button>
                      </>
                    )}
                    {label === 'Accepted' && (
                      <button
                        type="button"
                        disabled={busyId === ord.id}
                        onClick={() => handleTransition(ord.id, 'PREPPING', ord.status)}
                        className="rounded-full bg-light-primary px-4 py-1.5 font-label text-label-md text-light-on-primary hover:opacity-90 disabled:opacity-50"
                      >
                        Start Preparing
                      </button>
                    )}
                    {label === 'Preparing' && (
                      <button
                        type="button"
                        disabled={busyId === ord.id}
                        onClick={() => handleTransition(ord.id, 'READY', ord.status)}
                        className="rounded-full bg-light-primary px-4 py-1.5 font-label text-label-md text-light-on-primary hover:opacity-90 disabled:opacity-50"
                      >
                        Mark Ready
                      </button>
                    )}
                    {label === 'Ready for Pickup' && (
                      <button
                        type="button"
                        disabled={busyId === ord.id}
                        onClick={() => handleTransition(ord.id, 'PICKED_UP', ord.status)}
                        className="rounded-full bg-light-primary px-4 py-1.5 font-label text-label-md text-light-on-primary hover:opacity-90 disabled:opacity-50"
                      >
                        Complete Pickup
                      </button>
                    )}
                    {label === 'Completed' && (
                      <span className="font-label text-label-md text-light-primary">Handed over</span>
                    )}
                    {label === 'Cancelled' && (
                      <span className="font-label text-label-md text-light-on-surface-variant">Cancelled</span>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </section>
      )}
    </>
  );
}
