import React from 'react';
import { useParams, Link } from 'react-router-dom';
import { ArrowLeft, QrCode } from 'lucide-react';
import BuyerApp from './BuyerApp';

export default function StallPage(props) {
  const { id } = useParams();
  const stall = props.stalls.find((s) => s.id === id);

  if (!stall) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-light-surface p-gutter-md">
        <div className="w-full max-w-sm rounded-xl border border-light-outline-variant/60 bg-light-surface-container-lowest p-gutter-xl text-center shadow-sm">
          <p className="font-headline text-title-lg text-light-on-surface">
            Stall not found
          </p>
          <p className="mt-1 font-body text-body-sm text-light-on-surface-variant">
            This QR standee may be outdated or removed.
          </p>
          <Link to="/marketplace" className="btn-stitch-primary mt-4">
            <ArrowLeft className="h-4 w-4" /> Browse Nearby Stalls
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-light-surface">
      <div className="border-b border-light-outline-variant/50 bg-fresh-tint/60">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-page-margin py-2 md:px-gutter-lg">
          <Link
            to="/marketplace"
            className="inline-flex items-center gap-1.5 font-label text-label-md text-light-primary hover:underline"
          >
            <ArrowLeft className="h-4 w-4" /> All Stalls
          </Link>
          <span className="inline-flex items-center gap-1 font-label text-label-sm text-light-primary">
            <QrCode className="h-3.5 w-3.5" /> Stall Menu &amp; Pickup
          </span>
        </div>
      </div>

      <BuyerApp {...props} focusStallId={id} />
    </div>
  );
}
