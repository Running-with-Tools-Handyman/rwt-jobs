// Hours review before payroll (ideas borrowed from Workyard): the shifts and weeks the office should look at
// before a pay run, the far-from-job check on the phone, and paid time off for a pay run. Pure functions, no
// database calls, so they can be checked on their own. Tables: supabase/migrations/20261219_crew_hours.sql.

export const LONG_SHIFT_HOURS = 10;
export const FEET_PER_MILE = 5280;

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const hoursOf = (p, now = Date.now()) => Math.max(0, (new Date(p.clock_out || now) - new Date(p.clock_in)) / 3600000);
const iso = (d) => d.toISOString().slice(0, 10);
const md = (day) => new Date(day + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
const plus = (day, n) => { const d = new Date(day + 'T12:00:00'); d.setDate(d.getDate() + n); return iso(d); };

// "350 ft" up to a tenth of a mile, then miles.
export function distanceLabel(feet) {
  if (feet == null) return '';
  return feet < 528 ? `${Math.round(feet / 10) * 10} ft` : `${(feet / FEET_PER_MILE).toFixed(1)} mi`;
}

// Straight-line feet from where the phone is to the job (null if either spot is unknown).
export function feetFrom(at, job) {
  if (!at || !job || at.lat == null || at.lng == null || job.lat == null || job.lng == null) return null;
  const R = 3958.8 * FEET_PER_MILE, rad = Math.PI / 180;
  const dLat = (job.lat - at.lat) * rad, dLng = (job.lng - at.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(at.lat * rad) * Math.cos(job.lat * rad) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(h)));
}

// Is this clock-in too far from the job? limit 0 or missing = the check is off.
export const tooFar = (feet, limit) => !!limit && feet != null && feet > limit;

// First day of the workweek holding `day` (weekStarts: 0 = Sunday, 1 = Monday, ...).
export function weekStartOf(day, weekStarts = 1) {
  const d = new Date(day + 'T12:00:00');
  d.setDate(d.getDate() - ((d.getDay() - weekStarts + 7) % 7));
  return iso(d);
}

// Workweeks that END inside the period (those are the ones a worker can sign off for this payroll).
export function weeksIn(start, end, weekStarts = 1) {
  const out = [];
  for (let w = weekStartOf(start, weekStarts); w <= end; w = plus(w, 7)) if (plus(w, 6) >= start && plus(w, 6) <= end) out.push(w);
  return out;
}

