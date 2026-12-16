import React, { useEffect, useRef, useState } from 'react';
import { portal } from './lib.js';

// Address autocomplete. Uses Google Places when a Maps key is set; otherwise our own free search:
// county property records first (York County SC, Gaston County NC), then a general map search.

const LAKE_WYLIE = { lat: 35.1085, lng: -81.0425 };
let loader = null;

export function loadGoogle(key) {
  if (window.google?.maps?.importLibrary) return Promise.resolve();
  if (loader) return loader;
  loader = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&loading=async&v=weekly&callback=__rwtMapsReady`;
    s.async = true;
    window.__rwtMapsReady = () => resolve();
    s.onerror = () => reject(new Error('maps failed'));
    document.head.appendChild(s);
  });
  return loader;
}

let keyPromise = null;
export const getKey = () => (keyPromise ||= portal('public_config').then((r) => r.maps_key || '').catch(() => ''));

function partsFrom(components) {
  const get = (type, short = false) => {
    const c = (components || []).find((x) => x.types.includes(type));
    return c ? (short ? c.shortText : c.longText) : '';
  };
  const street = [get('street_number'), get('route')].filter(Boolean).join(' ');
  const unit = get('subpremise');
  return {
    street: unit ? `${street} #${unit}` : street,
    town: get('locality') || get('postal_town') || get('sublocality') || get('neighborhood') || get('administrative_area_level_3'),
    zip: get('postal_code'),
    state: get('administrative_area_level_1', true),
  };
}

/**
 * props.value: current street text
 * props.onText(text): typing
 * props.onPick({ street, town, zip, state, lat, lng, place_id, formatted })
 */
