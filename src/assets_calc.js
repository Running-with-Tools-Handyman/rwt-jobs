// Math for the Assets tab (#/assets), with no React so it is easy to check.
// Book value and depreciation (straight line, by the day), what is due or expiring, and what
// equipment and mileage cost a job. Financials and the project dashboard use these too.
import { round2 } from './lib.js';

export const KINDS = [
  ['equipment', 'Equipment', 'Lifts, trailers, mowers, compressors, generators, anything with an engine or a serial number.'],
  ['vehicle', 'Vehicles', 'Trucks, vans and cars the company owns.'],
  ['tool', 'Big tools', 'Saws, nailers, lasers and the other big-ticket tools worth keeping track of.'],
];
export const KIND_ONE = { equipment: 'equipment', vehicle: 'vehicle', tool: 'big tool' };
export const STATUSES = [['in_service', 'In service'], ['in_shop', 'In the shop'], ['out_of_service', 'Out of service'], ['lost', 'Lost or stolen'], ['sold', 'Sold'], ['retired', 'Retired']];
export const CONDITIONS = [['new', 'New'], ['good', 'Good'], ['fair', 'Fair'], ['poor', 'Poor'], ['broken', 'Broken']];
export const SERVICE_KINDS = [['maintenance', 'Maintenance'], ['repair', 'Repair'], ['inspection', 'Inspection'], ['registration', 'Registration'], ['insurance', 'Insurance'], ['other', 'Other']];
export const FILE_KINDS = [['photo', 'Photo'], ['title', 'Title'], ['registration', 'Registration'], ['insurance', 'Insurance card'], ['manual', 'Manual'], ['receipt', 'Receipt'], ['warranty', 'Warranty'], ['other', 'Other']];
export const DEFAULT_LIFE = { equipment: 7, vehicle: 5, tool: 5 }; // years, a common starting point; change it per asset
export const SOON_DAYS = 30;
export const IRS_RATE_2026 = 0.725;
export const label = (list, k) => (list.find((x) => x[0] === k) || [k, k])[1];

const DAY = 86400000;
const toDay = (s) => (s ? new Date(String(s).slice(0, 10) + 'T12:00:00') : null);
export const isoDay = (d) => d.toLocaleDateString('en-CA');
export const daysBetween = (a, b) => Math.round((toDay(b) - toDay(a)) / DAY);
export const addMonths = (s, n) => { const d = toDay(s); const day = d.getDate(); d.setDate(1); d.setMonth(d.getMonth() + n); d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate())); return isoDay(d); };
const n = (v) => (v === '' || v == null ? null : Number(v));

// Straight-line depreciation. Cost less salvage, spread evenly over the useful life, by the day.
// Returns null when there is no cost or date to work from.
export function depreciation(a, onDay = isoDay(new Date())) {
  const cost = n(a.purchase_cost), life = n(a.useful_life_years);
  if (cost == null || !a.purchased_on) return null;
  const salvage = Math.min(n(a.salvage_value) || 0, cost);
  const base = cost - salvage;
  const end = a.sold_on && a.sold_on < onDay ? a.sold_on : onDay;
  const lifeDays = life ? life * 365.25 : null;
  const age = Math.max(0, daysBetween(a.purchased_on, end));
  const used = lifeDays ? Math.min(base, (base * age) / lifeDays) : 0;
  const perYear = life ? base / life : 0;
  return {
    cost, salvage, perYear: round2(perYear), perMonth: round2(perYear / 12),
    accumulated: round2(used), book: round2(cost - used),
    fullyDepreciatedOn: lifeDays ? isoDay(new Date(toDay(a.purchased_on).getTime() + lifeDays * DAY)) : null,
    ageYears: Math.round((age / 365.25) * 10) / 10,
  };
}

// Depreciation that falls between two days (inclusive), for the Financials columns.
export function depreciationBetween(a, start, end) {
  const cost = n(a.purchase_cost), life = n(a.useful_life_years);
  if (cost == null || !a.purchased_on || !life) return 0;
  const base = cost - Math.min(n(a.salvage_value) || 0, cost);
  const lifeDays = life * 365.25;
  const from = a.purchased_on > start ? a.purchased_on : start;
  const lastDay = isoDay(new Date(toDay(a.purchased_on).getTime() + lifeDays * DAY));
  let to = end;
  if (a.sold_on && a.sold_on < to) to = a.sold_on;
  if (lastDay < to) to = lastDay;
  if (to < from) return 0;
  return round2((base * (daysBetween(from, to) + 1)) / lifeDays);
}

