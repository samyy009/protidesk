import React from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Compass, Ticket, Zap, Store } from 'lucide-react';

export default function BottomNav({ hasActiveOrder = false }) {
  const location = useLocation();
  const navigate = useNavigate();

  const jumpTo = (hash) => {
    if (location.pathname !== '/') {
      navigate('/');
      setTimeout(() => {
        document.getElementById(hash)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 120);
    } else {
      document.getElementById(hash)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const isHome = location.pathname === '/' || location.pathname.startsWith('/stall/');
  const isPartner = location.pathname === '/partner';

  const tabClass = (active) =>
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
          onClick={() => jumpTo('section-stalls')}
          className={tabClass(isHome)}
        >
          <Compass className="h-5 w-5" />
          <span>Stalls</span>
        </button>

        <button
          type="button"
          onClick={() => jumpTo('section-passes')}
          className={tabClass(false)}
        >
          <Ticket className="h-5 w-5" />
          <span>Passes</span>
        </button>

        <button
          type="button"
          onClick={() => jumpTo('section-pickup')}
          className={tabClass(hasActiveOrder && isHome)}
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
          className={tabClass(isPartner)}
        >
          <Store className="h-5 w-5" />
          <span>Partner</span>
        </button>
      </div>
    </nav>
  );
}
