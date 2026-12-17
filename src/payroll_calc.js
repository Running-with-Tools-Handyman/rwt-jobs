// Payroll math: hours to overtime, gross pay, and ESTIMATED withholding and employer taxes.
// These are estimates to plan with and to check a payroll service against. They are not tax advice and
// the real amounts come from whoever runs payroll. Sources (checked Dec 2026):
// - Federal: IRS Pub 15-T percentage method for automated systems (Worksheet 1A), 2026 and 2027.
//   The tables are built from the year's standard deduction and brackets, the same way the IRS builds them.
// - Social Security wage base: $184,500 (2026), $192,300 (2027). Medicare 1.45% + 0.9% over $200,000.
// - SC: DOR form WH-1603F (2026). A 2026 SC law lowered income tax rates; DOR has said the withholding
//   tables will be adjusted, so check for a newer WH-1603F.
// - NC: NC-30 (2026): 4.09% after a standard deduction ($12,750, head of household $19,125) and $2,500 per allowance.
// - FUTA 0.6% on the first $7,000. SUI wage bases: SC $14,000, NC $34,200 (2026) / $35,600 (2027).

export const PERIODS = { weekly: 52, biweekly: 26, semimonthly: 24, monthly: 12 };
export const SCHEDULE_LABEL = { weekly: 'Weekly', biweekly: 'Every 2 weeks', semimonthly: 'Twice a month', monthly: 'Monthly' };

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
export const money = (n) => (Number(n) || 0).toLocaleString('en-US', { style: 'currency', currency: 'USD' });
export const hrs = (n) => (Math.round((Number(n) || 0) * 100) / 100).toString();

// Federal: standard deduction and bracket tops (10%, 12%, 22%, 24%, 32%, 35%) for each year.
const FED = {
  2026: {
    std: { single: 16100, married: 32200, head: 24150 },
    tops: {
      single: [12400, 50400, 105700, 201775, 256225, 640600],
      married: [24800, 100800, 211400, 403550, 512450, 768700],
      head: [17700, 67450, 105700, 201750, 256200, 640600],
    },
  },
  2027: {
    std: { single: 16600, married: 33200, head: 24925 },
    tops: {
      single: [12800, 52025, 109125, 208325, 264550, 661375],
      married: [25600, 104050, 218250, 416650, 529100, 793650],
      head: [18250, 69650, 109100, 208300, 264550, 661350],
    },
  },
};
const RATES = [0.10, 0.12, 0.22, 0.24, 0.32, 0.35, 0.37];
const SS_BASE = { 2026: 184500, 2027: 192300 };
const SUI_BASE = { SC: { 2026: 14000, 2027: 14000 }, NC: { 2026: 34200, 2027: 35600 } };

// Which year's numbers we have for a pay date (later years fall back to the newest we know).
export function taxYear(payDate) {
  const y = Number(String(payDate || '').slice(0, 4)) || new Date().getFullYear();
  const known = Object.keys(FED).map(Number);
  return { year: y, used: Math.min(Math.max(y, Math.min(...known)), Math.max(...known)) };
}

// Annual tax from a Pub 15-T style table. step2: the "two jobs" box, which halves the table.
export function fedAnnualTax(adjusted, status, year, step2 = false) {
  const t = FED[year];
  const half = step2 ? 0.5 : 1;
  const start = step2 ? t.std[status] / 2 : t.std[status] - (status === 'married' ? 12900 : 8600);
  const edges = [start, ...t.tops[status].map((top) => Math.round(start + top * half))];
  let tax = 0;
  for (let i = 0; i < RATES.length; i++) {
    const lo = edges[i], hi = i + 1 < edges.length ? edges[i + 1] : Infinity;
    if (adjusted > lo) tax += (Math.min(adjusted, hi) - lo) * RATES[i];
  }
  return tax;
}

// IRS Worksheet 1A for a 2020 or later W-4.
export function fedWithholding(wages, e, periods, year) {
  if (e.fed_exempt || wages <= 0) return 0;
  const status = e.w4_filing_status || 'single';
  const annual = wages * periods + Number(e.w4_other_income || 0);
  const adj = Math.max(0, annual - Number(e.w4_deductions || 0) - (e.w4_step2 ? 0 : status === 'married' ? 12900 : 8600));
  const perPeriod = fedAnnualTax(adj, status, year, !!e.w4_step2) / periods;
  const afterCredits = Math.max(0, perPeriod - Number(e.w4_dependents || 0) / periods);
  return r2(afterCredits + Number(e.w4_extra || 0));
}

