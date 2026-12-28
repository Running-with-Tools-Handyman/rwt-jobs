// Money math for the Financials page (#/financials). No React here so it is easy to check.
// Every number is worked out from what the app already records:
//   invoices + payments      -> revenue, sales tax, collected, money owed (A/R)
//   estimates / Add project  -> work sold, plus approved change orders
//   project dashboard        -> labor (daily report hours x crew cost per hour), subs, receipts by type
//   payroll                  -> gross wages and the employer's share of payroll taxes (approved or paid runs)
//   assets (Assets tab)      -> depreciation, maintenance and repairs, mileage paid back, purchases and sales
// Each item lands in the period of its own date (invoice sent, payment made, receipt bought, report day, pay day).
import { round2, totalsFor } from './lib.js';
import { contractFor } from './project.jsx';
import { assetFacts, depreciationBetween } from './assets_calc.js';

export const VIEWS = [['weekly', 'Weekly'], ['monthly', 'Monthly'], ['quarterly', 'Quarterly'], ['ytd', 'YTD']];
export const RECEIPT_CATS = ['materials', 'tools', 'equipment rental', 'permit', 'dump fees', 'fuel', 'other'];
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

// Local calendar day as YYYY-MM-DD, from a date-only string or a timestamp.
export const dayOf = (v) => {
  if (!v) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return v;
  const d = new Date(v);
  return isNaN(d) ? null : d.toLocaleDateString('en-CA');
};
const iso = (d) => d.toLocaleDateString('en-CA');
const mk = (y, m, day) => new Date(y, m, day, 12);
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const short = (s) => { const [, m, d] = s.split('-').map(Number); return `${MON[m - 1]} ${d}`; };

// The columns for a view, newest first: [{ key, label, sub, start, end }] with inclusive YYYY-MM-DD bounds.
export function periods(view, now = new Date()) {
  const t = mk(now.getFullYear(), now.getMonth(), now.getDate());
  const out = [];
  if (view === 'weekly') {
    const mon = mk(t.getFullYear(), t.getMonth(), t.getDate() - ((t.getDay() + 6) % 7));
    for (let i = 0; i < 8; i++) {
      const s = mk(mon.getFullYear(), mon.getMonth(), mon.getDate() - 7 * i);
      const e = mk(s.getFullYear(), s.getMonth(), s.getDate() + 6);
      out.push({ key: iso(s), label: i === 0 ? 'This week' : i === 1 ? 'Last week' : `Wk of ${short(iso(s))}`, sub: `${short(iso(s))} to ${short(iso(e))}`, start: iso(s), end: iso(e) });
    }
  } else if (view === 'monthly') {
    for (let i = 0; i < 12; i++) {
      const s = mk(t.getFullYear(), t.getMonth() - i, 1);
      const e = mk(s.getFullYear(), s.getMonth() + 1, 0);
      out.push({ key: iso(s).slice(0, 7), label: `${MON[s.getMonth()]} ${s.getFullYear()}`, sub: i === 0 ? 'This month' : '', start: iso(s), end: iso(e) });
    }
  } else if (view === 'quarterly') {
    const q0 = Math.floor(t.getMonth() / 3);
    for (let i = 0; i < 4; i++) {
      const s = mk(t.getFullYear(), (q0 - i) * 3, 1);
      const e = mk(s.getFullYear(), s.getMonth() + 3, 0);
      out.push({ key: `${s.getFullYear()}-Q${s.getMonth() / 3 + 1}`, label: `Q${s.getMonth() / 3 + 1} ${s.getFullYear()}`, sub: `${MON[s.getMonth()]} to ${MON[e.getMonth()]}${i === 0 ? ' · this quarter' : ''}`, start: iso(s), end: iso(e) });
    }
  } else { // ytd: this year so far next to the same stretch of last year
    const y = t.getFullYear();
    const sameDay = mk(y - 1, t.getMonth(), Math.min(t.getDate(), new Date(y - 1, t.getMonth() + 1, 0).getDate()));
    out.push({ key: `${y}`, label: `${y} YTD`, sub: `Jan 1 to ${short(iso(t))}`, start: `${y}-01-01`, end: iso(t) });
    out.push({ key: `${y - 1}`, label: `${y - 1} same time`, sub: `Jan 1 to ${short(iso(sameDay))}`, start: `${y - 1}-01-01`, end: iso(sameDay) });
  }
  return out;
}

