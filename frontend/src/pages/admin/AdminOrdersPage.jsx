import React, { useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { ReceiptText, X } from 'lucide-react';
import {
  DashboardLoading,
  DataStateNotice,
  EmptyStateCard,
} from '../../components/dashboard/DataStateNotice';
import {
  fetchAdminOrders,
  formatDateTime,
  formatINR,
  normalizeOrderStatus,
} from '../../services/dashboardService';

function badgeClass(label) {
  if (label === 'Completed' || label === 'Ready for Pickup' || label === 'Accepted') {
    return 'bg-fresh-tint text-light-primary';
  }
  if (label === 'Cancelled') {
    return 'bg-light-error-container text-light-on-error-container';
  }
  return 'bg-warm-tint text-light-secondary';
}

export default function AdminOrdersPage() {
  const { realtimeTick = 0 } = useOutletContext() || {};
  const [stalls, setStalls] = useState([]);
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [date, setDate] = useState('');
  const [stallId, setStallId] = useState('ALL');
  const [status, setStatus] = useState('ALL');
  const [selected, setSelected] = useState(null);

  const load = async (filters = { date, stallId, status }, { silent = false } = {}) => {
    if (!silent) setLoading(true);
    setErrorMsg('');
    try {
      const res = await fetchAdminOrders(filters);
      setStalls(res.stalls);
      setOrders(res.orders);
    } catch (err) {
      if (!silent) setErrorMsg(err.message || 'Could not load orders.');
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    load({ date, stallId, status }, { silent: realtimeTick > 0 });
  }, [realtimeTick]);

  const handleApply = (e) => {
    e.preventDefault();
    load({ date, stallId, status });
  };

  return (
    <>
      {errorMsg && <DataStateNotice type="error" title="Error loading orders" description={errorMsg} />}

      {/* Filter Bar */}
      <form
        onSubmit={handleApply}
        className="grid grid-cols-1 gap-gutter-md rounded-lg border border-light-outline-variant/60 bg-light-surface-container-lowest p-gutter-md shadow-sm sm:grid-cols-2 lg:grid-cols-4"
      >
        <label className="flex flex-col gap-1">
          <span className="font-label text-label-sm text-light-on-surface-variant">Order date</span>
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 font-body text-body-md text-light-on-surface focus:border-light-primary focus:outline-none focus:ring-2 focus:ring-light-primary/20"
          />
        </label>

        <label className="flex flex-col gap-1">
          <span className="font-label text-label-sm text-light-on-surface-variant">Stall</span>
          <select
            value={stallId}
            onChange={(e) => setStallId(e.target.value)}
            className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 font-body text-body-md text-light-on-surface focus:border-light-primary focus:outline-none focus:ring-2 focus:ring-light-primary/20"
          >
            <option value="ALL">All Stalls</option>
            {stalls.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-1">
          <span className="font-label text-label-sm text-light-on-surface-variant">Order status</span>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 font-body text-body-md text-light-on-surface focus:border-light-primary focus:outline-none focus:ring-2 focus:ring-light-primary/20"
          >
            <option value="ALL">All Statuses</option>
            <option value="PREPPING">Preparing</option>
            <option value="ACCEPTED">Accepted</option>
            <option value="READY">Ready for Pickup</option>
            <option value="PICKED_UP">Completed</option>
            <option value="CANCELLED">Cancelled</option>
          </select>
        </label>

        <div className="flex items-end">
          <button
            type="submit"
            className="w-full rounded-full bg-light-primary px-gutter-md py-2.5 font-label text-label-lg text-light-on-primary hover:bg-light-primary-container"
          >
            Apply Filters
          </button>
        </div>
      </form>

      {/* Orders Table */}
      {loading ? (
        <DashboardLoading label="Loading marketplace orders..." />
      ) : (
        <section className="overflow-hidden rounded-lg border border-light-outline-variant/60 bg-light-surface-container-lowest shadow-sm">
          {orders.length === 0 ? (
            <div className="p-gutter-md">
              <EmptyStateCard
                icon={ReceiptText}
                title="No orders match these filters"
                description="Try clearing the date or stall filter to view all marketplace orders."
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-light-surface-container bg-light-surface-container-low/60">
                    <th className="px-gutter-md py-3 font-label text-label-md text-light-on-surface-variant">Order ID</th>
                    <th className="px-gutter-md py-3 font-label text-label-md text-light-on-surface-variant">Buyer / Item</th>
                    <th className="px-gutter-md py-3 font-label text-label-md text-light-on-surface-variant">Partner / Stall</th>
                    <th className="px-gutter-md py-3 font-label text-label-md text-light-on-surface-variant">Amount</th>
                    <th className="px-gutter-md py-3 font-label text-label-md text-light-on-surface-variant">Status</th>
                    <th className="px-gutter-md py-3 font-label text-label-md text-light-on-surface-variant">Order Date</th>
                    <th className="px-gutter-md py-3 font-label text-label-md text-light-on-surface-variant">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-surface-container">
                  {orders.map((ord) => {
                    const label = normalizeOrderStatus(ord.status);
                    const total = (Number(ord.unit_price_inr) || 0) * (Number(ord.quantity) || 1);
                    return (
                      <tr key={ord.id}>
                        <td className="px-gutter-md py-3.5 font-mono text-mono-sm text-light-on-surface tabular-nums">
                          #{ord.pickup_code || String(ord.id).slice(0, 6)}
                        </td>
                        <td className="px-gutter-md py-3.5 font-body text-body-md text-light-on-surface">
                          {ord.buyer_name || ord.item_name}
                        </td>
                        <td className="px-gutter-md py-3.5 font-body text-body-md text-light-on-surface-variant">
                          {ord.stallName}
                        </td>
                        <td className="px-gutter-md py-3.5 font-body text-body-md text-light-on-surface tabular-nums">
                          {formatINR(total)}
                        </td>
                        <td className="px-gutter-md py-3.5">
                          <span className={`rounded-full px-2.5 py-0.5 font-label text-label-sm ${badgeClass(label)}`}>
                            {label}
                          </span>
                        </td>
                        <td className="px-gutter-md py-3.5 font-body text-body-sm text-light-on-surface-variant tabular-nums">
                          {formatDateTime(ord.created_at)}
                        </td>
                        <td className="px-gutter-md py-3.5">
                          <button
                            type="button"
                            onClick={() => setSelected(ord)}
                            className="rounded-full border border-light-outline-variant px-3 py-1.5 font-label text-label-sm text-light-primary hover:bg-fresh-tint"
                          >
                            View details
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-light-inverse-surface/50 p-4">
          <div className="w-full max-w-md rounded-xl border border-light-outline-variant/60 bg-light-surface-container-lowest p-gutter-lg shadow-xl">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="font-headline text-headline-md text-light-on-surface">
                  Pickup Code #{selected.pickup_code}
                </h2>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  {selected.stallName} · {formatDateTime(selected.created_at)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="rounded-full p-1.5 text-light-on-surface-variant hover:bg-light-surface-container-low"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <dl className="mt-4 space-y-2.5 rounded-lg bg-light-surface-container-low p-gutter-md">
              <div className="flex justify-between gap-2">
                <dt className="font-label text-label-sm text-light-on-surface-variant">Item</dt>
                <dd className="font-body text-body-md text-light-on-surface">
                  {selected.quantity || 1}x {selected.item_name}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="font-label text-label-sm text-light-on-surface-variant">Pickup Slot</dt>
                <dd className="font-mono text-mono-sm text-light-on-surface tabular-nums">{selected.slot_time}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="font-label text-label-sm text-light-on-surface-variant">Amount</dt>
                <dd className="font-label text-label-lg text-light-primary tabular-nums">
                  {formatINR((Number(selected.unit_price_inr) || 0) * (Number(selected.quantity) || 1))}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="font-label text-label-sm text-light-on-surface-variant">Status</dt>
                <dd className="font-label text-label-sm text-light-on-surface">
                  {normalizeOrderStatus(selected.status)}
                </dd>
              </div>
            </dl>
            <button
              type="button"
              onClick={() => setSelected(null)}
              className="btn-stitch-primary mt-5 w-full"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </>
  );
}
