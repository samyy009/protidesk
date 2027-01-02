import React from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Compass, Home, ReceiptText, User } from 'lucide-react';

export default function BottomNav({
  activeOrdersCount = 0,
  onOpenOrders,
  user = null,
  onOpenProfile,
}) {
  const location = useLocation();
  const navigate = useNavigate();
  const isSignedIn =
    user && (user.mode === 'SUPABASE' || user.mode === 'LOCAL_ACCOUNT');

  const handleProfileClick = () => {
    if (!isSignedIn) {
      navigate('/login');
      return;
    }
    if (user.role === 'ADMIN') {
      navigate('/admin');
      return;
    }
    if (user.role === 'VENDOR') {
      navigate('/partner');
      return;
    }
    if (onOpenProfile) {
      onOpenProfile();
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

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
          onClick={handleProfileClick}
          className={tabClass(false)}
        >
          <User className="h-5 w-5" />
          <span>{isSignedIn ? (user.role === 'ADMIN' ? 'Admin' : user.role === 'VENDOR' ? 'Partner' : 'Account') : 'Profile'}</span>
        </button>
      </div>
    </nav>
  );
}
