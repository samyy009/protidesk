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
  updatePartnerOrderStatus,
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
  const { stall, bundle, setBundle, setHeaderActions } = useOutletContext();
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

  const handleTransition = async (orderId, nextDbStatus) => {
    setBusyId(orderId);
    setErrorMsg('');
    try {
      const updated = await updatePartnerOrderStatus(orderId, nextDbStatus);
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

  return (
    <>
      {errorMsg && <DataStateNotice type="error" title="Update failed" description={errorMsg} />}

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
                          onClick={() => handleTransition(ord.id, 'CANCELLED')}
                          className="rounded-full border border-light-error px-3 py-1.5 font-label text-label-md text-light-error hover:bg-light-error-container/30 disabled:opacity-50"
                        >
                          Reject
                        </button>
                        <button
                          type="button"
                          disabled={busyId === ord.id}
                          onClick={() => handleTransition(ord.id, 'ACCEPTED')}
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
                        onClick={() => handleTransition(ord.id, 'PREPPING')}
                        className="rounded-full bg-light-primary px-4 py-1.5 font-label text-label-md text-light-on-primary hover:opacity-90 disabled:opacity-50"
                      >
                        Start Preparing
                      </button>
                    )}
                    {label === 'Preparing' && (
                      <button
                        type="button"
                        disabled={busyId === ord.id}
                        onClick={() => handleTransition(ord.id, 'READY')}
                        className="rounded-full bg-light-primary px-4 py-1.5 font-label text-label-md text-light-on-primary hover:opacity-90 disabled:opacity-50"
                      >
                        Mark Ready
                      </button>
                    )}
                    {label === 'Ready for Pickup' && (
                      <button
                        type="button"
                        disabled={busyId === ord.id}
                        onClick={() => handleTransition(ord.id, 'PICKED_UP')}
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
