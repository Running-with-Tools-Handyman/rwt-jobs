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

// The office overview's job map: a small dot for every open job, zoomed to fit. Only the picked job shows its name.
// Jobs too close together to tap share one circle with a count; tapping it zooms in until they come apart.
// pins: [{ id, lat, lng, label, title, color, rank, href, selected, always }]. rank: the lowest one colours a shared circle.
// always: keep the label showing (crew on the way).
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const NEAR = 28;        // pixels: closer than this and two dots share a circle
const CLOSEST = 18;     // zoomed in this far, jobs at one address fan out into a ring instead
const pinHtml = (p) => `<span class="ovpin-hit"></span><span class="ovpin-dot" style="background:${esc(p.color)}"></span>${p.selected || p.always ? `<span class="ovpin-lbl">${esc(p.label)}</span>` : ''}`;

// Groups of pins that sit within NEAR pixels of each other at this zoom, each with its middle point.
function bunch(map, pins, zoom) {
  let groups = pins.map((p) => ({ pins: [p], at: map.project([p.lat, p.lng], zoom) }));
  for (let merged = true; merged;) {
    merged = false;
    const next = [];
    for (const g of groups) {
      const near = next.find((n) => n.at.distanceTo(g.at) < NEAR);
      if (!near) { next.push(g); continue; }
      const a = near.pins.length, b = g.pins.length;
      near.at = near.at.multiplyBy(a).add(g.at.multiplyBy(b)).divideBy(a + b);
      near.pins = near.pins.concat(g.pins);
      merged = true;
    }
    groups = next;
  }
  return groups;
}

export function JobsMap({ pins, height = 420, onPick }) {
  const ref = useRef(null);
  const [sat, setSat] = useState(false);
  const map = useMap(ref, LAKE_WYLIE, 12, sat);
  const fitted = useRef('');
  useEffect(() => {
    if (!map.current) return undefined;
    const m = map.current;
    m.attributionControl.setPrefix(false);
    const key = pins.map((p) => p.id).join(',');
    if (pins.length && fitted.current !== key) { // zoom to fit when the set of pins changes, not when one is picked
      fitted.current = key;
      if (pins.length > 1) { // leave room for the count chips on top; less on a small phone map
        const big = m.getSize().x > 500;
        m.fitBounds(L.latLngBounds(pins.map((p) => [p.lat, p.lng])),
          big ? { paddingTopLeft: [50, 110], paddingBottomRight: [50, 40], maxZoom: 15 } : { paddingTopLeft: [24, 44], paddingBottomRight: [24, 24], maxZoom: 15 });
      }
      else m.setView([pins[0].lat, pins[0].lng], 15);
    }
    const layer = L.layerGroup().addTo(m);
    const add = (at, cls, html, title, z, onClick) => {
      const mk = L.marker(at, { icon: L.divIcon({ className: cls, html, iconSize: null, iconAnchor: [0, 0] }), title, zIndexOffset: z, keyboard: !!onClick, interactive: !!onClick }).addTo(layer);
      if (onClick) mk.on('click', onClick);
    };
    const addPin = (p, at) => add(at, 'ovpin' + (p.selected ? ' sel' : ''), pinHtml(p), p.title || p.label, p.selected ? 2000 : p.always ? 1000 : 0,
      p.always ? null : () => { // crew on the way are only shown, so they never block the job under them
        if (onPick) onPick(p); else if (p.href) window.location.hash = p.href.replace(/^#/, ''); });
    const placeLabels = () => { // put each name on the side that covers the fewest other dots, inside the edges of the map
      const { x: width, y: height } = m.getSize();
      const spots = layer.getLayers().map((mk) => ({ mk, at: m.latLngToContainerPoint(mk.getLatLng()) }));
      for (const { mk, at } of spots) {
        const lbl = mk.getElement()?.querySelector('.ovpin-lbl');
        if (!lbl) continue;
        const w = lbl.offsetWidth / 2, h = lbl.offsetHeight / 2, seen = at.x >= 0 && at.x <= width;
        const slide = seen ? Math.max(w + 6 - at.x, Math.min(0, width - w - 6 - at.x)) : 0;
        const covers = ([x, y]) => {
          const cx = at.x + x, cy = at.y + y;
          const cut = seen && (cx - w < 0 || cx + w > width || cy - h < 0 || cy + h > height);
          return (cut ? 100 : 0) + spots.filter((o) => o.mk !== mk && Math.abs(o.at.x - cx) < w + 9 && Math.abs(o.at.y - cy) < h + 9).length;
        };
        const [x, y] = [[slide, -h - 15], [w + 17, 0], [-w - 17, 0], [slide, h + 15]].reduce((best, side) => (covers(side) < covers(best) ? side : best));
        lbl.style.left = `${Math.round(x)}px`;
        lbl.style.top = `${Math.round(y)}px`;
      }
    };
    const draw = () => {
      layer.clearLayers();
      const zoom = m.getZoom(), fan = zoom >= CLOSEST;
      pins.filter((p) => p.always).forEach((p) => addPin(p, [p.lat, p.lng]));
      for (const g of bunch(m, pins.filter((p) => !p.always), zoom)) {
        const n = g.pins.length;
        if (n === 1) addPin(g.pins[0], [g.pins[0].lat, g.pins[0].lng]);
        else if (fan) {
          const r = Math.max(18, (n * NEAR) / (2 * Math.PI));
          g.pins.forEach((p, i) => { const a = (i / n) * 2 * Math.PI; addPin(p, m.unproject(g.at.add([r * Math.cos(a), r * Math.sin(a)]), zoom)); });
        } else {
          const top = g.pins.reduce((a, b) => ((b.rank ?? 9) < (a.rank ?? 9) ? b : a));
          const sel = g.pins.find((p) => p.selected);
          add(m.unproject(g.at, zoom), 'ovpin many' + (sel ? ' sel' : ''), `<span class="ovpin-hit"></span><span class="ovpin-n" style="border-color:${esc(top.color)}">${n}</span>${sel ? `<span class="ovpin-lbl">${esc(sel.label)}</span>` : ''}`, `${n} jobs here. Tap to zoom in.`, sel ? 2000 : 500, () => {
            const b = L.latLngBounds(g.pins.map((p) => [p.lat, p.lng]));
            m.setView(b.getCenter(), Math.min(CLOSEST, Math.max(zoom + 1, m.getBoundsZoom(b, false, L.point(60, 60)))));
          });
        }
      }
      placeLabels();
    };
    draw();
    m.on('zoomend', draw);
    m.on('moveend', placeLabels);
    return () => { m.off('zoomend', draw); m.off('moveend', placeLabels); layer.remove(); };
  }, [pins, map]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { // the card can change size (phone turned, sidebar folded)
    if (!ref.current || !window.ResizeObserver) return undefined;
    const ro = new ResizeObserver(() => map.current?.invalidateSize());
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, [map]);
  return (<div className="mapbox ovmap" style={{ height }}><div ref={ref} className="mapfill" /><LayerToggle sat={sat} setSat={setSat} /></div>);
}