export function AddressInput({ value, onText, onPick, required }) {
  const [ready, setReady] = useState(false);
  const [sugs, setSugs] = useState([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const lib = useRef(null);
  const token = useRef(null);
  const timer = useRef(null);
  const lastPicked = useRef('');

  useEffect(() => {
    let alive = true;
    (async () => {
      const key = await getKey();
      if (!key) return;
      try {
        await loadGoogle(key);
        lib.current = await window.google.maps.importLibrary('places');
        if (alive) setReady(true);
      } catch { /* plain input fallback */ }
    })();
    return () => { alive = false; };
  }, []);

  const search = (text) => {
    clearTimeout(timer.current);
    if (text.trim().length < 3 || text === lastPicked.current) { setSugs([]); return; }
    if (!ready) {
      // Free search: needs a house number and a few letters of the street
      if (!/^\s*\d+\s+[A-Za-z0-9]{2,}/.test(text)) { setSugs([]); return; }
      timer.current = setTimeout(async () => {
        try {
          const { results } = await portal('search', { q: text }, 'records');
          setSugs((results || []).map((r, i) => ({ key: `r${i}${r.address}`, main: r.address, sub: [r.town, r.state].filter(Boolean).join(', ') + (r.source === 'county' ? ` · ${r.county} records` : ''), free: r })));
          setOpen(true); setActive(-1);
        } catch { setSugs([]); }
      }, 350);
      return;
    }
    timer.current = setTimeout(async () => {
      try {
        const { AutocompleteSuggestion, AutocompleteSessionToken } = lib.current;
        if (!token.current) token.current = new AutocompleteSessionToken();
        const { suggestions } = await AutocompleteSuggestion.fetchAutocompleteSuggestions({
          input: text,
          sessionToken: token.current,
          includedRegionCodes: ['us'],
          includedPrimaryTypes: ['street_address', 'premise', 'subpremise'],
          locationBias: { center: LAKE_WYLIE, radius: 50000 },
        });
        setSugs((suggestions || []).filter((s) => s.placePrediction).slice(0, 5).map((s) => ({
          key: s.placePrediction.placeId, main: s.placePrediction.mainText?.text || s.placePrediction.text.text, sub: s.placePrediction.secondaryText?.text || '', g: s })));
        setOpen(true); setActive(-1);
      } catch { setSugs([]); }
    }, 220);
  };

  const pick = async (s) => {
    setOpen(false); setSugs([]);
    if (s.free) {
      const r = s.free;
      lastPicked.current = r.address;
      onPick({ street: r.address, town: r.town || '', zip: r.zip || '', state: r.state || '', lat: r.lat ?? null, lng: r.lng ?? null, place_id: '', county: r.county || '', verified: true });
      return;
    }
    try {
      const place = s.g.placePrediction.toPlace();
      await place.fetchFields({ fields: ['addressComponents', 'formattedAddress', 'location'] });
      const p = partsFrom(place.addressComponents);
      const street = p.street || s.main;
      lastPicked.current = street;
      onPick({ ...p, street, lat: place.location?.lat(), lng: place.location?.lng(), place_id: place.id, formatted: place.formattedAddress, verified: true });
    } catch {
      onText(s.g.placePrediction.text.text);
    } finally {
      token.current = null; // session ends after a pick
    }
  };

  const onKey = (e) => {
    if (!open || !sugs.length) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(a + 1, sugs.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
    else if (e.key === 'Enter' && active >= 0) { e.preventDefault(); pick(sugs[active]); }
    else if (e.key === 'Escape') setOpen(false);
  };

  return (
    <div className="ac">
      <input
        required={required}
        value={value}
        onChange={(e) => { onText(e.target.value); search(e.target.value); }}
        onKeyDown={onKey}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onFocus={() => sugs.length && setOpen(true)}
        autoComplete="off"
        placeholder="Start typing your address…"
        role="combobox"
        aria-expanded={open}
      />
      {open && sugs.length > 0 && (
        <ul className="ac-list" role="listbox">
          {sugs.map((s, i) => (
            <li key={s.key} role="option" aria-selected={i === active}
              className={i === active ? 'on' : ''} onMouseDown={(e) => { e.preventDefault(); pick(s); }}>
              <strong>{s.main}</strong>
              <span>{s.sub}</span>
            </li>))}
          <li className="ac-foot">{ready ? 'Powered by Google' : 'Not listed? Just keep typing your full address.'}</li>
        </ul>)}
    </div>
  );
}

export const STATES = ['SC', 'NC', 'AL', 'AK', 'AZ', 'AR', 'CA', 'CO', 'CT', 'DE', 'DC', 'FL', 'GA', 'HI', 'ID', 'IL', 'IN', 'IA', 'KS', 'KY', 'LA', 'ME', 'MD', 'MA', 'MI', 'MN', 'MS', 'MO', 'MT', 'NE', 'NV', 'NH', 'NJ', 'NM', 'NY', 'ND', 'OH', 'OK', 'OR', 'PA', 'RI', 'SD', 'TN', 'TX', 'UT', 'VT', 'VA', 'WA', 'WV', 'WI', 'WY'];
const STATE_NAMES = { 'south carolina': 'SC', 'north carolina': 'NC', georgia: 'GA', virginia: 'VA', tennessee: 'TN' };
export const stateCode = (s) => { const t = String(s || '').trim(); return STATES.includes(t.toUpperCase()) ? t.toUpperCase() : STATE_NAMES[t.toLowerCase()] || ''; };
// ZIP decides the state when nobody picked one (our area: 27/28 = NC, 29 = SC)
export const stateFromZip = (z) => ({ '27': 'NC', '28': 'NC', '29': 'SC', '30': 'GA', '31': 'GA', '37': 'TN', '38': 'TN', '22': 'VA', '23': 'VA', '24': 'VA' })[String(z || '').slice(0, 2)] || '';

/** "123 Main St, Gastonia, NC 28052" from the four parts, and back. */
export const joinAddress = (a) => [a.address, a.town, [a.state, a.zip].filter(Boolean).join(' ')].map((x) => (x || '').trim()).filter(Boolean).join(', ');
export function splitAddress(str) {
  const m = String(str || '').trim().match(/^(.*?),\s*([^,]+?),?\s+([A-Za-z]{2})\s*(\d{5}(?:-\d{4})?)?$/);
  return m ? { address: m[1], town: m[2], state: m[3].toUpperCase(), zip: m[4] || '' } : { address: String(str || ''), town: '', state: '', zip: '' };
}

/**
 * Street, City, State and ZIP as four separate boxes. Typing the street suggests real
 * addresses; picking one fills the other three (still editable).
 * props.value: { address, town, state, zip }  props.onChange(patch)  props.onPicked(fullPick) optional
 */
export function AddressBlock({ value, onChange, onPicked, required, label = 'Street address' }) {
  return (<>
    <label>{label || 'Street address'}</label>
    <AddressInput required={required} value={value.address || ''}
      onText={(t) => onChange({ address: t })}
      onPick={(a) => { onChange({ address: a.street, town: a.town || value.town || '', state: stateCode(a.state) || stateFromZip(a.zip) || value.state || '', zip: a.zip || value.zip || '' }); onPicked?.(a); }} />
    <div className="row addrrow">
      <div className="addrcity"><label>City</label><input required={required} autoComplete="address-level2" value={value.town || ''} onChange={(e) => onChange({ town: e.target.value })} /></div>
      <div className="addrstate"><label>State</label>
        <select required={required} autoComplete="address-level1" value={value.state || ''} onChange={(e) => onChange({ state: e.target.value })}>
          <option value="">—</option>{STATES.map((x) => <option key={x}>{x}</option>)}</select></div>
      <div className="addrzip"><label>ZIP</label><input required={required} inputMode="numeric" autoComplete="postal-code" pattern="\d{5}(-\d{4})?" title="5-digit ZIP" maxLength={10} value={value.zip || ''}
        onChange={(e) => { const zip = e.target.value; onChange({ zip, ...(!value.state && stateFromZip(zip) ? { state: stateFromZip(zip) } : {}) }); }} /></div>
    </div>
  </>);
}

/** "Mary Ann Smith" -> { first: 'Mary Ann', last: 'Smith' } (last word is the last name) */
export function splitName(full) {
  const t = String(full || '').trim().replace(/\s+/g, ' ');
  const i = t.lastIndexOf(' ');
  return i < 0 ? { first: t, last: '' } : { first: t.slice(0, i), last: t.slice(i + 1) };
}
export const joinName = (p) => [p.first, p.last].map((x) => (x || '').trim()).filter(Boolean).join(' ');

/**
 * First name + Last name as two boxes, saved together as one full name.
 * props.value: full name string  props.onChange(fullName)  props.who: label prefix, e.g. "Tenant "
 */
export function NameFields({ value, onChange, required, who = '' }) {
  const [p, setP] = useState(() => splitName(value));
  useEffect(() => { if (joinName(p) !== String(value || '').trim().replace(/\s+/g, ' ')) setP(splitName(value)); }, [value]); // eslint-disable-line react-hooks/exhaustive-deps
  const upd = (k) => (e) => { const n = { ...p, [k]: e.target.value }; setP(n); onChange(joinName(n)); };
  return (
    <div className="row">
      <div><label>{who}First name</label><input required={required} autoComplete="given-name" value={p.first} onChange={upd('first')} /></div>
      <div><label>{who}Last name</label><input required={required} autoComplete="family-name" value={p.last} onChange={upd('last')} /></div>
    </div>);
}