// Turn the jobs and pay runs into dated amounts: { day, k, v, job }.
export function facts(requests = [], payRuns = []) {
  const F = [];
  const add = (day, k, v, job) => { const d = dayOf(day); if (d && Number.isFinite(Number(v))) F.push({ day: d, k, v: Number(v), job }); };
  const invoices = [];
  for (const r of requests) {
    if (r.status !== 'cancelled' || (r.invoices || []).length) add(r.created_at, 'new_requests', 1);
    // work sold: the agreed price on the day it was agreed, and approved change orders on the day they were approved
    const c = contractFor(r);
    if (c.amount != null) {
      const when = c.est ? (c.est.signed_at || c.est.created_at)
        : ((r.activity || []).find((a) => a.event === 'Project added by office')?.created_at || r.created_at);
      add(when, 'sold', c.amount);
      add(when, 'sold_jobs', 1);
    }
    for (const co of r.change_orders || []) if (co.status === 'approved') add(co.decided_at || co.created_at, 'change_orders', Number(co.amount || 0));
    for (const e of r.estimates || []) {
      if (e.sent_at) add(e.sent_at, 'est_sent', 1);
      if (e.status === 'signed' && e.signed_at) add(e.signed_at, 'est_signed', 1);
    }
    // invoices and payments
    for (const v of r.invoices || []) {
      if (v.status === 'void') continue;
      const t = totalsFor(v.invoice_items || [], v.tax_rate_pct);
      for (const p of v.payments || []) add(p.paid_at, 'collected', Number(p.amount || 0));
      if (v.status === 'draft') continue;
      const issued = dayOf(v.sent_at || v.created_at);
      add(issued, 'revenue', t.subtotal, r.id);
      add(issued, 'sales_tax', t.tax);
      add(issued, 'invoices', 1);
      invoices.push({ issued, due: dayOf(v.due_date), total: t.total, pays: (v.payments || []).map((p) => ({ day: dayOf(p.paid_at), v: Number(p.amount || 0) })) });
    }
    // labor from daily reports
    const crew = r.project_crew || [];
    const rate = Object.fromEntries(crew.map((m) => [m.id, Number(m.hourly_cost) || 0]));
    for (const d of r.daily_reports || []) for (const h of d.hours || []) {
      add(d.report_date, 'hours', Number(h.hours) || 0);
      add(d.report_date, 'labor', (Number(h.hours) || 0) * (rate[h.crew_id] || 0));
    }
    // subs: the amount agreed on the project dashboard, else the work order amount (the same rule as the project page)
    const subCrew = crew.filter((m) => m.sub_id);
    for (const m of subCrew) if (m.agreed_amount != null) add(m.created_at, 'subs', Number(m.agreed_amount));
    for (const j of r.jobs || []) {
      if (j.status === 'cancelled' || j.sub_amount == null || subCrew.some((m) => m.sub_id === j.sub_id && m.agreed_amount != null)) continue;
      add(j.completed_at || j.scheduled_start || j.created_at, 'subs', Number(j.sub_amount));
    }
    // receipts by type
    for (const x of r.project_receipts || []) {
      const cat = RECEIPT_CATS.includes(x.category) ? x.category : 'other';
      add(x.purchased_on || x.created_at, 'cost:' + cat, Number(x.amount || 0));
    }
    // jobs finished: the day the last work order was finished
    const done = (r.jobs || []).map((j) => dayOf(j.completed_at)).filter(Boolean).sort();
    if (done.length && ['completed', 'invoiced', 'paid', 'closed'].includes(r.status)) add(done[done.length - 1], 'jobs_done', 1);
  }
  for (const run of payRuns || []) {
    if (run.status === 'draft') continue;
    for (const s of run.pay_stubs || []) {
      add(run.pay_date, 'wages', Number(s.gross || 0));
      add(run.pay_date, 'er_taxes', Number(s.employer_ss || 0) + Number(s.employer_medicare || 0) + Number(s.futa || 0) + Number(s.suta || 0));
    }
    if ((run.pay_stubs || []).length) add(run.pay_date, 'pay_runs', 1);
  }
  return { list: F, invoices };
}

