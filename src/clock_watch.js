// Late and off-site clock-ins for one day (the list at the bottom of the Today screen).
// Plain functions with no database calls, so they can be checked on their own.
//   late      = first clock-in on a job more than LATE_GRACE_MINUTES after the job's scheduled time
//   missing   = that much past the scheduled time and still not clocked in (only for a worker named on the job)
//   off-site  = the phone was farther from the job than the limit in Payroll settings (geofence_feet, 0 = off)
import { feetFrom, tooFar } from './hours_review.js';
import { spotOf } from './overview_calc.js';

export const LATE_GRACE_MINUTES = 5;
export const DEFAULT_FENCE_FEET = 500;
const TZ = 'America/New_York';
const LIVE = ['scheduled', 'in_progress'];

// The day (YYYY-MM-DD) and the minutes past midnight of a moment, in the business's time zone.
export const dayET = (t) => new Date(t).toLocaleDateString('en-CA', { timeZone: TZ });
export function minutesET(t) {
  const [h, m] = new Date(t).toLocaleTimeString('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }).split(':').map(Number);
  return h * 60 + m;
}
export const lateLabel = (min) => (min < 60 ? `${min} min` : `${Math.floor(min / 60)} hr${min % 60 ? ` ${min % 60} min` : ''}`);

// Is there work on this job today? A job over several days starts at the same time each day, weekends off
// (unless it was booked to start on that day).
function onToday(j, today) {
  if (!j.scheduled_start || j.status === 'cancelled') return false;
  const first = dayET(j.scheduled_start), last = j.scheduled_end ? dayET(j.scheduled_end) : first;
  if (first === today) return true;
  if (first > today || last < today) return false;
  const wd = new Date(today + 'T12:00:00Z').getUTCDay();
  return wd !== 0 && wd !== 6;
}

// employees, punches (time_punches with requests), jobs (with requests), timeOff (approved requests)
// Returns { items, unchecked }. unchecked = clock-ins whose distance is unknown (no phone location, or the job has no map spot).
export function clockWatch({ employees = [], punches = [], jobs = [], timeOff = [], limit = DEFAULT_FENCE_FEET, now = new Date() }) {
  const today = dayET(now), nowMin = minutesET(now);
  const todays = jobs.filter((j) => onToday(j, today));
  const items = [];
  let unchecked = 0;

  // When this worker was due on this project today: their own work order first, else one with nobody named on it.
  const dueAt = (eid, rid) => {
    const list = todays.filter((j) => j.request_id === rid);
    const mine = list.filter((j) => j.employee_id === eid);
    const use = mine.length ? mine : list.filter((j) => !j.employee_id && !j.sub_id);
    return use.length ? Math.min(...use.map((j) => minutesET(j.scheduled_start))) : null;
  };

  for (const e of employees) {
    const mine = punches.filter((p) => p.employee_id === e.id).sort((a, b) => new Date(a.clock_in) - new Date(b.clock_in));
    const seen = new Set(mine.filter((p) => !p.clock_out && dayET(p.clock_in) < today).map((p) => p.request_id)); // still on the clock from yesterday
    for (const p of mine) {
      if (!p.request_id || dayET(p.clock_in) !== today) continue;
      const due = seen.has(p.request_id) ? null : dueAt(e.id, p.request_id);
      seen.add(p.request_id);
      const by = due == null ? 0 : minutesET(p.clock_in) - due;
      const late = by > LATE_GRACE_MINUTES ? by : 0;
      const feet = p.in_feet ?? feetFrom({ lat: p.in_lat, lng: p.in_lng }, spotOf(p.requests));
      const off = tooFar(feet, limit);
      if (limit && feet == null && !(p.edited_by_office && p.in_lat == null)) unchecked += 1;
      if (late || off) items.push({ key: p.id, employee: e, request: { ...p.requests, id: p.request_id }, clock_in: p.clock_in, due, late, feet: off ? feet : null, reason: p.far_reason || '', missing: false });
    }
    if (timeOff.some((t) => t.employee_id === e.id && t.status === 'approved' && t.starts <= today && t.ends >= today)) continue;
    for (const j of todays) {
      if (j.employee_id !== e.id || !LIVE.includes(j.status) || seen.has(j.request_id)) continue;
      const due = minutesET(j.scheduled_start), by = nowMin - due;
      if (by <= LATE_GRACE_MINUTES) continue;
      seen.add(j.request_id);
      items.push({ key: 'm' + j.id, employee: e, request: { ...j.requests, id: j.request_id }, clock_in: null, due, late: by, feet: null, reason: '', missing: true });
    }
  }
  items.sort((a, b) => b.missing - a.missing || new Date(b.clock_in || 0) - new Date(a.clock_in || 0) || b.late - a.late);
  return { items, unchecked };
}
// 510 -> "8:30 AM"
export const clockLabel = (min) => `${Math.floor(min / 60) % 12 || 12}:${String(min % 60).padStart(2, '0')} ${min < 720 ? 'AM' : 'PM'}`;
