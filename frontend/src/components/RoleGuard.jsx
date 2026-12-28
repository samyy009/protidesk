import React from 'react';
import { Navigate } from 'react-router-dom';

/**
 * Legacy RoleGuard replaced with strict login redirects.
 * Admin and Partner authorization is enforced exclusively via
 * AdminRouteGuard and PartnerRouteGuard against Supabase.
 */
export default function RoleGuard({ requiredRole, user, children }) {
  const isAllowed =
    user &&
    user.mode === 'SUPABASE' &&
    (user.role === requiredRole || (requiredRole === 'VENDOR' && user.role === 'ADMIN'));

  if (isAllowed) return children;
  return <Navigate to="/login" replace />;
}