// Money owed on a given day: invoices sent by then, less what was paid by then.
export function owedOn(invoices, day) {
  let owed = 0, overdue = 0;
  for (const v of invoices) {
    if (!v.issued || v.issued > day) continue;
    const left = round2(v.total - v.pays.filter((p) => p.day && p.day <= day).reduce((a, p) => a + p.v, 0));
    if (left <= 0.009) continue;
    owed += left;
    if (v.due && v.due < day) overdue += left;
  }
  return { owed: round2(owed), overdue: round2(overdue) };
}

function sumUp(F, start, end, today) {
  const s = {}, jobs = new Set();
  for (const f of F.list) {
    if (f.day < start || f.day > end) continue;
    s[f.k] = (s[f.k] || 0) + f.v;
    if (f.k === 'revenue' && f.job) jobs.add(f.job);
  }
  const g = (k) => round2(s[k] || 0);
  const receipts = RECEIPT_CATS.map((c) => g('cost:' + c));
  const costs = round2(g('labor') + g('subs') + receipts.reduce((a, b) => a + b, 0));
  const revenue = g('revenue');
  const gross = round2(revenue - costs);
  const payroll = round2(g('wages') + g('er_taxes'));
  const point = owedOn(F.invoices, today && today < end ? today : end); // the current period: owed as of today
  const o = {
    revenue, sales_tax: g('sales_tax'), billed: round2(revenue + g('sales_tax')), collected: g('collected'),
    sold: g('sold'), change_orders: g('change_orders'), sold_total: round2(g('sold') + g('change_orders')),
    labor: g('labor'), subs: g('subs'), costs, gross, margin: revenue ? gross / revenue : null,
    wages: g('wages'), er_taxes: g('er_taxes'), payroll,
    ar: point.owed, overdue: point.overdue,
    new_requests: g('new_requests'), est_sent: g('est_sent'), est_signed: g('est_signed'),
    close_rate: g('est_sent') ? g('est_signed') / g('est_sent') : null,
    sold_jobs: g('sold_jobs'), jobs_done: g('jobs_done'), jobs_billed: jobs.size, invoices: g('invoices'),
    avg_job: jobs.size ? round2(revenue / jobs.size) : null, hours: g('hours'),
    labor_per_hour: g('hours') ? round2(g('labor') / g('hours')) : null,
    rev_per_hour: g('hours') ? round2(revenue / g('hours')) : null,
  };
  RECEIPT_CATS.forEach((c, i) => { o['cost:' + c] = receipts[i]; });
  return o;
}

// Equipment and vehicle lines for one period. Depreciation is spread by the day, so it is worked
// out from each asset for the period rather than added up from dated facts.
function addAssets(o, A, F, start, end) {
  if (!A) return o;
  const g = (k) => round2(F.list.filter((f) => f.k === k && f.day >= start && f.day <= end).reduce((t, f) => t + f.v, 0));
  const dep = round2((A.assets || []).reduce((t, a) => t + depreciationBetween(a, start, end), 0));
  const upkeep = g('asset_upkeep'), mileage = g('mileage');
  const total = round2(dep + upkeep + mileage);
  return { ...o, asset_dep: dep, asset_upkeep: upkeep, mileage, asset_costs: total, net_after_assets: round2(o.gross - total),
    asset_buys: g('asset_buys'), asset_sales: g('asset_sales') };
}

