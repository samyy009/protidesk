import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Ban, Clock, Loader2, LogOut, ShieldAlert } from 'lucide-react';
import StitchBrandMark from '../StitchBrandMark';
import SupportContact from '../SupportContact';
import { signOutAccount, verifyTrustedSession } from '../../services/authService';
import { isSupabaseConfigured, supabase } from '../../services/supabaseClient';

/**
 * Strict Partner Route Guard.
 * Verifies live Supabase session, `VENDOR` (or `ADMIN`) role, AND approval status.
 * Only APPROVED partners can access Partner dashboard operations.
 */
export default function PartnerRouteGuard({ onUserVerified, children }) {
  const location = useLocation();
  const navigate = useNavigate();
  const [state, setState] = useState({ status: 'CHECKING', profile: null });
  const onUserVerifiedRef = useRef(onUserVerified);
  onUserVerifiedRef.current = onUserVerified;

  const checkPartner = useCallback(async () => {
    const res = await verifyTrustedSession();

    if (res.status === 'UNCONFIGURED' || res.status === 'UNAUTHENTICATED') {
      setState({ status: 'REDIRECT_LOGIN', profile: null });
      return;
    }
    if (res.status !== 'AUTHENTICATED' || !res.profile) {
      setState({ status: 'DENIED', profile: null });
      return;
    }

    const role = res.profile.role;
    if (role !== 'VENDOR' && role !== 'ADMIN') {
      setState({ status: 'NON_PARTNER', profile: res.profile });
      return;
    }

    let partnerStatus = res.profile.partner_status || null;
    if (res.profile.is_suspended) {
      partnerStatus = 'SUSPENDED';
    } else if (role === 'ADMIN') {
      partnerStatus = 'APPROVED';
    } else if (!partnerStatus && isSupabaseConfigured && supabase) {
      const { data: stallRow } = await supabase
        .from('stalls')
        .select('approval_status')
        .eq('vendor_id', res.profile.id)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (stallRow?.approval_status === 'ACTIVE') partnerStatus = 'APPROVED';
      else if (stallRow?.approval_status === 'SUSPENDED') partnerStatus = 'SUSPENDED';
      else partnerStatus = 'PENDING';
    }

    const verifiedUser = {
      id: res.profile.id,
      authUid: res.user.id,
      email: res.profile.email || res.user.email,
      name: res.profile.full_name || 'Partner',
      phone: res.profile.phone || '',
      role,
      partnerStatus: partnerStatus || 'PENDING',
      isSuspended: Boolean(res.profile.is_suspended),
      mode: 'SUPABASE',
    };

    if (partnerStatus !== 'APPROVED') {
      setState({ status: partnerStatus || 'PENDING', profile: verifiedUser });
      return;
    }

    onUserVerifiedRef.current?.(verifiedUser);
    setState({ status: 'ALLOWED', profile: verifiedUser });
  }, []);

  useEffect(() => {
    let active = true;
    checkPartner().catch(() => {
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
        checkPartner().catch(() => {});
      }
    });

    return () => {
      active = false;
      subscription?.unsubscribe();
    };
  }, [checkPartner]);

  const handleSignOut = async () => {
    await signOutAccount();
    navigate('/login', { replace: true });
  };

  if (state.status === 'CHECKING') {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-light-surface px-4 text-center">
        <Loader2 className="h-7 w-7 animate-spin text-light-primary" />
        <p className="font-body text-body-md text-light-on-surface-variant">
          Verifying partner account &amp; approval status...
        </p>
      </div>
    );
  }

  if (state.status === 'REDIRECT_LOGIN') {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  if (state.status === 'NON_PARTNER') {
    return <Navigate to="/marketplace" replace />;
  }

  if (state.status === 'PENDING' || state.status === 'REJECTED' || state.status === 'SUSPENDED' || state.status === 'DENIED') {
    const isPending = state.status === 'PENDING';
    const isSuspended = state.status === 'SUSPENDED';
    const Icon = isPending ? Clock : isSuspended ? Ban : ShieldAlert;
    const badgeClass = isPending
      ? 'bg-warm-tint text-light-secondary'
      : 'bg-light-error-container text-light-on-error-container';
    const title = isPending
      ? 'Partner Application Pending Approval'
      : isSuspended
      ? 'Partner Account Suspended'
      : state.status === 'REJECTED'
      ? 'Partner Application Not Approved'
      : 'Partner Profile Unavailable';
    const message = isPending
      ? 'Your Food Partner application is currently under review by the ProtiDesk team. You will get full access to your stall dashboard once your FSSAI and stall details are approved.'
      : isSuspended
      ? 'Your partner account has been temporarily suspended by an administrator. Please contact ProtiDesk support to review compliance requirements.'
      : state.status === 'REJECTED'
      ? 'Your partner application could not be approved at this time. Please contact the ProtiDesk admin team for feedback or next steps.'
      : 'No approved partner profile was found for this account.';

    return (
      <div className="flex min-h-screen flex-col bg-light-surface">
        <header className="border-b border-light-outline-variant/60 bg-light-surface-container-lowest">
          <div className="mx-auto flex max-w-6xl items-center justify-between px-page-margin py-gutter-md">
            <StitchBrandMark to="/" subtitle="Partner Hub" />
          </div>
        </header>
        <main className="flex flex-1 items-center justify-center p-page-margin">
          <div className="w-full max-w-md rounded-xl border border-light-outline-variant/60 bg-light-surface-container-lowest p-gutter-xl text-center shadow-sm">
            <span className={`mx-auto flex h-14 w-14 items-center justify-center rounded-full ${badgeClass}`}>
              <Icon className="h-7 w-7" />
            </span>
            <h1 className="mt-4 font-headline text-headline-md text-light-on-surface">
              {title}
            </h1>
            <p className="mt-2 font-body text-body-md text-light-on-surface-variant">
              {message}
            </p>
            <div className="mt-3 flex justify-center">
              <SupportContact compact subject="ProtiDesk Partner Access Support" />
            </div>
            <button
              type="button"
              onClick={handleSignOut}
              className="btn-stitch-tertiary mt-6 w-full"
            >
              <LogOut className="h-4 w-4" /> Sign Out
            </button>
          </div>
        </main>
      </div>
    );
  }

  return typeof children === 'function' ? children(state.profile) : children;
}
