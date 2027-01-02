import React from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { X, Printer, ShieldCheck, MapPin } from 'lucide-react';

export default function QrStandeeModal({ stall, onClose }) {
  if (!stall) return null;

  const stallUrl = `${window.location.origin}/stall/${stall.id}`;
  const topItems = (stall.items || []).slice(0, 3);

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="qr-print-backdrop fixed inset-0 z-50 flex items-center justify-center bg-pd-ink/60 p-3">
      <div className="relative max-h-[95vh] w-full max-w-[420px] overflow-y-auto rounded-3xl bg-pd-surface-lowest shadow-2xl">
        {/* Controls — hidden when printing */}
        <div className="no-print flex flex-wrap items-center justify-between gap-2 border-b border-pd-outline-variant px-4 py-3">
          <span className="text-xs font-bold uppercase tracking-wide text-pd-ink-muted">
            Printable A5 QR Standee
          </span>
          <div className="flex items-center gap-2">
            <button
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 rounded-full bg-pd-primary px-3.5 py-1.5 text-xs font-semibold text-pd-on-primary hover:bg-pd-primary-container"
            >
              <Printer className="h-3.5 w-3.5" /> Print / Save PDF
            </button>
            <button
              onClick={onClose}
              className="rounded-full p-1.5 text-pd-ink-muted hover:bg-pd-surface-low"
              aria-label="Close standee"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Printable A5 Standee Card — Styled after Stitch Vendor QR Standee Mockup */}
        <div className="qr-standee-card mx-auto bg-pd-surface-lowest p-3 text-center sm:p-5">
          <div className="rounded-3xl border border-pd-outline-variant bg-pd-bg p-4 sm:p-6">
            <h1 className="font-headline text-4xl font-extrabold tracking-tight text-pd-primary">
              ProtiDesk
            </h1>
            <p className="mt-1 font-headline text-base font-bold">
              <span className="text-pd-secondary">Gym Fuel.</span>{' '}
              <span className="text-pd-ink">Desk Ready.</span>
            </p>

            {/* Double-framed QR code matching Stitch acrylic standee */}
            <div className="mx-auto my-5 inline-flex rounded-[22px] border-[4px] border-pd-secondary bg-white p-1.5 shadow-sm">
              <div className="rounded-[16px] border-[4px] border-pd-primary-container bg-white p-3.5">
                <QRCodeSVG
                  value={stallUrl}
                  size={178}
                  level="H"
                  includeMargin={false}
                  fgColor="#261814"
                />
              </div>
            </div>

            <p className="font-headline text-lg font-extrabold leading-snug text-pd-primary">
              Scan for 10-Sec
              <br />
              Express Pickup
            </p>

            <div className="mt-3">
              <h2 className="font-headline text-base font-bold text-pd-ink">
                {stall.name}
              </h2>
              <p className="mt-0.5 flex items-center justify-center gap-1 text-xs text-pd-ink-muted">
                <MapPin className="h-3.5 w-3.5 shrink-0 text-pd-primary" /> {stall.landmark}
              </p>
              {stall.verifiedClean && (
                <div className="mt-2 inline-flex items-center gap-1 rounded-full bg-pd-secondary-container px-3 py-1 text-xs font-bold text-pd-on-secondary-container">
                  <ShieldCheck className="h-3.5 w-3.5" /> Verified Clean Stall
                </div>
              )}
            </div>

            {/* Top 3 Specials */}
            {topItems.length > 0 && (
              <div className="mt-4 rounded-2xl border border-pd-outline-variant bg-pd-surface-lowest p-3 text-left">
                <p className="mb-1 text-[10px] font-bold uppercase tracking-wider text-pd-secondary">
                  Fresh Daily Specials · ₹0 Delivery Fee
                </p>
                <div className="divide-y divide-pd-outline-variant/50">
                  {topItems.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between py-1.5 text-xs"
                    >
                      <span className="font-semibold text-pd-ink">{item.name}</span>
                      <span className="font-mono font-bold text-pd-primary tabular-nums">
                        ₹{item.price}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <p className="mt-3 text-[10px] font-semibold text-pd-ink-muted">
              Rushing to Office or Gym? Skip the Line · Pay directly via UPI
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