// Table rows. kind: $ money, % share, n count, h hours. point: a balance on the last day (not added up for the total).
export const ROWS = [
  { section: 'Sales' },
  { k: 'revenue', label: 'Revenue (invoiced)', kind: '$', strong: true, note: 'Invoices sent in the period, before sales tax. Drafts and voided invoices are left out.' },
  { k: 'sales_tax', label: 'Sales tax billed', kind: '$', note: 'Tax on those invoices. It is owed to the state, so it is not counted as revenue.' },
  { k: 'collected', label: 'Cash collected', kind: '$', strong: true, note: 'Payments recorded in the period, on any invoice.' },
  { k: 'sold', label: 'New work sold', kind: '$', note: 'Signed estimates and Add project prices, on the day they were agreed.' },
  { k: 'change_orders', label: 'Change orders approved', kind: '$' },
  { section: 'Job costs' },
  { k: 'labor', label: 'Labor', kind: '$', note: 'Daily report hours times each crew member\'s cost per hour.' },
  { k: 'subs', label: 'Subs', kind: '$', note: 'Amounts agreed with subs on the project, else the work order amount.' },
  ...RECEIPT_CATS.map((c) => ({ k: 'cost:' + c, label: cap(c), kind: '$', hideZero: true, note: c === 'materials' ? 'Receipts logged on project dashboards.' : '' })),
  { k: 'costs', label: 'Total job costs', kind: '$', strong: true },
  { section: 'Profit' },
  { k: 'gross', label: 'Gross profit', kind: '$', strong: true, dark: true, note: 'Revenue minus job costs.' },
  { k: 'margin', label: 'Gross margin', kind: '%', ratio: ['gross', 'revenue'] },
  { section: 'Equipment and vehicles', assets: true },
  { k: 'asset_dep', label: 'Depreciation', kind: '$', assets: true, note: 'What equipment, vehicles and big tools lose in value, spread evenly over each one\'s useful life (straight line). Set on the Assets tab.' },
  { k: 'asset_upkeep', label: 'Maintenance and repairs', kind: '$', assets: true, note: 'Service and repair entries logged on the Assets tab, by the day the work was done.' },
  { k: 'mileage', label: 'Mileage paid back', kind: '$', assets: true, note: 'Approved trips in employees\' own vehicles, by trip date, at the mileage rate.' },
  { k: 'asset_costs', label: 'Total equipment and vehicle costs', kind: '$', strong: true, assets: true },
  { k: 'net_after_assets', label: 'Profit after equipment and vehicles', kind: '$', strong: true, dark: true, assets: true, note: 'Gross profit minus the equipment and vehicle costs above. Payroll is not taken out again (labor is already in job costs).' },
  { k: 'asset_buys', label: 'Bought (cash out)', kind: '$', hideZero: true, assets: true, note: 'Purchase price of assets bought in the period. Not counted against profit; depreciation spreads it out instead.' },
  { k: 'asset_sales', label: 'Sold (cash in)', kind: '$', hideZero: true, assets: true },
  { section: 'Payroll' },
  { k: 'wages', label: 'Gross wages', kind: '$', note: 'Approved and paid pay runs, by pay date.' },
  { k: 'er_taxes', label: 'Employer payroll taxes', kind: '$', note: 'Your share of Social Security and Medicare, plus FUTA and SUTA.' },
  { k: 'payroll', label: 'Total payroll cost', kind: '$', strong: true, note: 'Wages overlap the labor line above, so payroll is shown on its own and not taken out of gross profit again.' },
  { section: 'Money owed to you' },
  { k: 'ar', label: 'Outstanding A/R', kind: '$', point: true, strong: true, note: 'Unpaid invoice balances on the last day of the period.' },
  { k: 'overdue', label: 'Past due', kind: '$', point: true, note: 'The part of that past its due date.' },
  { section: 'Jobs' },
  { k: 'new_requests', label: 'New requests', kind: 'n' },
  { k: 'est_sent', label: 'Estimates sent', kind: 'n' },
  { k: 'est_signed', label: 'Estimates signed', kind: 'n' },
  { k: 'close_rate', label: 'Close rate', kind: '%', ratio: ['est_signed', 'est_sent'] },
  { k: 'sold_jobs', label: 'Jobs sold', kind: 'n' },
  { k: 'jobs_done', label: 'Jobs finished', kind: 'n' },
  { k: 'jobs_billed', label: 'Jobs invoiced', kind: 'n', noTotal: true },
  { k: 'avg_job', label: 'Average job size', kind: '$', ratio: ['revenue', 'jobs_billed'], note: 'Revenue divided by the jobs invoiced.' },
  { k: 'hours', label: 'Crew hours', kind: 'h' },
  { k: 'rev_per_hour', label: 'Revenue per crew hour', kind: '$', ratio: ['revenue', 'hours'] },
];

