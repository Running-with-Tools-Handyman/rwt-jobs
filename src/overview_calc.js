// Numbers for the office overview (the Today screen): money, speed, win rate, the week, the job tracker.
// Plain functions with no screen code, so the checks can call them directly.

const DAY = 864e5;
const one = (x) => (Array.isArray(x) ? x[0] : x) || {};
const t = (iso) => (iso ? new Date(iso).getTime() : NaN);
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

// Monday 00:00 (local time) of the week holding `now`.
export function weekStart(now = new Date()) {
  const d = new Date(now); d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d;
}

// Money: what is owed, what was billed and collected this week, and collected per week for the last 8 weeks.
export function money(rows = [], now = new Date()) {
  const start = weekStart(now).getTime();
  const weeks = Array(8).fill(0);
  let owed = 0, unpaid = 0, oldest = null, billed = 0, collected = 0, lastWeek = 0;
  for (const r of rows) {
    for (const v of r.invoices || []) {
      if (['draft', 'void'].includes(v.status)) continue;
      const tot = one(v.invoice_totals);
      const left = Math.max(num(tot.total) - num(tot.paid), 0);
      const sent = t(v.sent_at || v.created_at);
      if (v.status !== 'paid' && left > 0) {
        owed += left; unpaid += 1;
        if (Number.isFinite(sent) && (oldest == null || sent < oldest)) oldest = sent;
      }
      if (Number.isFinite(sent) && sent >= start) billed += num(tot.total);
      for (const p of v.payments || []) {
        const at = t(p.paid_at);
        if (!Number.isFinite(at)) continue;
        if (at >= start) collected += num(p.amount);
        else if (at >= start - 7 * DAY) lastWeek += num(p.amount);
        const w = Math.floor((start + 7 * DAY - 1 - at) / (7 * DAY));
        if (w >= 0 && w < 8) weeks[7 - w] += num(p.amount);
      }
    }
  }
  return { owed, unpaid, oldestDays: oldest == null ? null : Math.floor((now.getTime() - oldest) / DAY), billed, collected, lastWeek, weeks };
}

// How fast estimates go out (request in -> first estimate sent) and how many get signed, over the last 90 days.
export function speedAndWins(rows = [], now = new Date()) {
  const since = now.getTime() - 90 * DAY;
  const gaps = [];
  let sent = 0, signed = 0;
  for (const r of rows) {
    const ests = (r.estimates || []).filter((e) => e.sent_at);
    if (!ests.length) continue;
    const firstSent = Math.min(...ests.map((e) => t(e.sent_at)));
    if (firstSent < since) continue;
    const created = t(r.created_at);
    if (Number.isFinite(created) && firstSent >= created) gaps.push({ at: firstSent, days: (firstSent - created) / DAY });
    sent += 1;
    if (ests.some((e) => e.status === 'signed' || e.signed_at)) signed += 1;
  }
  gaps.sort((a, b) => a.at - b.at);
  const avg = gaps.length ? gaps.reduce((s, g) => s + g.days, 0) / gaps.length : null;
  return { avgDays: avg, recent: gaps.slice(-8).map((g) => g.days), sent, signed, winPct: sent ? Math.round((signed / sent) * 100) : null };
}

// Work booked on each day this week (Mon..Sun): scheduled jobs plus confirmed estimate visits.
export function week(rows = [], now = new Date()) {
  const start = weekStart(now);
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(start); d.setDate(start.getDate() + i);
    return { label: d.toLocaleDateString('en-US', { weekday: 'short' }), date: d, count: 0, today: d.toDateString() === now.toDateString() };
  });
  const put = (when) => {
    const at = t(when);
    if (!Number.isFinite(at)) return;
    const i = Math.floor((at - start.getTime()) / DAY);
    if (i >= 0 && i < 7) days[i].count += 1;
  };
  for (const r of rows) {
    for (const j of r.jobs || []) if (j.status !== 'cancelled' && j.scheduled_start) put(j.scheduled_start);
    for (const a of r.assignments || []) if (a.visit_status === 'confirmed' && a.visit_date) put(a.visit_date + 'T12:00:00');
  }
  return days;
}

// The steps a job moves through, for the tracker along the bottom.
export const STEPS = ['Request', 'Pricing', 'Estimate sent', 'Signed', 'Scheduled', 'Done', 'Invoiced', 'Paid'];
const STEP_OF = { new: 0, assigned: 1, priced: 1, estimate_sent: 2, approved: 3, scheduled: 4, in_progress: 4, completed: 5, invoiced: 6, paid: 7, closed: 7 };

// Where a job is: the step it is on, and the date each step it has passed was reached (when the app knows it).
export function trackerFor(r) {
  if (!r) return null;
  const at = Array(STEPS.length).fill(null);
  const first = (list) => list.filter(Boolean).sort()[0] || null;
  const ests = r.estimates || [], jobs = r.jobs || [], invs = (r.invoices || []).filter((v) => !['draft', 'void'].includes(v.status));
  at[0] = r.created_at || null;
  at[2] = first(ests.map((e) => e.sent_at));
  at[3] = first(ests.map((e) => e.signed_at));
  at[4] = first(jobs.map((j) => j.scheduled_start));
  at[5] = first(jobs.map((j) => j.completed_at));
  at[6] = first(invs.map((v) => v.sent_at));
  at[7] = first(invs.flatMap((v) => (v.payments || []).map((p) => p.paid_at)));
  const step = r.status === 'cancelled' ? -1 : (STEP_OF[r.status] ?? 0);
  return { step, at, cancelled: r.status === 'cancelled' };
}

// Where to put a job on the map: the pin the homeowner dropped, else the address's own location.
export function spotOf(r) {
  const p = one(r?.properties);
  const lat = p.pin_lat ?? p.lat, lng = p.pin_lng ?? p.lng;
  return lat != null && lng != null && Number.isFinite(Number(lat)) && Number.isFinite(Number(lng)) ? { lat: Number(lat), lng: Number(lng) } : null;
}

// What each crew member is doing right now, from the time clock and "On my way" taps today.
export function crewNow(employees = [], punches = [], omw = [], now = new Date()) {
  const midnight = new Date(now); midnight.setHours(0, 0, 0, 0);
  return employees.map((e) => {
    const open = punches.find((p) => p.employee_id === e.id && !p.clock_out);
    const way = omw.filter((o) => o.employee_id === e.id && !o.arrived_at && t(o.sent_at) >= midnight.getTime())
      .sort((a, b) => t(b.sent_at) - t(a.sent_at))[0];
    const name = [e.preferred_name || e.first_name, e.last_name ? e.last_name[0] + '.' : ''].filter(Boolean).join(' ') || 'Crew member';
    if (open) return { id: e.id, name, state: 'on', since: open.clock_in, request_id: open.request_id };
    if (way) return { id: e.id, name, state: 'driving', eta: way.eta_at, request_id: way.request_id, lat: way.lat, lng: way.lng };
    return { id: e.id, name, state: 'off' };
  }).sort((a, b) => ['on', 'driving', 'off'].indexOf(a.state) - ['on', 'driving', 'off'].indexOf(b.state));
}
