// Math for the Commercial side: the department schedule, progress billing, budget by trade, and what needs attention.
// Plain functions with no screen code, so the checks can call them directly. Days are YYYY-MM-DD strings throughout.
import { round2 } from './lib.js';

// Departments, each with the colour of its bars on the schedule (all dark enough for white text).
export const TRADES = [
  ['Site work / demo', '#57534e'], ['Concrete', '#64748b'], ['Framing', '#92400e'], ['Roofing', '#7f1d1d'],
  ['Plumbing', '#1d4ed8'], ['HVAC', '#0f766e'], ['Electrical', '#b45309'], ['Fire sprinkler', '#b91c1c'], ['Low voltage / alarm', '#6d28d9'],
  ['Insulation', '#9d174d'], ['Drywall', '#475569'], ['Painting', '#15803d'], ['Flooring', '#854d0e'], ['Finish carpentry', '#7c2d12'],
  ['Landscaping', '#3f6212'], ['General / other', '#1e293b'],
];
export const CORE_TRADES = ['Plumbing', 'HVAC', 'Electrical', 'Drywall', 'Painting'];
export const tradeColor = (t) => TRADES.find((x) => x[0] === t)?.[1] || '#1e293b';
export const ACTIVE = ['approved', 'scheduled', 'in_progress'];

const noon = (d) => new Date(d + 'T12:00:00');
export const addDays = (d, n) => { const x = noon(d); x.setDate(x.getDate() + n); return x.toLocaleDateString('en-CA'); };
export const daysBetween = (a, b) => Math.round((noon(b) - noon(a)) / 864e5);
const workday = (d) => { const w = noon(d).getDay(); return w === 6 ? addDays(d, 2) : w === 0 ? addDays(d, 1) : d; };
const n = (v) => Number(v) || 0;
const sum = (list, f) => round2(list.reduce((a, x) => a + n(f(x)), 0));

// ---------- department schedule ----------
// Where each piece of work really lands once delays are carried through: work that isn't done can't have ended before
// today, and work that waits on another trade can't start until that trade is finished.
// Returns { id: { starts, ends, slip (days its start is pushed), late (days past its end and not done), after } }.
export function realDates(items, today) {
  const byId = Object.fromEntries(items.map((i) => [i.id, i]));
  const out = {};
  const visit = (i, path) => {
    if (out[i.id]) return out[i.id];
    const len = daysBetween(i.starts_on, i.ends_on);
    let starts = i.starts_on, after = null;
    const before = i.after_id && !path.includes(i.after_id) ? byId[i.after_id] : null;   // path: a loop is ignored, not followed
    if (before && i.status === 'planned' && before.status !== 'done') {
      const b = visit(before, [...path, i.id]);
      if (b.ends >= starts) { starts = workday(addDays(b.ends, 1)); after = before; }
    }
    let ends = i.status === 'done' ? i.ends_on : addDays(starts, len);
    const late = i.status !== 'done' && i.ends_on < today ? daysBetween(i.ends_on, today) : 0;
    if (i.status !== 'done' && ends < today) ends = today;
    const r = { starts, ends, slip: daysBetween(i.starts_on, starts), late, after };
    if (!path.length) out[i.id] = r;    // only keep answers worked out from the top, so a loop can't store half an answer
    return r;
  };
  for (const i of items) visit(i, []);
  return out;
}

// The same person or sub booked on two projects on the same days: { item id: [the other items] }.
export function doubleBooked(items) {
  const out = {};
  const open = items.filter((i) => i.status !== 'done');
  for (const a of open) for (const b of open) {
    if (a.id === b.id || a.request_id === b.request_id || a.starts_on > b.ends_on || b.starts_on > a.ends_on) continue;
    const same = (a.sub_id && a.sub_id === b.sub_id) || (a.employee_ids || []).some((e) => (b.employee_ids || []).includes(e));
    if (same) (out[a.id] ||= []).push(b);
  }
  return out;
}

