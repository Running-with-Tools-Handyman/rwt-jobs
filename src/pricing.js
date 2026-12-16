// Turn a job's scope lines into estimate lines from the office price book (Settings).
// Pure functions, so the math can be checked without a browser.

export const UNITS = [
  ['hr', 'Hours'], ['day', 'Days (8 hr)'], ['ea', 'Each'], ['sq ft', 'Square feet'], ['lin ft', 'Linear feet'],
  ['sq yd', 'Square yards'], ['room', 'Rooms'], ['job', 'Whole job'],
];
export const UNIT_LABEL = Object.fromEntries(UNITS);
export const TIME_UNITS = { hr: 1, day: 8 };       // hours in one unit
export const DEFAULT_START = { lat: 35.1085, lng: -81.0425 };   // Lake Wylie, used until a shop address is saved
const ROAD = 1.25;   // road miles per straight-line mile
const MPH = 35;      // average local driving speed

const n = (v) => (v === '' || v == null || Number.isNaN(Number(v)) ? 0 : Number(v));
const r2 = (v) => Math.round(v * 100) / 100;

// Labor hours for one scope line: from the qty when the unit is time, otherwise the line's own hours box.
export function lineHours(l) {
  const per = TIME_UNITS[l.unit];
  if (per) return n(l.qty) * per;
  return n(l.hours);
}

function miles(a, b) {
  if (!a || !b || a.lat == null || b.lat == null) return null;
  const R = 3958.8, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

// Round-trip drive from the shop to the job: { miles, minutes, from } or null when the job isn't on the map.
export function driveFor(settings, property) {
  const p = property || {};
  const spot = p.pin_lat != null ? { lat: p.pin_lat, lng: p.pin_lng } : p.lat != null ? { lat: p.lat, lng: p.lng } : null;
  const shop = settings?.shop_lat != null ? { lat: Number(settings.shop_lat), lng: Number(settings.shop_lng) } : null;
  const crow = miles(shop || DEFAULT_START, spot);
  if (crow == null) return null;
  const oneWay = crow * ROAD;
  return { miles: Math.round(oneWay * 2 * 10) / 10, minutes: Math.round((oneWay * 2 / MPH) * 60), from: shop ? 'shop' : 'Lake Wylie' };
}

/**
 * Estimate lines for a job: one labor line per scope line, a materials line where materials are estimated,
 * a drive line, and a top-up to the minimum job charge.
 * Returns { items: [{kind, description, qty, unit, unit_cost, unit_price, taxable}], notes: [string] }
 */
export function buildFromScope(scope, settings, property) {
  const s = settings || {};
  const rate = n(s.hourly_rate);
  const laborCost = n(s.labor_cost_hourly);
  const matUp = 1 + n(s.material_markup_pct) / 100;
  const items = [];
  const notes = [];
  (Array.isArray(scope) ? scope : []).filter((l) => String(l.title || '').trim()).forEach((l) => {
    const title = String(l.title).trim();
    const hrs = lineHours(l);
    if (TIME_UNITS[l.unit] || !n(l.qty)) {
      if (hrs > 0) items.push({ kind: 'labor', description: title, qty: r2(hrs), unit: 'hr', unit_cost: laborCost, unit_price: rate, taxable: false });
    } else if (hrs > 0) {
      // Priced per unit: spread the labor hours over the quantity.
      const each = (hrs * rate) / n(l.qty);
      items.push({ kind: 'labor', description: `${title} (${r2(hrs)} hr)`, qty: n(l.qty), unit: l.unit || null, unit_cost: r2((hrs * laborCost) / n(l.qty)), unit_price: r2(each), taxable: false });
    }
    if (hrs <= 0) notes.push(`"${title}" has no hours yet, so it has no labor price. Add hours on the scope line or price it by hand.`);
    const mat = n(l.materials);
    if (mat > 0) items.push({ kind: 'material', description: `Materials: ${title}`, qty: 1, unit: 'lot', unit_cost: r2(mat), unit_price: r2(mat * matUp), taxable: true });
  });

  const d = driveFor(s, property);
  const trip = n(s.trip_charge);
  const perMile = n(s.drive_cost_per_mile);
  if (d) {
    const timePart = s.bill_drive_time ? (d.minutes / 60) * rate : 0;
    const price = r2(trip + d.miles * perMile + timePart);
    const cost = r2(s.bill_drive_time ? (d.minutes / 60) * laborCost : 0);
    if (price > 0) {
      const bits = [`${d.miles} mi round trip`, `about ${d.minutes} min`];
      items.push({ kind: 'other', description: `Trip and drive (${bits.join(', ')})`, qty: 1, unit: 'trip', unit_cost: cost, unit_price: price, taxable: false });
    }
    if (d.from !== 'shop') notes.push('Drive is measured from Lake Wylie. Add your shop address in Settings to measure from there.');
  } else {
    if (trip > 0) items.push({ kind: 'other', description: 'Trip charge', qty: 1, unit: 'trip', unit_cost: 0, unit_price: r2(trip), taxable: false });
    notes.push('This job is not on the map yet, so drive miles were left out.');
  }

  const subtotal = items.reduce((t, i) => t + n(i.qty) * n(i.unit_price), 0);
  const min = n(s.min_charge);
  if (min > 0 && subtotal > 0 && subtotal < min) {
    items.push({ kind: 'other', description: 'Minimum job charge', qty: 1, unit: null, unit_cost: 0, unit_price: r2(min - subtotal), taxable: false });
    notes.push(`Topped up to your ${'$' + min} minimum job charge.`);
  }
  if (!rate) notes.push('No hourly rate in Settings yet, so labor lines are $0.');
  return { items, notes };
}