// Everything to look at for one period.
// punches: time_punches rows (clock_in in or around the period, plus open ones)
// entries: time_entries rows for the period; signoffs: hours_signoffs rows; timeOff: time_off_requests rows
// people: employees to check sign-offs for ({ id, name }); limit: feet before a clock-in counts as far
// Returns [{ key, kind, employee_id, punch?, week?, text, detail?, action }] where action is
// 'review' (a shift: "Looks right" or fix it), 'talk' (a worker questioned their hours), or 'info'.
export function reviewItems({ punches = [], entries = [], signoffs = [], timeOff = [], people = [], per, limit = 0, weekStarts = 1, today, now = Date.now() }) {
  const out = [];
  for (const p of punches) {
    if (p.reviewed_at) continue;
    const h = hoursOf(p, now);
    const reasons = [];
    if (!p.clock_out && h >= LONG_SHIFT_HOURS) reasons.push(`still clocked in after ${r2(h)} hours`);
    else if (p.clock_out && h > LONG_SHIFT_HOURS) reasons.push(`${r2(h)}-hour shift`);
    if (tooFar(p.in_feet, limit)) reasons.push(`clocked in ${distanceLabel(p.in_feet)} from the job`);
    else if (p.in_lat == null && p.in_lng == null) reasons.push('no location at clock-in');
    if (p.clock_out && tooFar(p.out_feet, limit)) reasons.push(`clocked out ${distanceLabel(p.out_feet)} from the job`);
    if (!reasons.length) continue;
    out.push({ key: 'p' + p.id, kind: 'shift', action: 'review', employee_id: p.employee_id, punch: p,
               text: reasons.join(', '), detail: p.far_reason ? `Their reason: ${p.far_reason}` : '' });
  }
  const total = (eid, w) => r2(entries.filter((t) => t.employee_id === eid && t.work_date >= w && t.work_date <= plus(w, 6)).reduce((s, t) => s + Number(t.hours || 0), 0));
  const day = today || iso(new Date());
  for (const w of weeksIn(per.start, per.end, weekStarts)) {
    if (plus(w, 6) >= day) continue;          // the week isn't over yet
    for (const e of people) {
      const hours = total(e.id, w);
      const s = signoffs.find((x) => x.employee_id === e.id && x.week_start === w);
      if (hours > 40) out.push({ key: `ot${e.id}${w}`, kind: 'overtime', action: 'info', employee_id: e.id, week: w, text: `${hours} hours the week of ${md(w)}: ${r2(hours - 40)} overtime` });
      if (s && !s.agrees) out.push({ key: `d${e.id}${w}`, kind: 'disputed', action: 'talk', employee_id: e.id, week: w, text: `says their hours for the week of ${md(w)} are wrong`, detail: s.note || '' });
      else if (s && r2(s.hours) !== hours) out.push({ key: `c${e.id}${w}`, kind: 'changed', action: 'info', employee_id: e.id, week: w, text: `hours for the week of ${md(w)} changed after they confirmed (${r2(s.hours)} then, ${hours} now)` });
      else if (!s && hours > 0) out.push({ key: `n${e.id}${w}`, kind: 'unsigned', action: 'info', employee_id: e.id, week: w, text: `hasn't confirmed their ${hours} hours for the week of ${md(w)}` });
    }
  }
  for (const t of timeOff) {
    if (t.status === 'pending' && t.starts <= per.end && t.ends >= per.start) {
      out.push({ key: 't' + t.id, kind: 'time_off', action: 'info', employee_id: t.employee_id, text: `asked for time off ${md(t.starts)}${t.ends !== t.starts ? ' to ' + md(t.ends) : ''}, not answered yet` });
    }
  }
  return out;
}

// How many items should be cleared before payroll (shifts not looked at, and workers who questioned their hours).
export const needsAction = (items) => items.filter((i) => i.action === 'review' || i.action === 'talk').length;

// Paid time-off hours for one employee in a pay period: each approved request's hours spread evenly over its
// days, counting only the days inside the period. Unpaid requests count 0.
export function ptoForRun(requests, employeeId, start, end) {
  let total = 0;
  for (const t of requests) {
    if (t.employee_id !== employeeId || t.status !== 'approved' || t.kind === 'unpaid' || !(Number(t.hours) > 0)) continue;
    const from = t.starts > start ? t.starts : start, to = t.ends < end ? t.ends : end;
    if (from > to) continue;
    const days = (d1, d2) => Math.round((new Date(d2 + 'T12:00:00') - new Date(d1 + 'T12:00:00')) / 86400000) + 1;
    total += Number(t.hours) * days(from, to) / days(t.starts, t.ends);
  }
  return r2(total);
}

// Weekdays (Mon–Fri) from a to b, for a first guess at paid hours (8 a day).
export function weekdaysBetween(a, b) {
  if (!a || !b || b < a) return 0;
  let n = 0;
  for (let d = a; d <= b && n < 400; d = plus(d, 1)) { const w = new Date(d + 'T12:00:00').getDay(); if (w !== 0 && w !== 6) n++; }
  return n;
}

export const TIME_OFF_KIND = { vacation: 'Vacation', sick: 'Sick', personal: 'Personal', unpaid: 'Unpaid' };
export const TIME_OFF_STATUS = { pending: 'Waiting', approved: 'Approved', denied: 'Denied', cancelled: 'Cancelled' };