// Stack bars that overlap into lanes so none covers another. Returns [[item, ...], ...].
export function lanes(items) {
  const rows = [];
  for (const i of [...items].sort((a, b) => a.starts_on.localeCompare(b.starts_on) || a.ends_on.localeCompare(b.ends_on))) {
    const row = rows.find((r) => r[r.length - 1].ends_on < i.starts_on);
    if (row) row.push(i); else rows.push([i]);
  }
  return rows;
}

// ---------- schedule views ----------
export const monday = (d) => addDays(d, -((noon(d).getDay() + 6) % 7));
export const monthStart = (d) => d.slice(0, 8) + '01';
export const addMonths = (d, k) => { const x = noon(monthStart(d)); x.setMonth(x.getMonth() + k); return x.toLocaleDateString('en-CA'); };
export const daysFrom = (d, count) => Array.from({ length: count }, (_, i) => addDays(d, i));
export const onDay = (i, d) => i.starts_on <= d && i.ends_on >= d;

// Who is booked on one day, by department: [{ trade, names }]. No names means the department is booked but nobody is picked.
// Work already marked done doesn't hold anyone from today on; on past days it still shows who was there.
export function crewOn(items, day, today) {
  const by = {};
  for (const i of items) {
    if (!onDay(i, day) || (i.status === 'done' && day >= today)) continue;
    const names = (by[i.trade] ||= new Set());
    for (const w of (i.who || '').split(',')) if (w.trim()) names.add(w.trim());
  }
  return Object.entries(by).map(([trade, names]) => ({ trade, names: [...names] })).sort((a, b) => a.trade.localeCompare(b.trade));
}

// What a timeline covers at each zoom: { from, days, step, ticks: [{ d, n, top, sub }] }, n being how many days wide a column is.
export function scaleFor(zoom, at) {
  if (zoom === 'month') {
    const ticks = Array.from({ length: 6 }, (_, k) => { const d = addMonths(at, k); return { d, n: daysBetween(d, addMonths(at, k + 1)), top: noon(d).toLocaleDateString('en-US', { month: 'long' }), sub: d.slice(0, 4) }; });
    return { from: ticks[0].d, days: ticks.reduce((a, t) => a + t.n, 0), width: 1000, ticks };
  }
  const from = monday(at), daily = zoom === 'day', days = daily ? 14 : 42, step = daily ? 1 : 7;
  return { from, days, width: daily ? 868 : 860, ticks: Array.from({ length: days / step }, (_, k) => { const d = addDays(from, k * step); return { d, n: step, top: daily ? noon(d).toLocaleDateString('en-US', { weekday: 'short' }) : 'Week of', sub: nice(d), off: daily && k % 7 > 4 }; }) };
}

// Everyone on a piece of work, as row keys: 'sub:<id>', 'emp:<id>', 'txt:<name>' for someone since removed, or 'none'.
export function crewKeys(i) {
  const k = [...(i.sub_id ? ['sub:' + i.sub_id] : []), ...(i.employee_ids || []).map((e) => 'emp:' + e)];
  return k.length ? k : [i.who ? 'txt:' + i.who : 'none'];
}
// Hands a piece of work to someone. from: the row key it is taken off, or null to add them beside whoever is on it.
export function handTo(i, to, from, nameOf) {
  let sub = i.sub_id || null, emps = [...(i.employee_ids || [])];
  if (from === 'sub:' + sub) sub = null;
  if (from?.startsWith('emp:')) emps = emps.filter((e) => 'emp:' + e !== from);
  if (to?.startsWith('sub:')) sub = to.slice(4);
  if (to?.startsWith('emp:') && !emps.includes(to.slice(4))) emps.push(to.slice(4));
  const who = [...(sub ? ['sub:' + sub] : []), ...emps.map((e) => 'emp:' + e)].map(nameOf).filter(Boolean).join(', ') || null;
  return { sub_id: sub, employee_ids: emps, who };
}
export const guessTrade = (text) => TRADES.find(([t]) => t.split(' / ').some((w) => (text || '').toLowerCase().includes(w.toLowerCase().replace(/ing$/, ''))))?.[0] || '';

