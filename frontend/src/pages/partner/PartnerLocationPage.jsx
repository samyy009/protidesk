import React, { useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { MapPin, Navigation } from 'lucide-react';
import StallMap from '../../components/StallMap';
import { DataStateNotice } from '../../components/dashboard/DataStateNotice';
import { updatePartnerStall } from '../../services/dashboardService';

export default function PartnerLocationPage() {
  const { stall, setStall, setHeaderActions } = useOutletContext();
  const [landmark, setLandmark] = useState(stall.landmark || '');
  const [morningOpen, setMorningOpen] = useState(stall.morning_open_time || stall.scheduled_open_time || '07:00 AM');
  const [morningClose, setMorningClose] = useState(stall.closing_time || '11:30 AM');
  const [eveningOpen, setEveningOpen] = useState(stall.evening_open_time || '04:30 PM');
  const [eveningClose, setEveningClose] = useState(stall.evening_closing_time || '09:30 PM');
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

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
          const updated = await updatePartnerStall(stall.id, {
            location: `SRID=4326;POINT(${lng} ${lat})`,
            last_checkin_at: new Date().toISOString(),
          });
          setStall(updated);
          setMsg(`Live GPS pin updated to ${lat}° N, ${lng}° E.`);
        } catch (err) {
          setErrorMsg(err.message || 'Could not save GPS pin.');
        }
      },
      () => {
        setErrorMsg('Location permission denied. Allow GPS access in your browser to update your live pin.');
      }
    );
  };

  const handleSaveDetails = async (e) => {
    e.preventDefault();
    setSaving(true);
    setMsg('');
    setErrorMsg('');
    try {
      const updated = await updatePartnerStall(stall.id, {
        landmark: landmark.trim(),
        morning_open_time: morningOpen.trim(),
        closing_time: morningClose.trim(),
        evening_open_time: eveningOpen.trim(),
        evening_closing_time: eveningClose.trim(),
      });
      setStall(updated);
      setMsg('Stall location and operating hours saved.');
    } catch (err) {
      setErrorMsg(err.message || 'Could not save location details.');
    } finally {
      setSaving(false);
    }
  };

  const lat = Number(stall.lat) || 12.9719;
  const lng = Number(stall.lng) || 77.6412;

  return (
    <>
      {errorMsg && <DataStateNotice type="error" title="Location update failed" description={errorMsg} />}
      {msg && <DataStateNotice type="info" title="Saved" description={msg} />}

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

            <form onSubmit={handleSaveDetails} className="mt-2 space-y-3 border-t border-light-surface-container pt-gutter-md">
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
                {saving ? 'Saving...' : 'Save Location & Hours'}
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