// The whole table for one view: { cols, totals, extra } where extra is a third column (YTD change) or a Total column.
// assets: { assets, service, mileage } from the Assets tab, or null when that isn't set up.
export function buildTable(view, requests, payRuns, now = new Date(), assets = null) {
  const F = facts(requests, payRuns);
  if (assets) F.list.push(...assetFacts(assets).map((f) => ({ ...f, day: dayOf(f.day) })).filter((f) => f.day));
  const today = now.toLocaleDateString('en-CA');
  const cols = periods(view, now).map((p) => ({ ...p, v: addAssets(sumUp(F, p.start, p.end, today), assets, F, p.start, p.end) }));
  let total = null;
  if (view !== 'ytd') {
    const all = addAssets(sumUp(F, cols[cols.length - 1].start, cols[0].end, today), assets, F, cols[cols.length - 1].start, cols[0].end);
    all.jobs_billed = null; // a job billed in two weeks would be counted twice if added up
    total = { label: 'Total', sub: 'All columns', v: all };
  }
  return { cols, total };
}

export function fmtCell(row, v) {
  if (v == null) return '—';
  if (row.kind === '%') return `${Math.round(v * 100)}%`;
  if (row.kind === 'n') return String(Math.round(v));
  if (row.kind === 'h') return `${round2(v)}`;
  const neg = v < 0;
  const s = Math.abs(v).toLocaleString('en-US', { style: 'currency', currency: 'USD' });
  return neg ? `(${s})` : s;
}

// Change between this year and last year, for the YTD tab.
export function change(row, a, b) {
  if (a == null || b == null) return '—';
  if (row.kind === '%') { const d = Math.round((a - b) * 100); return `${d > 0 ? '+' : ''}${d} pts`; }
  if (!b) return a ? 'new' : '—';
  const pct = Math.round(((a - b) / Math.abs(b)) * 100);
  return `${pct > 0 ? '+' : ''}${pct}%`;
}

// skip: a Set of row keys and section names to leave out.
export function toCsv(view, table, hasAssets = true, skip = null) {
  const head = ['Line', ...table.cols.map((c) => c.label), ...(table.total ? ['Total'] : []), ...(view === 'ytd' ? ['Change'] : [])];
  const esc = (s) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  const lines = [head];
  for (const row of ROWS) {
    if ((row.assets && !hasAssets) || skip?.has(row.k || row.section)) continue;
    if (row.section) { lines.push([row.section.toUpperCase()]); continue; }
    const vals = table.cols.map((c) => c.v[row.k]);
    const cells = [row.label, ...vals.map((v) => (v == null ? '' : row.kind === '%' ? `${Math.round(v * 100)}%` : String(round2(v))))];
    if (table.total) cells.push(row.point || row.noTotal ? '' : table.total.v[row.k] == null ? '' : row.kind === '%' ? `${Math.round(table.total.v[row.k] * 100)}%` : String(round2(table.total.v[row.k])));
    if (view === 'ytd') cells.push(change(row, vals[0], vals[1]));
    lines.push(cells);
  }
  return lines.map((l) => l.map((c) => esc(String(c))).join(',')).join('\n');
}
