import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import { Circle, MapContainer, Marker, Polyline, Popup, TileLayer } from 'react-leaflet';
import { LocateFixed, MapPinOff, Minus, Plus } from 'lucide-react';
import { hasCoords } from '../lib/geo.js';

const escapeHtml = (value = '') =>
  String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);

const PIN = `
<svg width="44" height="54" viewBox="0 0 44 54" aria-hidden="true" style="position:relative;filter:drop-shadow(0 6px 8px rgb(18 23 41 / .3))">
  <path d="M22 52s18-16.6 18-30.4A18 18 0 0 0 4 21.6C4 35.4 22 52 22 52z" fill="#d3222b" stroke="#fff" stroke-width="3"/>
  <circle cx="22" cy="21.5" r="7.5" fill="#fff"/>
</svg>`;

const iconCache = new Map();

function iconFor(kind, label) {
  const key = `${kind}:${label ?? ''}`;
  if (iconCache.has(key)) return iconCache.get(key);
  let icon;
  if (kind === 'emergency') {
    icon = L.divIcon({
      className: 'map-marker',
      html: `<span class="pulse"></span>${PIN}`,
      iconSize: [44, 54],
      iconAnchor: [22, 52],
      popupAnchor: [0, -48],
    });
  } else if (kind === 'alert') {
    icon = L.divIcon({ className: 'map-marker', html: PIN, iconSize: [44, 54], iconAnchor: [22, 52], popupAnchor: [0, -48] });
  } else if (kind === 'responder') {
    const text = escapeHtml(label || '');
    icon = L.divIcon({
      className: 'map-marker',
      html: `<div style="position:relative;width:46px;height:46px">
        <div style="width:46px;height:46px;border-radius:999px;background:#161e45;border:3px solid #fff;box-shadow:0 8px 16px -6px rgb(18 23 41 / .55);display:flex;align-items:center;justify-content:center;color:#fff;font:800 14px/1 'Plus Jakarta Sans',system-ui,sans-serif;letter-spacing:.02em">${
          text ||
          '<svg width="20" height="20" viewBox="0 0 24 24" fill="#fff"><circle cx="12" cy="8" r="4"/><path d="M4 21c.9-4.5 4.2-7 8-7s7.1 2.5 8 7z"/></svg>'
        }</div>
        <span style="position:absolute;right:-1px;bottom:1px;width:14px;height:14px;border-radius:999px;background:#3ed69b;border:3px solid #fff"></span>
      </div>`,
      iconSize: [46, 46],
      iconAnchor: [23, 23],
      popupAnchor: [0, -24],
    });
  } else {
    icon = L.divIcon({
      className: 'map-marker',
      html: `<div style="position:relative;width:34px;height:34px">
        <span class="halo"></span>
        <span style="position:absolute;left:8px;top:8px;width:18px;height:18px;border-radius:999px;background:#2f6fe4;border:3px solid #fff;box-shadow:0 2px 6px rgb(18 23 41 / .35)"></span>
      </div>`,
      iconSize: [34, 34],
      iconAnchor: [17, 17],
      popupAnchor: [0, -14],
    });
  }
  iconCache.set(key, icon);
  return icon;
}

const LEGEND = {
  emergency: { label: 'Emergency', dot: 'bg-urgent-600' },
  alert: { label: 'Emergency', dot: 'bg-urgent-600' },
  responder: { label: 'Responder', dot: 'bg-navy-800 ring-2 ring-mint-400' },
  self: { label: 'You', dot: 'bg-info-500' },
};

/**
 * Map with distinct markers, floating controls and overlay slots.
 * Markers with missing coordinates are dropped (null never becomes 0,0).
 *
 * markers: [{ id, kind: 'emergency'|'alert'|'responder'|'self', lat, lng, title, label, popup }]
 */
