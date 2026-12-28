// Payroll under HR: hours (typed in or pulled from project daily reports), pay runs with gross pay, overtime
// and ESTIMATED withholding, printable pay stubs, history, quarter/year totals and CSV exports for a payroll
// service or accountant. It does not move money or file taxes. Tables: supabase/migrations/20261216_payroll.sql.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { loadGoogle, getKey } from './address.jsx';
import { PinsMap } from './map.jsx';
import { sb, fmtDate, todayET } from './lib.js';
import { q } from './owner.jsx';
import {
  PERIODS, SCHEDULE_LABEL, money, hrs, computeStub, splitOvertime, periodFor, hoursWindow, daysBetween, quarterOf, toCsv, taxYear,
} from './payroll_calc.js';
import { mileageForPay } from './assets_calc.js';
import { FarPrompt, WrapUp, HoursReview, TimeOffDesk, reviewCount } from './crew.jsx';
import { feetFrom, tooFar, distanceLabel, ptoForRun } from './hours_review.js';

const todayIso = todayET;
const addDays = (d, n) => { const x = new Date(d + 'T12:00:00'); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10); };
const nameOf = (e) => `${e.preferred_name || e.first_name} ${e.last_name}`.trim();
const num = (v) => (v === '' || v == null ? 0 : Number(v) || 0);
const sum = (rows, k) => Math.round(rows.reduce((t, r) => t + Number(r[k] || 0), 0) * 100) / 100;
// a punch open this long is flagged (and emailed to the office) as a likely forgotten clock-out
export const LONG_SHIFT = 10;
const onPayroll = (e) => ['active', 'on_leave'].includes(e.status) && Number(e.pay_rate) > 0;
const missingTable = (msg) => /does not exist|could not find the table|schema cache/i.test(msg || '');
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const STATUS_BADGE = { draft: 'badge', approved: 'badge solid', paid: 'badge solid' };

function download(name, text) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv' }));
  const a = document.createElement('a'); a.href = url; a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// Earlier taxable wages this year for each employee (approved or paid runs before this pay date).
function ytdBefore(stubs, runs, payDate, skipRunId) {
  const year = payDate.slice(0, 4);
  const ok = new Set(runs.filter((r) => r.id !== skipRunId && r.status !== 'draft' && r.pay_date.slice(0, 4) === year && r.pay_date <= payDate).map((r) => r.id));
  const out = {};
  for (const s of stubs) if (ok.has(s.pay_run_id)) out[s.employee_id] = (out[s.employee_id] || 0) + Number(s.gross || 0);
  return out;
}

function SetupNotice() {
  return (
    <div className="card soft"><strong>Payroll isn't switched on yet.</strong>
      <p className="small" style={{ marginBottom: 0 }}>The payroll tables need to be added to the database first (<code>supabase/migrations/20261216_payroll.sql</code>).</p></div>);
}

function NotMoneyCard() {
  return (
    <div className="card soft" style={{ marginTop: 20 }}>
      <strong>What this does, and what your payroll service or accountant still does</strong>
      <p className="small" style={{ margin: '8px 0 4px' }}>This works out hours, overtime, gross pay and <em>estimated</em> withholding, and keeps stubs and totals. It doesn't move money or file anything. Someone still has to:</p>
      <ul className="small" style={{ margin: 0, paddingLeft: 20 }}>
        <li>Pay people (direct deposit or checks).</li>
        <li>Deposit federal withholding, Social Security and Medicare (EFTPS), and SC or NC state withholding, on time.</li>
        <li>File Form 941 every quarter, Form 940 (FUTA) every year, and W-2s / W-3 by January 31.</li>
        <li>File state withholding returns (SC WH-1605 / WH-1606, NC-5 / NC-3) and quarterly unemployment reports (SC DEW, NC DES).</li>
        <li>Check the withholding. The app's numbers follow the 2026 IRS, SC and NC formulas, but a payroll service's numbers are the ones to use.</li>
      </ul>
    </div>);
}

function PayTabs({ tab, setTab }) {
  const t = [['overview', 'Overview'], ['hours', 'Hours'], ['runs', 'Pay runs'], ['setup', 'Tax setup'], ['reports', 'Reports']];
  return (
    <div className="tabs noprint" role="tablist" aria-label="Payroll sections">
      {t.map(([k, label]) => <button key={k} type="button" role="tab" aria-selected={tab === k} className={'btn sm' + (tab === k ? '' : ' alt')} onClick={() => setTab(k)}>{label}</button>)}
    </div>);
}

// ---------------- the payroll dashboard ----------------
export function Payroll({ runId }) {
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  const [tab, setTab] = useState('overview');
  const load = () => Promise.all([
    q(sb.from('employees').select('*').order('last_name')),
    q(sb.from('payroll_settings').select('*')),
    q(sb.from('pay_runs').select('*').order('pay_date', { ascending: false })),
    q(sb.from('pay_stubs').select('*')),
  ]).then(([emps, settings, runs, stubs]) => setData({ emps, settings: settings[0] || {}, runs, stubs }))
    .catch((e) => setErr(missingTable(e.message) ? 'missing' : e.message));
  useEffect(() => { load(); }, [runId]);
  if (err === 'missing') return <><h1>Payroll</h1><SetupNotice /></>;
  if (err) return <div className="err">{err}</div>;
  if (!data) return <p>Loading…</p>;
  if (runId) return <PayRun id={runId} data={data} reload={load} />;
  return (<>
    <div className="spread"><h1>Payroll</h1><a className="btn sm alt noprint" href="#/hr">Back to employees</a></div>
    <PayTabs tab={tab} setTab={setTab} />
    {tab === 'overview' && <Overview data={data} setTab={setTab} />}
    {tab === 'hours' && <Hours data={data} />}
    {tab === 'runs' && <Runs data={data} reload={load} />}
    {tab === 'setup' && <TaxSetup data={data} reload={load} />}
    {tab === 'reports' && <Reports data={data} />}
    <NotMoneyCard />
  </>);
}

