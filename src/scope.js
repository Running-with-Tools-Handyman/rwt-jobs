// The task list on a job (requests.scope) and the estimate worked out from it. Pure functions, no browser needed.
import { TIME_UNITS, buildFromScope, driveFor } from './pricing.js';

const num = (v) => (v === '' || v == null || Number.isNaN(Number(v)) ? null : Number(v));
const same = (a, b) => Math.abs((Number(a) || 0) - (Number(b) || 0)) < 0.011;

export const newId = () => (globalThis.crypto?.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2)).slice(0, 8);
export const newTask = (title, more) => ({ id: newId(), title: String(title || '').slice(0, 200), detail: '', qty: null, unit: '', priority: null, ...more });

// A client's own words as a first task list: one task per line, bullet, numbered item or sentence.
export function tasksFromWords(text) {
  return String(text || '')
    .replace(/([a-z]{3,})[.!?]+\s+(?=[A-Z])/g, '$1\n')
    .split(/\n|;|(?:^|\s)\d+[.)]\s|•/)
    .map((x) => x.replace(/^(\d+[.)]\s+|[-*\s]+)/, '').replace(/^(also|and|then)[,\s]+/i, '').replace(/[.\s]+$/, '').trim())
    .filter((x) => x.length > 2 && !/^(hi|hello|hey|thanks|thank you)\b.{0,20}$/i.test(x))
    .slice(0, 30)
    .map((x) => newTask(x[0].toUpperCase() + x.slice(1)));
}

// What gets saved: named tasks only, with real numbers.
export const cleanTasks = (lines) => lines
  .map((l) => ({ ...l, title: String(l.title || '').trim(), qty: num(l.qty), hours: TIME_UNITS[l.unit] ? null : num(l.hours), materials: num(l.materials), priority: num(l.priority) }))
  .filter((l) => l.title);

// Hours typed for a task. A task measured in hours or days keeps its time in qty.
export const withHours = (l, v) => (TIME_UNITS[l.unit] ? { ...l, unit: 'hr', qty: v, hours: null } : { ...l, hours: v });

export const taskListText = (lines) => lines.filter((l) => String(l.title || '').trim()).map((l, i) => `${i + 1}. ${String(l.title).trim()}`).join('\n');

// Rates used for one job. They start from Settings and can be changed for this job only.
export const defaultRates = (s) => ({ hourly: Number(s.hourly_rate) || 0, materials: Number(s.material_markup_pct) || 0, trip: Number(s.trip_charge) || 0 });
const withRates = (settings, r) => ({ ...settings, hourly_rate: num(r.hourly) || 0, material_markup_pct: num(r.materials) || 0, trip_charge: num(r.trip) || 0 });
export const priceTasks = (lines, settings, rates, property) => buildFromScope(lines, withRates(settings, rates), property);

// The client's price for one task: its labor and materials, without the trip or the minimum.
export const taskPrice = (line, settings, rates) =>
  buildFromScope([line], { ...withRates(settings, rates), trip_charge: 0, min_charge: 0 }, null).items.reduce((t, i) => t + i.qty * i.unit_price, 0);

function sameItems(a, b) {
  return a.length === b.length && a.every((x, i) => x.description === b[i].description && same(x.qty, b[i].qty)
    && same(x.unit_price, b[i].unit_price) && same(x.unit_cost, b[i].unit_cost) && !!x.taxable === !!b[i].taxable);
}

// Can this saved estimate still be worked out from the task list? Returns the rates it was made with, or null
// when its lines were written or changed by hand (or came from a sub).
export function ratesBehind(items, lines, settings, property) {
  const usual = defaultRates(settings);
  const fits = (r) => sameItems(items, priceTasks(lines, settings, r, property).items);
  if (fits(usual)) return usual;
  const guess = { ...usual };
  const labor = items.find((i) => i.kind === 'labor' && i.unit === 'hr');
  if (labor) guess.hourly = Number(labor.unit_price);
  else {
    const l = lines.find((x) => !TIME_UNITS[x.unit] && Number(x.hours) > 0 && Number(x.qty) > 0);
    const it = l && items.find((i) => i.kind === 'labor' && String(i.description).startsWith(String(l.title).trim()));
    if (it) guess.hourly = Math.round((it.unit_price * l.qty / l.hours) * 10) / 10;
  }
  const mat = items.filter((i) => i.kind === 'material' && Number(i.unit_cost) > 0).sort((a, b) => b.unit_cost - a.unit_cost)[0];
  if (mat) guess.materials = Math.round((mat.unit_price / mat.unit_cost - 1) * 1000) / 10;
  const trip = items.find((i) => i.unit === 'trip');
  if (trip) {
    const d = driveFor(settings, property);
    const drive = d ? d.miles * (Number(settings.drive_cost_per_mile) || 0) + (settings.bill_drive_time ? (d.minutes / 60) * guess.hourly : 0) : 0;
    guess.trip = Math.round((trip.unit_price - drive) * 100) / 100;
  } else guess.trip = 0;
  return fits(guess) ? guess : null;
}
