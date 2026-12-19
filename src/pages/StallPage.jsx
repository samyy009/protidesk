import React from 'react';
import { useParams, Link } from 'react-router-dom';
import { ArrowLeft, QrCode } from 'lucide-react';
import BuyerApp from './BuyerApp';

export default function StallPage(props) {
  const { id } = useParams();
  const stall = props.stalls.find((s) => s.id === id);

  if (!stall) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm">
        <p className="text-base font-bold text-slate-900">Stall not found</p>
        <p className="mt-1 text-xs text-slate-500">
          This QR standee may be outdated or removed.
        </p>
        <Link
          to="/"
          className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-bold text-white"
        >
          <ArrowLeft className="h-4 w-4" /> Browse Nearby Stalls
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2">
        <Link
          to="/"
          className="inline-flex items-center gap-1 text-xs font-bold text-emerald-800 hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> All Stalls
        </Link>
        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
          <QrCode className="h-3.5 w-3.5" /> Direct QR Standee View
        </span>
      </div>

      <BuyerApp {...props} focusStallId={id} />
    </div>
  );
}