function Overview({ data, setTab }) {
  const { emps, runs, stubs, settings } = data;
  const people = emps.filter(onPayroll);
  const year = todayIso().slice(0, 4);
  const done = new Set(runs.filter((r) => r.status !== 'draft' && r.pay_date.startsWith(year)).map((r) => r.id));
  const ytd = stubs.filter((s) => done.has(s.pay_run_id));
  const employerTax = sum(ytd, 'employer_ss') + sum(ytd, 'employer_medicare') + sum(ytd, 'futa') + sum(ytd, 'suta');
  const per = periodFor(todayIso(), people[0]?.pay_schedule || 'weekly', settings.workweek_starts ?? 1);
  const [hoursNow, setHoursNow] = useState(null);
  useEffect(() => {
    sb.from('time_entries').select('hours').gte('work_date', per.start).lte('work_date', per.end)
      .then(({ data: rows }) => setHoursNow(sum(rows || [], 'hours')));
  }, [per.start, per.end]);
  const drafts = runs.filter((r) => r.status === 'draft');
  const unpaid = runs.filter((r) => r.status === 'approved');
  const noRate = emps.filter((e) => ['active', 'on_leave'].includes(e.status) && !(Number(e.pay_rate) > 0));
  return (<>
    <div className="tiles">
      <div className="tile dark"><span className="tnum">{people.length}</span><span className="tcap">On payroll</span></div>
      <div className="tile"><span className="tnum">{hoursNow == null ? '…' : hrs(hoursNow)}</span><span className="tcap">Hours this period</span></div>
      <div className="tile"><span className="tnum" style={{ fontSize: '1.6rem' }}>{money(sum(ytd, 'gross'))}</span><span className="tcap">Gross pay {year}</span></div>
      <div className="tile"><span className="tnum" style={{ fontSize: '1.6rem' }}>{money(employerTax)}</span><span className="tcap">Your payroll taxes {year}</span></div>
    </div>
    <p className="small muted">This pay period: {fmtDate(per.start)} to {fmtDate(per.end)}.</p>
    {(drafts.length > 0 || unpaid.length > 0 || noRate.length > 0) && (
      <div className="card">
        <strong>Needs you</strong>
        <ul className="small" style={{ margin: '8px 0 0', paddingLeft: 20 }}>
          {drafts.map((r) => <li key={r.id}><a href={`#/hr/payroll/${r.id}`}>Pay run for {fmtDate(r.period_start)} to {fmtDate(r.period_end)}</a> is a draft. Check it and approve it.</li>)}
          {unpaid.map((r) => <li key={r.id}><a href={`#/hr/payroll/${r.id}`}>Pay run paying {fmtDate(r.pay_date)}</a> is approved. Mark it paid once everyone is paid.</li>)}
          {noRate.map((e) => <li key={e.id}><a href={`#/hr/employee/${e.id}`}>{nameOf(e)}</a> has no pay rate, so they're left out of payroll.</li>)}
        </ul>
      </div>)}
    <div className="btns">
      <button className="btn" onClick={() => setTab('hours')}>Enter hours</button>
      <button className="btn alt" onClick={() => setTab('runs')}>Run payroll</button>
    </div>
    <h2>Recent pay runs</h2>
    <RunTable runs={runs.slice(0, 5)} stubs={stubs} />
  </>);
}

function RunTable({ runs, stubs }) {
  if (!runs.length) return <p className="muted">No pay runs yet.</p>;
  return (
    <table><thead><tr><th>Pay date</th><th>Period</th><th>Status</th><th className="hide-sm">People</th><th>Gross</th><th className="hide-sm">Net</th><th className="hide-sm">Total cost</th></tr></thead>
      <tbody>{runs.map((r) => {
        const s = stubs.filter((x) => x.pay_run_id === r.id);
        const cost = sum(s, 'gross') + sum(s, 'reimbursement') + sum(s, 'employer_ss') + sum(s, 'employer_medicare') + sum(s, 'futa') + sum(s, 'suta');
        return (
          <tr key={r.id}>
            <td><a href={`#/hr/payroll/${r.id}`}><strong>{fmtDate(r.pay_date)}</strong></a></td>
            <td className="small">{fmtDate(r.period_start)} – {fmtDate(r.period_end)}</td>
            <td><span className={STATUS_BADGE[r.status]}>{r.status}</span></td>
            <td className="hide-sm">{s.length}</td>
            <td>{money(sum(s, 'gross'))}</td>
            <td className="hide-sm">{money(sum(s, 'net_pay'))}</td>
            <td className="hide-sm">{money(cost)}</td>
          </tr>);
      })}</tbody></table>);
}

// ---------------- hours ----------------
function Hours({ data }) {
  const { emps, settings } = data;
  const weekStarts = settings.workweek_starts ?? 1;
  const people = emps.filter((e) => onPayroll(e) && e.pay_type !== 'salary');
  const schedule = people[0]?.pay_schedule || 'weekly';
  const [per, setPer] = useState(() => periodFor(todayIso(), schedule, weekStarts));
  const [rows, setRows] = useState(null);
  const [edit, setEdit] = useState({});
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [fixThis, setFixThis] = useState(null);
  const [bump, setBump] = useState(0);
  const hasCrew = 'geofence_feet' in settings;   // the column comes with 20261219_crew_hours.sql
  const days = daysBetween(per.start, per.end);
  const load = () => q(sb.from('time_entries').select('*').gte('work_date', per.start).lte('work_date', per.end))
    .then((r) => { setRows(r); setEdit({}); }).catch((e) => setErr(e.message));
  useEffect(() => { setRows(null); load(); }, [per.start, per.end]);
  const shift = (dir) => setPer(periodFor(addDays(dir < 0 ? per.start : per.end, dir), schedule, weekStarts));
  const manual = (eid, d) => (rows || []).filter((t) => t.employee_id === eid && t.work_date === d && t.source === 'manual');
  const fromSrc = (eid, d, src) => sum((rows || []).filter((t) => t.employee_id === eid && t.work_date === d && t.source === src), 'hours');
  const fromJobs = (eid, d) => fromSrc(eid, d, 'daily_report') + fromSrc(eid, d, 'clock');
  const cellVal = (eid, d) => (edit[eid + d] !== undefined ? edit[eid + d] : (sum(manual(eid, d), 'hours') || ''));
  const save = async () => {
    setBusy(true); setErr(''); setMsg('');
    try {
      for (const [k, v] of Object.entries(edit)) {
        const eid = k.slice(0, -10), d = k.slice(-10);
        const old = manual(eid, d);
        if (num(v) === sum(old, 'hours')) continue;
        if (num(v) < 0 || num(v) > 24) throw new Error('Hours in a day have to be between 0 and 24.');
        if (old.length) await q(sb.from('time_entries').delete().in('id', old.map((t) => t.id)));
        if (num(v) > 0) await q(sb.from('time_entries').insert({ employee_id: eid, work_date: d, hours: num(v), source: 'manual' }));
      }
      setMsg('Hours saved.'); await load();
    } catch (e) { setErr(e.message); }
    setBusy(false);
  };
  const pull = async () => {
    setBusy(true); setErr(''); setMsg('');
    try {
      const { data: reports, error } = await sb.from('daily_reports').select('id, report_date, request_id, hours').gte('report_date', per.start).lte('report_date', per.end);
      if (error) throw new Error(missingTable(error.message) ? "Daily reports aren't set up yet. They come with the project dashboard." : error.message);
      const crew = await q(sb.from('project_crew').select('id, employee_id'));
      const who = Object.fromEntries(crew.filter((c) => c.employee_id).map((c) => [c.id, c.employee_id]));
      const clocked = new Set((rows || []).filter((t) => t.source === 'clock').map((t) => t.employee_id + t.work_date));
      const add = [];
      for (const r of reports) for (const h of (r.hours || [])) {
        if (who[h.crew_id] && Number(h.hours) > 0 && !clocked.has(who[h.crew_id] + r.report_date)) add.push({ employee_id: who[h.crew_id], work_date: r.report_date, hours: Math.min(24, Number(h.hours)), request_id: r.request_id, source: 'daily_report', source_ref: `${r.id}:${h.crew_id}` });
      }
      if (add.length) await q(sb.from('time_entries').upsert(add, { onConflict: 'source_ref', ignoreDuplicates: true }));
      setMsg(add.length ? `Pulled ${add.length} entries from ${reports.length} daily reports. Hours already pulled, and days someone used the time clock, are skipped.` : 'No employee hours in the daily reports for these dates.');
      await load();
    } catch (e) { setErr(e.message); }
    setBusy(false);
  };
  return (<>
    <div className="spread">
      <div className="btns" style={{ margin: 0 }}>
        <button className="btn sm alt" onClick={() => shift(-1)} aria-label="Previous period">‹ Previous</button>
        <strong style={{ alignSelf: 'center' }}>{fmtDate(per.start)} – {fmtDate(per.end)}</strong>
        <button className="btn sm alt" onClick={() => shift(1)} aria-label="Next period">Next ›</button>
      </div>
      <button className="btn sm alt" onClick={pull} disabled={busy}>Pull hours from daily reports</button>
    </div>
    <p className="small muted">Overtime is anything over 40 hours in a workweek ({WEEKDAYS[weekStarts]} to {WEEKDAYS[(weekStarts + 6) % 7]}). Salaried people aren't listed.</p>
    {err && <div className="err">{err}</div>}
    {msg && <div className="ok">{msg}</div>}
    <HoursReview emps={emps} per={per} settings={settings} refresh={bump} onChanged={load}
      onFix={(p) => { setFixThis({ ...p, clock_out: p.clock_out || new Date().toISOString(), at: Date.now() }); setTimeout(() => document.getElementById('punch-fix')?.scrollIntoView({ block: 'center' }), 50); }} />
    {!people.length ? <p className="muted">No hourly employees with a pay rate yet. Add a rate in their employee file.</p> : !rows ? <p>Loading…</p> : (
      <div style={{ overflowX: 'auto' }}>
        <table className="hours"><thead><tr><th>Name</th>{days.map((d) => <th key={d} className="small">{WEEKDAYS[new Date(d + 'T12:00:00').getDay()].slice(0, 3)}<br />{d.slice(5).replace('-', '/')}</th>)}<th>Regular</th><th>Overtime</th></tr></thead>
          <tbody>{people.map((e) => {
            const entries = days.map((d) => ({ work_date: d, hours: num(cellVal(e.id, d)) + fromJobs(e.id, d) }));
            const split = splitOvertime(entries, weekStarts, e.overtime_exempt);
            return (
              <tr key={e.id}>
                <td><strong>{nameOf(e)}</strong></td>
                {days.map((d) => { const j = fromSrc(e.id, d, 'daily_report'); const c = fromSrc(e.id, d, 'clock'); return (
                  <td key={d}>
                    <input type="number" inputMode="decimal" min="0" max="24" step="0.25" style={{ width: 58 }} aria-label={`${nameOf(e)} hours ${d}`}
                      value={cellVal(e.id, d)} onChange={(ev) => setEdit({ ...edit, [e.id + d]: ev.target.value })} />
                    {c > 0 && <div className="small muted" title="From the time clock">+{hrs(c)} clock</div>}
                    {j > 0 && <div className="small muted" title="From project daily reports">+{hrs(j)} job</div>}
                  </td>); })}
                <td>{hrs(split.regular)}</td>
                <td>{split.overtime > 0 ? <strong>{hrs(split.overtime)}</strong> : '0'}</td>
              </tr>);
          })}</tbody></table>
      </div>)}
    {people.length > 0 && <div className="btns"><button className="btn" onClick={save} disabled={busy || !Object.keys(edit).length}>Save hours</button></div>}
    <TimeOffDesk emps={emps} onChanged={() => setBump((n) => n + 1)} />
    <Punches emps={emps} per={per} onChanged={() => { load(); setBump((n) => n + 1); }} fixThis={fixThis} hasCrew={hasCrew} limit={settings.geofence_feet ?? 0} />
  </>);
}

// ---------------- time clock (office side) ----------------
const toLocalInput = (iso) => { if (!iso) return ''; const d = new Date(iso); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };
const fmtTime = (iso) => (iso ? new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : '');
const fmtDay = (iso) => new Date(iso).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
const hoursBetween = (a, b) => Math.max(0, (new Date(b || Date.now()) - new Date(a)) / 3600000);
const mapLink = (lat, lng) => (lat != null && lng != null ? `https://maps.google.com/?q=${lat},${lng}` : null);

// Who tapped "On my way" today (field app), with the arrival time and where they were. Office only.
function OnTheWay({ who }) {
  const [rows, setRows] = useState(null);
  useEffect(() => {
    const since = new Date(); since.setHours(0, 0, 0, 0);
    sb.from('on_my_way').select('id, employee_id, request_id, sent_at, eta_at, lat, lng, arrived_at, requests(number, properties(address))')
      .not('employee_id', 'is', null).gte('sent_at', since.toISOString()).order('sent_at', { ascending: false })
      .then(({ data, error }) => setRows(error ? null : data || []));
  }, []);
  if (!rows || !rows.length) return null;
  return (
    <div className="card">
      <strong>On the way today</strong>
      {rows.map((o) => (
        <div key={o.id} className="spread trow">
          <span><strong>{who(o.employee_id)}</strong> → <a href={`#/project/${o.request_id}`}>#{o.requests?.number}{o.requests?.properties?.address ? ` · ${o.requests.properties.address}` : ''}</a>
            <span className="small muted"> · tapped {fmtTime(o.sent_at)}, ETA {fmtTime(o.eta_at)}{o.arrived_at ? `, clocked in ${fmtTime(o.arrived_at)}` : ''}</span>
            {mapLink(o.lat, o.lng) && <> · <a href={mapLink(o.lat, o.lng)} target="_blank" rel="noreferrer">where</a></>}</span>
        </div>))}
    </div>);
}

function Punches({ emps, per, onChanged, fixThis, hasCrew = false, limit = 0 }) {
  const [list, setList] = useState(null);
  const [missing, setMissing] = useState(false);
  const [fix, setFix] = useState(null);
  useEffect(() => { if (fixThis) setFix(fixThis); }, [fixThis]);
  const [err, setErr] = useState('');
  const from = new Date(per.start + 'T00:00:00').toISOString(), to = new Date(per.end + 'T23:59:59').toISOString();
  const load = () => sb.from('time_punches').select('*').or(`clock_out.is.null,and(clock_in.gte.${from},clock_in.lte.${to})`).order('clock_in', { ascending: false })
    .then(({ data, error }) => { if (error) { if (missingTable(error.message)) setMissing(true); else setErr(error.message); } else setList(data || []); });
  useEffect(() => { load(); }, [per.start, per.end]);
  if (missing) return null;
  const who = (id) => { const e = emps.find((x) => x.id === id); return e ? nameOf(e) : 'Former employee'; };
  const run = async (p) => { setErr(''); const { error } = await p; if (error) setErr(error.message); else { setFix(null); await load(); onChanged(); } };
  const open = (list || []).filter((p) => !p.clock_out);
  const done = (list || []).filter((p) => p.clock_out);
  return (
    <div style={{ marginTop: 24 }}>
      <h2>Time clock</h2>
      <p className="small muted">Employees clock in and out on their phone from their HR page. Finished punches show up in the grid above as "clock" hours. Fix a punch here if someone forgot to clock out.</p>
      {err && <div className="err">{err}</div>}
      {!list ? <p>Loading…</p> : (<>
        <OnTheWay who={who} />
        <div className="card">
          <strong>On the clock now</strong>
          {!open.length ? <p className="small muted" style={{ margin: '6px 0 0' }}>Nobody is clocked in.</p> : open.map((p) => (
            <div key={p.id} className="spread trow">
              <span><strong>{who(p.employee_id)}</strong> since {fmtDay(p.clock_in)} {fmtTime(p.clock_in)} ({hrs(hoursBetween(p.clock_in))} hrs){hoursBetween(p.clock_in) >= LONG_SHIFT && <strong className="err" style={{ display: 'inline', padding: '0 6px', marginLeft: 6 }}>Over {LONG_SHIFT} hours: forgot to clock out?</strong>}{mapLink(p.in_lat, p.in_lng) && <> · <a href={mapLink(p.in_lat, p.in_lng)} target="_blank" rel="noreferrer">where</a></>}</span>
              <button className="btn sm alt" onClick={() => setFix({ ...p, clock_out: new Date().toISOString() })}>Clock them out</button>
            </div>))}
        </div>
        {fix && (
          <div className="card" id="punch-fix">
            <strong>Fix {who(fix.employee_id)}'s punch</strong>
            <div className="grid2">
              <div><label>Clocked in</label><input type="datetime-local" aria-label="Clocked in" value={toLocalInput(fix.clock_in)} onChange={(e) => setFix({ ...fix, clock_in: new Date(e.target.value).toISOString() })} /></div>
              <div><label>Clocked out</label><input type="datetime-local" aria-label="Clocked out" value={toLocalInput(fix.clock_out)} onChange={(e) => setFix({ ...fix, clock_out: e.target.value ? new Date(e.target.value).toISOString() : null })} /></div>
            </div>
            <div className="btns">
              <button className="btn sm" onClick={() => run(sb.from('time_punches').update({ clock_in: fix.clock_in, clock_out: fix.clock_out, edited_by_office: true, ...(hasCrew ? { reviewed_at: new Date().toISOString() } : {}) }).eq('id', fix.id))}>Save punch</button>
              <button className="btn sm alt" onClick={() => setFix(null)}>Cancel</button>
            </div>
          </div>)}
        {done.length > 0 && (
          <table><thead><tr><th>Name</th><th>Day</th><th>In</th><th>Out</th><th>Hours</th><th className="hide-sm">Where</th><th /></tr></thead>
            <tbody>{done.map((p) => (
              <tr key={p.id}>
                <td>{who(p.employee_id)}{p.edited_by_office && <div className="small muted">fixed by office</div>}{p.note && <div className="small muted">{p.note}</div>}{p.far_reason && <div className="small muted">Far from job: {p.far_reason}</div>}</td>
                <td className="small">{fmtDay(p.clock_in)}</td><td>{fmtTime(p.clock_in)}</td><td>{fmtTime(p.clock_out)}</td>
                <td>{hrs(hoursBetween(p.clock_in, p.clock_out))}</td>
                <td className="hide-sm small">{mapLink(p.in_lat, p.in_lng) && <a href={mapLink(p.in_lat, p.in_lng)} target="_blank" rel="noreferrer">in</a>}{p.in_feet != null && <span className={tooFar(p.in_feet, limit) ? 'err-text' : 'muted'}> {distanceLabel(p.in_feet)} away</span>} {mapLink(p.out_lat, p.out_lng) && <a href={mapLink(p.out_lat, p.out_lng)} target="_blank" rel="noreferrer">out</a>}{p.out_feet != null && <span className={tooFar(p.out_feet, limit) ? 'err-text' : 'muted'}> {distanceLabel(p.out_feet)} away</span>}</td>
                <td><button className="link" onClick={() => setFix(p)}>Fix</button> · <button className="link" onClick={() => window.confirm('Delete this punch and its hours?') && run(sb.from('time_punches').delete().eq('id', p.id))}>Delete</button></td>
              </tr>))}</tbody></table>)}
      </>)}
    </div>);
}

// ---------------- time clock (employee side) ----------------
export function where() {
  return new Promise((resolve) => {
    if (!navigator.geolocation) return resolve({});
    navigator.geolocation.getCurrentPosition((p) => resolve({ lat: Math.round(p.coords.latitude * 1e6) / 1e6, lng: Math.round(p.coords.longitude * 1e6) / 1e6 }),
      () => resolve({}), { timeout: 6000, maximumAge: 60000 });
  });
}

// Used alone, or by the field app (src/field.jsx), which passes the clock it already loaded and the
// employee's jobs so a job scheduled for today can ask for "On my way" first.
export function TimeClock({ data, reload, jobs, limit = 0 } = {}) {
  const [own, setOwn] = useState(null);
  const [job, setJob] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');
  const [far, setFar] = useState(null);      // { feet, at } when the phone is farther from the job than the limit
  const [wrap, setWrap] = useState(null);    // { request_id, label } while wrapping up the day at clock-out
  const [, tick] = useState(0);
  const load = reload || (() => sb.rpc('my_clock').then(({ data: x, error }) => setOwn(error ? null : x)));
  useEffect(() => { if (!data) load(); const t = setInterval(() => tick((n) => n + 1), 30000); return () => clearInterval(t); }, []);
  const d = data || own;
  if (!d) return null;
  const needsOmw = (id) => { const j = (jobs || []).find((x) => x.id === id); return !!(j && j.today && !j.omw); };
  // Clock-in is only to a project they're assigned to; with just one, it's picked for them.
  const pick = job || ((d.jobs || []).length === 1 ? d.jobs[0].id : '');
  const clockIn = async (reason) => {
    if (!pick) return setErr('Pick the project you are working on.');
    if (needsOmw(pick)) return setErr('Tap "On my way" on this job in My jobs first. It tells the office and the customer you are coming.');
    setBusy(true); setErr(''); setOk('');
    const at = far?.at || await where();
    const feet = feetFrom(at, (jobs || []).find((x) => x.id === pick));
    if (!reason && tooFar(feet, limit)) { setBusy(false); return setFar({ feet, at }); }
    const { error } = await sb.rpc('clock_in', { p_request: pick, p_lat: at.lat ?? null, p_lng: at.lng ?? null, ...(reason ? { p_far_reason: reason } : {}) });
    setBusy(false);
    if (error) setErr(error.message); else { setFar(null); load(); }
  };
  const clockOut = async () => {
    setBusy(true); setErr(''); setOk('');
    const at = await where();
    const { error } = await sb.rpc('clock_out', { p_lat: at.lat ?? null, p_lng: at.lng ?? null, p_note: note || null });
    setBusy(false);
    if (error) setErr(error.message); else { setNote(''); load(); }
  };
  const week = (d.week || []).reduce((t, p) => t + hoursBetween(p.clock_in, p.clock_out), 0);
  const jobLabel = (id) => (d.jobs || []).find((j) => j.id === id)?.label;
  // The end-of-day report needs the crew-hours setup (it comes with the far-from-job limit).
  const canReport = limit != null && d.open?.request_id;
  return (
    <div className="card timeclock" id="my-clock">
      <h2 style={{ marginTop: 0 }}>Time clock</h2>
      {err && <div className="err">{err}</div>}
      {ok && <div className="ok">{ok}</div>}
      {wrap ? (
        <WrapUp requestId={wrap.request_id} jobLabel={wrap.label} note={note} where={where}
          onDone={(msg) => { if (msg !== null) { setWrap(null); setNote(''); setOk(msg); } load(); }}
          onCancel={() => { setWrap(null); load(); }} />
      ) : d.open ? (<>
        <p style={{ marginTop: 0 }}><strong>You're clocked in</strong> since {fmtTime(d.open.clock_in)} ({hrs(hoursBetween(d.open.clock_in))} hrs){jobLabel(d.open.request_id) ? ` on job ${jobLabel(d.open.request_id)}` : ''}.</p>
        {hoursBetween(d.open.clock_in) >= LONG_SHIFT && <div className="err" role="alert">You've been clocked in over {LONG_SHIFT} hours. If you forgot to clock out, clock out now and tell the office what time you really stopped.</div>}
        <label>Note (optional)</label><input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Anything the office should know" />
        <button className="btn big danger" disabled={busy} onClick={() => (canReport ? setWrap({ request_id: d.open.request_id, label: jobLabel(d.open.request_id) }) : clockOut())}>{busy ? 'Working…' : 'Clock out'}</button>
      </>) : (<>
        {!(d.jobs || []).length ? <p style={{ marginTop: 0 }}>You're not assigned to a project, so you can't clock in yet. Ask the office to add you to a project.</p> : (<>
          <label>Which project?</label>
          <select aria-label="Which job" value={pick} onChange={(e) => { setJob(e.target.value); setErr(''); setFar(null); }}>{d.jobs.length > 1 && <option value="">Pick your project</option>}{d.jobs.map((j) => <option key={j.id} value={j.id}>{j.label}</option>)}</select>
          {pick && needsOmw(pick) && <p className="small" style={{ margin: '6px 0 0' }}>This job is on today's schedule. Tap <strong>On my way</strong> on it in My jobs before you clock in.</p>}
          {far ? <FarPrompt feet={far.feet} busy={busy} onGo={(why) => clockIn(why)} onCancel={() => setFar(null)} />
            : <button className="btn big" disabled={busy || !pick || needsOmw(pick)} onClick={() => clockIn()}>{busy ? 'Working…' : 'Clock in'}</button>}
        </>)}
      </>)}
      <p className="small muted" style={{ marginBottom: 0 }}>This week: <strong>{hrs(week)} hours</strong>. Your location is saved only when you tap the button, if your phone allows it.</p>
    </div>);
}

// ---------------- pay runs ----------------
// Approved mileage in employees' own vehicles (Assets > Mileage) not paid back yet, up to the end of the period.
// Empty if the assets setup hasn't been run.
async function pendingMileage(end) {
  const { data, error } = await sb.from('mileage_logs').select('id, employee_id, amount, trip_date, status, pay_stub_id, asset_id')
    .eq('status', 'approved').is('pay_stub_id', null).is('asset_id', null).lte('trip_date', end);
  return error ? [] : data || [];
}
// Mark that mileage as paid on these stubs, so the next pay run doesn't pay it again.
async function linkMileage(logs, made, end) {
  for (const s of made || []) {
    const ids = mileageForPay(logs, s.employee_id, end).rows.map((m) => m.id);
    if (ids.length) await sb.from('mileage_logs').update({ pay_stub_id: s.id }).in('id', ids);
  }
}

// Everyone on payroll with this run's pay schedule (older runs without one take everybody).
// Approved time off overlapping a pay period (empty if the crew-hours setup hasn't been run).
async function approvedTimeOff(start, end) {
  const { data, error } = await sb.from('time_off_requests').select('employee_id, starts, ends, kind, hours, status').eq('status', 'approved').lte('starts', end).gte('ends', start);
  return error ? [] : data || [];
}

const inRun = (run) => (e) => onPayroll(e) && (!run.pay_schedule || (e.pay_schedule || 'weekly') === run.pay_schedule);

async function buildStubs(run, emps, runs, stubs, settings, mileage = []) {
  const ws = settings.workweek_starts ?? 1;
  const entries = await q(sb.from('time_entries').select('employee_id, work_date, hours').gte('work_date', addDays(run.period_start, -7)).lte('work_date', run.period_end));
  const off = await approvedTimeOff(run.period_start, run.period_end);
  const ytd = ytdBefore(stubs, runs, run.pay_date, run.id);
  return emps.filter(inRun(run)).map((e) => {
    const w = hoursWindow(run.period_start, run.period_end, e.pay_schedule, ws);
    const mine = w.none ? [] : entries.filter((t) => t.employee_id === e.id && t.work_date >= w.from && t.work_date <= w.to);
    const split = splitOvertime(mine, ws, e.overtime_exempt);
    const input = { regular_hours: split.regular, overtime_hours: split.overtime, pto_hours: ptoForRun(off, e.id, run.period_start, run.period_end), reimbursement: mileageForPay(mileage, e.id, run.period_end).amount };
    return { pay_run_id: run.id, employee_id: e.id, employee_name: nameOf(e), ...computeStub(e, input, ytd[e.id], run.pay_date, settings) };
  });
}

function Runs({ data, reload }) {
  const { emps, runs, stubs, settings } = data;
  const schedules = [...new Set(emps.filter(onPayroll).map((e) => e.pay_schedule || 'weekly'))];
  const lastFor = (sch) => periodFor(addDays(periodFor(todayIso(), sch, settings.workweek_starts ?? 1).start, -1), sch, settings.workweek_starts ?? 1);
  const blank = (sch) => { const l = lastFor(sch); return { pay_schedule: sch, period_start: l.start, period_end: l.end, pay_date: addDays(l.end, 5) }; };
  const [f, setF] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const start = async () => {
    if (!f.period_start || !f.period_end || !f.pay_date) return setErr('Fill in the dates.');
    if (f.period_end < f.period_start) return setErr('The period has to end after it starts.');
    setBusy(true); setErr('');
    const left = await reviewCount({ start: f.period_start, end: f.period_end }, emps, settings);
    if (left && !window.confirm(`${left} thing${left > 1 ? 's' : ''} in these dates still need${left > 1 ? '' : 's'} a look in Payroll > Hours (long shifts, clock-ins away from the job, or someone who questioned their hours). Start the pay run anyway?`)) { setBusy(false); return; }
    try {
      const run = await q(sb.from('pay_runs').insert({ period_start: f.period_start, period_end: f.period_end, pay_date: f.pay_date, pay_schedule: f.pay_schedule }).select().single());
      const mileage = await pendingMileage(run.period_end);
      const rows = await buildStubs(run, emps, runs, stubs, settings, mileage);
      if (rows.length) await linkMileage(mileage, await q(sb.from('pay_stubs').insert(rows).select()), run.period_end);
      window.location.hash = `#/hr/payroll/${run.id}`;
    } catch (e) { setErr(e.message); setBusy(false); }
  };
  return (<>
    <div className="spread"><h2 style={{ margin: 0 }}>Pay runs</h2>
      {!f && <button className="btn sm" onClick={() => setF(blank(schedules[0] || 'weekly'))}>Start a pay run</button>}</div>
    {f && (
      <div className="card">
        <strong>New pay run</strong>
        <p className="small muted">It fills in everyone on payroll who is paid {SCHEDULE_LABEL[f.pay_schedule]?.toLowerCase()} with their hours for these dates. You can change anything before you approve it.</p>
        {['semimonthly', 'monthly'].includes(f.pay_schedule) && <p className="small muted">Overtime is counted on whole workweeks, so this run pays every workweek that ends inside these dates. A week that runs past the end is paid on the next run.</p>}
        {schedules.length > 1 && <div><label>Pay schedule</label><select aria-label="Pay schedule" value={f.pay_schedule} onChange={(e) => setF(blank(e.target.value))}>{schedules.map((x) => <option key={x} value={x}>{SCHEDULE_LABEL[x]}</option>)}</select></div>}
        {err && <div className="err">{err}</div>}
        <div className="grid2">
          <div><label>Period starts</label><input type="date" aria-label="Period starts" value={f.period_start} onChange={(e) => setF({ ...f, period_start: e.target.value })} /></div>
          <div><label>Period ends</label><input type="date" aria-label="Period ends" value={f.period_end} onChange={(e) => setF({ ...f, period_end: e.target.value })} /></div>
          <div><label>Payday</label><input type="date" aria-label="Payday" value={f.pay_date} onChange={(e) => setF({ ...f, pay_date: e.target.value })} /></div>
        </div>
        <div className="btns"><button className="btn" onClick={start} disabled={busy}>{busy ? 'Working…' : 'Create pay run'}</button><button className="btn alt" onClick={() => { setF(null); setErr(''); }}>Cancel</button></div>
      </div>)}
    <RunTable runs={runs} stubs={stubs} />
  </>);
}

const EDITABLE = [['regular_hours', 'Reg hrs'], ['overtime_hours', 'OT hrs'], ['pto_hours', 'PTO hrs'], ['bonus', 'Bonus $'], ['reimbursement', 'Reimburse $'], ['other_deduction', 'Other deduction $']];

function PayRun({ id, data, reload }) {
  const { emps, runs, stubs, settings } = data;
  const run = runs.find((r) => r.id === id);
  const [rows, setRows] = useState(() => stubs.filter((s) => s.pay_run_id === id).sort((a, b) => a.employee_name.localeCompare(b.employee_name)));
  const [dirty, setDirty] = useState(false);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { setRows(stubs.filter((s) => s.pay_run_id === id).sort((a, b) => a.employee_name.localeCompare(b.employee_name))); setDirty(false); }, [stubs, id]);
  if (!run) return <><h1>Pay run</h1><p className="muted">This pay run doesn't exist any more. <a href="#/hr/payroll">Back to payroll</a></p></>;
  const draft = run.status === 'draft';
  const ytd = ytdBefore(stubs, runs, run.pay_date, run.id);
  const emp = (eid) => emps.find((e) => e.id === eid);
  const change = (i, k, v) => {
    const s = rows[i]; const e = emp(s.employee_id);
    const input = { ...s, [k]: v };
    const calc = e ? computeStub(e, input, ytd[s.employee_id], run.pay_date, settings) : {};
    const next = [...rows]; next[i] = { ...s, ...calc, [k]: v }; setRows(next); setDirty(true);
  };
  const clean = (s) => { const o = { ...s }; for (const [k] of EDITABLE) o[k] = num(o[k]); return o; };
  const saveRows = async () => {
    for (const s of rows) {
      const { id: sid, created_at, ...rest } = clean(s);
      await q(sb.from('pay_stubs').update(rest).eq('id', sid));
    }
  };
  const act = async (fn, done) => { setBusy(true); setErr(''); setMsg(''); try { await fn(); setMsg(done); setDirty(false); await reload(); } catch (e) { setErr(e.message); } setBusy(false); };
  const recalc = () => act(async () => {
    const mileage = await pendingMileage(run.period_end);
    const fresh = await buildStubs(run, emps, runs, stubs, settings, mileage);
    for (const s of rows) {
      const f = fresh.find((x) => x.employee_id === s.employee_id); if (!f) continue;
      const e = emp(s.employee_id);
      const newMiles = mileageForPay(mileage, s.employee_id, run.period_end).amount; // approved since this run was started
      const keep = { pto_hours: Number(s.pto_hours) || f.pto_hours || 0, bonus: s.bonus, reimbursement: Math.round((Number(s.reimbursement || 0) + newMiles) * 100) / 100, other_deduction: s.other_deduction };
      const calc = computeStub(e, { ...keep, regular_hours: f.regular_hours, overtime_hours: f.overtime_hours }, ytd[s.employee_id], run.pay_date, settings);
      await q(sb.from('pay_stubs').update({ ...calc, other_deduction_note: s.other_deduction_note || null }).eq('id', s.id));
    }
    await linkMileage(mileage, rows, run.period_end);
    const missing = fresh.filter((f) => !rows.some((s) => s.employee_id === f.employee_id));
    if (missing.length) await linkMileage(mileage, await q(sb.from('pay_stubs').insert(missing).select()), run.period_end);
  }, 'Hours and approved mileage pulled again.');
  const totals = Object.fromEntries(['gross', 'fed_withholding', 'social_security', 'medicare', 'state_withholding', 'other_deduction', 'reimbursement', 'net_pay', 'employer_ss', 'employer_medicare', 'futa', 'suta'].map((k) => [k, sum(rows, k)]));
  const employerCost = totals.gross + totals.reimbursement + totals.employer_ss + totals.employer_medicare + totals.futa + totals.suta;
  const csv = () => download(`payroll-${run.pay_date}.csv`, toCsv([
    ['Pay date', 'Period start', 'Period end', 'Employee', 'Pay type', 'Rate', 'Regular hours', 'Overtime hours', 'PTO hours', 'Regular pay', 'Overtime pay', 'PTO pay', 'Bonus', 'Gross (taxable)', 'Federal withholding (est.)', 'Social Security', 'Medicare', 'State', 'State withholding (est.)', 'Other deduction', 'Reimbursement', 'Net pay', 'Employer SS', 'Employer Medicare', 'FUTA', 'SUI', 'Check no'],
    ...rows.map((s) => [run.pay_date, run.period_start, run.period_end, s.employee_name, s.pay_type, s.rate, s.regular_hours, s.overtime_hours, s.pto_hours, s.regular_pay, s.overtime_pay, s.pto_pay, s.bonus, s.gross, s.fed_withholding, s.social_security, s.medicare, s.state, s.state_withholding, s.other_deduction, s.reimbursement, s.net_pay, s.employer_ss, s.employer_medicare, s.futa, s.suta, s.check_no || '']),
  ]));
  const ty = taxYear(run.pay_date);
  return (<>
    <div className="spread noprint"><h1 style={{ marginBottom: 0 }}>Pay run</h1><a className="btn sm alt" href="#/hr/payroll">Back to payroll</a></div>
    <p>Pays <strong>{fmtDate(run.pay_date)}</strong> for {fmtDate(run.period_start)} to {fmtDate(run.period_end)} · <span className={STATUS_BADGE[run.status]}>{run.status}</span></p>
    {ty.year !== ty.used && <div className="card soft small">The {ty.year} withholding tables aren't in the app yet, so this uses {ty.used}'s. Have your payroll service confirm the amounts.</div>}
    {err && <div className="err">{err}</div>}
    {msg && <div className="ok">{msg}</div>}
    <div className="tiles">
      <div className="tile dark"><span className="tnum" style={{ fontSize: '1.6rem' }}>{money(totals.net_pay)}</span><span className="tcap">Take-home pay</span></div>
      <div className="tile"><span className="tnum" style={{ fontSize: '1.6rem' }}>{money(totals.gross)}</span><span className="tcap">Gross pay</span></div>
      <div className="tile"><span className="tnum" style={{ fontSize: '1.6rem' }}>{money(totals.fed_withholding + totals.social_security * 2 + totals.medicare + totals.employer_medicare + totals.state_withholding)}</span><span className="tcap">Taxes to deposit</span></div>
      <div className="tile"><span className="tnum" style={{ fontSize: '1.6rem' }}>{money(employerCost)}</span><span className="tcap">Total cost to you</span></div>
    </div>
    {!rows.length ? <p className="muted">Nobody is on this pay run. Employees need a pay rate and to be active.</p> : (
      <div style={{ overflowX: 'auto' }}>
        <table className="payrun"><thead><tr><th>Employee</th>{EDITABLE.map(([k, l]) => <th key={k} className="small">{l}</th>)}<th>Gross</th><th className="small">Federal</th><th className="small">Soc. Sec.</th><th className="small">Medicare</th><th className="small">State</th><th>Net pay</th>{!draft && <th className="small">Check #</th>}</tr></thead>
          <tbody>{rows.map((s, i) => (
            <tr key={s.id}>
              <td><strong>{s.employee_name}</strong><div className="small muted">{s.pay_type === 'salary' ? 'Salary' : `${money(s.rate)}/hr`}</div>{!emp(s.employee_id) && <div className="small muted">Employee file removed</div>}</td>
              {EDITABLE.map(([k, l]) => (
                <td key={k}>{draft && (s.pay_type !== 'salary' || !k.endsWith('hours'))
                  ? <input type="number" inputMode="decimal" step="0.01" min="0" style={{ width: 62 }} aria-label={`${s.employee_name} ${l}`} value={s[k] ?? ''} onChange={(e) => change(i, k, e.target.value)} />
                  : (k.endsWith('hours') ? hrs(s[k]) : money(s[k]))}</td>))}
              <td>{money(s.gross)}</td><td>{money(s.fed_withholding)}</td><td>{money(s.social_security)}</td><td>{money(s.medicare)}</td>
              <td>{money(s.state_withholding)} <span className="small muted">{s.state}</span></td>
              <td><strong>{money(s.net_pay)}</strong></td>
              {!draft && <td><input style={{ width: 80 }} aria-label={`${s.employee_name} check number`} defaultValue={s.check_no || ''} onBlur={(e) => e.target.value !== (s.check_no || '') && sb.from('pay_stubs').update({ check_no: e.target.value || null }).eq('id', s.id)} /></td>}
            </tr>))}
            <tr><td><strong>Totals</strong></td>{EDITABLE.map(([k]) => <td key={k}>{k.endsWith('hours') ? hrs(sum(rows, k)) : money(sum(rows, k))}</td>)}
              <td><strong>{money(totals.gross)}</strong></td><td>{money(totals.fed_withholding)}</td><td>{money(totals.social_security)}</td><td>{money(totals.medicare)}</td><td>{money(totals.state_withholding)}</td><td><strong>{money(totals.net_pay)}</strong></td>{!draft && <td />}</tr>
          </tbody></table>
      </div>)}
    <p className="small muted">Withholding is an estimate from each person's W-4 and state form (set them under Tax setup). Your share on top of their pay: Social Security {money(totals.employer_ss)}, Medicare {money(totals.employer_medicare)}, FUTA {money(totals.futa)}, state unemployment {money(totals.suta)}. Reimburse $ includes approved mileage from <a href="#/assets/mileage">Assets &gt; Mileage</a> (not taxed).</p>
    <div className="btns noprint">
      {draft && <button className="btn" disabled={busy || !dirty} onClick={() => act(saveRows, 'Saved.')}>Save changes</button>}
      {draft && <button className="btn alt" disabled={busy} onClick={recalc}>Pull hours again</button>}
      {draft && rows.length > 0 && <button className="btn" disabled={busy} onClick={() => act(async () => { if (dirty) await saveRows(); await q(sb.from('pay_runs').update({ status: 'approved', approved_at: new Date().toISOString() }).eq('id', run.id)); }, 'Approved. Employees can now see their stubs.')}>Approve pay run</button>}
      {run.status === 'approved' && <button className="btn" disabled={busy} onClick={() => act(() => q(sb.from('pay_runs').update({ status: 'paid', paid_at: new Date().toISOString() }).eq('id', run.id)), 'Marked paid.')}>Mark paid</button>}
      {run.status === 'approved' && <button className="btn alt" disabled={busy} onClick={() => act(() => q(sb.from('pay_runs').update({ status: 'draft', approved_at: null }).eq('id', run.id)), 'Back to draft. You can change it again.')}>Back to draft</button>}
      <a className="btn alt" href={`#/hr/paystubs/${run.id}`}>Print pay stubs</a>
      <button className="btn alt" onClick={csv}>Download CSV</button>
      {draft && <button className="btn alt" disabled={busy} onClick={() => { if (window.confirm('Delete this draft pay run?')) act(async () => { await q(sb.from('pay_runs').delete().eq('id', run.id)); window.location.hash = '#/hr/payroll'; }, 'Deleted.'); }}>Delete draft</button>}
    </div>
  </>);
}

// ---------------- pay stubs (print) ----------------
export function PayStubs({ runId }) {
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    Promise.all([q(sb.from('pay_runs').select('*')), q(sb.from('pay_stubs').select('*'))])
      .then(async ([runs, stubs]) => {
        // Clock punches in this pay period, for the "where they clocked in and out" map under each stub (office only).
        const run = runs.find((r) => r.id === runId);
        let punches = [];
        if (run) {
          const from = new Date(run.period_start + 'T00:00:00').toISOString(), to = new Date(run.period_end + 'T23:59:59').toISOString();
          const { data } = await sb.from('time_punches').select('id, employee_id, clock_in, clock_out, in_lat, in_lng, out_lat, out_lng, request_id, requests(number)')
            .gte('clock_in', from).lte('clock_in', to).order('clock_in');
          punches = data || [];
        }
        setD({ runs, stubs, punches });
      }).catch((e) => setErr(e.message));
  }, [runId]);
  if (err) return <div className="err">{err}</div>;
  if (!d) return <p>Loading…</p>;
  const run = d.runs.find((r) => r.id === runId);
  if (!run) return <p className="muted">Pay run not found.</p>;
  const mine = d.stubs.filter((s) => s.pay_run_id === runId).sort((a, b) => a.employee_name.localeCompare(b.employee_name));
  const year = run.pay_date.slice(0, 4);
  const inYear = new Set(d.runs.filter((r) => r.status !== 'draft' && r.pay_date.startsWith(year) && r.pay_date <= run.pay_date || r.id === runId).map((r) => r.id));
  return (<>
    <div className="spread noprint"><h1>Pay stubs</h1><span className="btns" style={{ margin: 0 }}><button className="btn sm" onClick={() => window.print()}>Print</button><a className="btn sm alt" href={`#/hr/payroll/${runId}`}>Back</a></span></div>
    {mine.map((s) => {
      const ytdRows = d.stubs.filter((x) => x.employee_id === s.employee_id && inYear.has(x.pay_run_id));
      return (<React.Fragment key={s.id}>
        <Stub s={{ ...s, period_start: run.period_start, period_end: run.period_end, pay_date: run.pay_date }} ytd={ytdRows} />
        <PunchMap name={s.employee_name} punches={d.punches.filter((p) => p.employee_id === s.employee_id)} />
      </React.Fragment>);
    })}
  </>);
}

// Under each stub (office only, not printed): a Google map of where each clock-in (green) and clock-out (red)
// happened this period, and the list with a Google Maps link for each. Falls back to the free map with no Maps key.
const gmap = (lat, lng) => `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
function PunchMap({ name, punches }) {
  const pins = useMemo(() => punches.flatMap((p) => [
    p.in_lat != null && { lat: Number(p.in_lat), lng: Number(p.in_lng), color: '#16a34a', label: `In ${fmtDay(p.clock_in)} ${fmtTime(p.clock_in)}` },
    p.out_lat != null && { lat: Number(p.out_lat), lng: Number(p.out_lng), color: '#dc2626', label: `Out ${fmtDay(p.clock_out)} ${fmtTime(p.clock_out)}` },
  ].filter(Boolean)), [punches]);
  return (
    <div className="card noprint punchmap" aria-label={`Where ${name} clocked in and out`}>
      <strong>Where {name.split(' ')[0]} clocked in and out</strong>
      {!punches.length ? <p className="small muted" style={{ margin: '6px 0 0' }}>No time clock punches this pay period.</p> : (<>
        {pins.length ? <GoogleOrFreeMap pins={pins} /> : <p className="small muted" style={{ margin: '6px 0 0' }}>Their phone didn't share a location for these punches.</p>}
        <p className="small" style={{ margin: '6px 0 0' }}><span className="dot in" /> clocked in <span className="dot out" /> clocked out</p>
        <table className="small"><thead><tr><th>Day</th><th>In</th><th>Out</th><th className="hide-sm">Job</th></tr></thead>
          <tbody>{punches.map((p) => (
            <tr key={p.id}><td>{fmtDay(p.clock_in)}</td>
              <td>{fmtTime(p.clock_in)}{p.in_lat != null && <> · <a href={gmap(p.in_lat, p.in_lng)} target="_blank" rel="noreferrer">map</a></>}</td>
              <td>{p.clock_out ? fmtTime(p.clock_out) : 'still in'}{p.out_lat != null && <> · <a href={gmap(p.out_lat, p.out_lng)} target="_blank" rel="noreferrer">map</a></>}</td>
              <td className="hide-sm">{p.requests?.number ? `#${p.requests.number}` : ''}</td></tr>))}</tbody></table>
      </>)}
    </div>);
}

