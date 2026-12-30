import React, { useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { CheckCircle2, ShieldCheck } from 'lucide-react';
import {
  DashboardLoading,
  DataStateNotice,
  EmptyStateCard,
} from '../../components/dashboard/DataStateNotice';
import {
  fetchAdminHygieneData,
  formatShortDate,
  updateHygieneInspectionStatus,
  updateStallAdminFields,
} from '../../services/dashboardService';

export default function AdminHygienePage() {
  const { realtimeTick = 0 } = useOutletContext() || {};
  const [stalls, setStalls] = useState([]);
  const [inspections, setInspections] = useState([]);
  const [migrationMissing, setMigrationMissing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [busyId, setBusyId] = useState(null);

  const load = async ({ silent = false } = {}) => {
    if (!silent) setLoading(true);
    setErrorMsg('');
    try {
      const res = await fetchAdminHygieneData();
      setStalls(res.stalls);
      setInspections(res.inspections);
      setMigrationMissing(res.migrationMissing);
    } catch (err) {
      if (!silent) setErrorMsg(err.message || 'Could not load hygiene compliance records.');
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    load({ silent: realtimeTick > 0 });
  }, [realtimeTick]);

  if (loading) return <DashboardLoading label="Loading hygiene & compliance data..." />;

  const compliantCount = stalls.filter((s) => s.verified_clean).length;
  const pendingInspections = inspections.filter((i) => i.status === 'PENDING');
  const flaggedCount = inspections.filter((i) => i.status === 'NON_COMPLIANT').length;
  const compliancePct =
    stalls.length > 0 ? ((compliantCount / stalls.length) * 100).toFixed(1) : '0.0';

  const handleReviewInspection = async (insp, nextStatus) => {
    setBusyId(insp.id);
    setErrorMsg('');
    try {
      await updateHygieneInspectionStatus(insp.id, insp.stall_id, nextStatus);
      await load();
    } catch (err) {
      setErrorMsg(err.message || 'Could not update inspection status.');
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleChecklist = async (stall, field) => {
    setBusyId(`${stall.id}-${field}`);
    setErrorMsg('');
    try {
      const nextVal = !stall[field];
      await updateStallAdminFields(stall.id, {
        [field]: nextVal,
        hygiene_last_checked_at: new Date().toISOString(),
      });
      setStalls((prev) =>
        prev.map((s) =>
          s.id === stall.id
            ? { ...s, [field]: nextVal, hygiene_last_checked_at: new Date().toISOString() }
            : s
        )
      );
    } catch (err) {
      setErrorMsg(err.message || 'Could not update stall checklist.');
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleVerified = async (stall) => {
    setBusyId(stall.id);
    setErrorMsg('');
    try {
      const nextVal = !stall.verified_clean;
      await updateStallAdminFields(stall.id, {
        verified_clean: nextVal,
        hygiene_last_checked_at: new Date().toISOString(),
      });
      setStalls((prev) =>
        prev.map((s) => (s.id === stall.id ? { ...s, verified_clean: nextVal } : s))
      );
    } catch (err) {
      setErrorMsg(err.message || 'Could not update verification badge.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <>
      {migrationMissing && (
        <DataStateNotice
          type="warning"
          title="hygiene_inspections table missing"
          description="Run backend/supabase/migrations/admin_partner_dashboards.sql in Supabase to enable photo audit records. Stall hygiene checklists below are live."
        />
      )}

      {errorMsg && <DataStateNotice type="error" title="Error" description={errorMsg} />}

      {/* Compliance Summary Cards */}
      <section className="grid grid-cols-1 gap-gutter-md sm:grid-cols-3">
        <article className="flex items-center justify-between gap-gutter-sm rounded-lg border border-light-outline-variant/60 bg-light-surface-container-lowest p-gutter-md shadow-sm">
          <div>
            <span className="font-label text-label-md text-light-on-surface-variant">
              Compliant Stalls
            </span>
            <p className="font-headline text-headline-lg-mobile text-light-primary tabular-nums md:text-headline-lg">
              {compliantCount} / {stalls.length}
            </p>
          </div>
          <span className="rounded-full bg-fresh-tint px-2.5 py-1 font-label text-label-sm text-light-primary tabular-nums">
            {compliancePct}%
          </span>
        </article>

        <article className="flex items-center justify-between gap-gutter-sm rounded-lg border border-light-outline-variant/60 bg-light-surface-container-lowest p-gutter-md shadow-sm">
          <div>
            <span className="font-label text-label-md text-light-on-surface-variant">
              Pending Verification
            </span>
            <p className="font-headline text-headline-lg-mobile text-light-secondary tabular-nums md:text-headline-lg">
              {pendingInspections.length}
            </p>
          </div>
          <span className="rounded-full bg-warm-tint px-2.5 py-1 font-label text-label-sm text-light-secondary">
            Queue
          </span>
        </article>

        <article className="flex items-center justify-between gap-gutter-sm rounded-lg border border-light-outline-variant/60 bg-light-surface-container-lowest p-gutter-md shadow-sm">
          <div>
            <span className="font-label text-label-md text-light-on-surface-variant">
              Flagged / Action Needed
            </span>
            <p className="font-headline text-headline-lg-mobile text-light-error tabular-nums md:text-headline-lg">
              {flaggedCount}
            </p>
          </div>
          <span className="rounded-full bg-light-error-container px-2.5 py-1 font-label text-label-sm text-light-on-error-container">
            Review
          </span>
        </article>
      </section>

      {/* Pending Photo Verifications */}
      {pendingInspections.length > 0 && (
        <section className="flex flex-col gap-gutter-md">
          <h2 className="font-headline text-title-lg text-light-on-surface">
            Pending Photo Verifications
          </h2>
          <div className="grid grid-cols-1 gap-gutter-lg md:grid-cols-2">
            {pendingInspections.map((insp) => (
              <article
                key={insp.id}
                className="flex flex-col overflow-hidden rounded-lg border border-light-outline-variant/60 bg-light-surface-container-lowest shadow-sm sm:flex-row"
              >
                <img
                  src={insp.photo_url || '/images/hygiene_stall_photo.jpg'}
                  alt={`Hygiene photo for ${insp.stallName}`}
                  className="h-48 w-full shrink-0 object-cover sm:h-auto sm:w-48"
                />
                <div className="flex flex-1 flex-col justify-between gap-gutter-md p-gutter-md">
                  <div className="flex flex-col gap-1">
                    <div className="flex items-center justify-between gap-gutter-sm">
                      <h3 className="font-body text-title-md text-light-on-surface">
                        {insp.stallName}
                      </h3>
                      <span className="rounded-full bg-warm-tint px-2.5 py-0.5 font-label text-label-sm text-light-secondary">
                        Pending
                      </span>
                    </div>
                    <p className="font-body text-body-sm text-light-on-surface-variant">
                      {insp.stallLandmark} · {formatShortDate(insp.created_at)}
                    </p>
                    <ul className="flex flex-col gap-1 pt-gutter-xs">
                      {insp.gloves_worn && (
                        <li className="flex items-center gap-1.5 font-body text-body-sm text-light-primary">
                          <CheckCircle2 className="h-4 w-4" /> Gloves worn
                        </li>
                      )}
                      {insp.covered_prep && (
                        <li className="flex items-center gap-1.5 font-body text-body-sm text-light-primary">
                          <CheckCircle2 className="h-4 w-4" /> Covered prep containers
                        </li>
                      )}
                      {insp.clean_water && (
                        <li className="flex items-center gap-1.5 font-body text-body-sm text-light-primary">
                          <CheckCircle2 className="h-4 w-4" /> Clean prep counter &amp; RO water
                        </li>
                      )}
                    </ul>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={busyId === insp.id}
                      onClick={() => handleReviewInspection(insp, 'COMPLIANT')}
                      className="rounded-full bg-light-primary px-gutter-md py-2 font-label text-label-md text-light-on-primary hover:bg-light-primary-container disabled:opacity-50"
                    >
                      Verify Pass
                    </button>
                    <button
                      type="button"
                      disabled={busyId === insp.id}
                      onClick={() => handleReviewInspection(insp, 'NON_COMPLIANT')}
                      className="rounded-full bg-light-error-container px-gutter-md py-2 font-label text-label-md text-light-on-error-container hover:opacity-90 disabled:opacity-50"
                    >
                      Flag Issue
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      {/* Live Stall Hygiene Checklists */}
      <section className="overflow-hidden rounded-lg border border-light-outline-variant/60 bg-light-surface-container-lowest shadow-sm">
        <div className="border-b border-light-surface-container p-gutter-md sm:p-gutter-lg">
          <h2 className="font-headline text-title-lg text-light-on-surface">
            Stall Compliance Checklists
          </h2>
        </div>

        {stalls.length === 0 ? (
          <div className="p-gutter-md">
            <EmptyStateCard
              icon={ShieldCheck}
              title="No stalls registered yet"
              description="Stall hygiene checklists will appear here once stalls are added."
            />
          </div>
        ) : (
          <div className="divide-y divide-light-surface-container">
            {stalls.map((stall) => (
              <div
                key={stall.id}
                className="flex flex-col gap-3 p-gutter-md md:flex-row md:items-center md:justify-between"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-body text-title-md text-light-on-surface">
                      {stall.name}
                    </h3>
                    <span
                      className={`rounded-full px-2.5 py-0.5 font-label text-label-sm ${
                        stall.verified_clean
                          ? 'bg-fresh-tint text-light-primary'
                          : 'bg-warm-tint text-light-secondary'
                      }`}
                    >
                      {stall.verified_clean ? 'Verified Clean' : 'Pending Audit'}
                    </span>
                  </div>
                  <p className="font-body text-body-sm text-light-on-surface-variant">
                    {stall.landmark || '—'} · FSSAI: {stall.fssai_number || 'Not provided'}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {[
                    { key: 'hygiene_gloves', label: 'Gloves' },
                    { key: 'hygiene_covered_prep', label: 'Covered Prep' },
                    { key: 'hygiene_clean_packaging', label: 'Packaging' },
                    { key: 'hygiene_fssai_verified', label: 'FSSAI OK' },
                  ].map((item) => {
                    const checked = Boolean(stall[item.key]);
                    return (
                      <button
                        key={item.key}
                        type="button"
                        disabled={busyId === `${stall.id}-${item.key}`}
                        onClick={() => handleToggleChecklist(stall, item.key)}
                        className={`rounded-full px-3 py-1 font-label text-label-sm transition-colors ${
                          checked
                            ? 'bg-fresh-tint text-light-primary'
                            : 'border border-light-outline-variant bg-light-surface-container-low text-light-on-surface-variant'
                        }`}
                      >
                        {item.label}
                      </button>
                    );
                  })}

                  <button
                    type="button"
                    disabled={busyId === stall.id}
                    onClick={() => handleToggleVerified(stall)}
                    className={
                      stall.verified_clean
                        ? 'rounded-full border border-light-outline-variant px-3 py-1.5 font-label text-label-sm text-light-on-surface hover:bg-light-surface-container-low'
                        : 'rounded-full bg-light-primary px-3 py-1.5 font-label text-label-sm text-light-on-primary hover:bg-light-primary-container'
                    }
                  >
                    {stall.verified_clean ? 'Revoke Badge' : 'Verify Clean'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Inspection Records Table */}
      {inspections.length > 0 && (
        <section className="overflow-hidden rounded-lg border border-light-outline-variant/60 bg-light-surface-container-lowest shadow-sm">
          <div className="border-b border-light-surface-container p-gutter-md sm:p-gutter-lg">
            <h2 className="font-headline text-title-lg text-light-on-surface">
              Recent Inspection Records
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-light-surface-container bg-light-surface-container-low/60">
                  <th className="px-gutter-md py-3 font-label text-label-md text-light-on-surface-variant">Stall</th>
                  <th className="px-gutter-md py-3 font-label text-label-md text-light-on-surface-variant">Checklist Score</th>
                  <th className="px-gutter-md py-3 font-label text-label-md text-light-on-surface-variant">Inspector</th>
                  <th className="px-gutter-md py-3 font-label text-label-md text-light-on-surface-variant">Date</th>
                  <th className="px-gutter-md py-3 font-label text-label-md text-light-on-surface-variant">Compliance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-surface-container">
                {inspections.map((insp) => (
                  <tr key={insp.id}>
                    <td className="px-gutter-md py-3 font-body text-body-md text-light-on-surface">
                      {insp.stallName}
                    </td>
                    <td
                      className={`px-gutter-md py-3 font-body text-body-md tabular-nums ${
                        insp.status === 'NON_COMPLIANT'
                          ? 'text-light-error'
                          : 'text-light-on-surface'
                      }`}
                    >
                      {insp.checklist_score} / {insp.max_score || 20}
                    </td>
                    <td className="px-gutter-md py-3 font-body text-body-md text-light-on-surface-variant">
                      {insp.inspector_name || '—'}
                    </td>
                    <td className="px-gutter-md py-3 font-body text-body-sm text-light-on-surface-variant tabular-nums">
                      {formatShortDate(insp.inspected_at || insp.created_at)}
                    </td>
                    <td className="px-gutter-md py-3">
                      <span
                        className={`rounded-full px-2.5 py-0.5 font-label text-label-sm ${
                          insp.status === 'COMPLIANT'
                            ? 'bg-fresh-tint text-light-primary'
                            : insp.status === 'NON_COMPLIANT'
                            ? 'bg-light-error-container text-light-on-error-container'
                            : 'bg-warm-tint text-light-secondary'
                        }`}
                      >
                        {insp.status === 'COMPLIANT'
                          ? 'Compliant'
                          : insp.status === 'NON_COMPLIANT'
                          ? 'Non-Compliant'
                          : 'Pending'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </>
  );
}
