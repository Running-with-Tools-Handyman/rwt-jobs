// Maps with no API key: OpenStreetMap streets + Esri satellite imagery, drawn with Leaflet.
import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

const STREETS = ['https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap contributors' }];
const SATELLITE = ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 19, attribution: 'Imagery &copy; Esri' }];
export const LAKE_WYLIE = { lat: 35.1085, lng: -81.0425 };

export const navUrl = (lat, lng) => `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
export function crowMiles(a, b) {
  if (!a || !b || a.lat == null || b.lat == null) return null;
  const R = 3958.8, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

const pinIcon = L.divIcon({ className: 'rwt-pin', html: '<div class="rwt-pin-head"></div>', iconSize: [28, 40], iconAnchor: [14, 40] });

function useMap(ref, center, zoom, satellite) {
  const map = useRef(null);
  const layer = useRef(null);
  useEffect(() => {
    if (!ref.current || map.current) return undefined;
    map.current = L.map(ref.current, { zoomControl: true, attributionControl: true }).setView([center.lat, center.lng], zoom);
    return () => { map.current?.remove(); map.current = null; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!map.current) return;
    if (layer.current) map.current.removeLayer(layer.current);
    const [url, opts] = satellite ? SATELLITE : STREETS;
    layer.current = L.tileLayer(url, opts).addTo(map.current);
  }, [satellite]);
  return map;
}

function LayerToggle({ sat, setSat }) {
  return (
    <div className="maptoggle">
      <button type="button" className={sat ? '' : 'on'} onClick={() => setSat(false)}>Map</button>
      <button type="button" className={sat ? 'on' : ''} onClick={() => setSat(true)}>Satellite</button>
    </div>);
}

// View-only map with one pin.
export function SpotMap({ lat, lng, height = 220 }) {
  const ref = useRef(null);
  const [sat, setSat] = useState(true);
  const map = useMap(ref, { lat, lng }, 18, sat);
  useEffect(() => {
    if (!map.current) return undefined;
    const m = L.marker([lat, lng], { icon: pinIcon }).addTo(map.current);
    map.current.setView([lat, lng]);
    return () => m.remove();
  }, [lat, lng, map]);
  return (<div className="mapbox" style={{ height }}><div ref={ref} className="mapfill" /><LayerToggle sat={sat} setSat={setSat} /></div>);
}

// Ride-share style picker: the pin stays in the middle, the homeowner moves the map under it.
export function PinPicker({ start, zoom = 18, height = 320, onChange }) {
  const ref = useRef(null);
  const [sat, setSat] = useState(true);
  const map = useMap(ref, start, zoom, sat);
  const [locMsg, setLocMsg] = useState('');
  useEffect(() => {
    if (!map.current) return undefined;
    const report = () => { const c = map.current.getCenter(); onChange?.({ lat: c.lat, lng: c.lng }); };
    map.current.on('moveend', report);
    report();
    return () => map.current?.off('moveend', report);
  }, [map]); // eslint-disable-line react-hooks/exhaustive-deps
  const here = () => {
    if (!navigator.geolocation) return setLocMsg("Your phone didn't share a location.");
    setLocMsg('Finding you…');
    navigator.geolocation.getCurrentPosition(
      (p) => { map.current?.setView([p.coords.latitude, p.coords.longitude], 19); setLocMsg(''); },
      () => setLocMsg("Couldn't get your location. Drag the map instead."),
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };
  return (
    <div>
      <div className="mapbox" style={{ height }}>
        <div ref={ref} className="mapfill" />
        <div className="rwt-pin center"><div className="rwt-pin-head" /></div>
        <LayerToggle sat={sat} setSat={setSat} />
      </div>
      <div className="btns" style={{ marginTop: 6 }}><button type="button" className="btn sm alt" onClick={here}>📍 I'm here now</button>{locMsg && <span className="small muted">{locMsg}</span>}</div>
    </div>);
}

// View-only map with several labelled pins ({ lat, lng, label, color }), zoomed to fit them all.
export function PinsMap({ pins, height = 260 }) {
  const ref = useRef(null);
  const [sat, setSat] = useState(false);
  const map = useMap(ref, pins[0] || LAKE_WYLIE, 15, sat);
  useEffect(() => {
    if (!map.current || !pins.length) return undefined;
    const ms = pins.map((p) => L.circleMarker([p.lat, p.lng], { radius: 9, color: '#000', weight: 2, fillColor: p.color || '#1e3a8a', fillOpacity: 0.9 })
      .bindTooltip(p.label || '').addTo(map.current));
    if (pins.length > 1) map.current.fitBounds(L.latLngBounds(pins.map((p) => [p.lat, p.lng])), { padding: [30, 30], maxZoom: 17 });
    else map.current.setView([pins[0].lat, pins[0].lng], 17);
    return () => ms.forEach((m) => m.remove());
  }, [pins, map]);
  return (<div className="mapbox" style={{ height }}><div ref={ref} className="mapfill" /><LayerToggle sat={sat} setSat={setSat} /></div>);
}

// The office overview's job map: a labelled pin for every open job (and crew on the way), zoomed to fit.
// pins: [{ id, lat, lng, label, color, href, selected }]. Tapping a pin opens the job.
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export function JobsMap({ pins, height = 420, onPick }) {
  const ref = useRef(null);
  const [sat, setSat] = useState(false);
  const map = useMap(ref, LAKE_WYLIE, 12, sat);
  const fitted = useRef('');
  useEffect(() => {
    if (!map.current) return undefined;
    const ms = pins.map((p) => {
      const icon = L.divIcon({
        className: 'ovpin' + (p.selected ? ' sel' : ''),
        html: `<span class="ovpin-lbl"><i style="background:${esc(p.color)}"></i>${esc(p.label)}</span><span class="ovpin-stem" style="background:${esc(p.color)}"></span><span class="ovpin-dot" style="background:${esc(p.color)}"></span>`,
        iconSize: null, iconAnchor: [0, 0],
      });
      const m = L.marker([p.lat, p.lng], { icon, title: p.title || p.label, zIndexOffset: p.selected ? 1000 : 0, keyboard: true }).addTo(map.current);
      m.on('click', () => { if (onPick) onPick(p); else if (p.href) window.location.hash = p.href.replace(/^#/, ''); });
      return m;
    });
    const key = pins.map((p) => p.id).join(',');
    if (pins.length && fitted.current !== key) { // zoom to fit when the set of pins changes, not when one is picked
      fitted.current = key;
      if (pins.length > 1) { // leave room for the count chips on top and the labels to the right; less on a small phone map
        const big = map.current.getSize().x > 500;
        map.current.fitBounds(L.latLngBounds(pins.map((p) => [p.lat, p.lng])),
          big ? { paddingTopLeft: [50, 110], paddingBottomRight: [110, 40], maxZoom: 15 } : { paddingTopLeft: [20, 40], paddingBottomRight: [70, 20], maxZoom: 15 });
      }
      else map.current.setView([pins[0].lat, pins[0].lng], 15);
    }
    return () => ms.forEach((m) => m.remove());
  }, [pins, map]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { // the card can change size (phone turned, sidebar folded)
    if (!ref.current || !window.ResizeObserver) return undefined;
    const ro = new ResizeObserver(() => map.current?.invalidateSize());
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, [map]);
  return (<div className="mapbox ovmap" style={{ height }}><div ref={ref} className="mapfill" /><LayerToggle sat={sat} setSat={setSat} /></div>);
}