function GoogleOrFreeMap({ pins }) {
  const ref = useRef(null);
  const [mode, setMode] = useState('loading');
  useEffect(() => {
    let alive = true;
    getKey().then(async (key) => {
      if (!key) return alive && setMode('free');
      try {
        await loadGoogle(key);
        const { Map } = await window.google.maps.importLibrary('maps');
        const { Marker } = await window.google.maps.importLibrary('marker');
        if (!alive || !ref.current) return;
        const map = new Map(ref.current, { center: pins[0], zoom: 15, mapTypeControl: true, streetViewControl: false });
        const bounds = new window.google.maps.LatLngBounds();
        pins.forEach((p) => {
          new Marker({ map, position: { lat: p.lat, lng: p.lng }, title: p.label,
            icon: { path: window.google.maps.SymbolPath.CIRCLE, scale: 9, fillColor: p.color, fillOpacity: 0.95, strokeColor: '#000', strokeWeight: 2 } });
          bounds.extend({ lat: p.lat, lng: p.lng });
        });
        if (pins.length > 1) map.fitBounds(bounds, 40);
        setMode('google');
      } catch { if (alive) setMode('free'); }
    });
    return () => { alive = false; };
  }, [pins]);
  if (mode === 'free') return <div style={{ marginTop: 8 }}><PinsMap pins={pins} /></div>;
  return <div ref={ref} className="mapbox" style={{ height: 260, marginTop: 8 }} />;
}