// South Carolina (WH-1603F 2026).
export function scWithholding(wages, allowances, periods) {
  const annual = wages * periods;
  const n = Number(allowances) || 0;
  const std = n > 0 ? Math.min(annual * 0.10, 7500) : 0;
  const taxable = Math.max(0, annual - std - n * 5000);
  let tax = 0;
  if (taxable > 18230) tax = taxable * 0.06 - 656.10;
  else if (taxable > 3640) tax = taxable * 0.03 - 109.20;
  return r2(Math.max(0, tax) / periods);
}

// North Carolina (NC-30 2026), rounded to whole dollars like the NC-30 says.
export function ncWithholding(wages, status, allowances, periods) {
  const std = status === 'head' ? 19125 : 12750;
  const taxable = Math.max(0, wages * periods - std - (Number(allowances) || 0) * 2500);
  return Math.round((taxable * 0.0409) / periods);
}

// Split hours into regular and overtime: anything past 40 in one workweek, for non-exempt hourly people.
// entries: [{ work_date: 'YYYY-MM-DD', hours }]. weekStarts: 0 Sunday .. 6 Saturday.
export function splitOvertime(entries, weekStarts = 1, exempt = false) {
  const weeks = {};
  for (const t of entries) {
    const d = new Date(t.work_date + 'T12:00:00');
    const back = (d.getDay() - weekStarts + 7) % 7;
    d.setDate(d.getDate() - back);
    const k = d.toISOString().slice(0, 10);
    weeks[k] = (weeks[k] || 0) + Number(t.hours || 0);
  }
  let regular = 0, overtime = 0;
  for (const h of Object.values(weeks)) {
    if (exempt || h <= 40) regular += h; else { regular += 40; overtime += h - 40; }
  }
  return { regular: r2(regular), overtime: r2(overtime), weeks };
}

// Which days' hours a pay run pays, so overtime is always worked out on whole workweeks (federal
// law counts overtime per workweek, not per pay period). Weekly and every-2-weeks periods already line
// up with the workweek. For twice-a-month and monthly pay, a run pays every workweek that ENDS inside
// its dates, so a week that runs past the end of the period is paid, with its overtime, on the next run.
export function hoursWindow(start, end, schedule, weekStarts = 1) {
  if (schedule !== 'semimonthly' && schedule !== 'monthly') return { from: start, to: end };
  const wk = (day) => { const d = new Date(day + 'T12:00:00'); d.setDate(d.getDate() - ((d.getDay() - weekStarts + 7) % 7)); return d; };
  const iso = (x) => x.toISOString().slice(0, 10);
  const first = wk(start);                       // the week holding the first day ends on or after it
  const lastStart = wk(end); const lastEnd = new Date(lastStart); lastEnd.setDate(lastEnd.getDate() + 6);
  if (iso(lastEnd) > end) lastEnd.setDate(lastEnd.getDate() - 7); // that week ends next period
  if (iso(lastEnd) < iso(first)) return { from: start, to: start, none: true };
  return { from: iso(first), to: iso(lastEnd) };
}

