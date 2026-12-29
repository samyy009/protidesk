import React, { useEffect, useRef } from 'react';
import L from 'leaflet';

export default function StallMap({
  stalls = [],
  onSelectStall,
  zone = null,
  officePin = null,
  gymPin = null,
  userLocation = null,
  pickMode = null,
  onMapClick = null,
  heightClass = 'h-[260px]',
}) {
  const mapContainerRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const layerGroupRef = useRef(null);
  const clickHandlerRef = useRef(onMapClick);
  clickHandlerRef.current = onMapClick;

  useEffect(() => {
    if (!mapContainerRef.current || mapInstanceRef.current) return;

    const initialCenter = zone
      ? [zone.centerLat, zone.centerLng]
      : stalls[0]
      ? [stalls[0].lat, stalls[0].lng]
      : [12.936, 77.6255];

    const map = L.map(mapContainerRef.current, {
      scrollWheelZoom: false,
    }).setView(initialCenter, 15);

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
    }).addTo(map);

    map.on('click', (e) => {
      if (clickHandlerRef.current) {
        clickHandlerRef.current({ lat: e.latlng.lat, lng: e.latlng.lng });
      }
    });

    layerGroupRef.current = L.layerGroup().addTo(map);
    mapInstanceRef.current = map;

    return () => {
      map.remove();
      mapInstanceRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapInstanceRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();

    // Draw hyperlocal geofence circle (e.g., 500m)
    if (zone && typeof zone.centerLat === 'number' && typeof zone.centerLng === 'number') {
      L.circle([zone.centerLat, zone.centerLng], {
        radius: zone.radiusMeters || 500,
        color: '#006E2D',
        fillColor: '#7CF994',
        fillOpacity: 0.16,
        weight: 2,
        dashArray: '6 4',
      })
        .bindPopup(`<strong>${zone.name}</strong><br/>Radius: ${zone.radiusMeters}m`)
        .addTo(group);
    }

    // Draw Buyer Office Gate pin
    if (officePin && typeof officePin.lat === 'number') {
      L.circleMarker([officePin.lat, officePin.lng], {
        radius: 8,
        fillColor: '#0051AF',
        color: '#ffffff',
        weight: 2.5,
        fillOpacity: 1,
      })
        .bindPopup('<strong>Office Gate Pin</strong>')
        .addTo(group);
    }

    // Draw Buyer Gym pin
    if (gymPin && typeof gymPin.lat === 'number') {
      L.circleMarker([gymPin.lat, gymPin.lng], {
        radius: 8,
        fillColor: '#9B2F00',
        color: '#ffffff',
        weight: 2.5,
        fillOpacity: 1,
      })
        .bindPopup('<strong>Gym Location Pin</strong>')
        .addTo(group);
    }

    // Draw Live Commuter GPS Marker
    if (userLocation && Number.isFinite(userLocation.lat) && Number.isFinite(userLocation.lng)) {
      L.circle([userLocation.lat, userLocation.lng], {
        radius: 38,
        color: '#0051AF',
        fillColor: '#0069DE',
        fillOpacity: 0.2,
        weight: 1.5,
      }).addTo(group);

      L.circleMarker([userLocation.lat, userLocation.lng], {
        radius: 7,
        fillColor: '#0051AF',
        color: '#ffffff',
        weight: 3,
        fillOpacity: 1,
      })
        .bindPopup('<strong>You (Live GPS)</strong>')
        .addTo(group);
    }

    // Draw Stall pins
    stalls.forEach((stall) => {
      const lat = Number(stall?.lat);
      const lng = Number(stall?.lng);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;

      const isPaused = !stall.isOpen || stall.rainMode === 'PAUSED_RAIN' || stall.emergencyClosed;
      const color = isPaused ? '#BA1A1A' : stall.clearOutActive ? '#C2410C' : '#006E2D';
      const marker = L.circleMarker([lat, lng], {
        radius: 10,
        fillColor: color,
        color: '#ffffff',
        weight: 2.5,
        opacity: 1,
        fillOpacity: 0.95,
      }).addTo(group);

      const statusLabel = stall.emergencyClosed
        ? 'Emergency Closed'
        : stall.rainMode === 'PAUSED_RAIN'
        ? 'Paused (Rain)'
        : !stall.isOpen
        ? 'Closed'
        : stall.clearOutActive
        ? 'Open • 25% Clear-Out'
        : 'Open';

      marker.bindPopup(
        `<div style="font-size:12px;"><strong>${stall.name}</strong><br/>${stall.landmark}<br/>Status: <strong>${statusLabel}</strong></div>`
      );
      if (onSelectStall) {
        marker.on('click', () => onSelectStall(stall.id));
      }
    });
  }, [stalls, zone, officePin, gymPin, userLocation, onSelectStall]);

  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;
    if (userLocation && Number.isFinite(userLocation.lat) && Number.isFinite(userLocation.lng)) {
      map.setView([userLocation.lat, userLocation.lng], 15, { animate: true });
    } else if (stalls.length === 1 && Number.isFinite(stalls[0].lat) && Number.isFinite(stalls[0].lng)) {
      map.setView([stalls[0].lat, stalls[0].lng], 16, { animate: true });
    } else if (
      zone &&
      Number.isFinite(zone.centerLat) &&
      Number.isFinite(zone.centerLng)
    ) {
      map.setView([zone.centerLat, zone.centerLng], map.getZoom(), { animate: true });
    }
  }, [
    zone?.centerLat,
    zone?.centerLng,
    userLocation?.lat,
    userLocation?.lng,
    stalls.length,
    stalls[0]?.lat,
    stalls[0]?.lng,
  ]);

  return (
    <div className="relative w-full">
      {pickMode && (
        <div className="mb-1.5 rounded-xl bg-pd-tertiary-container/15 px-3 py-1.5 text-xs font-medium text-pd-tertiary">
          Tap anywhere on the map to pin your{' '}
          <strong>{pickMode === 'office' ? 'Office Gate' : 'Gym Location'}</strong>.
        </div>
      )}
      <div
        ref={mapContainerRef}
        className={`w-full ${heightClass} rounded-2xl border border-pd-outline-variant shadow-sm`}
      />
    </div>
  );
}