function Stub({ s, ytd }) {
  const Y = (k) => (ytd ? money(sum(ytd, k)) : '');
  const line = (label, k, extra) => (Number(s[k]) || (ytd && sum(ytd, k))) ? <tr><td>{label}{extra}</td><td className="num">{money(s[k])}</td>{ytd && <td className="num">{Y(k)}</td>}</tr> : null;
  return (
    <div className="card paystub">
      <div className="spread"><strong>Running With Tools Handyman</strong><span className="small">Pay date {fmtDate(s.pay_date)}</span></div>
      <div className="spread"><span><strong>{s.employee_name}</strong></span><span className="small">Period {fmtDate(s.period_start)} – {fmtDate(s.period_end)}</span></div>
      <table className="small"><thead><tr><th>Earnings</th><th className="num">This check</th>{ytd && <th className="num">Year to date</th>}</tr></thead>
        <tbody>
          {line('Regular', 'regular_pay', s.pay_type !== 'salary' ? ` (${hrs(s.regular_hours)} hrs × ${money(s.rate)})` : ' (salary)')}
          {line('Overtime', 'overtime_pay', Number(s.overtime_hours) ? ` (${hrs(s.overtime_hours)} hrs × ${money(s.rate * 1.5)})` : '')}
          {line('Paid time off', 'pto_pay', Number(s.pto_hours) ? ` (${hrs(s.pto_hours)} hrs)` : '')}
          {line('Bonus', 'bonus')}
          <tr><td><strong>Gross pay</strong></td><td className="num"><strong>{money(s.gross)}</strong></td>{ytd && <td className="num">{Y('gross')}</td>}</tr>
        </tbody>
        <thead><tr><th>Taken out</th><th /><th /></tr></thead>
        <tbody>
          {line('Federal income tax', 'fed_withholding')}
          {line('Social Security', 'social_security')}
          {line('Medicare', 'medicare')}
          {line(`${s.state || 'State'} income tax`, 'state_withholding')}
          {line(s.other_deduction_note || 'Other', 'other_deduction')}
        </tbody>
        <tbody>
          {line('Reimbursement (not taxed)', 'reimbursement')}
          <tr><td><strong>Net pay</strong></td><td className="num"><strong>{money(s.net_pay)}</strong></td>{ytd && <td className="num">{Y('net_pay')}</td>}</tr>
        </tbody></table>
      {s.check_no && <p className="small" style={{ margin: '6px 0 0' }}>Check #{s.check_no}</p>}
    </div>);
}

// Employee side: their own approved stubs.
export function MyPayStubs() {
  const [list, setList] = useState(null);
  const [open, setOpen] = useState(null);
  useEffect(() => { sb.rpc('my_pay_stubs').then(({ data, error }) => setList(error ? null : data || [])); }, []);
  if (!list || !list.length) return null;
  const year = String(list[0].pay_date).slice(0, 4);
  const ytd = list.filter((s) => String(s.pay_date).startsWith(year));
  return (
    <div className="card" id="my-pay">
      <h2 style={{ marginTop: 0 }}>My pay stubs</h2>
      <p className="small muted" style={{ marginTop: 0 }}>{year} so far: {money(sum(ytd, 'gross'))} gross, {money(sum(ytd, 'net_pay'))} take-home.</p>
      {list.map((s) => (
        <div key={s.id} className="trow">
          <div className="spread"><button type="button" className="link" style={{ fontWeight: 700 }} aria-expanded={open === s.id} onClick={() => setOpen(open === s.id ? null : s.id)}>Paid {fmtDate(s.pay_date)}</button><span>{money(s.net_pay)}</span></div>
          {open === s.id && <Stub s={s} />}
        </div>))}
    </div>);
}

// ---------------- withholding setup ----------------
const FILING = { single: 'Single or married filing separately', married: 'Married filing jointly', head: 'Head of household' };

function TaxSetup({ data, reload }) {
  const { emps, settings } = data;
  const people = emps.filter((e) => ['active', 'on_leave', 'candidate'].includes(e.status));
  const [s, setS] = useState({ workweek_starts: settings.workweek_starts ?? 1, sc_sui_rate: settings.sc_sui_rate ?? 1.06, nc_sui_rate: settings.nc_sui_rate ?? 1, payroll_service: settings.payroll_service || '', auto_lunch_minutes: settings.auto_lunch_minutes ?? 0, geofence_feet: settings.geofence_feet ?? 500 });
  const hasLunch = 'auto_lunch_minutes' in settings; // the column comes with 20261217_audit_medium.sql
  const hasFence = 'geofence_feet' in settings;     // the column comes with 20261219_crew_hours.sql
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const saveSettings = async () => {
    setErr(''); setMsg('');
    try { await q(sb.from('payroll_settings').upsert({ id: 1, ...s, workweek_starts: Number(s.workweek_starts), sc_sui_rate: num(s.sc_sui_rate), nc_sui_rate: num(s.nc_sui_rate), payroll_service: s.payroll_service || null, ...(hasLunch ? { auto_lunch_minutes: Math.max(0, Math.round(num(s.auto_lunch_minutes))) } : { auto_lunch_minutes: undefined }), ...(hasFence ? { geofence_feet: Math.min(5280, Math.max(0, Math.round(num(s.geofence_feet)))) } : { geofence_feet: undefined }), updated_at: new Date().toISOString() })); setMsg('Settings saved.'); reload(); } catch (e) { setErr(e.message); }
  };
  return (<>
    <h2>Withholding for each person</h2>
    <p className="small muted">Copy these from their federal W-4 and their SC W-4 or NC-4. The paper forms go in their employee file.</p>
    {err && <div className="err">{err}</div>}
    {msg && <div className="ok">{msg}</div>}
    {!people.length ? <p className="muted">No employees yet.</p> : people.map((e) => <W4Row key={e.id} e={e} onSaved={(t) => { setMsg(t); reload(); }} onErr={setErr} />)}
    <h2>Company settings</h2>
    <div className="card">
      <div className="grid2">
        <div><label>Workweek starts on</label><select aria-label="Workweek starts on" value={s.workweek_starts} onChange={(e) => setS({ ...s, workweek_starts: e.target.value })}>{WEEKDAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}</select></div>
        <div><label>Who runs payroll (service or accountant)</label><input value={s.payroll_service} onChange={(e) => setS({ ...s, payroll_service: e.target.value })} placeholder="e.g. Gusto, or your accountant's name" /></div>
        <div><label>SC unemployment rate %</label><input type="number" inputMode="decimal" step="0.001" aria-label="SC unemployment rate" value={s.sc_sui_rate} onChange={(e) => setS({ ...s, sc_sui_rate: e.target.value })} /></div>
        <div><label>NC unemployment rate %</label><input type="number" inputMode="decimal" step="0.001" aria-label="NC unemployment rate" value={s.nc_sui_rate} onChange={(e) => setS({ ...s, nc_sui_rate: e.target.value })} /></div>
        {hasLunch && <div><label>Unpaid lunch, minutes</label><input type="number" inputMode="decimal" min="0" max="120" aria-label="Unpaid lunch minutes" value={s.auto_lunch_minutes} onChange={(e) => setS({ ...s, auto_lunch_minutes: e.target.value })} /></div>}
        {hasFence && <div><label>Flag clock-ins farther from the job than (feet)</label><input type="number" inputMode="decimal" min="0" max="5280" step="50" aria-label="Far from job feet" value={s.geofence_feet} onChange={(e) => setS({ ...s, geofence_feet: e.target.value })} /></div>}
      </div>
      {hasLunch && <p className="small muted">The unpaid lunch comes off any clocked shift longer than 6 hours. Leave it at 0 if people clock out for lunch.</p>}
      {hasFence && <p className="small muted">A worker clocking in farther than this from the job has to say why, and the shift shows up in Hours under "Needs a look". 500 feet covers a big lot and a phone's GPS being a little off. 0 turns the check off.</p>}
      <p className="small muted">Your unemployment rate is on the yearly notice from SC DEW or NC DES. New employers start at 1.06% in SC and 1% in NC.</p>
      <div className="btns"><button className="btn" onClick={saveSettings}>Save settings</button></div>
    </div>
  </>);
}

function W4Row({ e, onSaved, onErr }) {
  const pick = (x) => ({
    w4_filing_status: x.w4_filing_status || 'single', w4_step2: !!x.w4_step2, w4_dependents: x.w4_dependents ?? 0, w4_other_income: x.w4_other_income ?? 0,
    w4_deductions: x.w4_deductions ?? 0, w4_extra: x.w4_extra ?? 0, fed_exempt: !!x.fed_exempt, withholding_state: x.withholding_state || (x.work_state === 'NC' ? 'NC' : 'SC'),
    state_allowances: x.state_allowances ?? 0, state_extra: x.state_extra ?? 0, state_exempt: !!x.state_exempt,
  });
  const [f, setF] = useState(() => pick(e));
  const [open, setOpen] = useState(false);
  const set = (k) => (ev) => setF({ ...f, [k]: ev.target.type === 'checkbox' ? ev.target.checked : ev.target.value });
  const save = async () => {
    onErr('');
    const row = { ...f, w4_dependents: num(f.w4_dependents), w4_other_income: num(f.w4_other_income), w4_deductions: num(f.w4_deductions), w4_extra: num(f.w4_extra), state_allowances: Math.round(num(f.state_allowances)), state_extra: num(f.state_extra) };
    try { await q(sb.from('employees').update(row).eq('id', e.id)); onSaved(`Saved ${nameOf(e)}'s withholding.`); setOpen(false); } catch (x) { onErr(x.message); }
  };
  const L = nameOf(e);
  return (
    <div className="trow">
      <div className="spread">
        <button type="button" className="link" style={{ fontWeight: 700 }} aria-expanded={open} onClick={() => setOpen(!open)}>{L}</button>
        <span className="small muted">{f.fed_exempt ? 'Federal exempt' : FILING[f.w4_filing_status]}{f.w4_step2 ? ', two jobs' : ''} · {f.withholding_state}{f.state_exempt ? ' exempt' : `, ${f.state_allowances} allowance${Number(f.state_allowances) === 1 ? '' : 's'}`}{!e.pay_rate ? ' · no pay rate' : ` · ${SCHEDULE_LABEL[e.pay_schedule] || ''}`}</span>
      </div>
      {open && (<div style={{ padding: '8px 0' }}>
        <div className="grid2">
          <div><label>Filing status (W-4 Step 1c)</label><select aria-label={`${L} filing status`} value={f.w4_filing_status} onChange={set('w4_filing_status')}>{Object.entries(FILING).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
          <div><label>Dependents total $ (Step 3)</label><input type="number" inputMode="decimal" step="1" aria-label={`${L} dependents`} value={f.w4_dependents} onChange={set('w4_dependents')} /></div>
          <div><label>Other income $ a year (Step 4a)</label><input type="number" inputMode="decimal" step="1" value={f.w4_other_income} onChange={set('w4_other_income')} /></div>
          <div><label>Deductions $ a year (Step 4b)</label><input type="number" inputMode="decimal" step="1" value={f.w4_deductions} onChange={set('w4_deductions')} /></div>
          <div><label>Extra $ each paycheck (Step 4c)</label><input type="number" inputMode="decimal" step="0.01" aria-label={`${L} extra federal`} value={f.w4_extra} onChange={set('w4_extra')} /></div>
          <div><label>State</label><select aria-label={`${L} withholding state`} value={f.withholding_state} onChange={set('withholding_state')}><option value="SC">South Carolina (SC W-4)</option><option value="NC">North Carolina (NC-4)</option></select></div>
          <div><label>State allowances</label><input type="number" inputMode="decimal" min="0" step="1" aria-label={`${L} state allowances`} value={f.state_allowances} onChange={set('state_allowances')} /></div>
          <div><label>Extra state $ each paycheck</label><input type="number" inputMode="decimal" step="0.01" value={f.state_extra} onChange={set('state_extra')} /></div>
        </div>
        <label className="check"><input type="checkbox" checked={f.w4_step2} onChange={set('w4_step2')} />Step 2 box checked (two jobs, or spouse works)</label>
        <label className="check"><input type="checkbox" checked={f.fed_exempt} onChange={set('fed_exempt')} />Wrote "Exempt" on the federal W-4</label>
        <label className="check"><input type="checkbox" checked={f.state_exempt} onChange={set('state_exempt')} />Exempt from state withholding</label>
        <div className="btns"><button className="btn sm" onClick={save}>Save {L}</button></div>
      </div>)}
    </div>);
}

// ---------------- reports ----------------
function Reports({ data }) {
  const { runs, stubs } = data;
  const years = [...new Set(runs.map((r) => r.pay_date.slice(0, 4)))].sort().reverse();
  const [year, setYear] = useState(years[0] || todayIso().slice(0, 4));
  const done = runs.filter((r) => r.status !== 'draft' && r.pay_date.startsWith(year));
  const runOf = Object.fromEntries(done.map((r) => [r.id, r]));
  const rows = stubs.filter((s) => runOf[s.pay_run_id]).map((s) => ({ ...s, pay_date: runOf[s.pay_run_id].pay_date, quarter: quarterOf(runOf[s.pay_run_id].pay_date) }));
  const quarters = [1, 2, 3, 4].map((n) => `${year} Q${n}`);
  const byQ = (qq) => rows.filter((r) => r.quarter === qq);
  const people = useMemo(() => {
    const m = {};
    for (const r of rows) { const k = r.employee_id || r.employee_name; (m[k] = m[k] || { name: r.employee_name, rows: [] }).rows.push(r); }
    return Object.values(m).sort((a, b) => a.name.localeCompare(b.name));
  }, [year, stubs, runs]);
  const stateSum = (list, st) => sum(list.filter((r) => r.state === st), 'state_withholding');
  const historyCsv = () => download(`payroll-history-${year}.csv`, toCsv([
    ['Pay date', 'Quarter', 'Employee', 'Gross', 'Federal withholding', 'Social Security', 'Medicare', 'State', 'State withholding', 'Other deduction', 'Reimbursement', 'Net pay', 'Employer SS', 'Employer Medicare', 'FUTA', 'SUI', 'Check no'],
    ...rows.sort((a, b) => a.pay_date.localeCompare(b.pay_date)).map((s) => [s.pay_date, s.quarter, s.employee_name, s.gross, s.fed_withholding, s.social_security, s.medicare, s.state, s.state_withholding, s.other_deduction, s.reimbursement, s.net_pay, s.employer_ss, s.employer_medicare, s.futa, s.suta, s.check_no || '']),
  ]));
  const yearCsv = () => download(`payroll-${year}-by-employee.csv`, toCsv([
    ['Employee', 'Wages (W-2 box 1)', 'Federal withheld (box 2)', 'Social Security wages (box 3)', 'Social Security withheld (box 4)', 'Medicare wages (box 5)', 'Medicare withheld (box 6)', 'State', 'State withheld', 'Reimbursements (not wages)', 'Net pay'],
    ...people.map((p) => [p.name, sum(p.rows, 'gross'), sum(p.rows, 'fed_withholding'), Math.round(sum(p.rows, 'social_security') / 0.062 * 100) / 100, sum(p.rows, 'social_security'), sum(p.rows, 'gross'), sum(p.rows, 'medicare'), [...new Set(p.rows.map((r) => r.state))].join('/'), sum(p.rows, 'state_withholding'), sum(p.rows, 'reimbursement'), sum(p.rows, 'net_pay')]),
  ]));
  return (<>
    <div className="spread">
      <h2 style={{ margin: 0 }}>Totals for your accountant</h2>
      <select aria-label="Year" value={year} onChange={(e) => setYear(e.target.value)} style={{ width: 'auto' }}>{(years.length ? years : [year]).map((y) => <option key={y}>{y}</option>)}</select>
    </div>
    <p className="small muted">Approved and paid pay runs only, by payday. Use these to check what your payroll service files.</p>
    <div style={{ overflowX: 'auto' }}>
      <table><thead><tr><th>Quarter</th><th>Wages</th><th className="small">Federal withheld</th><th className="small">Social Security (both halves)</th><th className="small">Medicare (both halves)</th><th className="small">941 total</th><th className="small">SC withheld</th><th className="small">NC withheld</th><th className="small">FUTA</th><th className="small">State unemployment</th></tr></thead>
        <tbody>{quarters.map((qq) => { const l = byQ(qq); const ss = sum(l, 'social_security') + sum(l, 'employer_ss'); const med = sum(l, 'medicare') + sum(l, 'employer_medicare'); return (
          <tr key={qq}><td><strong>{qq.slice(5)}</strong></td><td>{money(sum(l, 'gross'))}</td><td>{money(sum(l, 'fed_withholding'))}</td><td>{money(ss)}</td><td>{money(med)}</td><td><strong>{money(sum(l, 'fed_withholding') + ss + med)}</strong></td><td>{money(stateSum(l, 'SC'))}</td><td>{money(stateSum(l, 'NC'))}</td><td>{money(sum(l, 'futa'))}</td><td>{money(sum(l, 'suta'))}</td></tr>); })}
          <tr><td><strong>{year}</strong></td><td><strong>{money(sum(rows, 'gross'))}</strong></td><td>{money(sum(rows, 'fed_withholding'))}</td><td>{money(sum(rows, 'social_security') + sum(rows, 'employer_ss'))}</td><td>{money(sum(rows, 'medicare') + sum(rows, 'employer_medicare'))}</td><td><strong>{money(sum(rows, 'fed_withholding') + sum(rows, 'social_security') + sum(rows, 'employer_ss') + sum(rows, 'medicare') + sum(rows, 'employer_medicare'))}</strong></td><td>{money(stateSum(rows, 'SC'))}</td><td>{money(stateSum(rows, 'NC'))}</td><td>{money(sum(rows, 'futa'))}</td><td>{money(sum(rows, 'suta'))}</td></tr>
        </tbody></table>
    </div>
    <h2>Each person, {year} (for W-2s)</h2>
    {!people.length ? <p className="muted">No approved pay runs in {year} yet.</p> : (
      <table><thead><tr><th>Employee</th><th>Wages</th><th className="small">Federal</th><th className="small">Soc. Sec.</th><th className="small">Medicare</th><th className="small">State</th><th>Net pay</th></tr></thead>
        <tbody>{people.map((p) => <tr key={p.name}><td>{p.name}</td><td>{money(sum(p.rows, 'gross'))}</td><td>{money(sum(p.rows, 'fed_withholding'))}</td><td>{money(sum(p.rows, 'social_security'))}</td><td>{money(sum(p.rows, 'medicare'))}</td><td>{money(sum(p.rows, 'state_withholding'))}</td><td>{money(sum(p.rows, 'net_pay'))}</td></tr>)}</tbody></table>)}
    <div className="btns">
      <button className="btn alt" onClick={historyCsv} disabled={!rows.length}>Download every paycheck (CSV)</button>
      <button className="btn alt" onClick={yearCsv} disabled={!rows.length}>Download year totals by person (CSV)</button>
    </div>
  </>);
}
