import React from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ArrowLeft, FileText, Mail, MessageCircle } from 'lucide-react';
import StitchBrandMark from '../../components/StitchBrandMark';
import {
  SUPPORT_CONFIG,
  getSupportMailto,
  getSupportWhatsappUrl,
} from '../../config/support';

export default function TermsPage() {
  const mailto = getSupportMailto('ProtiDesk Terms & Refund Inquiry');
  const waUrl = getSupportWhatsappUrl('Hi ProtiDesk team, I have a question about Terms or a refund.');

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
            This Terms of Service &amp; Refund Policy is a working draft prepared for
            ProtiDesk&apos;s private test deployment. Please have it reviewed and finalized
            before public commercial launch.
          </p>
        </div>

        <article className="space-y-6 break-words rounded-2xl border border-light-outline-variant/60 bg-light-surface-container-lowest p-4 shadow-sm sm:p-gutter-lg md:p-gutter-xl">
          <header className="border-b border-light-surface-container pb-4">
            <p className="inline-flex items-center gap-1.5 font-label text-label-sm uppercase tracking-wide text-light-primary">
              <FileText className="h-4 w-4" /> Terms of Service
            </p>
            <h1 className="mt-2 font-headline text-headline-lg-mobile text-light-on-surface md:text-headline-lg">
              Terms of Service &amp; Refund / Cancellation Rules
            </h1>
            <p className="mt-1 font-body text-body-sm text-light-on-surface-variant">
              Draft prepared for: {SUPPORT_CONFIG.legalEntity} · Last updated: January 2027
            </p>
          </header>

          <section className="space-y-2">
            <h2 className="font-headline text-title-lg text-light-on-surface">
              1. Pure Connector Platform
            </h2>
            <p className="font-body text-body-md text-light-on-surface-variant">
              ProtiDesk is a pickup pre-order platform connecting buyers directly with
              independent local street-food partners. ProtiDesk does not own kitchens,
              food inventory, or delivery fleets. Each food partner is solely responsible
              for food preparation, ingredient disclosures, pricing accuracy, and local
              regulatory compliance.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="font-headline text-title-lg text-light-on-surface">
              2. Direct Vendor Payments (₹0 Platform Fee)
            </h2>
            <p className="font-body text-body-md text-light-on-surface-variant">
              Payments are made directly between buyer and vendor via UPI or cash at
              pickup. ProtiDesk does not hold customer funds or process card payments.
              Tapping &ldquo;I&apos;ve Paid via UPI&rdquo; only notifies the vendor; it is
              not proof of settlement until the vendor verifies receipt.
            </p>
          </section>

          <section id="refunds" className="space-y-3 rounded-xl border border-light-outline-variant/60 bg-light-surface-container-low p-gutter-md">
            <h2 className="font-headline text-title-lg text-light-on-surface">
              3. Refund &amp; Cancellation Rules (Draft)
            </h2>
            <ul className="list-disc space-y-2 pl-5 font-body text-body-md text-light-on-surface-variant">
              <li>
                <strong>Buyer Cancellations Before Preparation:</strong> You may cancel an
                unpicked order only while the stall has not yet marked it Ready or Handed
                Over. Cancelled orders automatically restore stall stock.
              </li>
              <li>
                <strong>Direct UPI Refunds:</strong> Because UPI payments go directly to the
                vendor&apos;s bank account, any refund for a cancelled or unfulfilled paid
                order must be issued directly by that vendor. Keep your UPI transaction
                reference (UTR) and pickup code.
              </li>
              <li>
                <strong>Rain &amp; Emergency Stall Pauses:</strong> If a vendor pauses
                operations due to rain or an emergency, active Weekly Routine Passes
                receive an automatic <strong>+1 day rollover</strong> instead of a forfeit.
              </li>
              <li>
                <strong>No-Shows &amp; Perishable Food:</strong> Fresh meals reserved for a
                15-minute pickup slot are perishable. If an order is not picked up before
                the stall&apos;s closing time without notice, the vendor may reclaim the
                item to prevent waste and no refund is guaranteed.
              </li>
              <li>
                <strong>Disputes:</strong> For billing or quality issues, first speak with
                the stall owner at pickup. If unresolved, contact ProtiDesk support using
                the details below so our team can assist in documenting the issue.
              </li>
            </ul>
          </section>

          <section className="space-y-2">
            <h2 className="font-headline text-title-lg text-light-on-surface">
              4. Hygiene Checklists &amp; Partner Onboarding
            </h2>
            <p className="font-body text-body-md text-light-on-surface-variant">
              Food Partners submit FSSAI registration details and hygiene checklists during
              onboarding and periodic reviews. Partner menu, pricing, UPI, and stall
              profile changes remain subject to Admin approval before going live (aside
              from pre-approved safe daily operations).
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="font-headline text-title-lg text-light-on-surface">
              5. Account Use, Suspension &amp; Deletion
            </h2>
            <p className="font-body text-body-md text-light-on-surface-variant">
              Provide accurate contact details and keep your password confidential. Admin
              and Food Partner accounts require strong passwords (12+ characters).
              ProtiDesk may suspend accounts that place fraudulent orders, misuse UPI
              payment claims, or violate food-safety expectations. You can request
              account deletion anytime from your profile menu (Buyers), Partner Settings,
              or by contacting support.
            </p>
          </section>

          <section className="space-y-2 border-t border-light-surface-container pt-4">
            <h2 className="font-headline text-title-lg text-light-on-surface">
              6. Contact &amp; Support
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
          <Link to="/privacy" className="hover:underline">
            Read Draft Privacy Policy →
          </Link>
          <Link to="/register" className="hover:underline">
            Back to Registration
          </Link>
        </div>
      </main>
    </div>
  );
}