// Dates that matter on a project besides crews. on: the day, or null when it still needs one. locked: the city sets it, so it can't be dragged.
export function deadlinesFor(p, big) {
  const base = (kind, table, row, field, what, tab, more = {}) => ({ id: `${table}:${row.id}:${field}`, table, key: 'id', row: row.id, field, on: row[field] || null, kind, what, tab, request_id: p.id, trade: row.trade || null, ...more });
  const end = (field, what) => ({ id: `commercial_projects:${p.id}:${field}`, table: 'commercial_projects', key: 'request_id', row: p.id, field, on: big[field], kind: 'Milestone', what, tab: 'overview', request_id: p.id, trade: null, span: [big.starts_on, big.ends_on] });
  return [
    ...(p.city_inspections || []).filter((i) => ['to_schedule', 'scheduled'].includes(i.status)).map((i) => base('Inspection', 'city_inspections', i, 'inspect_on', i.name, 'permits', i.status === 'to_schedule' ? { also: { status: 'scheduled' }, was: { status: 'to_schedule' } } : {})),
    ...(p.project_permits || []).filter((i) => i.status === 'issued' && i.expires_on).map((i) => base('Permit expires', 'project_permits', i, 'expires_on', i.name, 'permits', { locked: true })),
    ...(p.rfis || []).filter((i) => i.status === 'open').map((i) => base('RFI answer due', 'rfis', i, 'due_on', `#${i.number} ${i.subject}`, 'rfis')),
    ...(p.submittals || []).filter((i) => ['to_send', 'sent', 'revise'].includes(i.status)).map((i) => base('Submittal due', 'submittals', i, 'due_on', `#${i.number} ${i.title}`, 'submittals')),
    ...(big.starts_on && p.status !== 'in_progress' ? [end('starts_on', 'Project starts')] : []),
    ...(big.ends_on ? [end('ends_on', 'Project finish')] : []),
  ];
}

// ---------- progress billing ----------
export const lineDone = (l) => round2((n(l.amount) * n(l.pct)) / 100);
// One pay application: done to date, held back to date, billed before, and what is due now.
export function payApp(lines, retainagePct, earlier = []) {
  const completed = sum(lines, lineDone);
  const retainage = round2((completed * n(retainagePct)) / 100);
  const previous = sum(earlier.filter((a) => a.status !== 'draft'), (a) => a.due);
  return { contract: sum(lines, (l) => l.amount), completed, retainage, previous, due: round2(completed - retainage - previous) };
}
// The lines for a new pay application: the schedule of values, then approved change orders, each starting at the
// percent it was at on the last one.
export function startLines(sov, changeOrders, last) {
  const was = Object.fromEntries((last?.lines || []).map((l) => [l.id, n(l.pct)]));
  return [
    ...sov.map((s) => ({ id: s.id, description: s.description, amount: n(s.amount) })),
    ...changeOrders.filter((c) => c.status === 'approved').map((c) => ({ id: 'co-' + c.id, description: `Change order #${c.number}: ${c.title}`, amount: n(c.amount) })),
  ].map((l) => ({ ...l, pct: was[l.id] || 0 }));
}
const newest = (apps) => [...(apps || [])].filter((a) => a.status !== 'draft').sort((a, b) => b.number - a.number)[0];
export const retainageHeld = (apps) => n(newest(apps)?.retainage);

