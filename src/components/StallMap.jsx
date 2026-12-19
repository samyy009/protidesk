import React, { useEffect, useRef } from 'react';
import L from 'leaflet';

export default function StallMap({
  stalls = [],
  onSelectStall,
  zone = null,
  officePin = null,
  gymPin = null,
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
        color: '#059669',
        fillColor: '#10b981',
        fillOpacity: 0.12,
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
        fillColor: '#2563eb',
        color: '#ffffff',
        weight: 2,
        fillOpacity: 1,
      })
        .bindPopup('<strong>Office Gate Pin</strong>')
        .addTo(group);
    }

    // Draw Buyer Gym pin
    if (gymPin && typeof gymPin.lat === 'number') {
      L.circleMarker([gymPin.lat, gymPin.lng], {
        radius: 8,
        fillColor: '#9333ea',
        color: '#ffffff',
        weight: 2,
        fillOpacity: 1,
      })
        .bindPopup('<strong>Gym Location Pin</strong>')
        .addTo(group);
    }

    // Draw Stall pins
    stalls.forEach((stall) => {
      const isPaused = !stall.isOpen || stall.rainMode === 'PAUSED_RAIN' || stall.emergencyClosed;
      const color = isPaused ? '#ef4444' : stall.clearOutActive ? '#f43f5e' : '#059669';
      const marker = L.circleMarker([stall.lat, stall.lng], {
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
  }, [stalls, zone, officePin, gymPin, onSelectStall]);

  useEffect(() => {
    const map = mapInstanceRef.current;
    if (map && zone) {
      map.setView([zone.centerLat, zone.centerLng], map.getZoom(), { animate: true });
    }
  }, [zone?.centerLat, zone?.centerLng]);

  return (
    <div className="relative w-full">
      {pickMode && (
        <div className="mb-1.5 rounded-lg bg-blue-50 px-3 py-1.5 text-xs font-medium text-blue-800">
          Tap anywhere on the map to pin your{' '}
          <strong>{pickMode === 'office' ? 'Office Gate' : 'Gym Location'}</strong>.
        </div>
      )}
      <div
        ref={mapContainerRef}
        className={`w-full ${heightClass} rounded-xl border border-slate-200 shadow-sm`}
      />
    </div>
  );
}
