import React from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { X, Printer, ShieldCheck, MapPin } from 'lucide-react';

/**
 * Bulk Print All Stall QR Standees — outputs one crisp A5 standee per page.
 */
export default function BulkQrPrintModal({ stalls, onClose }) {
  if (!stalls || stalls.length === 0) return null;

  return (
    <div className="qr-print-backdrop fixed inset-0 z-50 flex items-center justify-center bg-pd-ink/60 p-3">
      <div className="relative max-h-[95vh] w-full max-w-2xl overflow-y-auto rounded-3xl bg-pd-surface-lowest shadow-2xl">
        <div className="no-print sticky top-0 z-10 flex items-center justify-between border-b border-pd-outline-variant bg-pd-surface-lowest px-5 py-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-wide text-pd-ink-muted">
              Bulk Print All QR Standees ({stalls.length} Stalls)
            </p>
            <p className="text-[11px] text-pd-ink-muted">
              Prints 1 A5 card per stall using browser print / Save as PDF.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-full bg-pd-primary px-4 py-1.5 text-xs font-semibold text-pd-on-primary hover:bg-pd-primary-container"
            >
              <Printer className="h-3.5 w-3.5" /> Print All ({stalls.length})
            </button>
            <button
              onClick={onClose}
              className="rounded-full p-1.5 text-pd-ink-muted hover:bg-pd-surface-low"
              aria-label="Close bulk print modal"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="qr-standee-card grid grid-cols-1 gap-5 bg-pd-surface-lowest p-5 sm:grid-cols-2 print:block print:p-0">
          {stalls.map((stall) => {
            const stallUrl = `${window.location.origin}/stall/${stall.id}`;
            const topItems = (stall.items || []).slice(0, 3);
            return (
              <div
                key={stall.id}
                className="rounded-3xl border border-pd-outline-variant bg-pd-bg p-5 text-center print:mb-0 print:rounded-2xl"
                style={{ pageBreakAfter: 'always', breakAfter: 'page' }}
              >
                <h2 className="font-headline text-3xl font-extrabold tracking-tight text-pd-primary">
                  ProtiDesk
                </h2>
                <p className="mt-0.5 font-headline text-sm font-bold">
                  <span className="text-pd-secondary">Gym Fuel.</span>{' '}
                  <span className="text-pd-ink">Desk Ready.</span>
                </p>

                <div className="mx-auto my-4 inline-flex rounded-[20px] border-[3px] border-pd-secondary bg-white p-1">
                  <div className="rounded-[15px] border-[3px] border-pd-primary-container bg-white p-2.5">
                    <QRCodeSVG
                      value={stallUrl}
                      size={140}
                      level="H"
                      includeMargin={false}
                      fgColor="#261814"
                    />
                  </div>
                </div>

                <p className="font-headline text-base font-extrabold text-pd-primary">
                  Scan for 10-Sec Express Pickup
                </p>
                <h3 className="mt-2 font-headline text-sm font-bold text-pd-ink">
                  {stall.name}
                </h3>
                <p className="mt-0.5 flex items-center justify-center gap-1 text-[11px] text-pd-ink-muted">
                  <MapPin className="h-3 w-3 shrink-0 text-pd-primary" /> {stall.landmark}
                </p>
                {stall.verifiedClean && (
                  <div className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-pd-secondary-container px-2.5 py-0.5 text-[10px] font-bold text-pd-on-secondary-container">
                    <ShieldCheck className="h-3 w-3" /> Verified Clean Stall
                  </div>
                )}

                {topItems.length > 0 && (
                  <div className="mt-3 rounded-xl border border-pd-outline-variant bg-pd-surface-lowest p-2.5 text-left">
                    {topItems.map((item) => (
                      <div
                        key={item.id}
                        className="flex items-center justify-between py-1 text-[11px]"
                      >
                        <span className="truncate font-semibold text-pd-ink">
                          {item.name}
                        </span>
                        <span className="ml-2 shrink-0 font-mono font-bold text-pd-primary tabular-nums">
                          ₹{item.price}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
