import React, { useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { MapPin, Navigation } from 'lucide-react';
import StallMap from '../../components/StallMap';
import PendingChangesBanner from '../../components/dashboard/PendingChangesBanner';
import { DataStateNotice } from '../../components/dashboard/DataStateNotice';
import {
  quickPartnerGpsCheckin,
  submitPartnerChangeRequest,
  updatePartnerStall,
} from '../../services/dashboardService';

export default function PartnerLocationPage() {
  const { partnerUser, stall, setStall, bundle, setBundle, setHeaderActions } = useOutletContext();
  const [landmark, setLandmark] = useState(stall.landmark || '');
  const [morningOpen, setMorningOpen] = useState(stall.morning_open_time || stall.scheduled_open_time || '07:00 AM');
  const [morningClose, setMorningClose] = useState(stall.closing_time || '11:30 AM');
  const [eveningOpen, setEveningOpen] = useState(stall.evening_open_time || '04:30 PM');
  const [eveningClose, setEveningClose] = useState(stall.evening_closing_time || '09:30 PM');
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    setLandmark(stall.landmark || '');
    setMorningOpen(stall.morning_open_time || stall.scheduled_open_time || '07:00 AM');
    setMorningClose(stall.closing_time || '11:30 AM');
    setEveningOpen(stall.evening_open_time || '04:30 PM');
    setEveningClose(stall.evening_closing_time || '09:30 PM');
  }, [
    stall.id,
    stall.landmark,
    stall.morning_open_time,
    stall.scheduled_open_time,
    stall.closing_time,
    stall.evening_open_time,
    stall.evening_closing_time,
  ]);

  const handleToggleLive = async () => {
    setErrorMsg('');
    try {
      const updated = await updatePartnerStall(stall.id, {
        is_open: !stall.is_open,
        emergency_closed: false,
        last_checkin_at: new Date().toISOString(),
      });
      setStall(updated);
    } catch (err) {
      setErrorMsg(err.message || 'Could not toggle pickup status.');
    }
  };

  useEffect(() => {
    setHeaderActions?.(
      <button
        type="button"
        aria-pressed={Boolean(stall.is_open)}
        onClick={handleToggleLive}
        className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-4 py-2 font-label text-label-md ${
          stall.is_open ? 'bg-fresh-tint text-light-primary' : 'bg-warm-tint text-light-secondary'
        }`}
      >
        <span
          className={`h-2 w-2 rounded-full ${
            stall.is_open ? 'bg-light-primary' : 'bg-light-secondary'
          }`}
        />
        <span>{stall.is_open ? 'Open for Pickup' : 'Stall Closed'}</span>
      </button>
    );
    return () => setHeaderActions?.(null);
  }, [stall.is_open, setHeaderActions]);

  const handleUpdateGps = () => {
    if (!navigator.geolocation) {
      setErrorMsg('Geolocation is not supported in this browser.');
      return;
    }
    setErrorMsg('');
    setMsg('');
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(5));
        const lng = Number(pos.coords.longitude.toFixed(5));
        try {
          const quickRes = await quickPartnerGpsCheckin({ stallId: stall.id, lat, lng });
          if (quickRes?.applied) {
            setStall((prev) => ({
              ...prev,
              lat,
              lng,
              last_checkin_at: new Date().toISOString(),
            }));
            setMsg(
              `Live GPS pin updated immediately (${quickRes.distance_meters ?? 0} m from previous spot).`
            );
            return;
          }

          const distNote = Number.isFinite(quickRes?.distance_meters)
            ? ` (${quickRes.distance_meters} m move > 150 m limit)`
            : '';
          const req = await submitPartnerChangeRequest({
            stallId: stall.id,
            vendorId: partnerUser?.id || stall.vendor_id,
            entityType: 'STALL_LOCATION',
            targetId: stall.id,
            title: `Update live GPS pin (${lat.toFixed(4)}° N, ${lng.toFixed(4)}° E)${distNote}`,
            currentSnapshot: {
              lat: Number(stall.lat) || 12.9719,
              lng: Number(stall.lng) || 77.6412,
            },
            proposedPayload: { lat, lng },
          });
          setBundle((prev) => ({
            ...prev,
            changeRequests: [req, ...(prev.changeRequests || [])],
          }));
          setMsg(
            quickRes?.missingRpc
              ? `GPS relocation request (${lat}° N, ${lng}° E) sent to Admin (run Migration 006 for instant ≤150m check-ins).`
              : `Move is ${quickRes?.distance_meters ?? '>150'} m from your pin (>150 m instant limit) — sent to Admin for approval.`
          );
        } catch (err) {
          setErrorMsg(err.message || 'Could not update or submit GPS pin.');
        }
      },
      () => {
        setErrorMsg('Location permission denied. Allow GPS access in your browser to submit a live pin change.');
      }
    );
  };

  const handleSaveDetails = async (e) => {
    e.preventDefault();
    setSaving(true);
    setMsg('');
    setErrorMsg('');
    try {
      const proposed = {
        landmark: landmark.trim(),
        morning_open_time: morningOpen.trim(),
        closing_time: morningClose.trim(),
        evening_open_time: eveningOpen.trim(),
        evening_closing_time: eveningClose.trim(),
      };
      const req = await submitPartnerChangeRequest({
        stallId: stall.id,
        vendorId: partnerUser?.id || stall.vendor_id,
        entityType: 'STALL_LOCATION',
        targetId: stall.id,
        title: `Update landmark & timings (${proposed.landmark || stall.name})`,
        currentSnapshot: {
          landmark: stall.landmark || '',
          morning_open_time: stall.morning_open_time || stall.scheduled_open_time || '07:00 AM',
          closing_time: stall.closing_time || '11:30 AM',
          evening_open_time: stall.evening_open_time || '04:30 PM',
          evening_closing_time: stall.evening_closing_time || '09:30 PM',
        },
        proposedPayload: proposed,
      });
      setBundle((prev) => ({
        ...prev,
        changeRequests: [req, ...(prev.changeRequests || [])],
      }));
      setMsg('Location and operating hours request sent to Admin for approval.');
    } catch (err) {
      setErrorMsg(err.message || 'Could not submit location change request.');
    } finally {
      setSaving(false);
    }
  };

  const lat = Number(stall.lat) || 12.9719;
  const lng = Number(stall.lng) || 77.6412;

  return (
    <>
      {errorMsg && <DataStateNotice type="error" title="Location update failed" description={errorMsg} />}
      {msg && <DataStateNotice type="info" title="Submitted for Admin approval" description={msg} />}
      <PendingChangesBanner
        requests={bundle?.changeRequests}
        entityTypes={['STALL_LOCATION']}
        heading="Location & timing updates awaiting Admin approval"
      />

      <div className="grid grid-cols-1 gap-gutter-lg lg:grid-cols-12">
        {/* Map Preview */}
        <section className="flex flex-col overflow-hidden rounded-lg border border-light-outline-variant/60 bg-light-surface-container-lowest shadow-sm lg:col-span-7">
          <div className="p-gutter-md pb-0">
            <StallMap
              stalls={[
                {
                  id: stall.id,
                  name: stall.name,
                  landmark: stall.landmark || '',
                  lat,
                  lng,
                  isOpen: Boolean(stall.is_open),
                  rainMode: stall.rain_mode || 'NORMAL',
                  clearOutActive: Boolean(stall.clear_out_active),
                  emergencyClosed: Boolean(stall.emergency_closed),
                },
              ]}
              heightClass="h-64 sm:h-80"
            />
          </div>

          <div className="flex flex-col gap-gutter-sm p-gutter-md">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-label text-label-lg text-light-on-surface">{stall.name}</p>
                <p className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
                  {lat.toFixed(4)}° N, {lng.toFixed(4)}° E
                </p>
              </div>
              <button
                type="button"
                onClick={handleUpdateGps}
                className="btn-stitch-tertiary"
              >
                <Navigation className="h-4 w-4" /> Pin Live GPS
              </button>
            </div>

            <form id="partner-location-form" onSubmit={handleSaveDetails} className="mt-2 space-y-3 border-t border-light-surface-container pt-gutter-md">
              <div>
                <label className="mb-1 flex items-center gap-1 font-label text-label-md text-light-on-surface">
                  <MapPin className="h-4 w-4 text-light-primary" /> Landmark &amp; Address
                </label>
                <input
                  value={landmark}
                  onChange={(e) => setLandmark(e.target.value)}
                  placeholder="e.g. 100 Feet Road, opposite Metro Pillar 42"
                  className="input-stitch"
                />
              </div>
              <button type="submit" disabled={saving} className="btn-stitch-primary">
                {saving ? 'Submitting...' : 'Request Location & Hours Change'}
              </button>
            </form>
          </div>
        </section>

        {/* Operating Hours & Compliance */}
        <section className="flex flex-col gap-gutter-md rounded-lg border border-light-outline-variant/60 bg-light-surface-container-lowest p-gutter-md shadow-sm sm:p-gutter-lg lg:col-span-5">
          <h2 className="font-headline text-title-lg text-light-on-surface">Operating Hours</h2>

          <div className="flex flex-col gap-gutter-sm">
            <div className="rounded-md bg-light-surface-container-low p-3">
              <div className="mb-2 flex items-center justify-between">
                <p className="font-label text-label-md text-light-on-surface">Morning Shift</p>
                <span className="rounded-full bg-fresh-tint px-2.5 py-0.5 font-label text-label-sm text-light-primary">
                  Active
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  value={morningOpen}
                  onChange={(e) => setMorningOpen(e.target.value)}
                  aria-label="Morning open time"
                  className="input-stitch py-1.5 text-body-sm tabular-nums"
                />
                <input
                  value={morningClose}
                  onChange={(e) => setMorningClose(e.target.value)}
                  aria-label="Morning close time"
                  className="input-stitch py-1.5 text-body-sm tabular-nums"
                />
              </div>
            </div>

            <div className="rounded-md bg-light-surface-container-low p-3">
              <div className="mb-2 flex items-center justify-between">
                <p className="font-label text-label-md text-light-on-surface">Evening Shift</p>
                <span className="rounded-full bg-fresh-tint px-2.5 py-0.5 font-label text-label-sm text-light-primary">
                  Active
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  value={eveningOpen}
                  onChange={(e) => setEveningOpen(e.target.value)}
                  aria-label="Evening open time"
                  className="input-stitch py-1.5 text-body-sm tabular-nums"
                />
                <input
                  value={eveningClose}
                  onChange={(e) => setEveningClose(e.target.value)}
                  aria-label="Evening close time"
                  className="input-stitch py-1.5 text-body-sm tabular-nums"
                />
              </div>
            </div>
            <button
              type="submit"
              form="partner-location-form"
              disabled={saving}
              className="btn-stitch-tertiary w-full"
            >
              {saving ? 'Submitting...' : 'Submit Timing Changes for Approval'}
            </button>
          </div>

          <div className="flex flex-col gap-gutter-sm border-t border-light-surface-container pt-gutter-md">
            <h3 className="font-headline text-title-md text-light-on-surface">
              Compliance &amp; Stall Profile
            </h3>
            <div className="flex items-center justify-between gap-2 font-body text-body-md">
              <span className="text-light-on-surface-variant">FSSAI Registration</span>
              <span className="font-mono text-mono-sm text-light-primary tabular-nums">
                {stall.fssai_number || 'Pending'}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 font-body text-body-md">
              <span className="text-light-on-surface-variant">Hygiene Badge</span>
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
          </div>
        </section>
      </div>
    </>
  );
}
