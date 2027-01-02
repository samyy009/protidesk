import React, { useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { MapPin, Pencil, Plus, X } from 'lucide-react';
import StallMap from '../../components/StallMap';
import {
  DashboardLoading,
  DataStateNotice,
  EmptyStateCard,
} from '../../components/dashboard/DataStateNotice';
import { fetchAdminZonesData, upsertZone } from '../../services/dashboardService';

export default function AdminZonesPage() {
  const { setHeaderActions, realtimeTick = 0 } = useOutletContext() || {};
  const [zones, setZones] = useState([]);
  const [stalls, setStalls] = useState([]);
  const [selectedZoneId, setSelectedZoneId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [draft, setDraft] = useState({
    id: null,
    name: '',
    center_lat: 12.9719,
    center_lng: 77.6412,
    radius_meters: 1000,
  });

  const load = async ({ silent = false } = {}) => {
    if (!silent) setLoading(true);
    setErrorMsg('');
    try {
      const res = await fetchAdminZonesData();
      setZones(res.zones);
      setStalls(res.stalls);
      if (res.zones[0] && !selectedZoneId) {
        setSelectedZoneId(res.zones[0].id);
      }
    } catch (err) {
      if (!silent) setErrorMsg(err.message || 'Could not load zones.');
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    load({ silent: realtimeTick > 0 });
  }, [realtimeTick]);

  useEffect(() => {
    setHeaderActions?.(
      <button
        type="button"
        onClick={() => {
          setDraft({
            id: null,
            name: '',
            center_lat: 12.9719,
            center_lng: 77.6412,
            radius_meters: 1000,
          });
          setModalOpen(true);
        }}
        className="inline-flex items-center gap-1.5 rounded-full bg-light-primary px-4 py-2 font-label text-label-md text-light-on-primary hover:bg-light-primary-container"
      >
        <Plus className="h-4 w-4" /> Add Zone
      </button>
    );
    return () => setHeaderActions?.(null);
  }, [setHeaderActions]);

  const handleSave = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    try {
      await upsertZone(draft);
      setModalOpen(false);
      await load();
    } catch (err) {
      setErrorMsg(err.message || 'Could not save zone.');
    }
  };

  if (loading) return <DashboardLoading label="Loading service zones..." />;

  const activeZone = zones.find((z) => z.id === selectedZoneId) || zones[0] || null;
  const mapZone = activeZone
    ? {
        id: activeZone.id,
        name: activeZone.name,
        centerLat: Number(activeZone.center_lat),
        centerLng: Number(activeZone.center_lng),
        radiusMeters: Number(activeZone.radius_meters) || 500,
      }
    : null;

  const mapStalls = stalls
    .filter((s) => Number.isFinite(Number(s.lat)) && Number.isFinite(Number(s.lng)))
    .map((s) => ({
      id: s.id,
      name: s.name,
      landmark: s.landmark || '',
      lat: Number(s.lat),
      lng: Number(s.lng),
      isOpen: Boolean(s.is_open),
      rainMode: s.rain_mode || 'NORMAL',
      clearOutActive: Boolean(s.clear_out_active),
      emergencyClosed: Boolean(s.emergency_closed),
    }));

  return (
    <>
      {errorMsg && <DataStateNotice type="error" title="Error" description={errorMsg} />}

      {/* Interactive Map-Oriented Zone Overview */}
      <section className="overflow-hidden rounded-lg border border-light-outline-variant/60 bg-light-surface-container-lowest p-gutter-md shadow-sm">
        {mapZone ? (
          <StallMap stalls={mapStalls} zone={mapZone} heightClass="h-72 sm:h-96" />
        ) : (
          <div className="relative h-72 overflow-hidden rounded-md bg-light-surface-container sm:h-96">
            <img
              src="/images/zone_map_bengaluru.jpg"
              alt="Service zone coverage map"
              className="h-full w-full object-cover"
            />
            <div className="absolute bottom-3 left-3 rounded-full bg-light-surface-container-lowest/95 px-3 py-1.5 font-label text-label-sm text-light-on-surface shadow-sm">
              Add a service zone to activate live geofence mapping
            </div>
          </div>
        )}
      </section>

      {/* Active Service Zones Grid */}
      {zones.length === 0 ? (
        <EmptyStateCard
          icon={MapPin}
          title="No service zones configured"
          description="Create your first hyperlocal zone to track stall coverage and geofence radius."
          action={
            <button type="button" onClick={() => setModalOpen(true)} className="btn-stitch-primary">
              <Plus className="h-4 w-4" /> Create Zone
            </button>
          }
        />
      ) : (
        <section className="grid grid-cols-1 gap-gutter-md sm:grid-cols-2 lg:grid-cols-3">
          {zones.map((z) => {
            const selected = activeZone?.id === z.id;
            const densityVal = Number(z.density) || 0;
            const densityTone =
              densityVal >= 10
                ? 'bg-fresh-tint text-light-primary'
                : densityVal >= 3
                ? 'bg-warm-tint text-light-secondary'
                : 'bg-light-surface-container text-light-on-surface-variant';
            const densityLabel =
              densityVal >= 10 ? 'High Density' : densityVal >= 3 ? 'Growing' : 'Steady';

            return (
              <button
                key={z.id}
                type="button"
                onClick={() => setSelectedZoneId(z.id)}
                className={`flex flex-col gap-gutter-sm rounded-lg border p-gutter-md text-left shadow-sm transition-colors ${
                  selected
                    ? 'border-light-primary bg-fresh-tint/30'
                    : 'border-light-outline-variant/60 bg-light-surface-container-lowest hover:bg-light-surface-container-low/50'
                }`}
              >
                <div className="flex w-full items-start justify-between gap-2">
                  <div className="min-w-0 flex-1 space-y-1">
                    <h2 className="font-headline text-title-lg leading-snug text-light-on-surface">
                      {z.name}
                    </h2>
                    <span className={`inline-flex rounded-full px-2 py-0.5 font-label text-label-sm ${densityTone}`}>
                      {densityLabel}
                    </span>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <span
                      role="button"
                      tabIndex={0}
                      aria-label={`Edit ${z.name}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setDraft({
                          id: z.id,
                          name: z.name,
                          center_lat: Number(z.center_lat),
                          center_lng: Number(z.center_lng),
                          radius_meters: Number(z.radius_meters) || 500,
                        });
                        setModalOpen(true);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          e.stopPropagation();
                          setDraft({
                            id: z.id,
                            name: z.name,
                            center_lat: Number(z.center_lat),
                            center_lng: Number(z.center_lng),
                            radius_meters: Number(z.radius_meters) || 500,
                          });
                          setModalOpen(true);
                        }
                      }}
                      className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface-variant hover:bg-fresh-tint hover:text-light-primary"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </span>
                  </div>
                </div>
                <div className="flex flex-col gap-1 pt-1">
                  <p className="font-body text-body-md text-light-on-surface tabular-nums">
                    {z.activeStallsCount} active stalls
                  </p>
                  <p className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
                    Radius {z.radius_meters} m · {z.areaSqKm} sq km
                  </p>
                  <p className="font-body text-body-sm text-light-primary tabular-nums">
                    {z.density} stalls / sq km
                  </p>
                </div>
              </button>
            );
          })}
        </section>
      )}

      {/* Add/Edit Zone Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-light-inverse-surface/50 p-4">
          <form
            onSubmit={handleSave}
            className="w-full max-w-md rounded-xl border border-light-outline-variant/60 bg-light-surface-container-lowest p-gutter-lg shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-headline text-headline-md text-light-on-surface">
                {draft.id ? 'Edit Service Zone' : 'Add Service Zone'}
              </h2>
              <button
                type="button"
                aria-label="Close zone modal"
                onClick={() => setModalOpen(false)}
                className="rounded-full p-1.5 text-light-on-surface-variant hover:bg-light-surface-container-low"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="mt-4 space-y-gutter-md">
              <div>
                <label className="mb-1 block font-label text-label-md text-light-on-surface">Zone name *</label>
                <input
                  required
                  value={draft.name}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                  placeholder="e.g. Indiranagar"
                  className="input-stitch"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-label text-label-md text-light-on-surface">Center Lat</label>
                  <input
                    type="number"
                    step="0.0001"
                    required
                    value={draft.center_lat}
                    onChange={(e) => setDraft({ ...draft, center_lat: e.target.value })}
                    className="input-stitch font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-label text-label-md text-light-on-surface">Center Lng</label>
                  <input
                    type="number"
                    step="0.0001"
                    required
                    value={draft.center_lng}
                    onChange={(e) => setDraft({ ...draft, center_lng: e.target.value })}
                    className="input-stitch font-mono tabular-nums"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block font-label text-label-md text-light-on-surface">Geofence Radius (meters)</label>
                <input
                  type="number"
                  min={100}
                  max={10000}
                  step={50}
                  required
                  value={draft.radius_meters}
                  onChange={(e) => setDraft({ ...draft, radius_meters: e.target.value })}
                  className="input-stitch tabular-nums"
                />
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={() => setModalOpen(false)} className="btn-stitch-tertiary">
                Cancel
              </button>
              <button type="submit" className="btn-stitch-primary">
                Save Zone
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
