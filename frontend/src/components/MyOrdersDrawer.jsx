import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  MessageCircle,
  ReceiptText,
  Smartphone,
  X,
  Zap,
} from 'lucide-react';

export default function MyOrdersDrawer({
  isOpen,
  onClose,
  orders = [],
  stalls = [],
  onTwoMinsAway,
  onOpenUpi,
  buildWhatsAppLink,
}) {
  if (!isOpen) return null;

  const activeOrders = orders.filter(
    (o) => !['PICKED_UP', 'COMPLETED', 'CANCELLED'].includes(String(o.status).toUpperCase())
  );
  const pastOrders = orders.filter((o) =>
    ['PICKED_UP', 'COMPLETED', 'CANCELLED'].includes(String(o.status).toUpperCase())
  );

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-light-on-surface/40 backdrop-blur-[1px]">
      <div
        className="absolute inset-0"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        aria-label="My Orders"
        className="relative z-10 flex h-full w-full max-w-md flex-col bg-light-surface shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-light-outline-variant/60 bg-light-surface-container-lowest px-gutter-md py-gutter-md">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-fresh-tint text-light-primary">
              <ReceiptText className="h-5 w-5" />
            </span>
            <div>
              <h2 className="font-headline text-title-lg text-light-on-surface">
                My Orders
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
                {activeOrders.length} active pickup{activeOrders.length === 1 ? '' : 's'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-2 text-light-on-surface-variant hover:bg-light-surface-container-low"
            aria-label="Close orders drawer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 space-y-gutter-lg overflow-y-auto p-gutter-md">
          {activeOrders.length === 0 ? (
            <div className="rounded-xl border border-light-outline-variant/60 bg-light-surface-container-lowest p-gutter-lg text-center">
              <p className="font-headline text-title-lg text-light-on-surface">
                No active orders right now
              </p>
              <p className="mt-1 font-body text-body-sm text-light-on-surface-variant">
                Add a fresh bowl from nearby stalls or reorder from My Usual Routine.
              </p>
            </div>
          ) : (
            <div className="space-y-gutter-md">
              <p className="font-label text-label-md uppercase tracking-wide text-light-on-surface-variant">
                Active Express Pickups
              </p>
              {activeOrders.map((order) => {
                const stall = stalls.find((s) => s.id === order.stallId);
                const emergency = Boolean(stall?.emergencyClosed);
                const amount =
                  (order.unitPrice || stall?.items?.[0]?.price || 50) *
                  (order.qty || 1);

                return (
                  <div
                    key={order.id}
                    className={`rounded-xl border p-gutter-md shadow-sm ${
                      emergency
                        ? 'border-light-error bg-light-error-container text-light-on-error-container'
                        : 'border-light-primary/25 bg-light-surface-container-lowest text-light-on-surface'
                    }`}
                  >
                    {emergency && (
                      <p className="mb-2 flex items-center gap-1.5 rounded-full bg-light-error px-3 py-1 font-label text-label-sm text-white">
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                        Stall emergency closed — please do not travel.
                      </p>
                    )}

                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <span className="font-label text-label-sm uppercase tracking-wide text-light-primary">
                          Pickup Code
                        </span>
                        <p className="font-mono text-2xl font-semibold tracking-wider text-light-on-surface tabular-nums">
                          #{order.code}
                        </p>
                        <p className="mt-1 font-body text-body-md font-medium text-light-on-surface">
                          {order.qty || 1}x {order.itemName}
                        </p>
                        <p className="font-body text-body-sm text-light-on-surface-variant">
                          {stall?.name || 'Local Stall'} · Slot {order.slot}
                        </p>
                        {order.customizations?.length > 0 && (
                          <p className="mt-0.5 font-body text-body-sm text-light-outline">
                            {order.customizations.join(', ')}
                          </p>
                        )}
                        {order.isLocalPreview && (
                          <span className="mt-1 inline-flex rounded-full bg-warm-tint px-2 py-0.5 font-label text-label-sm text-light-secondary">
                            Local Preview · Sign in to sync
                          </span>
                        )}
                        {!order.isLocalPreview && order.paymentStatus === 'PAID' && (
                          <span className="mt-1 inline-flex rounded-full bg-fresh-tint px-2 py-0.5 font-label text-label-sm text-light-primary">
                            Verified Paid{order.paymentUtr ? ` · ${order.paymentUtr}` : ''}
                          </span>
                        )}
                        {!order.isLocalPreview &&
                          (order.paymentStatus === 'CLAIMED_PAID' ||
                            order.paymentStatus === 'UPI_CLAIMED') && (
                            <span className="mt-1 inline-flex rounded-full bg-warm-tint px-2 py-0.5 font-label text-label-sm text-light-secondary">
                              Payment Claimed · Pending Vendor Verify
                            </span>
                          )}
                      </div>

                      <span
                        className={
                          order.status === 'READY'
                            ? 'badge-stitch-success shrink-0'
                            : 'badge-stitch-warning shrink-0'
                        }
                      >
                        <Clock className="h-3.5 w-3.5" />
                        {order.status === 'READY'
                          ? 'Ready'
                          : order.status === 'ACCEPTED'
                          ? 'Accepted'
                          : order.status === 'NEW'
                          ? 'New'
                          : 'Prepping'}
                      </span>
                    </div>

                    <div className="mt-3 flex flex-wrap gap-2 border-t border-light-surface-container pt-3">
                      <button
                        type="button"
                        disabled={order.twoMinsAway || emergency}
                        onClick={() => onTwoMinsAway?.(order.id)}
                        className={`flex-1 ${
                          order.twoMinsAway
                            ? 'badge-stitch-success justify-center py-2'
                            : 'btn-stitch-primary py-2 text-label-md'
                        }`}
                      >
                        <Zap className="h-3.5 w-3.5" />
                        {order.twoMinsAway ? 'Vendor Pinged!' : "I'm 2 Mins Away"}
                      </button>

                      {stall && (
                        <>
                          <button
                            type="button"
                            onClick={() => onOpenUpi?.({ order, stall, amount })}
                            className="btn-stitch-tertiary px-3.5 py-2 text-label-md"
                          >
                            <Smartphone className="h-3.5 w-3.5" />
                            Pay ₹{amount}
                          </button>
                          <a
                            href={buildWhatsAppLink(stall, order)}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center justify-center rounded-full border border-light-outline-variant bg-light-surface-container-low px-3 py-2 font-label text-label-md text-light-on-surface hover:bg-fresh-tint"
                            title="Send pickup code on WhatsApp"
                          >
                            <MessageCircle className="h-4 w-4 text-light-primary" />
                          </a>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {pastOrders.length > 0 && (
            <div className="space-y-2.5">
              <p className="font-label text-label-md uppercase tracking-wide text-light-on-surface-variant">
                Recent History
              </p>
              {pastOrders.slice(0, 6).map((order) => {
                const stall = stalls.find((s) => s.id === order.stallId);
                return (
                  <div
                    key={order.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-light-outline-variant/50 bg-light-surface-container-lowest p-3"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-body text-body-md font-medium text-light-on-surface">
                        {order.itemName}
                      </p>
                      <p className="truncate font-body text-body-sm text-light-on-surface-variant tabular-nums">
                        {stall?.name || 'Local Stall'} · #{order.code}
                      </p>
                    </div>
                    <span className="inline-flex shrink-0 items-center gap-1 font-label text-label-sm text-light-on-surface-variant">
                      <CheckCircle2 className="h-3.5 w-3.5 text-light-primary" />
                      {order.status === 'CANCELLED' ? 'Cancelled' : 'Picked up'}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
