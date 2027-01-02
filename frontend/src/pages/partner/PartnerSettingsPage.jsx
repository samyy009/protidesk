import React, { useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { AlertOctagon, CloudRain, QrCode, Store, Trash2 } from 'lucide-react';
import QrStandeeModal from '../../components/QrStandeeModal';
import PendingChangesBanner from '../../components/dashboard/PendingChangesBanner';
import StrongPasswordCard from '../../components/dashboard/StrongPasswordCard';
import AccountDeletionModal from '../../components/AccountDeletionModal';
import SupportContact from '../../components/SupportContact';
import { DataStateNotice } from '../../components/dashboard/DataStateNotice';
import {
  submitPartnerChangeRequest,
  updatePartnerStall,
} from '../../services/dashboardService';
import { triggerRainRolloverRPC } from '../../services/supabaseClient';

export default function PartnerSettingsPage() {
  const { partnerUser, stall, setStall, bundle, setBundle } = useOutletContext();
  const [upiId, setUpiId] = useState(stall.upi_id || '');
  const [slotCapacity, setSlotCapacity] = useState(String(stall.slot_capacity || 15));
  const [saving, setSaving] = useState(false);
  const [showQr, setShowQr] = useState(false);
  const [showDeletion, setShowDeletion] = useState(false);
  const [msg, setMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    setUpiId(stall.upi_id || '');
    setSlotCapacity(String(stall.slot_capacity || 15));
  }, [stall.id, stall.upi_id, stall.slot_capacity]);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setMsg('');
    setErrorMsg('');
    try {
      const nextUpi = upiId.trim();
      const nextCap = Math.max(1, Math.min(100, Number(slotCapacity) || 15));
      const req = await submitPartnerChangeRequest({
        stallId: stall.id,
        vendorId: partnerUser?.id || stall.vendor_id,
        entityType: 'STALL_PROFILE',
        targetId: stall.id,
        title: `Update UPI (${nextUpi || 'unchanged'}) & Slot Capacity (${nextCap})`,
        currentSnapshot: {
          upi_id: stall.upi_id || '',
          slot_capacity: stall.slot_capacity || 15,
        },
        proposedPayload: {
          upi_id: nextUpi,
          slot_capacity: nextCap,
        },
      });
      setBundle((prev) => ({
        ...prev,
        changeRequests: [req, ...(prev.changeRequests || [])],
      }));
      setMsg('UPI & slot capacity update sent to Admin. Changes take effect once approved.');
    } catch (err) {
      setErrorMsg(err.message || 'Could not submit settings change request.');
    } finally {
      setSaving(false);
    }
  };

  const handleRainMode = async (mode) => {
    setErrorMsg('');
    setMsg('');
    try {
      if (mode === 'PAUSED_RAIN') {
        const res = await triggerRainRolloverRPC(stall.id);
        setStall((prev) => ({
          ...prev,
          rain_mode: 'PAUSED_RAIN',
          is_open: false,
          last_checkin_at: new Date().toISOString(),
        }));
        const extended = res?.passes_extended ?? 0;
        const already = Boolean(res?.already_rolled_over_today);
        setMsg(
          already
            ? 'Stall paused for rain. Active routine passes were already rolled over +1 day today.'
            : `Stall paused for rain. ${extended} active routine pass(es) automatically rolled over +1 day.`
        );
        return;
      }

      const updated = await updatePartnerStall(stall.id, {
        rain_mode: mode,
        is_open: true,
        last_checkin_at: new Date().toISOString(),
      });
      setStall(updated);
      setMsg(`Rain protocol updated to ${mode.replace('_', ' ')}.`);
    } catch (err) {
      setErrorMsg(err.message || 'Could not update rain protocol.');
    }
  };

  const handleEmergencyClose = async () => {
    setErrorMsg('');
    try {
      const nextEmergency = !stall.emergency_closed;
      const updated = await updatePartnerStall(stall.id, {
        emergency_closed: nextEmergency,
        is_open: !nextEmergency,
      });
      setStall(updated);
    } catch (err) {
      setErrorMsg(err.message || 'Could not update emergency status.');
    }
  };

  return (
    <>
      {errorMsg && <DataStateNotice type="error" title="Update failed" description={errorMsg} />}
      {msg && <DataStateNotice type="info" title="Submitted / Updated" description={msg} />}
      <PendingChangesBanner
        requests={bundle?.changeRequests}
        entityTypes={['STALL_PROFILE']}
        heading="Stall profile & UPI changes awaiting Admin approval"
      />

      <div className="grid grid-cols-1 gap-gutter-lg lg:grid-cols-2">
        {/* Stall Profile & UPI */}
        <section className="rounded-lg border border-light-outline-variant/60 bg-light-surface-container-lowest p-gutter-md shadow-sm sm:p-gutter-lg">
          <div className="mb-gutter-md flex items-center gap-gutter-sm">
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-fresh-tint text-light-primary">
              <Store className="h-5 w-5" />
            </span>
            <div>
              <h2 className="font-headline text-title-lg text-light-on-surface">
                Stall Profile &amp; UPI
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Direct payments and order slot capacity
              </p>
            </div>
          </div>

          <form onSubmit={handleSave} className="space-y-gutter-md">
            <div>
              <label className="mb-1 block font-label text-label-md text-light-on-surface">
                Direct UPI ID
              </label>
              <input
                value={upiId}
                onChange={(e) => setUpiId(e.target.value)}
                placeholder="yourstall@upi"
                className="input-stitch font-mono"
              />
            </div>
            <div>
              <label className="mb-1 block font-label text-label-md text-light-on-surface">
                Orders per Pickup Slot
              </label>
              <input
                type="number"
                min={1}
                max={100}
                value={slotCapacity}
                onChange={(e) => setSlotCapacity(e.target.value)}
                className="input-stitch tabular-nums"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button type="submit" disabled={saving} className="btn-stitch-primary">
                {saving ? 'Submitting...' : 'Request Settings Change'}
              </button>
              <button
                type="button"
                onClick={() => setShowQr(true)}
                className="btn-stitch-tertiary"
              >
                <QrCode className="h-4 w-4" /> Print Stall QR Standee
              </button>
            </div>
          </form>
        </section>

        {/* Rain Protocol & Emergency Close */}
        <section className="flex flex-col gap-gutter-md rounded-lg border border-light-outline-variant/60 bg-light-surface-container-lowest p-gutter-md shadow-sm sm:p-gutter-lg">
          <div className="flex items-center gap-gutter-sm">
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-warm-tint text-light-secondary">
              <CloudRain className="h-5 w-5" />
            </span>
            <div>
              <h2 className="font-headline text-title-lg text-light-on-surface">
                Rain Protocol &amp; Safety
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Quickly pause orders or switch to sheltered pickup
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            {[
              { id: 'NORMAL', label: 'Normal Open' },
              { id: 'SHELTER_DROP', label: 'Shelter Drop' },
              { id: 'PAUSED_RAIN', label: 'Pause (Rain)' },
            ].map((mode) => (
              <button
                key={mode.id}
                type="button"
                onClick={() => handleRainMode(mode.id)}
                className={`rounded-full px-3 py-2.5 font-label text-label-md transition-colors ${
                  stall.rain_mode === mode.id
                    ? mode.id === 'PAUSED_RAIN'
                      ? 'bg-light-secondary text-light-on-secondary'
                      : 'bg-light-primary text-light-on-primary'
                    : 'border border-light-outline-variant bg-light-surface-container-low text-light-on-surface hover:bg-fresh-tint'
                }`}
              >
                {mode.label}
              </button>
            ))}
          </div>

          <div className="mt-2 border-t border-light-surface-container pt-gutter-md">
            <button
              type="button"
              onClick={handleEmergencyClose}
              className={`flex w-full items-center justify-center gap-2 rounded-full px-4 py-3 font-label text-label-lg ${
                stall.emergency_closed
                  ? 'bg-light-primary text-light-on-primary'
                  : 'bg-light-error-container text-light-on-error-container hover:opacity-90'
              }`}
            >
              <AlertOctagon className="h-5 w-5" />
              {stall.emergency_closed ? 'Reopen Stall Now' : 'Emergency Close Stall'}
            </button>
          </div>
        </section>

        <div className="lg:col-span-2">
          <StrongPasswordCard role="VENDOR" email={partnerUser?.email || ''} />
        </div>

        <section className="flex flex-col justify-between gap-gutter-md rounded-lg border border-light-outline-variant/60 bg-light-surface-container-lowest p-gutter-md shadow-sm sm:flex-row sm:items-center sm:p-gutter-lg lg:col-span-2">
          <div className="space-y-1">
            <h2 className="font-headline text-title-md text-light-on-surface">
              Support &amp; Account Deletion
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Need help with payouts, stall approval, or removing your partner account?
            </p>
            <SupportContact subject="ProtiDesk Partner Support" />
          </div>
          <button
            type="button"
            onClick={() => setShowDeletion(true)}
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full border border-light-error/40 bg-light-error-container/60 px-4 py-2 font-label text-label-md text-light-on-error-container hover:opacity-90"
          >
            <Trash2 className="h-4 w-4" />
            Request Account Deletion
          </button>
        </section>
      </div>

      {showQr && (
        <QrStandeeModal
          stall={{
            id: stall.id,
            name: stall.name,
            landmark: stall.landmark || '',
            upiId: stall.upi_id || '',
            verifiedClean: Boolean(stall.verified_clean),
            category: stall.category === 'POPUP_BOWLS' ? 'popup' : 'budget',
          }}
          onClose={() => setShowQr(false)}
        />
      )}

      <AccountDeletionModal
        isOpen={showDeletion}
        onClose={() => setShowDeletion(false)}
        user={partnerUser}
      />
    </>
  );
}