export default function MapView({
  markers = [],
  circle = null,
  accuracy = null,
  route = false,
  height = 260,
  label = 'Map',
  className = '',
  rounded = 'rounded-[1.25rem]',
  emptyText,
  overlay = null,
  legend = true,
  dim = false,
  controlsTop = 12,
  bottomInset = 0,
  children,
}) {
  const [map, setMap] = useState(null);

  const valid = useMemo(
    () =>
      markers
        .filter((marker) => hasCoords(marker.lat, marker.lng))
        .map((marker) => ({ ...marker, lat: Number(marker.lat), lng: Number(marker.lng) })),
    [markers],
  );
  const validCircle = circle && hasCoords(circle.lat, circle.lng) ? { ...circle, lat: Number(circle.lat), lng: Number(circle.lng) } : null;
  const validAccuracy =
    accuracy && hasCoords(accuracy.lat, accuracy.lng) && Number.isFinite(accuracy.meters)
      ? { lat: Number(accuracy.lat), lng: Number(accuracy.lng), meters: Math.min(accuracy.meters, 3000) }
      : null;

  const points = valid.map((marker) => [Number(marker.lat.toFixed(6)), Number(marker.lng.toFixed(6))]);
  const fitKey = JSON.stringify([points, validCircle?.radiusKm ?? null]);
  const routePoints = route
    ? (() => {
        const scene = valid.find((marker) => marker.kind === 'emergency' || marker.kind === 'alert');
        const helper = valid.find((marker) => marker.kind === 'responder' || marker.kind === 'self');
        return scene && helper ? [[helper.lat, helper.lng], [scene.lat, scene.lng]] : null;
      })()
    : null;

  const fit = useCallback(() => {
    if (!map || !points.length) return;
    let bounds = L.latLngBounds(points);
    if (validCircle) bounds = bounds.extend(L.latLng(validCircle.lat, validCircle.lng).toBounds(validCircle.radiusKm * 2000));
    if (points.length === 1 && !validCircle) map.setView(points[0], 16, { animate: false });
    else {
      map.fitBounds(bounds, {
        paddingTopLeft: [40, controlsTop + 40],
        paddingBottomRight: [60, bottomInset + 52],
        maxZoom: 16,
        animate: false,
      });
    }
    // fitKey captures everything that matters; avoid refitting on every poll.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, fitKey, controlsTop, bottomInset]);

  const fitRef = useRef(fit);
  fitRef.current = fit;

  useEffect(() => {
    fit();
  }, [fit]);

  useEffect(() => {
    if (!map) return undefined;
    // A map inside a pop-up is created before it has its final size, so refit once it settles.
    let frame = 0;
    const observer = new ResizeObserver(() => {
      map.invalidateSize();
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => fitRef.current());
    });
    observer.observe(map.getContainer());
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [map]);

  const legendItems = [...new Map(valid.map((marker) => [LEGEND[marker.kind]?.label, LEGEND[marker.kind]])).values()].filter(Boolean);

  if (!valid.length) {
    return (
      <div className={`relative flex flex-col items-center justify-center gap-2 overflow-hidden bg-[#e9ecef] px-4 text-center text-ink-3 ${rounded} ${className}`} style={{ height }}>
        <MapPinOff size={28} aria-hidden="true" />
        <p className="max-w-60 text-sm font-semibold">{emptyText ?? 'The map appears once a location is available.'}</p>
        {children}
      </div>
    );
  }

  return (
    <div className={`relative overflow-hidden ${rounded} ${className}`} style={{ height, '--map-inset': `${bottomInset}px` }}>
      <div role="region" aria-label={label} className="absolute inset-0">
        <MapContainer
          ref={setMap}
          center={points[0]}
          zoom={15}
          zoomControl={false}
          scrollWheelZoom={false}
          style={{ height: '100%', width: '100%' }}
        >
          <TileLayer
            url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
            maxZoom={19}
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          />
          {validCircle && (
            <Circle
              center={[validCircle.lat, validCircle.lng]}
              radius={validCircle.radiusKm * 1000}
              pathOptions={{ color: '#161e45', weight: 2, dashArray: '2 8', lineCap: 'round', fillColor: '#3ed69b', fillOpacity: 0.08 }}
            />
          )}
          {validAccuracy && (
            <Circle
              center={[validAccuracy.lat, validAccuracy.lng]}
              radius={Math.max(validAccuracy.meters, 8)}
              pathOptions={{ color: '#2f6fe4', weight: 1, opacity: 0.5, fillColor: '#2f6fe4', fillOpacity: 0.12 }}
            />
          )}
          {routePoints && (
            <Polyline positions={routePoints} className="route-line" pathOptions={{ color: '#161e45', weight: 4, dashArray: '1 10', lineCap: 'round', opacity: 0.85 }} />
          )}
          {valid.map((marker) => (
            <Marker
              key={`${marker.kind}-${marker.id}`}
              position={[marker.lat, marker.lng]}
              icon={iconFor(marker.kind, marker.label)}
              title={marker.title}
              zIndexOffset={marker.kind === 'emergency' || marker.kind === 'alert' ? 500 : 0}
            >
              {marker.popup && <Popup>{marker.popup}</Popup>}
            </Marker>
          ))}
        </MapContainer>
      </div>

      {dim && <div className="pointer-events-none absolute inset-0 z-[500] bg-bg/70" aria-hidden="true" />}

      {/* Floating controls */}
      <div className="absolute right-3 z-[600] flex flex-col gap-2" style={{ top: controlsTop }}>
        <button type="button" className="icon-btn icon-btn-float h-10 w-10" onClick={fit} aria-label="Recenter map">
          <LocateFixed size={19} aria-hidden="true" />
        </button>
        <div className="flex flex-col overflow-hidden rounded-full bg-surface shadow-float">
          <button type="button" className="icon-btn h-10 w-10 rounded-none" onClick={() => map?.zoomIn()} aria-label="Zoom in">
            <Plus size={19} aria-hidden="true" />
          </button>
          <span className="mx-2 h-px bg-line" aria-hidden="true" />
          <button type="button" className="icon-btn h-10 w-10 rounded-none" onClick={() => map?.zoomOut()} aria-label="Zoom out">
            <Minus size={19} aria-hidden="true" />
          </button>
        </div>
      </div>

      {legend && legendItems.length > 0 && (
        <ul
          aria-label="Map key"
          style={{ bottom: `calc(var(--map-inset) + 28px)` }}
          className="absolute left-3 z-[600] flex items-center gap-3 rounded-full bg-surface/95 px-3 py-1.5 text-xs font-bold text-ink-2 shadow-float"
        >
          {legendItems.map((item) => (
            <li key={item.label} className="flex items-center gap-1.5">
              <span aria-hidden="true" className={`h-2.5 w-2.5 rounded-full ${item.dot}`} />
              {item.label}
            </li>
          ))}
          {validCircle && (
            <li className="flex items-center gap-1.5">
              <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full border-2 border-dotted border-navy-800" />
              <span className="tnum">{validCircle.radiusKm} km</span>
            </li>
          )}
        </ul>
      )}

      {overlay && <div className="pointer-events-none absolute inset-x-3 top-3 z-[600] flex flex-wrap items-start gap-2 pr-14 [&>*]:pointer-events-auto">{overlay}</div>}
      {children}
    </div>
  );
}
