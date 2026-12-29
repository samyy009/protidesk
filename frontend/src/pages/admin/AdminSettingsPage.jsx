import React, { useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { Database, Lock, ShieldCheck, User } from 'lucide-react';
import StrongPasswordCard from '../../components/dashboard/StrongPasswordCard';
import { fetchPartnerChangeRequests } from '../../services/dashboardService';
import { isSupabaseConfigured } from '../../services/supabaseClient';

export default function AdminSettingsPage() {
  const { adminUser } = useOutletContext() || {};
  const [approvalStatus, setApprovalStatus] = useState(
    isSupabaseConfigured ? 'Checking...' : 'Local Only'
  );

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    let active = true;
    fetchPartnerChangeRequests()
      .then((res) => {
        if (!active) return;
        setApprovalStatus(res.migrationMissing ? 'Migration Pending' : 'Enforced in RLS');
      })
      .catch(() => {
        if (active) setApprovalStatus('Check Failed');
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="grid grid-cols-1 gap-gutter-lg lg:grid-cols-2">
      {/* Administrator Profile */}
      <section className="flex flex-col gap-gutter-md rounded-lg border border-light-outline-variant/60 bg-light-surface-container-lowest p-gutter-md shadow-sm sm:p-gutter-lg">
        <div className="flex items-center gap-gutter-sm">
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-fresh-tint text-light-primary">
            <User className="h-5 w-5" />
          </span>
          <div>
            <h2 className="font-headline text-title-lg text-light-on-surface">
              Administrator Profile
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Verified against trusted `public.users` record
            </p>
          </div>
        </div>

        <dl className="space-y-3 rounded-lg bg-light-surface-container-low p-gutter-md">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <dt className="font-label text-label-sm text-light-on-surface-variant">Name</dt>
            <dd className="font-body text-body-md text-light-on-surface">
              {adminUser?.name || 'Platform Admin'}
            </dd>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <dt className="font-label text-label-sm text-light-on-surface-variant">Email</dt>
            <dd className="font-body text-body-md text-light-on-surface">
              {adminUser?.email || '—'}
            </dd>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <dt className="font-label text-label-sm text-light-on-surface-variant">Role</dt>
            <dd>
              <span className="badge-stitch-success">
                <ShieldCheck className="h-4 w-4" /> ADMIN
              </span>
            </dd>
          </div>
        </dl>
      </section>

      {/* Security & Backend Readiness */}
      <section className="flex flex-col gap-gutter-md rounded-lg border border-light-outline-variant/60 bg-light-surface-container-lowest p-gutter-md shadow-sm sm:p-gutter-lg">
        <div className="flex items-center gap-gutter-sm">
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-fresh-tint text-light-primary">
            <Lock className="h-5 w-5" />
          </span>
          <div>
            <h2 className="font-headline text-title-lg text-light-on-surface">
              Security &amp; Database Status
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Authorization controls and Supabase connection
            </p>
          </div>
        </div>

        <ul className="space-y-2.5">
          <li className="flex items-center justify-between gap-2 rounded-md bg-light-surface-container-low p-3">
            <span className="flex items-center gap-2 font-body text-body-md text-light-on-surface">
              <Database className="h-4 w-4 text-light-primary" /> Supabase Connection
            </span>
            <span className={isSupabaseConfigured ? 'badge-stitch-success' : 'badge-stitch-warning'}>
              {isSupabaseConfigured ? 'Connected' : 'Not Configured'}
            </span>
          </li>
          <li className="flex items-center justify-between gap-2 rounded-md bg-light-surface-container-low p-3">
            <span className="font-body text-body-md text-light-on-surface">
              Public Admin Registration
            </span>
            <span className="badge-stitch-success">Disabled</span>
          </li>
          <li className="flex items-center justify-between gap-2 rounded-md bg-light-surface-container-low p-3">
            <span className="font-body text-body-md text-light-on-surface">
              Service Role Key in Frontend
            </span>
            <span className="badge-stitch-success">Never Exposed</span>
          </li>
          <li className="flex items-center justify-between gap-2 rounded-md bg-light-surface-container-low p-3">
            <span className="font-body text-body-md text-light-on-surface">
              Partner Change Approval Lock
            </span>
            <span className={approvalStatus === 'Enforced in RLS' ? 'badge-stitch-success' : 'badge-stitch-warning'}>
              {approvalStatus}
            </span>
          </li>
        </ul>
      </section>

      <div className="lg:col-span-2">
        <StrongPasswordCard role="ADMIN" email={adminUser?.email || ''} />
      </div>
    </div>
  );
}
