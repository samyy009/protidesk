import React, { useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { Plus, Tag, Trash2, X } from 'lucide-react';
import PendingChangesBanner from '../../components/dashboard/PendingChangesBanner';
import {
  DataStateNotice,
  EmptyStateCard,
} from '../../components/dashboard/DataStateNotice';
import {
  formatINR,
  publishSafeClearOutOffer,
  submitPartnerChangeRequest,
  toggleSafeClearOutOffer,
} from '../../services/dashboardService';

export default function PartnerClearOutPage() {
  const { partnerUser, stall, bundle, setBundle, reload, setHeaderActions } = useOutletContext();
  const [showCreate, setShowCreate] = useState(false);
  const [infoMsg, setInfoMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    menu_item_id: '',
    item_name: '',
    original_price_inr: '',
    discount_price_inr: '',
    remaining_qty: '5',
  });

  useEffect(() => {
    setHeaderActions?.(
      <div className="flex items-center gap-2">
        <span className="hidden rounded-full bg-fresh-tint px-3 py-1.5 font-label text-label-sm text-light-primary sm:inline-flex">
          0% Platform Fee
        </span>
        <button
          type="button"
          onClick={() => setShowCreate(true)}
          className="inline-flex items-center gap-1.5 rounded-full bg-light-primary px-4 py-2 font-label text-label-md text-light-on-primary hover:opacity-90"
        >
          <Plus className="h-4 w-4" /> New Offer
        </button>
      </div>
    );
    return () => setHeaderActions?.(null);
  }, [setHeaderActions]);

  const activeOffers = bundle.clearOutOffers.filter((o) => o.is_active);
  const totalPortionsListed = bundle.clearOutOffers.reduce(
    (s, o) => s + (o.is_active ? Number(o.remaining_qty) || 0 : 0),
    0
  );
  const estRecoverable = activeOffers.reduce(
    (s, o) => s + (Number(o.discount_price_inr) || 0) * (Number(o.remaining_qty) || 0),
    0
  );

  const handleSelectMenuItem = (id) => {
    const item = bundle.menuItems.find((m) => m.id === id);
    if (!item) {
      setForm((prev) => ({ ...prev, menu_item_id: '' }));
      return;
    }
    const discounted = Math.max(10, Math.round((Number(item.price_inr) || 0) * 0.7));
    setForm({
      menu_item_id: item.id,
      item_name: item.name,
      original_price_inr: String(item.price_inr || ''),
      discount_price_inr: String(discounted),
      remaining_qty: String(Math.max(1, item.daily_stock || 5)),
    });
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg('');
    setInfoMsg('');
    try {
      const original = Math.round(Number(form.original_price_inr) || 0);
      const discounted = Math.round(Number(form.discount_price_inr) || 0);
      if (original < 2 || discounted < 1 || discounted >= original) {
        throw new Error('Clear-Out price must be lower than the original price and at least ₹1.');
      }
      const proposed = {
        menu_item_id: form.menu_item_id || null,
        item_name: form.item_name.trim(),
        original_price_inr: original,
        discount_price_inr: discounted,
        remaining_qty: Math.max(1, Number(form.remaining_qty) || 5),
      };
      const quickRes = await publishSafeClearOutOffer({
        stallId: stall.id,
        menuItemId: proposed.menu_item_id,
        itemName: proposed.item_name,
        originalPriceInr: proposed.original_price_inr,
        discountPriceInr: proposed.discount_price_inr,
        remainingQty: proposed.remaining_qty,
      });

      if (quickRes?.applied) {
        setShowCreate(false);
        setForm({
          menu_item_id: '',
          item_name: '',
          original_price_inr: '',
          discount_price_inr: '',
          remaining_qty: '5',
        });
        setInfoMsg(
          `Clear-Out deal "${proposed.item_name}" (${quickRes.discount_pct}% OFF) published LIVE immediately!`
        );
        if (reload) await reload();
        return;
      }

      const pct = Math.round(((original - discounted) / original) * 100);
      const req = await submitPartnerChangeRequest({
        stallId: stall.id,
        vendorId: partnerUser?.id || stall.vendor_id,
        entityType: 'CLEAR_OUT_ADD',
        title: `Clear-Out deal "${proposed.item_name}" (₹${original} → ₹${discounted}, ${quickRes?.discount_pct ?? pct}% off)`,
        currentSnapshot: {},
        proposedPayload: proposed,
      });
      setBundle((prev) => ({
        ...prev,
        changeRequests: [req, ...(prev.changeRequests || [])],
      }));
      setShowCreate(false);
      setForm({
        menu_item_id: '',
        item_name: '',
        original_price_inr: '',
        discount_price_inr: '',
        remaining_qty: '5',
      });
      setInfoMsg(
        quickRes?.missingRpc
          ? `Clear-Out deal "${proposed.item_name}" sent to Admin (run Migration 006 for instant 15–30% deals).`
          : `Discount ${quickRes?.discount_pct ?? pct}% is outside the 15–30% instant cap — sent to Admin for approval.`
      );
    } catch (err) {
      setErrorMsg(err.message || 'Could not submit clear-out offer request.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (offer) => {
    setErrorMsg('');
    setInfoMsg('');
    try {
      const nextActive = !offer.is_active;
      const quickRes = await toggleSafeClearOutOffer({ offerId: offer.id, isActive: nextActive });
      if (quickRes?.applied) {
        setBundle((prev) => ({
          ...prev,
          clearOutOffers: prev.clearOutOffers.map((o) =>
            o.id === offer.id ? { ...o, is_active: nextActive } : o
          ),
        }));
        setInfoMsg(
          `Clear-Out deal "${offer.item_name}" ${nextActive ? 'activated live' : 'paused'} immediately.`
        );
        return;
      }
      const req = await submitPartnerChangeRequest({
        stallId: stall.id,
        vendorId: partnerUser?.id || stall.vendor_id,
        entityType: 'CLEAR_OUT_TOGGLE',
        targetId: offer.id,
        title: `${nextActive ? 'Activate' : 'Pause'} Clear-Out "${offer.item_name}"`,
        currentSnapshot: { item_name: offer.item_name, is_active: Boolean(offer.is_active) },
        proposedPayload: { is_active: nextActive },
      });
      setBundle((prev) => ({
        ...prev,
        changeRequests: [req, ...(prev.changeRequests || [])],
      }));
      setInfoMsg(`Request to ${nextActive ? 'activate' : 'pause'} "${offer.item_name}" sent to Admin.`);
    } catch (err) {
      setErrorMsg(err.message || 'Could not submit offer toggle request.');
    }
  };

  const handleDelete = async (offer) => {
    setErrorMsg('');
    setInfoMsg('');
    try {
      const req = await submitPartnerChangeRequest({
        stallId: stall.id,
        vendorId: partnerUser?.id || stall.vendor_id,
        entityType: 'CLEAR_OUT_DELETE',
        targetId: offer.id,
        title: `Remove Clear-Out deal "${offer.item_name}"`,
        currentSnapshot: { item_name: offer.item_name, discount_price_inr: offer.discount_price_inr },
        proposedPayload: { delete: true, item_name: offer.item_name },
      });
      setBundle((prev) => ({
        ...prev,
        changeRequests: [req, ...(prev.changeRequests || [])],
      }));
      setInfoMsg(`Removal request for "${offer.item_name}" sent to Admin.`);
    } catch (err) {
      setErrorMsg(err.message || 'Could not submit removal request.');
    }
  };

  return (
    <>
      {bundle.clearOutMissing && (
        <DataStateNotice
          type="warning"
          title="clear_out_offers table missing"
          description="Run backend/supabase/migrations/admin_partner_dashboards.sql in Supabase to enable creating and publishing clear-out offers."
        />
      )}

      {errorMsg && <DataStateNotice type="error" title="Error" description={errorMsg} />}
      {infoMsg && <DataStateNotice type="info" title="Sent for Admin approval" description={infoMsg} />}
      <PendingChangesBanner
        requests={bundle.changeRequests}
        entityTypes={['CLEAR_OUT_ADD', 'CLEAR_OUT_TOGGLE', 'CLEAR_OUT_DELETE']}
        heading="Clear-out deal edits awaiting Admin approval"
      />

      {/* Summary KPIs */}
      <section aria-label="Clear-out impact" className="grid grid-cols-1 gap-gutter-md sm:grid-cols-3">
        <article className="rounded-lg border border-light-outline-variant/60 bg-light-surface-container-lowest p-gutter-md shadow-sm">
          <span className="font-label text-label-md text-light-on-surface-variant">Active Offers</span>
          <p className="mt-1 font-headline text-headline-lg-mobile text-light-on-surface tabular-nums md:text-headline-lg">
            {activeOffers.length}
          </p>
        </article>
        <article className="rounded-lg border border-light-outline-variant/60 bg-light-surface-container-lowest p-gutter-md shadow-sm">
          <span className="font-label text-label-md text-light-on-surface-variant">Portions Listed</span>
          <p className="mt-1 font-headline text-headline-lg-mobile text-light-primary tabular-nums md:text-headline-lg">
            {totalPortionsListed} Bowls
          </p>
        </article>
        <article className="rounded-lg border border-light-outline-variant/60 bg-light-surface-container-lowest p-gutter-md shadow-sm">
          <span className="font-label text-label-md text-light-on-surface-variant">Recoverable Revenue</span>
          <p className="mt-1 font-headline text-headline-lg-mobile text-light-secondary tabular-nums md:text-headline-lg">
            {formatINR(estRecoverable)}
          </p>
        </article>
      </section>

      {/* Create Clear-Out Offer Panel */}
      {showCreate && (
        <section className="rounded-lg border border-light-primary/40 bg-light-surface-container-lowest p-gutter-md shadow-sm sm:p-gutter-lg">
          <div className="mb-gutter-md flex items-center justify-between">
            <h2 className="font-headline text-title-lg text-light-on-surface">
              Create Clear-Out Offer
            </h2>
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              aria-label="Close offer form"
              className="flex h-8 w-8 items-center justify-center rounded-full hover:bg-light-surface-container-low"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
          <form onSubmit={handleCreate} className="grid grid-cols-1 items-end gap-gutter-md sm:grid-cols-2 lg:grid-cols-5">
            <div>
              <label className="mb-1 block font-label text-label-md text-light-on-surface-variant">Menu Item</label>
              <select
                value={form.menu_item_id}
                onChange={(e) => handleSelectMenuItem(e.target.value)}
                className="input-stitch"
              >
                <option value="">Custom item...</option>
                {bundle.menuItems.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({formatINR(m.price_inr)})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-label text-label-md text-light-on-surface-variant">Item Name *</label>
              <input
                required
                value={form.item_name}
                onChange={(e) => setForm({ ...form, item_name: e.target.value })}
                placeholder="e.g. Fruit Bowl"
                className="input-stitch"
              />
            </div>
            <div>
              <label className="mb-1 block font-label text-label-md text-light-on-surface-variant">Original (₹) *</label>
              <input
                type="number"
                required
                min={10}
                value={form.original_price_inr}
                onChange={(e) => setForm({ ...form, original_price_inr: e.target.value })}
                className="input-stitch tabular-nums"
              />
            </div>
            <div>
              <label className="mb-1 block font-label text-label-md text-light-on-surface-variant">Clear-Out (₹) *</label>
              <input
                type="number"
                required
                min={5}
                value={form.discount_price_inr}
                onChange={(e) => setForm({ ...form, discount_price_inr: e.target.value })}
                className="input-stitch tabular-nums"
              />
            </div>
            <div className="flex items-end gap-2">
              <div className="w-24">
                <label className="mb-1 block font-label text-label-md text-light-on-surface-variant">Qty</label>
                <input
                  type="number"
                  required
                  min={1}
                  value={form.remaining_qty}
                  onChange={(e) => setForm({ ...form, remaining_qty: e.target.value })}
                  className="input-stitch tabular-nums"
                />
              </div>
              <button
                type="submit"
                disabled={saving || bundle.clearOutMissing}
                className="flex-1 rounded-full bg-light-primary px-4 py-2.5 font-label text-label-md text-light-on-primary hover:opacity-90 disabled:opacity-50"
              >
                {saving ? 'Submitting...' : 'Request Publish'}
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Clear-Out Offer Cards */}
      {bundle.clearOutOffers.length === 0 ? (
        <EmptyStateCard
          icon={Tag}
          title="No clear-out offers yet"
          description="Discount fresh surplus dishes before closing time to avoid waste and recover revenue."
        />
      ) : (
        <section aria-label="Clear-out deals" className="grid grid-cols-1 gap-gutter-md md:grid-cols-3">
          {bundle.clearOutOffers.map((offer) => (
            <article
              key={offer.id}
              className="flex flex-col overflow-hidden rounded-lg border border-light-outline-variant/60 bg-light-surface-container-lowest shadow-sm"
            >
              <div className="relative aspect-[4/3] bg-fresh-tint">
                <img
                  src="/images/fruit_bowl.jpg"
                  alt={offer.item_name}
                  className="h-full w-full object-cover"
                />
                <span className="absolute left-3 top-3 rounded-full bg-light-secondary px-2.5 py-1 font-label text-label-sm text-light-on-secondary tabular-nums">
                  {offer.discount_pct}% OFF
                </span>
                <button
                  type="button"
                  aria-label="Delete offer"
                  onClick={() => handleDelete(offer)}
                  className="absolute right-3 top-3 flex h-8 w-8 items-center justify-center rounded-full bg-light-surface-container-lowest/90 text-light-error hover:bg-light-error-container"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
              <div className="flex flex-1 flex-col justify-between gap-gutter-sm p-gutter-md">
                <div>
                  <h2 className="font-headline text-title-md text-light-on-surface">
                    {offer.item_name}
                  </h2>
                  <div className="mt-1 flex items-baseline gap-2">
                    <span className="font-headline text-title-lg text-light-primary tabular-nums">
                      {formatINR(offer.discount_price_inr)}
                    </span>
                    <span className="font-body text-body-sm text-light-on-surface-variant line-through tabular-nums">
                      {formatINR(offer.original_price_inr)}
                    </span>
                    <span className="font-body text-body-sm text-light-secondary tabular-nums">
                      · {offer.remaining_qty} left
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleToggle(offer)}
                  className={`w-full rounded-full py-2 font-label text-label-lg transition-opacity hover:opacity-90 ${
                    offer.is_active
                      ? 'bg-fresh-tint text-light-primary'
                      : 'bg-warm-tint text-light-secondary'
                  }`}
                >
                  {offer.is_active ? 'Active · Tap to Pause' : 'Paused · Tap to Activate'}
                </button>
              </div>
            </article>
          ))}
        </section>
      )}
    </>
  );
}
