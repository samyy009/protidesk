import React, { useEffect, useMemo, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { Pencil, Plus, Trash2, UtensilsCrossed, X } from 'lucide-react';
import PendingChangesBanner from '../../components/dashboard/PendingChangesBanner';
import {
  DataStateNotice,
  EmptyStateCard,
} from '../../components/dashboard/DataStateNotice';
import {
  formatINR,
  submitPartnerChangeRequest,
} from '../../services/dashboardService';
import { getItemImage } from '../../data/foodCatalog';

const CATEGORIES = ['All Items', 'Sprouts & Salads', 'High Protein', 'Breakfast', 'Snacks'];

const EMPTY_FORM = {
  id: null,
  name: '',
  description: '',
  category: 'Sprouts & Salads',
  price_inr: '',
  protein_grams: '',
  calories: '',
  prep_time_mins: '8',
  prepared_qty: '25',
  walk_in_buffer: '5',
  clear_out_eligible: false,
};

export default function PartnerMenuPage() {
  const { partnerUser, stall, bundle, setBundle, setHeaderActions } = useOutletContext();
  const [catFilter, setCatFilter] = useState('All Items');
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [infoMsg, setInfoMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    setHeaderActions?.(
      <button
        type="button"
        onClick={() => {
          setForm(EMPTY_FORM);
          setShowForm(true);
        }}
        className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-light-primary px-4 py-2 font-label text-label-md text-light-on-primary hover:opacity-90"
      >
        <Plus className="h-[18px] w-[18px]" />
        <span>Add Item</span>
      </button>
    );
    return () => setHeaderActions?.(null);
  }, [setHeaderActions]);

  const filtered = useMemo(() => {
    if (catFilter === 'All Items') return bundle.menuItems;
    return bundle.menuItems.filter((item) => (item.category || 'Sprouts & Salads') === catFilter);
  }, [bundle.menuItems, catFilter]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg('');
    setInfoMsg('');
    try {
      const vendorId = partnerUser?.id || stall.vendor_id;
      if (form.id) {
        const parsedPrice = Math.round(Number(form.price_inr) || 0);
        if (parsedPrice < 1) {
          throw new Error('Dish price must be at least ₹1.');
        }
        const existing = bundle.menuItems.find((m) => m.id === form.id);
        const proposed = {
          name: form.name.trim(),
          description: form.description.trim(),
          category: form.category,
          price_inr: parsedPrice,
          protein_grams: Math.max(0, Number(form.protein_grams) || 0),
          calories: Math.max(0, Number(form.calories) || 0),
          prep_time_mins: Math.max(1, Number(form.prep_time_mins) || 8),
          clear_out_eligible: Boolean(form.clear_out_eligible),
        };
        const req = await submitPartnerChangeRequest({
          stallId: stall.id,
          vendorId,
          entityType: 'MENU_EDIT',
          targetId: form.id,
          title: `Edit dish "${proposed.name}" (₹${proposed.price_inr})`,
          currentSnapshot: existing
            ? {
                name: existing.name,
                description: existing.description || '',
                category: existing.category || 'Sprouts & Salads',
                price_inr: existing.price_inr,
                protein_grams: existing.protein_grams || 0,
                calories: existing.calories || 0,
                prep_time_mins: existing.prep_time_mins || existing.prep_mins || 8,
                clear_out_eligible: Boolean(existing.clear_out_eligible),
              }
            : {},
          proposedPayload: proposed,
        });
        setBundle((prev) => ({
          ...prev,
          changeRequests: [req, ...(prev.changeRequests || [])],
        }));
        setInfoMsg(
          `Edit request for "${proposed.name}" sent to Admin. Changes will apply once Admin approves.`
        );
      } else {
        const prepared = Math.max(0, Number(form.prepared_qty) || 25);
        const buffer = Math.max(0, Math.min(prepared, Number(form.walk_in_buffer) || 0));
        const proposed = {
          name: form.name.trim(),
          description: form.description.trim(),
          category: form.category,
          price_inr: Math.max(1, Number(form.price_inr) || 0),
          protein_grams: Math.max(0, Number(form.protein_grams) || 0),
          calories: Math.max(0, Number(form.calories) || 0),
          prep_time_mins: Math.max(1, Number(form.prep_time_mins) || 8),
          prepared_qty: prepared,
          walk_in_buffer: buffer,
          clear_out_eligible: Boolean(form.clear_out_eligible),
        };
        const req = await submitPartnerChangeRequest({
          stallId: stall.id,
          vendorId,
          entityType: 'MENU_ADD',
          title: `Add new dish "${proposed.name}" (₹${proposed.price_inr})`,
          currentSnapshot: {},
          proposedPayload: proposed,
        });
        setBundle((prev) => ({
          ...prev,
          changeRequests: [req, ...(prev.changeRequests || [])],
        }));
        setInfoMsg(
          `New dish "${proposed.name}" sent to Admin for approval before going live.`
        );
      }
      setShowForm(false);
      setForm(EMPTY_FORM);
    } catch (err) {
      setErrorMsg(err.message || 'Could not submit menu change request.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleAvailability = async (item) => {
    setErrorMsg('');
    setInfoMsg('');
    try {
      const nextActive = !item.is_active;
      const req = await submitPartnerChangeRequest({
        stallId: stall.id,
        vendorId: partnerUser?.id || stall.vendor_id,
        entityType: 'MENU_TOGGLE',
        targetId: item.id,
        title: `${nextActive ? 'Enable' : 'Pause'} dish "${item.name}"`,
        currentSnapshot: { name: item.name, is_active: Boolean(item.is_active) },
        proposedPayload: { is_active: nextActive },
      });
      setBundle((prev) => ({
        ...prev,
        changeRequests: [req, ...(prev.changeRequests || [])],
      }));
      setInfoMsg(
        `Request to ${nextActive ? 'enable' : 'pause'} "${item.name}" sent to Admin for approval.`
      );
    } catch (err) {
      setErrorMsg(err.message || 'Could not submit availability change.');
    }
  };

  const handleDelete = async (item) => {
    if (!window.confirm(`Send request to Admin to remove "${item.name}" from your live menu?`)) return;
    setErrorMsg('');
    setInfoMsg('');
    try {
      const req = await submitPartnerChangeRequest({
        stallId: stall.id,
        vendorId: partnerUser?.id || stall.vendor_id,
        entityType: 'MENU_DELETE',
        targetId: item.id,
        title: `Remove dish "${item.name}"`,
        currentSnapshot: { name: item.name, price_inr: item.price_inr },
        proposedPayload: { delete: true, name: item.name },
      });
      setBundle((prev) => ({
        ...prev,
        changeRequests: [req, ...(prev.changeRequests || [])],
      }));
      setInfoMsg(`Removal request for "${item.name}" sent to Admin.`);
    } catch (err) {
      setErrorMsg(err.message || 'Could not submit removal request.');
    }
  };

  return (
    <>
      {errorMsg && <DataStateNotice type="error" title="Menu error" description={errorMsg} />}
      {infoMsg && <DataStateNotice type="info" title="Sent for Admin approval" description={infoMsg} />}
      <PendingChangesBanner
        requests={bundle.changeRequests}
        entityTypes={['MENU_ADD', 'MENU_EDIT', 'MENU_TOGGLE', 'MENU_DELETE']}
        heading="Menu changes awaiting Admin approval"
      />

      {/* Collapsible Add / Edit Dish Form */}
      {showForm && (
        <section className="rounded-lg border border-light-primary/40 bg-light-surface-container-lowest p-gutter-md shadow-sm sm:p-gutter-lg">
          <div className="mb-gutter-md flex items-center justify-between">
            <h2 className="font-headline text-title-lg text-light-on-surface">
              {form.id ? 'Edit Dish' : 'Add New Dish'}
            </h2>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              aria-label="Close form"
              className="flex h-8 w-8 items-center justify-center rounded-full hover:bg-light-surface-container-low"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
          <p className="mb-gutter-md rounded-md bg-warm-tint px-3 py-2 font-body text-body-sm text-light-secondary">
            Menu additions, prices, and dish edits require ProtiDesk Admin approval before going live to buyers.
          </p>
          <form onSubmit={handleSubmit} className="grid grid-cols-1 items-end gap-gutter-md sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="mb-1 block font-label text-label-md text-light-on-surface-variant">Dish Name *</label>
              <input
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="e.g. Quinoa Chickpea Bowl"
                className="input-stitch"
              />
            </div>
            <div>
              <label className="mb-1 block font-label text-label-md text-light-on-surface-variant">Category</label>
              <select
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                className="input-stitch"
              >
                <option value="Sprouts & Salads">Sprouts &amp; Salads</option>
                <option value="High Protein">High Protein</option>
                <option value="Breakfast">Breakfast</option>
                <option value="Snacks">Snacks</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block font-label text-label-md text-light-on-surface-variant">Price (₹) *</label>
              <input
                type="number"
                required
                min={10}
                value={form.price_inr}
                onChange={(e) => setForm({ ...form, price_inr: e.target.value })}
                placeholder="120"
                className="input-stitch tabular-nums"
              />
            </div>
            <div>
              <label className="mb-1 block font-label text-label-md text-light-on-surface-variant">Protein (g)</label>
              <input
                type="number"
                min={0}
                value={form.protein_grams}
                onChange={(e) => setForm({ ...form, protein_grams: e.target.value })}
                placeholder="20"
                className="input-stitch tabular-nums"
              />
            </div>
            <div>
              <label className="mb-1 block font-label text-label-md text-light-on-surface-variant">Calories (kcal)</label>
              <input
                type="number"
                min={0}
                value={form.calories}
                onChange={(e) => setForm({ ...form, calories: e.target.value })}
                placeholder="280"
                className="input-stitch tabular-nums"
              />
            </div>
            <div>
              <label className="mb-1 block font-label text-label-md text-light-on-surface-variant">Prep Time (mins)</label>
              <input
                type="number"
                min={1}
                value={form.prep_time_mins}
                onChange={(e) => setForm({ ...form, prep_time_mins: e.target.value })}
                placeholder="8"
                className="input-stitch tabular-nums"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block font-label text-label-md text-light-on-surface-variant">Description</label>
              <input
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                placeholder="Short ingredient summary"
                className="input-stitch"
              />
            </div>
            {!form.id && (
              <>
                <div>
                  <label className="mb-1 block font-label text-label-md text-light-on-surface-variant">Initial Prepared Qty</label>
                  <input
                    type="number"
                    min={0}
                    value={form.prepared_qty}
                    onChange={(e) => setForm({ ...form, prepared_qty: e.target.value })}
                    className="input-stitch tabular-nums"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-label text-label-md text-light-on-surface-variant">Walk-In Buffer</label>
                  <input
                    type="number"
                    min={0}
                    value={form.walk_in_buffer}
                    onChange={(e) => setForm({ ...form, walk_in_buffer: e.target.value })}
                    className="input-stitch tabular-nums"
                  />
                </div>
              </>
            )}
            <label className="inline-flex items-center gap-2 pb-2 font-body text-body-md text-light-on-surface">
              <input
                type="checkbox"
                checked={form.clear_out_eligible}
                onChange={(e) => setForm({ ...form, clear_out_eligible: e.target.checked })}
                className="h-4 w-4 rounded border-light-outline-variant accent-light-primary"
              />
              Clear-out eligible
            </label>
            <button
              type="submit"
              disabled={saving}
              className="rounded-full bg-light-primary px-5 py-2.5 font-label text-label-lg text-light-on-primary hover:opacity-90 disabled:opacity-50"
            >
              {saving ? 'Submitting...' : form.id ? 'Request Dish Update' : 'Request Add Dish'}
            </button>
          </form>
        </section>
      )}

      {/* Category Filter Pills */}
      <div className="no-scrollbar flex items-center gap-2 overflow-x-auto pb-1">
        {CATEGORIES.map((cat) => {
          const active = catFilter === cat;
          return (
            <button
              key={cat}
              type="button"
              onClick={() => setCatFilter(cat)}
              className={`whitespace-nowrap rounded-full px-4 py-2 font-label text-label-md transition-colors ${
                active
                  ? 'bg-light-primary text-light-on-primary'
                  : 'border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface-variant hover:bg-light-surface-container-low'
              }`}
            >
              {cat === 'All Items' ? `All Items (${bundle.menuItems.length})` : cat}
            </button>
          );
        })}
      </div>

      {/* Menu Food Cards Grid */}
      {filtered.length === 0 ? (
        <EmptyStateCard
          icon={UtensilsCrossed}
          title="No menu items yet"
          description="Click Add Item above to publish your first healthy dish."
        />
      ) : (
        <section aria-label="Menu items" className="grid grid-cols-1 gap-gutter-md md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((item) => (
            <article
              key={item.id}
              className="flex flex-col overflow-hidden rounded-lg border border-light-outline-variant/60 bg-light-surface-container-lowest shadow-sm"
            >
              <div className="relative aspect-[4/3] bg-light-surface-container-low">
                <img
                  src={getItemImage({ image: item.image_url, name: item.name })}
                  alt={item.name}
                  className="h-full w-full object-cover"
                />
                <span
                  className={`absolute left-3 top-3 rounded-full px-2.5 py-1 font-label text-label-sm ${
                    item.clear_out_eligible
                      ? 'bg-warm-tint text-light-secondary'
                      : 'bg-light-surface-container-lowest/95 text-light-primary'
                  }`}
                >
                  {item.clear_out_eligible
                    ? 'Clear-Out Eligible'
                    : item.protein_grams
                    ? `${item.protein_grams}g Protein`
                    : item.category || 'Fresh'}
                </span>
              </div>
              <div className="flex flex-1 flex-col justify-between gap-gutter-sm p-gutter-md">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <h2 className="font-headline text-title-md text-light-on-surface">
                      {item.name}
                    </h2>
                    <span className="shrink-0 font-headline text-title-md text-light-primary tabular-nums">
                      {formatINR(item.price_inr)}
                    </span>
                  </div>
                  <p className="mt-1 font-body text-body-sm text-light-on-surface-variant">
                    {item.category || 'Sprouts & Salads'} · {item.prep_time_mins || 8} min prep
                    {item.calories ? ` · ${item.calories} kcal` : ''}
                  </p>
                </div>
                <div className="flex items-center justify-between gap-2 border-t border-light-surface-container pt-3">
                  <button
                    type="button"
                    onClick={() => handleToggleAvailability(item)}
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-label text-label-sm ${
                      item.is_active
                        ? 'bg-fresh-tint text-light-primary'
                        : 'bg-warm-tint text-light-secondary'
                    }`}
                  >
                    <span
                      className={`h-2 w-2 rounded-full ${
                        item.is_active ? 'bg-light-primary' : 'bg-light-secondary'
                      }`}
                    />
                    <span>{item.is_active ? 'Available' : 'Paused'}</span>
                  </button>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      aria-label="Edit item"
                      onClick={() => {
                        setForm({
                          id: item.id,
                          name: item.name,
                          description: item.description || '',
                          category: item.category || 'Sprouts & Salads',
                          price_inr: String(item.price_inr || ''),
                          protein_grams: String(item.protein_grams || ''),
                          calories: String(item.calories || ''),
                          prep_time_mins: String(item.prep_time_mins || item.prep_mins || 8),
                          prepared_qty: String(item.prepared_qty || 0),
                          walk_in_buffer: String(item.walk_in_buffer || 0),
                          clear_out_eligible: Boolean(item.clear_out_eligible),
                        });
                        setShowForm(true);
                      }}
                      className="flex h-8 w-8 items-center justify-center rounded-full text-light-on-surface-variant hover:bg-light-surface-container-low"
                    >
                      <Pencil className="h-[18px] w-[18px]" />
                    </button>
                    <button
                      type="button"
                      aria-label="Delete item"
                      onClick={() => handleDelete(item)}
                      className="flex h-8 w-8 items-center justify-center rounded-full text-light-error hover:bg-light-error-container/40"
                    >
                      <Trash2 className="h-[18px] w-[18px]" />
                    </button>
                  </div>
                </div>
              </div>
            </article>
          ))}
        </section>
      )}
    </>
  );
}
