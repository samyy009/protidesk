import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Loader2, ShieldAlert } from 'lucide-react';
import { signOutAccount, verifyTrustedSession } from '../../services/authService';
import { isSupabaseConfigured, supabase } from '../../services/supabaseClient';

/**
 * Strict Admin Route Guard.
 * Verifies session & `public.users.role === 'ADMIN'` against Supabase once on mount
 * and on meaningful auth events (ignoring silent tab-focus TOKEN_REFRESHED ticks).
 */
export default function AdminRouteGuard({ onUserVerified, children }) {
  const location = useLocation();
  const navigate = useNavigate();
  const [state, setState] = useState({ status: 'CHECKING', profile: null });
  const onUserVerifiedRef = useRef(onUserVerified);
  onUserVerifiedRef.current = onUserVerified;

  const checkAdmin = useCallback(async () => {
    const res = await verifyTrustedSession();
    if (res.status === 'UNCONFIGURED' || res.status === 'UNAUTHENTICATED') {
      setState({ status: 'REDIRECT_LOGIN', profile: null });
      return;
    }
    if (res.status !== 'AUTHENTICATED' || !res.profile) {
      setState({ status: 'DENIED', profile: null });
      return;
    }
    if (res.profile.role !== 'ADMIN' || res.profile.is_suspended) {
      setState({ status: 'NON_ADMIN', profile: res.profile });
      return;
    }

    const verifiedUser = {
      id: res.profile.id,
      authUid: res.user.id,
      email: res.profile.email || res.user.email,
      name: res.profile.full_name || 'Platform Admin',
      phone: res.profile.phone || '',
      role: 'ADMIN',
      partnerStatus: res.profile.partner_status || 'APPROVED',
      isSuspended: false,
      mode: 'SUPABASE',
    };
    onUserVerifiedRef.current?.(verifiedUser);
    setState({ status: 'ALLOWED', profile: verifiedUser });
  }, []);

  useEffect(() => {
    let active = true;
    checkAdmin().catch(() => {
      if (active) setState({ status: 'DENIED', profile: null });
    });

    if (!isSupabaseConfigured || !supabase) {
      return () => {
        active = false;
      };
    }

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event) => {
      if (!active) return;
      if (event === 'SIGNED_OUT') {
        setState({ status: 'REDIRECT_LOGIN', profile: null });
      } else if (event === 'SIGNED_IN' || event === 'USER_UPDATED') {
        checkAdmin().catch(() => {});
      }
    });

    return () => {
      active = false;
      subscription?.unsubscribe();
    };
  }, [checkAdmin]);

  if (state.status === 'CHECKING') {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-light-surface px-4 text-center">
        <Loader2 className="h-7 w-7 animate-spin text-light-primary" />
        <p className="font-body text-body-md text-light-on-surface-variant">
          Verifying administrator authorization...
        </p>
      </div>
    );
  }

  if (state.status === 'REDIRECT_LOGIN') {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  if (state.status === 'NON_ADMIN') {
    const fallback = state.profile?.role === 'VENDOR' ? '/partner' : '/marketplace';
    return <Navigate to={fallback} replace />;
  }

  if (state.status === 'DENIED') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-light-surface p-page-margin">
        <div className="w-full max-w-md rounded-xl border border-light-outline-variant/60 bg-light-surface-container-lowest p-gutter-xl text-center shadow-sm">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-light-error-container text-light-on-error-container">
            <ShieldAlert className="h-6 w-6" />
          </span>
          <h1 className="mt-4 font-headline text-headline-md text-light-on-surface">
            Admin Profile Not Found
          </h1>
          <p className="mt-2 font-body text-body-md text-light-on-surface-variant">
            Your login succeeded, but no authorized administrator record was found in the database.
          </p>
          <button
            type="button"
            onClick={async () => {
              await signOutAccount();
              navigate('/login', { replace: true });
            }}
            className="btn-stitch-primary mt-6 w-full"
          >
            Back to Login
          </button>
        </div>
      </div>
    );
  }

  return typeof children === 'function' ? children(state.profile) : children;
}
