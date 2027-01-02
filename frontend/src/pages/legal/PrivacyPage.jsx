import React from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ArrowLeft, Mail, MessageCircle, ShieldCheck } from 'lucide-react';
import StitchBrandMark from '../../components/StitchBrandMark';
import {
  SUPPORT_CONFIG,
  getSupportMailto,
  getSupportWhatsappUrl,
} from '../../config/support';

export default function PrivacyPage() {
  const mailto = getSupportMailto('ProtiDesk Privacy / Data Deletion Request');
  const waUrl = getSupportWhatsappUrl(
    'Hi ProtiDesk team, I have a privacy or account deletion request.'
  );

  return (
    <div className="flex min-h-screen flex-col bg-light-surface text-light-on-surface">
      <header className="sticky top-0 z-20 border-b border-light-outline-variant/60 bg-light-surface-container-lowest">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-4 px-page-margin py-gutter-md">
          <StitchBrandMark to="/" subtitle="Legal & Policies" />
          <Link to="/" className="inline-flex items-center gap-1.5 font-label text-label-md text-light-primary hover:underline">
            <ArrowLeft className="h-4 w-4" /> Back
          </Link>
        </div>
      </header>

      <main className="mx-auto w-full max-w-4xl flex-1 space-y-6 px-page-margin py-gutter-xl">
        <div className="rounded-xl border border-light-secondary/40 bg-warm-tint p-gutter-md text-light-secondary">
          <p className="flex items-center gap-2 font-label text-label-lg">
            <AlertTriangle className="h-5 w-5 shrink-0" />
            DRAFT — For Team &amp; Legal Review Only
          </p>
          <p className="mt-1 font-body text-body-sm text-light-on-surface-variant">
            This Privacy Policy is a working draft for ProtiDesk&apos;s private test
            deployment. Review retention timelines, grievance officer details, and local
            regulations (including India&apos;s DPDP Act) before public launch.
          </p>
        </div>

        <article className="space-y-6 break-words rounded-2xl border border-light-outline-variant/60 bg-light-surface-container-lowest p-4 shadow-sm sm:p-gutter-lg md:p-gutter-xl">
          <header className="border-b border-light-surface-container pb-4">
            <p className="inline-flex items-center gap-1.5 font-label text-label-sm uppercase tracking-wide text-light-primary">
              <ShieldCheck className="h-4 w-4" /> Privacy Policy
            </p>
            <h1 className="mt-2 font-headline text-headline-lg-mobile text-light-on-surface md:text-headline-lg">
              Privacy Policy (Draft)
            </h1>
            <p className="mt-1 font-body text-body-sm text-light-on-surface-variant">
              Draft prepared for: {SUPPORT_CONFIG.legalEntity} · Last updated: January 2027
            </p>
          </header>

          <section className="space-y-2">
            <h2 className="font-headline text-title-lg text-light-on-surface">
              1. Data We Collect
            </h2>
            <ul className="list-disc space-y-1.5 pl-5 font-body text-body-md text-light-on-surface-variant">
              <li>
                <strong>Account details:</strong> Name, email address, phone number,
                preferred neighbourhood/area, and account role.
              </li>
              <li>
                <strong>Order &amp; routine records:</strong> Selected stall, dish, pickup
                slot, customizations, pickup code, payment claim/verification status, and
                Weekly Routine Pass balances.
              </li>
              <li>
                <strong>Food Partner onboarding:</strong> Stall name, landmark, UPI ID,
                optional FSSAI number, and hygiene checklist submissions.
              </li>
            </ul>
          </section>

          <section className="space-y-2">
            <h2 className="font-headline text-title-lg text-light-on-surface">
              2. Security &amp; Access Controls
            </h2>
            <p className="font-body text-body-md text-light-on-surface-variant">
              Account authentication and application records are stored in Supabase
              (PostgreSQL) protected by Row Level Security (RLS). Buyers can only read
              their own orders and passes. Food Partners can only access records for their
              approved stall(s). Public visitors can only browse active approved stalls,
              menus, and zones. Service-role keys are never shipped to the browser.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="font-headline text-title-lg text-light-on-surface">
              3. Location, Weather &amp; Local Storage
            </h2>
            <p className="font-body text-body-md text-light-on-surface-variant">
              If you grant browser GPS permission, coordinates are used locally to display
              walking distances to nearby stalls and fetch keyless weather/rain alerts from
              Open-Meteo. We use browser <code className="font-mono text-mono-sm">localStorage</code>{' '}
              strictly for session tokens, language preference, protein goal, and saved
              UI preferences — no third-party advertising trackers.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="font-headline text-title-lg text-light-on-surface">
              4. Data Sharing
            </h2>
            <p className="font-body text-body-md text-light-on-surface-variant">
              We do not sell personal data. Minimum pickup details (such as your name,
              ordered item, pickup code, and slot) are shared with the specific stall you
              order from solely to prepare and verify your pickup.
            </p>
          </section>

          <section id="account-deletion" className="space-y-2 rounded-xl border border-light-outline-variant/60 bg-light-surface-container-low p-gutter-md">
            <h2 className="font-headline text-title-lg text-light-on-surface">
              5. Data Retention &amp; Account Deletion Requests
            </h2>
            <p className="font-body text-body-md text-light-on-surface-variant">
              You may request deletion of your account and personal profile at any time:
            </p>
            <ul className="list-disc space-y-1.5 pl-5 font-body text-body-md text-light-on-surface-variant">
              <li>
                <strong>Signed-in Buyers:</strong> Open your profile menu in the header (or
                mobile Profile tab) and choose <strong>Request Account Deletion</strong>.
              </li>
              <li>
                <strong>Food Partners:</strong> Open <strong>Partner Settings</strong> and
                use the Account Deletion Request card.
              </li>
              <li>
                <strong>By Email / Support:</strong> Reach out using the support contact
                below from your registered email address.
              </li>
            </ul>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Note: Anonymized order totals may be retained where needed for accounting or
              vendor reconciliation records.
            </p>
          </section>

          <section className="space-y-2 border-t border-light-surface-container pt-4">
            <h2 className="font-headline text-title-lg text-light-on-surface">
              6. Privacy &amp; Support Contact
            </h2>
            {SUPPORT_CONFIG.hasDirectContact ? (
              <div className="flex flex-wrap items-center gap-3 font-body text-body-sm text-light-on-surface-variant">
                {mailto && (
                  <a href={mailto} className="inline-flex items-center gap-1.5 font-label text-label-md text-light-primary hover:underline">
                    <Mail className="h-4 w-4" /> {SUPPORT_CONFIG.email}
                  </a>
                )}
                {SUPPORT_CONFIG.phone && (
                  <span className="tabular-nums">Phone: {SUPPORT_CONFIG.phone}</span>
                )}
                {waUrl && (
                  <a href={waUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 font-label text-label-md text-light-primary hover:underline">
                    <MessageCircle className="h-4 w-4" /> WhatsApp Support
                  </a>
                )}
                <span className="text-xs">({SUPPORT_CONFIG.hours})</span>
              </div>
            ) : (
              <p className="rounded-lg bg-light-surface-container-low p-3 font-body text-body-sm text-light-on-surface-variant">
                Support contact not configured yet. Set{' '}
                <code className="font-mono text-mono-sm">VITE_SUPPORT_EMAIL</code> (and
                optionally <code className="font-mono text-mono-sm">VITE_SUPPORT_PHONE</code>{' '}
                / <code className="font-mono text-mono-sm">VITE_SUPPORT_WHATSAPP</code>) in
                Vercel before inviting external testers.
              </p>
            )}
          </section>
        </article>

        <div className="flex flex-wrap justify-between gap-3 font-label text-label-md text-light-primary">
          <Link to="/terms" className="hover:underline">
            ← Read Draft Terms &amp; Refund Rules
          </Link>
          <Link to="/register" className="hover:underline">
            Back to Registration
          </Link>
        </div>
      </main>
    </div>
  );
}