// When a reminder is next due: by date (every N months) and/or by meter (every N miles or hours).
export function reminderDue(r, a) {
  const start = r.last_done_on || a.purchased_on || (r.created_at || '').slice(0, 10) || null;
  const dueOn = r.every_months && start ? addMonths(start, r.every_months) : null;
  const dueMeter = r.every_meter && a.meter !== 'none' ? round2(Number(r.last_done_meter ?? 0) + Number(r.every_meter)) : null;
  return { dueOn, dueMeter };
}

// Everything due or coming up for one asset: papers that expire and maintenance reminders.
// state: 'overdue' | 'soon'. Items more than SOON_DAYS away (or 10% of the interval on the meter) are left out.
export function dueItems(a, reminders = [], today = isoDay(new Date())) {
  if (['sold', 'retired'].includes(a.status)) return [];
  const out = [];
  const byDate = (what, day) => {
    if (!day) return;
    const left = daysBetween(today, day);
    if (left <= SOON_DAYS) out.push({ what, day, left, state: left < 0 ? 'overdue' : 'soon' });
  };
  byDate('Registration', a.registration_expires);
  byDate('Insurance', a.insurance_expires);
  byDate('Inspection', a.inspection_expires);
  byDate('Warranty ends', a.warranty_expires);
  for (const r of reminders.filter((x) => x.active !== false && x.asset_id === a.id)) {
    const { dueOn, dueMeter } = reminderDue(r, a);
    const left = dueOn ? daysBetween(today, dueOn) : null;
    const reading = n(a.meter_reading);
    const meterLeft = dueMeter != null && reading != null ? round2(dueMeter - reading) : null;
    const soonMeter = meterLeft != null && meterLeft <= Math.max(Number(r.every_meter) * 0.1, a.meter === 'hours' ? 10 : 500);
    if ((left != null && left <= SOON_DAYS) || soonMeter) {
      out.push({ what: r.title, day: dueOn, left, meter: dueMeter, meterLeft, reminder: r.id,
        state: (left != null && left < 0) || (meterLeft != null && meterLeft < 0) ? 'overdue' : 'soon' });
    }
  }
  return out.sort((x, y) => (x.state === y.state ? (x.left ?? 9999) - (y.left ?? 9999) : x.state === 'overdue' ? -1 : 1));
}

// Days an asset was on a job, counting the day out and the day back (or today if it is still out).
export function checkoutDays(c, today = isoDay(new Date())) {
  const back = c.returned_on || today;
  return Math.max(1, daysBetween(c.out_on, back) + 1);
}

// What equipment and mileage cost one job. checkouts carry their asset (with day_rate).
export function jobAssetCosts(checkouts = [], mileage = [], today = isoDay(new Date())) {
  let equipment = 0, days = 0;
  for (const c of checkouts) {
    const d = checkoutDays(c, today);
    days += d;
    equipment += d * (Number(c.assets?.day_rate) || 0);
  }
  const trips = mileage.filter((m) => m.status !== 'rejected');
  const miles = trips.reduce((t, m) => t + Number(m.miles || 0), 0);
  const reimbursed = trips.reduce((t, m) => t + Number(m.amount || 0), 0);
  return { equipment: round2(equipment), days, miles: round2(miles), mileage: round2(reimbursed), total: round2(equipment + reimbursed) };
}

// The dated amounts Financials adds up: { day, k, v } for asset purchases, sales, depreciation
// (spread over each period separately, so it is worked out per period by depreciationBetween),
// service and repairs, and mileage paid back to employees.
export function assetFacts({ assets = [], service = [], mileage = [] } = {}) {
  const F = [];
  for (const a of assets) {
    if (a.purchased_on && a.purchase_cost != null) F.push({ day: a.purchased_on, k: 'asset_buys', v: Number(a.purchase_cost) });
    if (a.sold_on && a.sold_amount != null) F.push({ day: a.sold_on, k: 'asset_sales', v: Number(a.sold_amount) });
  }
  for (const s of service) F.push({ day: s.done_on, k: 'asset_upkeep', v: Number(s.cost || 0) });
  for (const m of mileage) if (m.status === 'approved') F.push({ day: m.trip_date, k: 'mileage', v: Number(m.amount || 0) });
  return F;
}

// Mileage a pay run should pay back: approved, reimbursed (own car), not on a pay stub yet, on or before the period end.
export function mileageForPay(logs = [], employeeId, periodEnd) {
  const rows = logs.filter((m) => m.employee_id === employeeId && m.status === 'approved' && !m.pay_stub_id && !m.asset_id && m.trip_date <= periodEnd && Number(m.amount) > 0);
  return { rows, amount: round2(rows.reduce((t, m) => t + Number(m.amount), 0)) };
}

export const assetTitle = (a) => [a.year, a.make, a.model].filter(Boolean).join(' ');
export const vehicleTitle = (v) => [v.year, v.color, v.make, v.model].filter(Boolean).join(' ') + (v.plate ? ` · ${v.plate}` : '');
