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
    <div className="qr-print-backdrop fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-3">
      <div className="relative max-h-[95vh] w-full max-w-[420px] overflow-y-auto rounded-2xl bg-white shadow-2xl">
        {/* Top controls — hidden when printing */}
        <div className="no-print flex items-center justify-between border-b border-slate-100 px-4 py-3">
          <span className="text-xs font-bold uppercase tracking-wide text-slate-500">
            Printable A5 QR Standee
          </span>
          <div className="flex items-center gap-2">
            <button
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
            >
              <Printer className="h-3.5 w-3.5" /> Print / Save PDF
            </button>
            <button
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
              aria-label="Close standee"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Printable A5 Standee Card */}
        <div className="qr-standee-card mx-auto bg-white p-6 text-center">
          <div className="rounded-2xl border-4 border-emerald-600 bg-gradient-to-b from-emerald-50 via-white to-emerald-50/40 p-5">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-3 py-1 text-xs font-extrabold uppercase tracking-wider text-white">
              ProtiDesk
            </div>
            <p className="mt-1 text-xs font-bold tracking-wide text-emerald-700">
              Gym Fuel. Desk Ready.
            </p>

            <h2 className="mt-3 text-xl font-black leading-tight text-slate-900">
              {stall.name}
            </h2>
            <p className="mt-1 flex items-center justify-center gap-1 text-xs text-slate-500">
              <MapPin className="h-3.5 w-3.5 shrink-0" /> {stall.landmark}
            </p>

            {stall.verifiedClean && (
              <div className="mt-2 inline-flex items-center gap-1 rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-800">
                <ShieldCheck className="h-4 w-4" /> Verified Clean Stall
              </div>
            )}

            {/* Scannable QR Code */}
            <div className="mx-auto my-4 inline-flex flex-col items-center rounded-2xl border-2 border-dashed border-emerald-300 bg-white p-4 shadow-sm">
              <QRCodeSVG
                value={stallUrl}
                size={188}
                level="H"
                includeMargin={false}
                fgColor="#064e3b"
              />
              <p className="mt-2 max-w-[200px] truncate text-[10px] font-medium text-slate-400">
                {stallUrl}
              </p>
            </div>

            <p className="rounded-xl bg-slate-900 px-3 py-2 text-xs font-extrabold leading-snug text-white">
              Rushing to Office or Gym? Scan to Pre-Order &amp; Skip the Line — ₹0 Delivery Fee!
            </p>

            {/* Top 3 Menu Items */}
            {topItems.length > 0 && (
              <div className="mt-4 rounded-xl border border-slate-200 bg-white p-3 text-left">
                <p className="mb-1.5 text-[10px] font-extrabold uppercase tracking-wider text-emerald-700">
                  Fresh Daily Specials
                </p>
                <div className="divide-y divide-slate-100">
                  {topItems.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between py-1.5 text-xs"
                    >
                      <span className="font-semibold text-slate-800">{item.name}</span>
                      <span className="font-black text-emerald-700">₹{item.price}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <p className="mt-3 text-[11px] font-semibold text-slate-500">
              Pay directly via UPI at pickup • Zero middleman fees
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