// ---------- one set of books ----------
export const liveContracts = (list) => (list || []).filter((c) => !['draft', 'cancelled'].includes(c.status));
// The project page and Financials already add up invoices and sub amounts. This hands them pay applications as invoices
// and sub contracts as agreed sub amounts, so the money rules stay in one place and nothing is counted twice.
export function withCommercial(req, { pay_apps = [], sub_contracts = [] } = {}) {
  const contracts = liveContracts(sub_contracts);
  const has = new Set(contracts.map((c) => c.sub_id).filter(Boolean));
  const at = (d) => (d ? d + 'T12:00:00' : null);
  return {
    ...req,
    jobs: (req.jobs || []).map((j) => (j.sub_id && has.has(j.sub_id) ? { ...j, sub_amount: null } : j)),
    project_crew: [
      ...(req.project_crew || []).map((m) => (m.sub_id && has.has(m.sub_id) ? { ...m, agreed_amount: null } : m)),
      ...contracts.map((c) => ({ id: 'contract-' + c.id, sub_id: c.sub_id || 'contract-' + c.id, name: c.sub_name, agreed_amount: n(c.amount), created_at: at(c.signed_on) || c.created_at })),
    ],
    invoices: [...(req.invoices || []), ...pay_apps.filter((a) => a.status !== 'draft').map((a) => ({
      id: 'app-' + a.id, status: a.status, kind: 'progress', sent_at: at(a.sent_on) || a.created_at, created_at: a.created_at, due_date: null, tax_rate_pct: 0,
      invoice_items: [{ qty: 1, unit_price: n(a.due), taxable: false }],
      payments: a.status === 'paid' ? [{ amount: n(a.paid_amount ?? a.due), paid_at: at(a.paid_on) || a.created_at }] : [],
      invoice_totals: { total: n(a.due), paid: a.status === 'paid' ? n(a.paid_amount ?? a.due) : 0 },
    }))],
  };
}

// ---------- budget vs. actual, by trade ----------
// spent: sub payments + receipts + labor so far. expected: the same, but with each sub's whole contract instead of just what's been paid.
export function budgetRows({ budgets = [], contracts = [], payments = [], receipts = [], crew = [], reports = [] }) {
  const T = {};
  const row = (t) => (T[t || ''] ||= { trade: t || '', budget: 0, contracts: 0, paid: 0, receipts: 0, labor: 0, expected: 0 });
  for (const b of budgets) row(b.trade).budget += n(b.amount);
  for (const c of contracts) {
    const paid = sum(payments.filter((p) => p.contract_id === c.id), (p) => p.amount);
    const live = liveContracts([c]).length > 0;
    if (!live && !paid) continue;
    const r = row(c.trade);
    r.paid += paid;
    if (live) r.contracts += n(c.amount);
    r.expected += live ? Math.max(n(c.amount), paid) : paid;
  }
  const contracted = new Set(liveContracts(contracts).map((c) => c.sub_id));
  for (const m of crew) if (m.sub_id && !contracted.has(m.sub_id) && n(m.agreed_amount)) { const r = row(m.trade); r.contracts += n(m.agreed_amount); r.expected += n(m.agreed_amount); }
  for (const x of receipts) { const r = row(x.trade); r.receipts += n(x.amount); r.expected += n(x.amount); }
  const who = Object.fromEntries(crew.map((m) => [m.id, m]));
  for (const d of reports) for (const h of d.hours || []) {
    const m = who[h.crew_id]; const cost = n(h.hours) * n(m?.hourly_cost);
    if (cost) { const r = row(m.trade); r.labor += cost; r.expected += cost; }
  }
  const order = (t) => { const i = TRADES.findIndex((x) => x[0] === t); return t === '' ? 999 : i < 0 ? 998 : i; };
  return Object.values(T).map((r) => {
    const o = Object.fromEntries(Object.entries(r).map(([k, v]) => [k, typeof v === 'number' ? round2(v) : v]));
    return { ...o, spent: round2(o.paid + o.receipts + o.labor), left: round2(o.budget - o.expected) };
  }).sort((a, b) => order(a.trade) - order(b.trade));
}

