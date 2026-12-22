import React from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Compass, Home, ReceiptText, Store, Ticket, User, Zap } from 'lucide-react';

export default function BottomNav({
  hasActiveOrder = false,
  activeOrdersCount = 0,
  onOpenOrders,
}) {
  const location = useLocation();
  const navigate = useNavigate();

  const isBuyerRoute =
    location.pathname === '/marketplace' ||
    location.pathname === '/buyer' ||
    location.pathname.startsWith('/stall/');
  const isPartner = location.pathname === '/partner';

  const scrollToId = (id) => {
    if (location.pathname !== '/marketplace' && location.pathname !== '/buyer') {
      navigate('/marketplace');
      setTimeout(() => {
        if (id === 'top') {
          window.scrollTo({ top: 0, behavior: 'smooth' });
        } else {
          document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      }, 120);
    } else if (id === 'top') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  // Stitch Mobile Bottom Navigation Dock on Buyer routes (360px+)
  if (isBuyerRoute) {
    const tabClass = (active) =>
      `relative flex flex-1 flex-col items-center justify-center gap-0.5 py-2 font-label text-label-sm transition-colors duration-state-change ${
        active
          ? 'text-light-primary'
          : 'text-light-on-surface-variant hover:text-light-on-surface'
      }`;

    return (
      <nav
        aria-label="Mobile navigation"
        className="no-print fixed bottom-0 left-0 right-0 z-30 border-t border-light-outline-variant/60 bg-light-surface-container-lowest/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
      >
        <div className="mx-auto grid max-w-lg grid-cols-4 px-2">
          <button
            type="button"
            onClick={() => scrollToId('top')}
            className={tabClass(location.pathname === '/marketplace' || location.pathname === '/buyer')}
          >
            <Home className="h-5 w-5" />
            <span>Home</span>
          </button>

          <button
            type="button"
            onClick={() => scrollToId('nearby-stalls')}
            className={tabClass(location.pathname.startsWith('/stall/'))}
          >
            <Compass className="h-5 w-5" />
            <span>Explore</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (onOpenOrders) {
                onOpenOrders();
              } else {
                scrollToId('section-pickup');
              }
            }}
            className={tabClass(false)}
          >
            <span className="relative">
              <ReceiptText className="h-5 w-5" />
              {activeOrdersCount > 0 && (
                <span className="badge-stitch-numeric absolute -right-2.5 -top-1.5 h-4 min-w-[16px] px-1 text-[10px] leading-none">
                  {activeOrdersCount}
                </span>
              )}
            </span>
            <span>My Orders</span>
          </button>

          <button
            type="button"
            onClick={() => navigate('/login')}
            className={tabClass(false)}
          >
            <User className="h-5 w-5" />
            <span>Profile</span>
          </button>
        </div>
      </nav>
    );
  }

  // Preserved legacy bottom nav for Partner/Admin routes (out of scope)
  const legacyTabClass = (active) =>
    `relative flex flex-1 flex-col items-center justify-center gap-0.5 py-2 text-[10px] font-semibold transition ${
      active ? 'text-pd-primary' : 'text-pd-ink-muted hover:text-pd-ink'
    }`;

  return (
    <nav
      aria-label="Mobile navigation"
      className="no-print fixed bottom-0 left-0 right-0 z-30 border-t border-pd-outline-variant bg-pd-surface-lowest/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
    >
      <div className="mx-auto grid max-w-2xl grid-cols-4 px-2">
        <button
          type="button"
          onClick={() => scrollToId('nearby-stalls')}
          className={legacyTabClass(false)}
        >
          <Compass className="h-5 w-5" />
          <span>Stalls</span>
        </button>

        <button
          type="button"
          onClick={() => scrollToId('section-passes')}
          className={legacyTabClass(false)}
        >
          <Ticket className="h-5 w-5" />
          <span>Passes</span>
        </button>

        <button
          type="button"
          onClick={() => scrollToId('section-pickup')}
          className={legacyTabClass(hasActiveOrder)}
        >
          <Zap className="h-5 w-5" />
          <span>Pickup</span>
          {hasActiveOrder && (
            <span className="absolute right-5 top-1.5 h-2 w-2 rounded-full bg-pd-primary" />
          )}
        </button>

        <button
          type="button"
          onClick={() => navigate('/partner')}
          className={legacyTabClass(isPartner)}
        >
          <Store className="h-5 w-5" />
          <span>Partner</span>
        </button>
      </div>
    </nav>
  );
}