// One pay stub. e = employee row, input = { regular_hours, overtime_hours, pto_hours, bonus, reimbursement,
// other_deduction }, ytd = this year's earlier taxable wages for this person, settings = payroll_settings row.
export function computeStub(e, input, ytdGross, payDate, settings = {}) {
  const { used } = taxYear(payDate);
  const periods = PERIODS[e.pay_schedule] || 52;
  const rate = Number(e.pay_rate || 0);
  const hourly = e.pay_type !== 'salary';
  const reg = Number(input.regular_hours || 0), ot = Number(input.overtime_hours || 0), pto = Number(input.pto_hours || 0);
  const regular_pay = r2(hourly ? reg * rate : rate / periods);
  const overtime_pay = r2(hourly ? ot * rate * 1.5 : 0);
  const pto_pay = r2(hourly ? pto * rate : 0);
  const bonus = r2(input.bonus);
  const gross = r2(regular_pay + overtime_pay + pto_pay + bonus);
  const ytd = Number(ytdGross || 0);

  const ssRoom = Math.max(0, SS_BASE[used] - ytd);
  const ssWages = Math.min(gross, ssRoom);
  const social_security = r2(ssWages * 0.062);
  const addlMed = Math.max(0, ytd + gross - Math.max(200000, ytd));
  const medicare = r2(gross * 0.0145 + addlMed * 0.009);
  const fed_withholding = fedWithholding(gross, e, periods, used);
  const state = e.withholding_state || (e.work_state === 'NC' ? 'NC' : 'SC');
  let state_withholding = 0;
  if (!e.state_exempt && gross > 0) {
    state_withholding = state === 'NC'
      ? ncWithholding(gross, e.w4_filing_status, e.state_allowances, periods)
      : scWithholding(gross, e.state_allowances, periods);
    state_withholding = r2(state_withholding + Number(e.state_extra || 0));
  }
  const other_deduction = r2(input.other_deduction);
  const reimbursement = r2(input.reimbursement);
  const net_pay = r2(gross - fed_withholding - social_security - medicare - state_withholding - other_deduction + reimbursement);

  const futa = r2(Math.min(gross, Math.max(0, 7000 - ytd)) * 0.006);
  const suiBase = SUI_BASE[state][used];
  const suiRate = Number(state === 'NC' ? settings.nc_sui_rate ?? 1 : settings.sc_sui_rate ?? 1.06) / 100;
  const suta = r2(Math.min(gross, Math.max(0, suiBase - ytd)) * suiRate);

  return {
    pay_type: e.pay_type, rate, regular_hours: hourly ? reg : 0, overtime_hours: hourly ? ot : 0, pto_hours: hourly ? pto : 0,
    regular_pay, overtime_pay, pto_pay, bonus, gross, fed_withholding, social_security, medicare, state, state_withholding,
    other_deduction, reimbursement, net_pay, employer_ss: social_security, employer_medicare: r2(gross * 0.0145), futa, suta,
  };
}

// The pay period that contains a day, for a schedule. Weekly/biweekly line up with the workweek;
// biweekly counts two-week blocks from the first workweek of 2026.
export function periodFor(day, schedule, weekStarts = 1) {
  const d = new Date(day + 'T12:00:00');
  const iso = (x) => x.toISOString().slice(0, 10);
  if (schedule === 'semimonthly') {
    const y = d.getFullYear(), m = d.getMonth();
    if (d.getDate() <= 15) return { start: iso(new Date(y, m, 1, 12)), end: iso(new Date(y, m, 15, 12)) };
    return { start: iso(new Date(y, m, 16, 12)), end: iso(new Date(y, m + 1, 0, 12)) };
  }
  if (schedule === 'monthly') return { start: iso(new Date(d.getFullYear(), d.getMonth(), 1, 12)), end: iso(new Date(d.getFullYear(), d.getMonth() + 1, 0, 12)) };
  const s = new Date(d); s.setDate(s.getDate() - ((s.getDay() - weekStarts + 7) % 7));
  if (schedule === 'biweekly') {
    const anchor = new Date('2026-01-01T12:00:00'); anchor.setDate(anchor.getDate() - ((anchor.getDay() - weekStarts + 7) % 7));
    const weeks = Math.round((s - anchor) / (7 * 86400000));
    if (((weeks % 2) + 2) % 2 === 1) s.setDate(s.getDate() - 7);
    const e = new Date(s); e.setDate(e.getDate() + 13);
    return { start: iso(s), end: iso(e) };
  }
  const e = new Date(s); e.setDate(e.getDate() + 6);
  return { start: iso(s), end: iso(e) };
}

export function daysBetween(start, end) {
  const out = []; const d = new Date(start + 'T12:00:00'); const e = new Date(end + 'T12:00:00');
  while (d <= e && out.length < 62) { out.push(d.toISOString().slice(0, 10)); d.setDate(d.getDate() + 1); }
  return out;
}

export const quarterOf = (date) => `${date.slice(0, 4)} Q${Math.floor((Number(date.slice(5, 7)) - 1) / 3) + 1}`;

// CSV with quotes where needed.
export function toCsv(rows) {
  const cell = (v) => { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  return rows.map((r) => r.map(cell).join(',')).join('\n') + '\n';
}