// ---------- sub insurance ----------
// What's wrong with a sub's paperwork, soonest first: [{ text, bad }]. bad = expired or missing; otherwise it runs out within 30 days.
export function subPaperwork(sub, today) {
  if (!sub) return [];
  const out = [], soon = addDays(today, 30);
  const check = (label, d, need) => {
    if (!d) { if (need) out.push({ text: `no ${label} date on file`, bad: true }); return; }
    if (d < today) out.push({ text: `${label} expired ${nice(d)}`, bad: true });
    else if (d <= soon) out.push({ text: `${label} runs out ${nice(d)}`, bad: false });
  };
  check('insurance', sub.insurance_expires, true);
  check('workers comp', sub.wc_expires, false);
  check('license', sub.license_expires, false);
  return out;
}
export const nice = (d) => (d ? noon(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '');
const money0 = (v) => '$' + Math.round(n(v)).toLocaleString('en-US');

// ---------- what needs attention on one project ----------
// p: the project with its lists attached. Returns [{ what, tab, btn, urgent }], worst first. tab opens that part of the project.
export function alertsFor(p, subs, today) {
  const out = [];
  const add = (what, tab, btn, urgent = false) => out.push({ what, tab, btn, urgent });
  const list = (k) => p[k] || [];
  const items = list('trade_schedule');
  const real = realDates(items, today);
  for (const i of items) {
    const r = real[i.id];
    if (r.late) add(`${i.trade} is ${r.late} day${r.late === 1 ? '' : 's'} past its finish date`, 'schedule', 'Update', true);
    if (r.slip > 0) add(`${i.trade} gets pushed ${r.slip} day${r.slip === 1 ? '' : 's'}, waiting on ${r.after?.trade}`, 'schedule', 'Fix dates', true);
  }
  for (const x of list('city_inspections')) {
    if (x.status === 'failed') add(`${x.name} failed inspection`, 'permits', 'Reschedule', true);
    else if (x.status === 'scheduled' && x.inspect_on && x.inspect_on < today) add(`${x.name} inspection was ${nice(x.inspect_on)}. Did it pass?`, 'permits', 'Update');
  }
  for (const x of list('project_permits')) if (x.status !== 'closed' && x.expires_on && x.expires_on <= addDays(today, 30)) add(`${x.name} permit ${x.expires_on < today ? 'expired' : 'runs out'} ${nice(x.expires_on)}`, 'permits', 'Renew', x.expires_on < today);
  const active = new Set([...liveContracts(list('sub_contracts')).filter((c) => c.status !== 'finished').map((c) => c.sub_id), ...items.filter((i) => i.status !== 'done').map((i) => i.sub_id)].filter(Boolean));
  for (const id of active) {
    const s = subs.find((x) => x.id === id);
    const w = subPaperwork(s, today)[0];
    if (w) add(`${s.name}: ${w.text}`, 'subs', 'Get new one', w.bad);
  }
  const noWaiver = list('sub_payments').filter((x) => !x.waiver_on);
  if (noWaiver.length) add(`${noWaiver.length} sub payment${noWaiver.length === 1 ? '' : 's'} with no lien waiver`, 'subs', 'Collect');
  for (const x of list('rfis')) if (x.status === 'open' && x.due_on && x.due_on < today) add(`RFI #${x.number} has no answer (due ${nice(x.due_on)})`, 'rfis', 'Follow up');
  for (const x of list('submittals')) {
    if (['revise', 'rejected'].includes(x.status)) add(`Submittal #${x.number} came back: ${x.title}`, 'submittals', 'Resend');
    else if (x.status === 'sent' && x.due_on && x.due_on < today) add(`Submittal #${x.number} is late coming back`, 'submittals', 'Follow up');
  }
  for (const a of list('pay_apps')) if (a.status === 'sent' && a.sent_on && a.sent_on < addDays(today, -30)) add(`Pay application #${a.number} unpaid since ${nice(a.sent_on)} (${money0(a.due)})`, 'billing', 'Follow up', true);
  if (ACTIVE.includes(p.status)) {
    if (p.project_documents && !p.project_documents.some((d) => d.kind === 'plans')) add('No plans uploaded yet', 'plans', 'Upload');
    if (!items.length) add('No crews on the schedule yet', 'schedule', 'Schedule');
  }
  return out.sort((a, b) => b.urgent - a.urgent);
}
