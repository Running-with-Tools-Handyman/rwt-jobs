// Project dashboard (#/project/<request id>): one screen per job once it is scheduled or under way.
// Who is assigned (employees from HR and subs), progress, the estimate, change orders, materials,
// daily reports, photos, receipts and the money, all for one project.
// Tables: project_crew, project_materials, change_orders, daily_reports, project_receipts, project_photos,
// project_documents (plans, permits, contracts; 20261219_project_documents.sql)
// (supabase/migrations/20261216_project_dashboard.sql). Everything here is office-only.
import React, { useEffect, useMemo, useState } from 'react';
import { sb, fmt$, fmtDate, fmtDateTime, round2, totalsFor, telHref, smsHref, mapHref, STATUS_LABEL, link } from './lib.js';
import { Page, q } from './owner.jsx';
import { ProjectEquipment, useJobAssets } from './assets.jsx';
import { jobAssetCosts } from './assets_calc.js';
import { setDivision } from './division.js';
import { withCommercial } from './commercial_calc.js';
import { Attention, BigSettings, CommercialTab, GROUPS, TAB_LABEL, loadCommercial } from './commercial_project.jsx';

const TABS = [['overview', 'Overview'], ['materials', 'Materials'], ['changes', 'Change orders'], ['reports', 'Daily reports'], ['photos', 'Photos'], ['docs', 'Plans & docs'], ['receipts', 'Receipts'], ['equipment', 'Equipment']];
const MAT_STATUS = [['needed', 'Need to get'], ['ordered', 'Ordered'], ['on_site', 'On site'], ['installed', 'Installed'], ['returned', 'Returned']];
export const DOC_KINDS = [['plans', 'Plans & drawings'], ['permit', 'Permits & inspections'], ['contract', 'Contracts & agreements'], ['spec', 'Specs & manuals'], ['other', 'Other']];
const RECEIPT_CATS = ['materials', 'tools', 'equipment rental', 'permit', 'dump fees', 'fuel', 'other'];
const CO_HOW = ['text', 'phone call', 'in person', 'email', 'signed paper'];
const today = () => new Date().toLocaleDateString('en-CA');
const num = (v) => (v === '' || v == null ? null : Number(String(v).replace(/[$,\s]/g, '')));
const first = (n) => String(n || '').split(' ')[0] || 'there';
const isMissingSetup = (m) => /project_crew|change_orders|daily_reports|project_materials|project_receipts|project_photos|crew_options|progress_pct|contract_amount/.test(m || '')
  && /does not exist|schema cache|Could not find/i.test(m || '');
const log = (request_id, event, detail) => sb.from('activity').insert({ request_id, actor: 'owner', event, detail: detail || null });

// Where a job in the office lists should open: the project dashboard once it is on the calendar.
export const PROJECT_STATUSES = ['scheduled', 'in_progress'];

// The price the client agreed to, before change orders: the signed estimate, else the price typed on
// "Add project" (kept in that activity line), else the contract amount typed here.
export function contractFor(req) {
  const signed = (req.estimates || []).find((e) => e.status === 'signed');
  if (signed) return { amount: totalsFor(signed.estimate_items || [], signed.tax_rate_pct).total, from: `Signed estimate #${signed.number}`, est: signed };
  if (req.contract_amount != null) return { amount: Number(req.contract_amount), from: 'Contract amount (typed in)' };
  const added = (req.activity || []).find((a) => a.event === 'Project added by office' && /price \$[\d,.]+/.test(a.detail || ''));
  if (added) return { amount: num(added.detail.match(/price (\$[\d,.]+)/)[1]), from: 'Agreed price (Add project)' };
  return { amount: null, from: '' };
}

// ja: equipment checkouts and mileage for the job (from useJobAssets), when loaded.
export function money(req, ja) {
  const c = contractFor(req);
  const crew = req.project_crew || [];
  const cos = req.change_orders || [];
  const approvedCO = round2(cos.filter((x) => x.status === 'approved').reduce((a, x) => a + Number(x.amount || 0), 0));
  const pendingCO = round2(cos.filter((x) => x.status === 'pending').reduce((a, x) => a + Number(x.amount || 0), 0));
  const rate = Object.fromEntries(crew.map((m) => [m.id, Number(m.hourly_cost) || 0]));
  let hours = 0, labor = 0;
  for (const r of req.daily_reports || []) for (const h of r.hours || []) { hours += Number(h.hours) || 0; labor += (Number(h.hours) || 0) * (rate[h.crew_id] || 0); }
  const subCrew = crew.filter((m) => m.sub_id);
  const subs = round2(subCrew.reduce((a, m) => a + Number(m.agreed_amount || 0), 0)
    + (req.jobs || []).filter((j) => j.status !== 'cancelled' && j.sub_amount != null && !subCrew.some((m) => m.sub_id === j.sub_id && m.agreed_amount != null)).reduce((a, j) => a + Number(j.sub_amount), 0));
  const receipts = round2((req.project_receipts || []).reduce((a, r) => a + Number(r.amount || 0), 0));
  const planned = round2((req.project_materials || []).filter((m) => m.status !== 'returned').reduce((a, m) => a + (Number(m.qty) || 0) * (Number(m.unit_cost) || 0), 0));
  const invs = (req.invoices || []).filter((v) => !['void', 'draft'].includes(v.status));
  const invoiced = round2(invs.reduce((a, v) => a + totalsFor(v.invoice_items || [], v.tax_rate_pct).total, 0));
  const collected = round2((req.invoices || []).filter((v) => v.status !== 'void').reduce((a, v) => a + (v.payments || []).reduce((s, p) => s + Number(p.amount || 0), 0), 0));
  const contract = c.amount == null ? null : round2(c.amount + approvedCO);
  const gear = ja ? jobAssetCosts(ja.checkouts, ja.mileage) : { equipment: 0, mileage: 0, total: 0, miles: 0, days: 0 };
  const spent = round2(labor + subs + receipts + gear.total);
  const expectedCost = round2(labor + subs + Math.max(receipts, planned) + gear.total);
  return { ...c, gear, base: c.amount, approvedCO, pendingCO, contract, hours: round2(hours), labor: round2(labor), subs, receipts, planned, spent, expectedCost,
    profit: contract == null ? null : round2(contract - expectedCost), invoiced, collected, leftToBill: contract == null ? null : round2(contract - invoiced) };
}

export function ProjectDashboard({ id, tab: tab0 }) {
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  const [tab, setTab] = useState(TABS.some((t) => t[0] === tab0) || GROUPS.some((g) => g[2].includes(tab0)) ? tab0 : 'overview');
  const [ja, reloadJa] = useJobAssets(id);
  const load = async () => {
    try {
      const [req, subs, people] = await Promise.all([
        q(sb.from('requests').select(`*, customers(*), properties(*),
          estimates(*, estimate_items(*)),
          jobs(*, subcontractors(name, phone, email)),
          invoices(*, invoice_items(*), payments(*)),
          activity(event, detail, created_at),
          project_crew(*), project_materials(*), change_orders(*), daily_reports(*), project_receipts(*), project_photos(*)`).eq('id', id).single()),
        q(sb.from('subcontractors').select('id, name, company, phone, email, trades').eq('active', true).order('name')),
        sb.rpc('crew_options').then(({ data, error }) => (error ? [] : data || [])),
      ]);
      req.activity.sort((a, b) => b.created_at.localeCompare(a.created_at));
      req.jobs.sort((a, b) => String(a.scheduled_start).localeCompare(String(b.scheduled_start)));
      req.project_crew.sort((a, b) => a.created_at.localeCompare(b.created_at));
      req.project_materials.sort((a, b) => a.sort - b.sort || a.created_at.localeCompare(b.created_at));
      req.change_orders.sort((a, b) => a.number - b.number);
      req.daily_reports.sort((a, b) => b.report_date.localeCompare(a.report_date) || b.created_at.localeCompare(a.created_at));
      req.project_receipts.sort((a, b) => b.purchased_on.localeCompare(a.purchased_on));
      req.estimates.forEach((e) => e.estimate_items.sort((a, b) => a.sort - b.sort));
      // A project on the Commercial side gets the commercial menu, tabs and records.
      const { data: big } = await sb.from('commercial_projects').select('*').eq('request_id', id).maybeSingle();
      const x = big ? await loadCommercial(id) : null;
      setDivision(big ? 'commercial' : 'handyman');
      setD({ req, subs, people, big, x });
    } catch (e) { setErr(e.message); }
  };
  useEffect(() => { load(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { // keep the tab in the address so Back and a refresh land on the same tab
    const want = `#/project/${id}${tab === 'overview' ? '' : '?tab=' + tab}`;
    if (window.location.hash !== want) window.history.replaceState(null, '', want);
  }, [tab, id]);
  if (err) return <Page>{isMissingSetup(err)
    ? <div className="card soft"><h1>Project dashboard</h1><p>The database setup for project dashboards hasn't been run yet. Once it is, this page fills in.</p><a className="btn alt" href={`#/request/${id}`}>Open the job page</a></div>
    : <div className="err">{err}</div>}</Page>;
  if (!d) return <Page>Loading…</Page>;
  const { req, big, x } = d;
  // a link to a tab the other kind of project doesn't have lands on the nearest one it does
  const at = big ? (tab === 'plans' || GROUPS.some((g) => g[2].includes(tab)) ? tab : 'overview') : (tab === 'plans' ? 'docs' : TABS.some((t) => t[0] === tab) ? tab : 'overview');
  const group = GROUPS.find((g) => g[2].includes(at));
  const c = req.customers || {}, p = req.properties || {};
  const m = money(big ? withCommercial(req, x) : req, ja);
  const who = big ? big.name : req.property_kind === 'commercial' && req.business_name ? req.business_name : c.name;
  const nextJob = req.jobs.find((j) => ['scheduled', 'in_progress'].includes(j.status));
  const counts = { materials: req.project_materials.length, changes: req.change_orders.length, reports: req.daily_reports.length, photos: req.project_photos.length, receipts: req.project_receipts.length, equipment: ja.checkouts.filter((x) => !x.returned_on).length };
  if (big) Object.assign(counts, { plans: x.project_documents.filter((y) => y.kind === 'plans' && y.is_current !== false).length, docs: x.project_documents.filter((y) => y.kind !== 'plans').length, schedule: x.trade_schedule.length, billing: x.pay_apps.length, subs: x.sub_contracts.length,
    permits: x.project_permits.length + x.city_inspections.length, rfis: x.rfis.length, submittals: x.submittals.length, safety: x.safety_log.length, punch: x.punch_items.filter((y) => y.status !== 'accepted').length, contacts: x.project_contacts.length });
  const toCommercial = async () => {
    if (!window.confirm('Move this project to the Commercial side? It leaves your handyman Today screen and schedule and shows on the Commercial dashboard instead.')) return;
    const { error } = await sb.from('commercial_projects').insert({ request_id: req.id, name: req.business_name || c.name || `Project #${req.number}` });
    if (error) return window.alert(/schema cache|does not exist/.test(error.message) ? "The Commercial side isn't switched on yet." : error.message);
    await log(req.id, 'Moved to the Commercial side');
    load();
  };
  const finish = async () => {
    const open = [x.punch_items.filter((y) => y.status !== 'accepted').length && `${x.punch_items.filter((y) => y.status !== 'accepted').length} punch list items open`, x.sub_payments.filter((y) => !y.waiver_on).length && 'lien waivers missing', x.closeout_items.filter((y) => y.status !== 'given').length && 'closeout documents not handed over', m.leftToBill > 0.009 && `${fmt$(m.leftToBill)} not billed`].filter(Boolean);
    if (!window.confirm(`Mark ${big.name} finished?${open.length ? ` Still open: ${open.join(', ')}.` : ''} It moves to Finished on the Projects page.`)) return;
    await sb.from('requests').update({ status: 'closed' }).eq('id', req.id);
    await log(req.id, 'Project finished');
    load();
  };
  const startJob = async () => {
    if (nextJob) await sb.from('jobs').update({ status: 'in_progress' }).eq('id', nextJob.id);
    await sb.from('requests').update({ status: 'in_progress' }).eq('id', req.id);
    await log(req.id, 'Job started', 'from the project dashboard');
    load();
  };
  return (
    <Page>
      <div className="pdhead">
        <div>
          <div className="small muted">{big ? <a href="#/commercial/projects">Commercial projects</a> : 'Project dashboard'}</div>
          <h1 style={{ margin: '2px 0 4px' }}>#{req.number} · {who}{!big && req.property_kind === 'commercial' ? <span className="badge" style={{ marginLeft: 8, verticalAlign: 'middle' }}>Commercial</span> : null}</h1>
          {big && <div className="small"><strong>{[req.business_name, c.name].filter(Boolean).join(' · ')}</strong></div>}
          <div className="small"><a href={mapHref(`${p.address}, ${p.town || ''}`)} target="_blank" rel="noreferrer">{p.address}{p.town ? ', ' + p.town : ''}</a>
            {c.phone && <> · <a href={telHref(c.phone)}>{c.phone}</a></>}{(req.work_types || []).length ? ' · ' + req.work_types.join(', ') : ''}</div>
          {nextJob && <div className="small muted">{nextJob.status === 'in_progress' ? 'Started' : 'Scheduled'} {fmtDateTime(nextJob.scheduled_start)}{nextJob.subcontractors ? ` · work order: ${nextJob.subcontractors.name}` : ''}</div>}
        </div>
        <div className="btns" style={{ marginTop: 0 }}>
          <span className="badge solid">{big && req.status === 'approved' ? 'Not started' : big && req.status === 'closed' ? 'Finished' : STATUS_LABEL[req.status]}</span>
          {(req.status === 'scheduled' || (big && req.status === 'approved')) && <button className="btn sm" onClick={startJob}>{big ? 'Start project' : 'Start job'}</button>}
          {big && req.status === 'in_progress' && <button className="btn sm alt" onClick={finish}>Mark finished</button>}
          {!big && req.property_kind === 'commercial' && <button className="btn sm alt" onClick={toCommercial}>Move to Commercial</button>}
          <a className="btn sm alt" href={`#/request/${req.id}`}>Full job page</a>
        </div>
      </div>

      <div className="tiles pdtiles">
        <button className="tile" onClick={() => setTab('overview')}><span className="tnum">{req.progress_pct || 0}%</span><span className="tcap">Done</span><span className="pbar"><span style={{ width: `${req.progress_pct || 0}%` }} /></span></button>
        <button className="tile" onClick={() => setTab('overview')}><span className="tnum">{m.contract == null ? '—' : fmt$(m.contract).replace('.00', '')}</span><span className="tcap">Contract{m.approvedCO ? ' incl. changes' : ''}</span></button>
        <button className="tile" onClick={() => setTab('overview')}><span className="tnum">{fmt$(m.collected).replace('.00', '')}</span><span className="tcap">Collected</span></button>
        <button className="tile dark" onClick={() => setTab('overview')}><span className="tnum">{m.profit == null ? '—' : fmt$(m.profit).replace('.00', '')}</span><span className="tcap">Expected profit</span></button>
      </div>

      {big ? (<>
        <div className="tabs pdtabs" role="tablist" aria-label="Project">{GROUPS.map(([k, label, tabs]) => (
          <button key={k} role="tab" aria-selected={group[0] === k} className={'btn sm' + (group[0] === k ? '' : ' alt')} onClick={() => setTab(tabs[0])}>{label}{tabs.length === 1 && counts[tabs[0]] ? ` (${counts[tabs[0]]})` : ''}</button>))}</div>
        {group[2].length > 1 && <div className="subtabs" role="tablist" aria-label={group[1]}>{group[2].map((k) => (
          <button key={k} role="tab" aria-selected={at === k} className={at === k ? 'on' : ''} onClick={() => setTab(k)}>{TAB_LABEL[k]}{counts[k] ? ` (${counts[k]})` : ''}</button>))}</div>}
        <CommercialTab tab={at} req={req} big={big} x={x} subs={d.subs} people={d.people} reload={load} />
      </>) : <div className="tabs pdtabs" role="tablist">{TABS.map(([k, label]) => (
        <button key={k} role="tab" aria-selected={tab === k} className={'btn sm' + (tab === k ? '' : ' alt')} onClick={() => setTab(k)}>{label}{counts[k] ? ` (${counts[k]})` : ''}</button>))}</div>}

      {at === 'overview' && (<div className="pdgrid">
        <div>
          {big && <><Attention req={req} x={x} onTab={setTab} /><BigSettings req={req} big={big} reload={load} /></>}
          <ProgressCard req={req} reload={load} />
          <CrewCard req={req} subs={d.subs} people={d.people} reload={load} />
        </div>
        <div>
          <FinancialsCard req={req} m={m} />
          <EstimateCard req={req} m={m} reload={load} />
        </div>
      </div>)}
      {at === 'materials' && <MaterialsCard req={req} reload={load} />}
      {at === 'changes' && <ChangeOrdersCard req={req} m={m} reload={load} />}
      {at === 'reports' && <DailyReports req={req} reload={load} />}
      {at === 'photos' && <PhotosCard req={req} reload={load} />}
      {at === 'docs' && <DocumentsCard req={req} key={big ? 'big' : 'job'} skip={big ? 'plans' : ''} onChanged={big ? load : null} />}
      {at === 'receipts' && <ReceiptsCard req={req} reload={load} />}
      {at === 'equipment' && <ProjectEquipment req={req} ja={ja} reload={reloadJa} people={d.people} />}
    </Page>
  );
}

// ---------------- progress ----------------
function ProgressCard({ req, reload }) {
  const [v, setV] = useState(req.progress_pct || 0);
  const [msg, setMsg] = useState('');
  useEffect(() => setV(req.progress_pct || 0), [req.progress_pct]);
  const save = async (pct) => {
    setV(pct);
    const { error } = await sb.from('requests').update({ progress_pct: pct }).eq('id', req.id);
    if (error) return setMsg(error.message);
    await log(req.id, 'Progress updated', `${pct}%`);
    setMsg(''); reload();
  };
  const mats = req.project_materials.filter((x) => x.status !== 'returned');
  const installed = mats.filter((x) => x.status === 'installed').length;
  return (
    <div className="card">
      <h2>Progress</h2>
      <div className="pbar big" aria-label={`${v}% done`}><span style={{ width: `${v}%` }} /></div>
      <div className="spread" style={{ marginTop: 8 }}>
        <input type="range" min="0" max="100" step="5" value={v} aria-label="Percent done" onChange={(e) => setV(Number(e.target.value))} onMouseUp={() => v !== req.progress_pct && save(v)} onTouchEnd={() => v !== req.progress_pct && save(v)} onKeyUp={() => v !== req.progress_pct && save(v)} style={{ flex: 1 }} />
        <strong style={{ minWidth: 48, textAlign: 'right' }}>{v}%</strong>
      </div>
      <div className="btns">{[0, 25, 50, 75, 90, 100].map((n) => <button key={n} className={'btn sm' + (req.progress_pct === n ? '' : ' alt')} onClick={() => save(n)}>{n}%</button>)}</div>
      {msg && <div className="err">{msg}</div>}
      <p className="small muted" style={{ marginBottom: 0 }}>
        {mats.length ? `${installed} of ${mats.length} materials installed. ` : ''}
        {req.daily_reports[0] ? `Last daily report ${fmtDate(req.daily_reports[0].report_date)}.` : 'No daily reports yet.'} A daily report can update this too.
      </p>
    </div>
  );
}

// ---------------- who is assigned ----------------
function CrewCard({ req, subs, people, reload }) {
  const [adding, setAdding] = useState(null); // 'employee' | 'sub'
  const [f, setF] = useState({});
  const [err, setErr] = useState('');
  const crew = req.project_crew;
  const freePeople = people.filter((x) => !crew.some((m) => m.employee_id === x.id));
  const freeSubs = subs.filter((x) => !crew.some((m) => m.sub_id === x.id));
  const open = (kind) => { setErr(''); setAdding(kind); setF({ pick: '', role: '', cost: '', amount: '' }); };
  const pickPerson = (pid) => {
    const e = people.find((x) => x.id === pid);
    setF((x) => ({ ...x, pick: pid, role: x.role || e?.job_title || '', cost: x.cost || (e?.pay_rate && e.pay_type !== 'salary' ? e.pay_rate : '') }));
  };
  const add = async () => {
    setErr('');
    const isEmp = adding === 'employee';
    const src = isEmp ? people.find((x) => x.id === f.pick) : subs.find((x) => x.id === f.pick);
    if (!src) return setErr(isEmp ? 'Pick an employee.' : 'Pick a sub.');
    const row = { request_id: req.id, name: src.name, role: f.role || null, employee_id: isEmp ? src.id : null, sub_id: isEmp ? null : src.id,
      hourly_cost: isEmp ? num(f.cost) : null, agreed_amount: isEmp ? null : num(f.amount) };
    const { error } = await sb.from('project_crew').insert(row);
    if (error) return setErr(error.message);
    await log(req.id, isEmp ? 'Employee assigned' : 'Sub assigned', [src.name, f.role].filter(Boolean).join(' · '));
    setAdding(null); reload();
  };
  const remove = async (mem) => {
    if (!window.confirm(`Take ${mem.name} off this project?`)) return;
    await sb.from('project_crew').delete().eq('id', mem.id);
    await log(req.id, 'Taken off project', mem.name);
    reload();
  };
  const phoneOf = (mem) => (mem.employee_id ? people.find((x) => x.id === mem.employee_id)?.phone : subs.find((x) => x.id === mem.sub_id)?.phone);
  const p = req.properties || {};
  const when = req.jobs.find((j) => ['scheduled', 'in_progress'].includes(j.status))?.scheduled_start;
  const textFor = (mem) => `Hi ${first(mem.name)}, you're on job #${req.number} at ${p.address}${p.town ? ', ' + p.town : ''}${when ? ' starting ' + fmtDateTime(when) : ''}.${req.description ? ' Work: ' + req.description.slice(0, 160) : ''}`;
  const workOrderSubs = req.jobs.filter((j) => j.status !== 'cancelled' && j.subcontractors && !crew.some((m) => m.sub_id === j.sub_id));
  return (
    <div className="card" id="crew">
      <div className="spread"><h2 style={{ margin: 0 }}>Who's assigned</h2>
        <div className="btns" style={{ marginTop: 0 }}>
          <button className="btn sm" onClick={() => open('employee')}>Assign employee</button>
          <button className="btn sm alt" onClick={() => open('sub')}>Assign sub</button>
        </div></div>
      {!crew.length && !workOrderSubs.length && <p className="muted">Nobody yet. Add an employee from your HR list or one of your subs.</p>}
      <div className="crewlist">
        {crew.map((mem) => {
          const ph = phoneOf(mem);
          return (
            <div key={mem.id} className="crewrow">
              <span className={'crewtag' + (mem.sub_id ? ' sub' : '')}>{mem.sub_id ? 'Sub' : 'Employee'}</span>
              <div style={{ flex: 1 }}>
                <strong>{mem.name}</strong>{mem.role ? <span className="muted"> · {mem.role}</span> : null}
                <div className="small muted">{mem.sub_id ? (mem.agreed_amount != null ? `Agreed ${fmt$(mem.agreed_amount)}` : 'No amount agreed yet') : (mem.hourly_cost != null ? `${fmt$(mem.hourly_cost)}/hr` : 'No hourly cost set')}</div>
              </div>
              {ph && <a className="btn sm alt" href={smsHref(ph, textFor(mem))}>Text</a>}
              <button className="link small" onClick={() => remove(mem)}>remove</button>
            </div>);
        })}
        {workOrderSubs.map((j) => (
          <div key={j.id} className="crewrow">
            <span className="crewtag sub">Sub</span>
            <div style={{ flex: 1 }}><strong>{j.subcontractors.name}</strong><div className="small muted">Has the work order{j.sub_amount != null ? ` · ${fmt$(j.sub_amount)}` : ''}</div></div>
          </div>))}
      </div>
      {adding && (
        <div className="card soft" style={{ marginTop: 12 }}>
          {adding === 'employee' ? (<>
            {people.length ? (<>
              <label htmlFor="crew-pick">Employee</label>
              <select id="crew-pick" value={f.pick} onChange={(e) => pickPerson(e.target.value)}>
                <option value="">Pick an employee…</option>
                {freePeople.map((x) => <option key={x.id} value={x.id}>{x.name}{x.job_title ? ` (${x.job_title})` : ''}</option>)}
              </select>
              <div className="row">
                <div><label htmlFor="crew-role">Role on this job</label><input id="crew-role" value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })} placeholder="Lead, helper…" /></div>
                <div><label htmlFor="crew-cost">Cost per hour (optional)</label><input id="crew-cost" inputMode="decimal" value={f.cost} onChange={(e) => setF({ ...f, cost: e.target.value })} placeholder="$25" /></div>
              </div>
              <p className="small muted">Cost per hour is what an hour of their time costs you. It turns daily report hours into labor cost in the financials.</p>
            </>) : <p className="muted">No employees on file yet. Add them in the <a href="#/hr">HR tab</a>.</p>}
          </>) : (<>
            {subs.length ? (<>
              <label htmlFor="crew-pick">Sub</label>
              <select id="crew-pick" value={f.pick} onChange={(e) => setF({ ...f, pick: e.target.value, role: f.role || subs.find((x) => x.id === e.target.value)?.trades || '' })}>
                <option value="">Pick a sub…</option>
                {freeSubs.map((x) => <option key={x.id} value={x.id}>{x.name}{x.company ? ` (${x.company})` : ''}</option>)}
              </select>
              <div className="row">
                <div><label htmlFor="crew-role">Trade / what they're doing</label><input id="crew-role" value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })} placeholder="Electrical, drywall…" /></div>
                <div><label htmlFor="crew-amount">Agreed pay (optional)</label><input id="crew-amount" inputMode="decimal" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} placeholder="$1,200" /></div>
              </div>
            </>) : <p className="muted">Add your subs on the <a href="#/subs">Subs page</a> first.</p>}
          </>)}
          {err && <div className="err">{err}</div>}
          <div className="btns"><button className="btn sm" onClick={add}>Assign</button><button className="btn sm alt" onClick={() => setAdding(null)}>Cancel</button></div>
        </div>)}
    </div>
  );
}

// ---------------- money ----------------
function FinancialsCard({ req, m }) {
  const Row = ({ k, v, strong, note }) => <tr><td>{strong ? <strong>{k}</strong> : k}{note ? <div className="small muted">{note}</div> : null}</td><td className="num">{strong ? <strong>{v}</strong> : v}</td></tr>;
  const $ = (n) => (n == null ? '—' : fmt$(n));
  const margin = m.contract ? Math.round((m.profit / m.contract) * 100) : null;
  return (
    <div className="card">
      <h2>Project financials</h2>
      <table className="items fin"><tbody>
        <Row k="Original price" v={$(m.base)} note={m.from || 'No signed estimate or agreed price yet'} />
        <Row k="Approved change orders" v={$(m.approvedCO)} />
        <Row k="Contract total" v={$(m.contract)} strong />
        {m.pendingCO ? <Row k="Change orders waiting on the client" v={$(m.pendingCO)} note="Not counted until approved" /> : null}
        <tr className="gap"><td colSpan="2" /></tr>
        <Row k="Labor" v={$(m.labor)} note={`${m.hours} hrs from daily reports`} />
        <Row k="Subs" v={$(m.subs)} />
        <Row k="Materials and other receipts" v={$(m.receipts)} note={m.planned ? `Materials list adds up to ${fmt$(m.planned)}` : ''} />
        {m.gear.total ? <Row k="Equipment and mileage" v={$(m.gear.total)} note={`${m.gear.days} equipment day${m.gear.days === 1 ? '' : 's'}, ${m.gear.miles} miles`} /> : null}
        <Row k="Spent so far" v={$(m.spent)} strong />
        <Row k="Expected profit" v={m.profit == null ? '—' : `${fmt$(m.profit)}${margin != null ? ` (${margin}%)` : ''}`} strong note={`Contract minus labor, subs${m.gear.total ? ', equipment and mileage' : ''}, and receipts or the materials list, whichever is more`} />
        <tr className="gap"><td colSpan="2" /></tr>
        <Row k="Invoiced" v={$(m.invoiced)} />
        <Row k="Collected" v={$(m.collected)} />
        <Row k="Still to bill" v={$(m.leftToBill)} />
      </tbody></table>
      <p className="small muted" style={{ marginBottom: 0 }}>Invoices and payments are on the <a href={`#/request/${req.id}`}>full job page</a>. Approved change orders are added to the final invoice when you create it.</p>
    </div>
  );
}

// ---------------- the estimate ----------------
function EstimateCard({ req, m, reload }) {
  const est = m.est || [...req.estimates].reverse().find((e) => e.status !== 'void');
  const [amt, setAmt] = useState(req.contract_amount ?? '');
  const [msg, setMsg] = useState('');
  const saveAmt = async () => {
    const v = num(amt);
    if (v != null && !(v >= 0)) return setMsg('Type a number, like 4500.');
    const { error } = await sb.from('requests').update({ contract_amount: v }).eq('id', req.id);
    setMsg(error ? error.message : 'Saved.'); if (!error) reload();
  };
  const t = est ? totalsFor(est.estimate_items, est.tax_rate_pct) : null;
  return (
    <div className="card">
      <div className="spread"><h2 style={{ margin: 0 }}>Estimate</h2>{est && <span className="badge">{est.status}</span>}</div>
      {est ? (<>
        <p className="small muted">Estimate #{est.number}{est.signed_at ? ` · signed ${fmtDate(est.signed_at)}` : est.sent_at ? ` · sent ${fmtDate(est.sent_at)}` : ''}</p>
        <table className="items"><tbody>
          {est.estimate_items.map((i) => <tr key={i.id}><td>{i.description}{Number(i.qty) !== 1 ? <span className="small muted"> × {Number(i.qty)}{i.unit ? ' ' + i.unit : ''}</span> : null}</td><td className="num">{fmt$((Number(i.qty) || 0) * (Number(i.unit_price) || 0))}</td></tr>)}
          {t.tax ? <tr><td className="muted">Tax</td><td className="num">{fmt$(t.tax)}</td></tr> : null}
          <tr><td><strong>Total</strong></td><td className="num"><strong>{fmt$(t.total)}</strong></td></tr>
        </tbody></table>
        <div className="btns"><a className="btn sm alt" href={`${link('/e/' + est.token)}?preview=1`} target="_blank" rel="noreferrer">See what the client signed</a></div>
      </>) : (<>
        <p className="muted">{m.from ? `${m.from}: ${fmt$(m.base)}.` : 'No estimate on this job.'} You can type the contract amount here if it was agreed another way.</p>
      </>)}
      {!m.est && (
        <div className="row" style={{ alignItems: 'flex-end' }}>
          <div><label htmlFor="contract-amount">Contract amount</label><input id="contract-amount" inputMode="decimal" value={amt} onChange={(e) => setAmt(e.target.value)} placeholder="$4,500" /></div>
          <button className="btn sm" style={{ flex: '0 0 auto' }} onClick={saveAmt}>Save</button>
        </div>)}
      {msg && <div className="small muted">{msg}</div>}
    </div>
  );
}

// ---------------- change orders ----------------
function ChangeOrdersCard({ req, m, reload }) {
  const [f, setF] = useState(null);
  const [err, setErr] = useState('');
  const [deciding, setDeciding] = useState(null);
  const [how, setHow] = useState('text');
  const c = req.customers || {};
  const save = async () => {
    setErr('');
    const amount = num(f.amount);
    if (!f.title.trim()) return setErr('Give it a short title.');
    if (amount == null || Number.isNaN(amount)) return setErr('Type the price change, like 350 (or -100 for a credit).');
    const number = Math.max(0, ...req.change_orders.map((x) => x.number)) + 1;
    const { error } = await sb.from('change_orders').insert({ request_id: req.id, number, title: f.title.trim(), description: f.description.trim() || null, amount });
    if (error) return setErr(error.message);
    await log(req.id, `Change order #${number} written`, `${f.title.trim()} · ${fmt$(amount)}`);
    setF(null); reload();
  };
  const decide = async (co, status) => {
    await sb.from('change_orders').update({ status, approved_by: status === 'approved' ? how : null, decided_at: new Date().toISOString() }).eq('id', co.id);
    await log(req.id, `Change order #${co.number} ${status}`, status === 'approved' ? `by ${how} · ${fmt$(co.amount)}` : co.title);
    setDeciding(null); reload();
  };
  const remove = async (co) => {
    if (!window.confirm(`Delete change order #${co.number}?`)) return;
    await sb.from('change_orders').delete().eq('id', co.id); reload();
  };
  const textFor = (co) => `Hi ${first(c.name)}, change order #${co.number} for job #${req.number}: ${co.title}${co.description ? ' (' + co.description + ')' : ''}. ${Number(co.amount) < 0 ? 'Credit' : 'Price change'}: ${fmt$(co.amount)}. New total ${fmt$((m.contract || 0) + Number(co.amount))}. Reply YES to approve.`;
  return (
    <div className="card">
      <div className="spread"><h2 style={{ margin: 0 }}>Change orders</h2><button className="btn sm" onClick={() => { setErr(''); setF({ title: '', description: '', amount: '' }); }}>New change order</button></div>
      <p className="small muted">Approved: {fmt$(m.approvedCO)} · Waiting on the client: {fmt$(m.pendingCO)}</p>
      {f && (
        <div className="card soft">
          <label htmlFor="co-title">What's changing</label><input id="co-title" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="Replace rotted subfloor under the tub" />
          <label htmlFor="co-desc">Details (optional)</label><textarea id="co-desc" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
          <label htmlFor="co-amount">Price change</label><input id="co-amount" inputMode="decimal" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} placeholder="$350 (use -100 for a credit)" />
          {err && <div className="err">{err}</div>}
          <div className="btns"><button className="btn sm" onClick={save}>Save change order</button><button className="btn sm alt" onClick={() => setF(null)}>Cancel</button></div>
        </div>)}
      {!req.change_orders.length && !f && <p className="muted">No change orders. When the client asks for more (or less) work, write it here so the price stays right.</p>}
      {req.change_orders.map((co) => (
        <div key={co.id} className="corow">
          <div className="spread"><strong>#{co.number} · {co.title}</strong><span><strong>{fmt$(co.amount)}</strong> <span className={'badge' + (co.status === 'approved' ? ' solid' : '')}>{co.status}</span></span></div>
          {co.description && <div className="small" style={{ whiteSpace: 'pre-wrap' }}>{co.description}</div>}
          <div className="small muted">Written {fmtDate(co.created_at)}{co.decided_at ? ` · ${co.status} ${fmtDate(co.decided_at)}${co.approved_by ? ' by ' + co.approved_by : ''}` : ''}</div>
          {co.status === 'pending' && (deciding === co.id ? (
            <div className="row" style={{ alignItems: 'flex-end' }}>
              <div><label htmlFor={`how-${co.id}`}>How did they say yes?</label><select id={`how-${co.id}`} value={how} onChange={(e) => setHow(e.target.value)}>{CO_HOW.map((x) => <option key={x}>{x}</option>)}</select></div>
              <button className="btn sm" style={{ flex: '0 0 auto' }} onClick={() => decide(co, 'approved')}>Mark approved</button>
              <button className="btn sm alt" style={{ flex: '0 0 auto' }} onClick={() => setDeciding(null)}>Cancel</button>
            </div>) : (
            <div className="btns">
              {c.phone && <a className="btn sm alt" href={smsHref(c.phone, textFor(co))}>Text to client</a>}
              <button className="btn sm" onClick={() => setDeciding(co.id)}>Client approved</button>
              <button className="btn sm alt" onClick={() => decide(co, 'declined')}>Declined</button>
              <button className="link small" onClick={() => remove(co)}>delete</button>
            </div>))}
        </div>))}
    </div>
  );
}

// ---------------- materials ----------------
function MaterialsCard({ req, reload }) {
  const [f, setF] = useState({ item: '', qty: 1, unit: '', unit_cost: '', supplier: '' });
  const [err, setErr] = useState('');
  const list = req.project_materials;
  const add = async (rows) => {
    setErr('');
    const base = list.length;
    const { error } = await sb.from('project_materials').insert(rows.map((r, k) => ({ request_id: req.id, sort: base + k, ...r })));
    if (error) return setErr(error.message);
    reload();
  };
  const addOne = async () => {
    if (!f.item.trim()) return;
    await add([{ item: f.item.trim(), qty: num(f.qty) || 1, unit: f.unit || null, unit_cost: num(f.unit_cost), supplier: f.supplier || null }]);
    setF({ item: '', qty: 1, unit: '', unit_cost: '', supplier: '' });
  };
  const upd = async (row, patch) => { const { error } = await sb.from('project_materials').update(patch).eq('id', row.id); if (error) setErr(error.message); else reload(); };
  const del = async (row) => { await sb.from('project_materials').delete().eq('id', row.id); reload(); };
  const est = (req.estimates || []).find((e) => e.status === 'signed');
  const estMats = (est?.estimate_items || []).filter((i) => i.kind === 'material' && !list.some((x) => x.item === i.description));
  const parts = (Array.isArray(req.parts) ? req.parts : []).filter((x) => !list.some((y) => y.item === x.item));
  const total = round2(list.filter((x) => x.status !== 'returned').reduce((a, x) => a + (Number(x.qty) || 0) * (Number(x.unit_cost) || 0), 0));
  const tally = MAT_STATUS.map(([k, label]) => [label, list.filter((x) => x.status === k).length]).filter(([, n]) => n);
  return (
    <div className="card">
      <h2>Materials</h2>
      {tally.length > 0 && <p className="small muted">{tally.map(([l, n]) => `${n} ${l.toLowerCase()}`).join(' · ')} · list total {fmt$(total)}</p>}
      {(estMats.length > 0 || parts.length > 0) && (
        <div className="btns" style={{ marginTop: 0 }}>
          {estMats.length > 0 && <button className="btn sm alt" onClick={() => add(estMats.map((i) => ({ item: i.description, qty: i.qty || 1, unit: i.unit || null, unit_cost: i.unit_cost ?? null })))}>Add {estMats.length} from the estimate</button>}
          {parts.length > 0 && <button className="btn sm alt" onClick={() => add(parts.map((x) => ({ item: x.item, qty: num(x.qty) || 1, note: x.model || null, status: x.have ? 'on_site' : 'needed' })))}>Add {parts.length} from Parts to bring</button>}
        </div>)}
      {list.length ? (
        <table className="items stack mats">
          <thead><tr><th>Item</th><th>Qty</th><th>Each</th><th>Supplier</th><th>Status</th><th className="num">Total</th><th /></tr></thead>
          <tbody>{list.map((x) => (
            <tr key={x.id} className={x.status === 'installed' ? 'done' : ''}>
              <td data-l="Description">{x.item}{x.note ? <div className="small muted">{x.note}</div> : null}</td>
              <td data-l="Qty">{Number(x.qty)}{x.unit ? ' ' + x.unit : ''}</td>
              <td data-l="Each">{x.unit_cost != null ? fmt$(x.unit_cost) : '—'}</td>
              <td data-l="Supplier">{x.supplier || '—'}</td>
              <td data-l="Status" style={{ gridColumn: 'span 2' }}><select aria-label={`Status of ${x.item}`} value={x.status} onChange={(e) => upd(x, { status: e.target.value })}>{MAT_STATUS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></td>
              <td data-l="Amount" className="num">{x.unit_cost != null ? fmt$((Number(x.qty) || 0) * Number(x.unit_cost)) : ''}</td>
              <td data-l="" className="num"><button className="link small" onClick={() => del(x)}>remove</button></td>
            </tr>))}</tbody>
        </table>) : <p className="muted">Nothing on the list yet.</p>}
      <div className="card soft" style={{ marginTop: 10 }}>
        <div className="row">
          <div style={{ flex: '3 1 200px' }}><label htmlFor="mat-item">Add material</label><input id="mat-item" value={f.item} onChange={(e) => setF({ ...f, item: e.target.value })} placeholder="2x6x12 PT board" onKeyDown={(e) => e.key === 'Enter' && addOne()} /></div>
          <div><label htmlFor="mat-qty">Qty</label><input id="mat-qty" type="number" min="0" step="any" value={f.qty} onChange={(e) => setF({ ...f, qty: e.target.value })} /></div>
          <div><label htmlFor="mat-unit">Unit</label><input id="mat-unit" value={f.unit} onChange={(e) => setF({ ...f, unit: e.target.value })} placeholder="ea, box, gal" /></div>
          <div><label htmlFor="mat-cost">Cost each</label><input id="mat-cost" inputMode="decimal" value={f.unit_cost} onChange={(e) => setF({ ...f, unit_cost: e.target.value })} placeholder="$" /></div>
          <div><label htmlFor="mat-supplier">Supplier</label><input id="mat-supplier" value={f.supplier} onChange={(e) => setF({ ...f, supplier: e.target.value })} placeholder="Lowe's" /></div>
        </div>
        <div className="btns"><button className="btn sm" disabled={!f.item.trim()} onClick={addOne}>Add to list</button></div>
      </div>
      {err && <div className="err">{err}</div>}
    </div>
  );
}

// ---------------- daily reports ----------------
function DailyReports({ req, reload }) {
  const crew = req.project_crew;
  const blank = () => ({ report_date: today(), hours: Object.fromEntries(crew.map((m) => [m.id, ''])), weather: '', work_done: '', issues: '', next_steps: '', progress_pct: req.progress_pct || 0 });
  const [f, setF] = useState(null);
  const [err, setErr] = useState('');
  const save = async () => {
    setErr('');
    if (!f.work_done.trim()) return setErr('Say what got done today.');
    const hours = crew.filter((mem) => Number(f.hours[mem.id]) > 0).map((mem) => ({ crew_id: mem.id, name: mem.name, hours: Number(f.hours[mem.id]) }));
    const pct = Number(f.progress_pct);
    const { error } = await sb.from('daily_reports').insert({ request_id: req.id, report_date: f.report_date, hours, weather: f.weather || null, work_done: f.work_done.trim(),
      issues: f.issues.trim() || null, next_steps: f.next_steps.trim() || null, progress_pct: pct, written_by: 'office' });
    if (error) return setErr(error.message);
    if (pct !== req.progress_pct) await sb.from('requests').update({ progress_pct: pct }).eq('id', req.id);
    await log(req.id, 'Daily report', `${fmtDate(f.report_date)} · ${pct}% done`);
    setF(null); reload();
  };
  const del = async (r) => { if (window.confirm(`Delete the report for ${fmtDate(r.report_date)}?`)) { await sb.from('daily_reports').delete().eq('id', r.id); reload(); } };
  return (
    <div className="card">
      <div className="spread"><h2 style={{ margin: 0 }}>Daily reports</h2>{!f && <button className="btn sm" onClick={() => { setErr(''); setF(blank()); }}>Write today's report</button>}</div>
      {f && (
        <div className="card soft" style={{ marginTop: 10 }}>
          <div className="row">
            <div><label htmlFor="dr-date">Date</label><input id="dr-date" type="date" value={f.report_date} onChange={(e) => setF({ ...f, report_date: e.target.value })} /></div>
            <div><label htmlFor="dr-weather">Weather</label><input id="dr-weather" value={f.weather} onChange={(e) => setF({ ...f, weather: e.target.value })} placeholder="Sunny, 55°" /></div>
          </div>
          {crew.length ? (<>
            <label>Hours on site</label>
            <div className="row">{crew.map((mem) => (
              <div key={mem.id}><label htmlFor={`dr-h-${mem.id}`} className="small">{mem.name}</label><input id={`dr-h-${mem.id}`} type="number" min="0" step="0.25" value={f.hours[mem.id] ?? ''} onChange={(e) => setF({ ...f, hours: { ...f.hours, [mem.id]: e.target.value } })} placeholder="0" /></div>))}</div>
          </>) : <p className="small muted">Assign people on the Overview tab to log their hours here.</p>}
          <label htmlFor="dr-done">Work done</label><textarea id="dr-done" value={f.work_done} onChange={(e) => setF({ ...f, work_done: e.target.value })} placeholder="Tore out old deck boards, replaced 3 joists" />
          <label htmlFor="dr-issues">Problems or delays (optional)</label><textarea id="dr-issues" value={f.issues} onChange={(e) => setF({ ...f, issues: e.target.value })} />
          <label htmlFor="dr-next">Next steps (optional)</label><textarea id="dr-next" value={f.next_steps} onChange={(e) => setF({ ...f, next_steps: e.target.value })} />
          <label htmlFor="dr-pct">Project is now {f.progress_pct}% done</label>
          <input id="dr-pct" type="range" min="0" max="100" step="5" value={f.progress_pct} onChange={(e) => setF({ ...f, progress_pct: Number(e.target.value) })} />
          {err && <div className="err">{err}</div>}
          <div className="btns"><button className="btn sm" onClick={save}>Save report</button><button className="btn sm alt" onClick={() => setF(null)}>Cancel</button></div>
        </div>)}
      {!req.daily_reports.length && !f && <p className="muted">No reports yet. A quick note at the end of each day keeps a record of hours, delays and what's next.</p>}
      {req.daily_reports.map((r) => {
        const hrs = (r.hours || []).reduce((a, h) => a + (Number(h.hours) || 0), 0);
        return (
          <div key={r.id} className="corow">
            <div className="spread"><strong>{fmtDate(r.report_date)}</strong><span className="small">{hrs ? `${hrs} hrs · ` : ''}{r.progress_pct != null ? `${r.progress_pct}% done` : ''}</span></div>
            {r.weather && <div className="small muted">Weather: {r.weather}</div>}
            {(r.hours || []).length > 0 && <div className="small muted">{r.hours.map((h) => `${h.name} ${h.hours}h`).join(' · ')}</div>}
            <div style={{ whiteSpace: 'pre-wrap', marginTop: 4 }}>{r.work_done}</div>
            {r.issues && <div className="small" style={{ whiteSpace: 'pre-wrap', marginTop: 4 }}><strong>Problems:</strong> {r.issues}</div>}
            {r.next_steps && <div className="small" style={{ whiteSpace: 'pre-wrap', marginTop: 4 }}><strong>Next:</strong> {r.next_steps}</div>}
            <button className="link small" onClick={() => del(r)}>delete</button>
          </div>);
      })}
    </div>
  );
}

// ---------------- photos ----------------
function PhotosCard({ req, reload }) {
  const [shots, setShots] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [caption, setCaption] = useState('');
  useEffect(() => {
    (async () => {
      const mine = req.project_photos;
      const docs = await q(sb.from('documents').select('id, phase, job_id, storage_path, created_at').eq('request_id', req.id).order('created_at'));
      const sign = async (bucket, paths) => {
        if (!paths.length) return [];
        const { data } = await sb.storage.from(bucket).createSignedUrls(paths, 3600);
        return data || [];
      };
      const [a, b] = await Promise.all([sign('project', mine.map((x) => x.storage_path)), sign('docs', docs.map((x) => x.storage_path))]);
      const out = [
        ...mine.map((x, i) => ({ id: x.id, mine: x, group: 'Progress', when: x.taken_on, caption: x.caption, url: a[i]?.signedUrl })),
        ...docs.map((x, i) => ({ id: x.id, group: x.job_id ? (x.phase === 'before' ? 'Before (from the work order)' : 'After (from the work order)') : 'From the client', when: x.created_at, url: b[i]?.signedUrl })),
      ];
      setShots(out);
    })().catch((e) => { setErr(e.message); setShots([]); });
  }, [req.project_photos, req.id]);
  const upload = async (files) => {
    if (!files.length) return;
    setBusy(true); setErr('');
    try {
      for (const file of files) {
        const path = `${req.id}/photo-${Date.now()}-${file.name.replace(/[^\w.-]+/g, '_').slice(-60)}`;
        const { error } = await sb.storage.from('project').upload(path, file, { contentType: file.type || 'image/jpeg' });
        if (error) throw error;
        await q(sb.from('project_photos').insert({ request_id: req.id, storage_path: path, caption: caption.trim() || null }));
      }
      await log(req.id, 'Progress photos added', `${files.length} photo${files.length === 1 ? '' : 's'}`);
      setCaption('');
      reload();
    } catch (e) { setErr(e.message); }
    setBusy(false);
  };
  const del = async (x) => {
    if (!window.confirm('Delete this photo?')) return;
    await sb.storage.from('project').remove([x.mine.storage_path]);
    await sb.from('project_photos').delete().eq('id', x.id);
    reload();
  };
  const groups = ['Progress', 'Before (from the work order)', 'After (from the work order)', 'From the client'];
  return (
    <div className="card">
      <h2>Photos</h2>
      <div className="row" style={{ alignItems: 'flex-end' }}>
        <div style={{ flex: '2 1 200px' }}><label htmlFor="ph-cap">Caption (optional)</label><input id="ph-cap" value={caption} onChange={(e) => setCaption(e.target.value)} placeholder="Framing done, ready for inspection" /></div>
        <label className={'btn sm' + (busy ? ' disabled' : '')} style={{ flex: '0 0 auto', margin: 0 }}>{busy ? 'Uploading…' : 'Add photos'}
          <input type="file" accept="image/*" multiple hidden disabled={busy} onChange={(e) => upload([...e.target.files])} aria-label="Add photos" /></label>
      </div>
      <p className="small muted">Progress photos are only seen by the office. The sub's before and after photos and the client's photos show here too.</p>
      {err && <div className="err">{err}</div>}
      {!shots ? <p>Loading photos…</p> : !shots.length ? <p className="muted">No photos yet.</p> : groups.map((g) => {
        const list = shots.filter((x) => x.group === g);
        if (!list.length) return null;
        return (<div key={g} style={{ marginTop: 10 }}><strong className="small">{g} ({list.length})</strong>
          <div className="photogrid">{list.map((x) => (
            <figure key={x.id} className="ph pdphoto">
              {x.url && <a href={x.url} target="_blank" rel="noreferrer"><img src={x.url} alt={x.caption || g} loading="lazy" /></a>}
              <figcaption className="small muted">{x.caption ? x.caption + ' · ' : ''}{fmtDate(x.when)}{x.mine && <> · <button className="link small" onClick={() => del(x)}>delete</button></>}</figcaption>
            </figure>))}</div></div>);
      })}
    </div>
  );
}

// ---------------- plans & documents ----------------
// Loaded on its own, so the rest of the dashboard still works before the project_documents table exists.
const fileSize = (n) => (!n ? '' : n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);
// skip: a type kept somewhere else (plans have their own tab on commercial projects).
function DocumentsCard({ req, skip = '', onChanged = null }) {
  const kinds = DOC_KINDS.filter(([k]) => k !== skip);
  const [docs, setDocs] = useState(null);
  const [missing, setMissing] = useState(false);
  const [kind, setKind] = useState(kinds[0][0]);
  const [name, setName] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const load = async () => {
    const { data, error } = await sb.from('project_documents').select('*').eq('request_id', req.id).order('created_at', { ascending: false });
    if (error) {
      if (/project_documents/.test(error.message) && /does not exist|schema cache|Could not find/i.test(error.message)) { setMissing(true); setDocs([]); return; }
      setErr(error.message); setDocs([]); return;
    }
    setDocs((data || []).filter((x) => x.kind !== skip));
  };
  useEffect(() => { load(); }, [req.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const upload = async (files) => {
    if (!files.length) return;
    setBusy(true); setErr('');
    try {
      for (const file of files) {
        const path = `${req.id}/doc-${Date.now()}-${file.name.replace(/[^\w.-]+/g, '_').slice(-80)}`;
        const { error } = await sb.storage.from('project').upload(path, file, { contentType: file.type || 'application/octet-stream' });
        if (error) throw error;
        const title = (files.length === 1 && name.trim()) || file.name.replace(/\.[^.]+$/, '');
        await q(sb.from('project_documents').insert({ request_id: req.id, kind, name: title, note: note.trim() || null, storage_path: path, file_name: file.name, mime_type: file.type || null, size_bytes: file.size }));
      }
      await log(req.id, 'Documents added', `${files.length} file${files.length === 1 ? '' : 's'} · ${DOC_KINDS.find((k) => k[0] === kind)[1]}`);
      setName(''); setNote('');
      await load(); onChanged?.();
    } catch (e) { setErr(e.message); }
    setBusy(false);
  };
  const open = async (d) => {
    const w = window.open('', '_blank');
    const { data, error } = await sb.storage.from('project').createSignedUrl(d.storage_path, 3600);
    if (error || !data?.signedUrl) { if (w) w.close(); setErr(error?.message || 'Could not open the file.'); return; }
    if (w) w.location.href = data.signedUrl; else window.location.href = data.signedUrl;
  };
  const del = async (d) => {
    if (!window.confirm(`Delete "${d.name}"?`)) return;
    await sb.storage.from('project').remove([d.storage_path]);
    await sb.from('project_documents').delete().eq('id', d.id);
    load(); onChanged?.();
  };
  if (missing) return <div className="card soft"><h2>Plans & documents</h2><p>The database setup for project documents hasn't been run yet. Once it is, you can upload plans, permits and contracts here.</p></div>;
  return (
    <div className="card">
      <h2>{skip ? 'Other documents' : 'Plans & documents'}</h2>
      <div className="row" style={{ alignItems: 'flex-end' }}>
        <div style={{ flex: '1 1 170px' }}><label htmlFor="doc-kind">Type</label>
          <select id="doc-kind" value={kind} onChange={(e) => setKind(e.target.value)}>{kinds.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
        <div style={{ flex: '2 1 200px' }}><label htmlFor="doc-name">Name (optional)</label><input id="doc-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Deck plan rev B" /></div>
        <div style={{ flex: '2 1 200px' }}><label htmlFor="doc-note">Note (optional)</label><input id="doc-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Approved by the county 12/10" /></div>
        <label className={'btn sm' + (busy ? ' disabled' : '')} style={{ flex: '0 0 auto', margin: 0 }}>{busy ? 'Uploading…' : 'Upload files'}
          <input type="file" multiple hidden disabled={busy} accept=".pdf,image/*,.doc,.docx,.xls,.xlsx,.dwg,.dxf,.txt,.csv,.zip" onChange={(e) => { upload([...e.target.files]); e.target.value = ''; }} aria-label="Upload documents" /></label>
      </div>
      <p className="small muted">PDFs, drawings, photos of plans, permits, contracts and spec sheets. Only the office can see these.</p>
      {err && <div className="err">{err}</div>}
      {!docs ? <p>Loading documents…</p> : !docs.length ? <p className="muted">No plans or documents yet.</p> : kinds.map(([k, label]) => {
        const list = docs.filter((d) => (d.kind || 'other') === k);
        if (!list.length) return null;
        return (<div key={k} className="docgroup"><h3>{label} ({list.length})</h3>
          <ul className="doclist">{list.map((d) => (
            <li key={d.id}>
              <button type="button" className="link docname" onClick={() => open(d)}>{d.name}</button>
              <span className="small muted">{[d.file_name && d.file_name !== d.name ? d.file_name : null, fileSize(d.size_bytes), fmtDate(d.created_at)].filter(Boolean).join(' · ')}</span>
              {d.note && <span className="small">{d.note}</span>}
              <span className="docbtns"><button type="button" className="btn sm alt" onClick={() => open(d)}>Open</button><button type="button" className="btn sm danger" onClick={() => del(d)}>Delete</button></span>
            </li>))}</ul></div>);
      })}
    </div>
  );
}

// ---------------- receipts ----------------
function ReceiptsCard({ req, reload }) {
  const blank = { vendor: '', amount: '', purchased_on: today(), category: 'materials', paid_by: '', note: '', file: null };
  const [f, setF] = useState(blank);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const list = req.project_receipts;
  const byCat = useMemo(() => RECEIPT_CATS.map((k) => [k, round2(list.filter((r) => r.category === k).reduce((a, r) => a + Number(r.amount || 0), 0))]).filter(([, v]) => v), [list]);
  const total = round2(list.reduce((a, r) => a + Number(r.amount || 0), 0));
  const save = async () => {
    setErr('');
    const amount = num(f.amount);
    if (!f.vendor.trim()) return setErr('Who was it from? (Lowe\'s, Home Depot…)');
    if (amount == null || Number.isNaN(amount)) return setErr('Type the amount, like 84.17.');
    setBusy(true);
    try {
      let storage_path = null;
      if (f.file) {
        storage_path = `${req.id}/receipt-${Date.now()}-${f.file.name.replace(/[^\w.-]+/g, '_').slice(-60)}`;
        const { error } = await sb.storage.from('project').upload(storage_path, f.file, { contentType: f.file.type || 'image/jpeg' });
        if (error) throw error;
      }
      await q(sb.from('project_receipts').insert({ request_id: req.id, vendor: f.vendor.trim(), amount, purchased_on: f.purchased_on, category: f.category, paid_by: f.paid_by || null, note: f.note || null, storage_path }));
      await log(req.id, 'Receipt logged', `${f.vendor.trim()} · ${fmt$(amount)}`);
      setF(blank); reload();
    } catch (e) { setErr(e.message); }
    setBusy(false);
  };
  const open = async (r) => {
    const { data, error } = await sb.storage.from('project').createSignedUrl(r.storage_path, 300);
    if (error) return setErr(error.message);
    window.open(data.signedUrl, '_blank', 'noopener');
  };
  const del = async (r) => {
    if (!window.confirm(`Delete the ${r.vendor} receipt for ${fmt$(r.amount)}?`)) return;
    if (r.storage_path) await sb.storage.from('project').remove([r.storage_path]);
    await sb.from('project_receipts').delete().eq('id', r.id); reload();
  };
  return (
    <div className="card">
      <h2>Receipt log</h2>
      <p className="small muted">Total {fmt$(total)}{byCat.length ? ' · ' + byCat.map(([k, v]) => `${k} ${fmt$(v)}`).join(' · ') : ''}</p>
      <div className="card soft">
        <div className="row">
          <div><label htmlFor="rc-vendor">Store / vendor</label><input id="rc-vendor" value={f.vendor} onChange={(e) => setF({ ...f, vendor: e.target.value })} placeholder="Lowe's" /></div>
          <div><label htmlFor="rc-amount">Amount</label><input id="rc-amount" inputMode="decimal" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} placeholder="$84.17" /></div>
          <div><label htmlFor="rc-date">Date</label><input id="rc-date" type="date" value={f.purchased_on} onChange={(e) => setF({ ...f, purchased_on: e.target.value })} /></div>
          <div><label htmlFor="rc-cat">Type</label><select id="rc-cat" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>{RECEIPT_CATS.map((k) => <option key={k}>{k}</option>)}</select></div>
        </div>
        <div className="row">
          <div><label htmlFor="rc-paid">Paid by (optional)</label><input id="rc-paid" value={f.paid_by} onChange={(e) => setF({ ...f, paid_by: e.target.value })} placeholder="Business card, Joe (pay back)…" /></div>
          <div style={{ flex: '2 1 200px' }}><label htmlFor="rc-note">Note (optional)</label><input id="rc-note" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></div>
        </div>
        <label htmlFor="rc-file">Photo of the receipt (optional)</label>
        <input id="rc-file" type="file" accept="image/*,application/pdf" capture="environment" onChange={(e) => setF({ ...f, file: e.target.files[0] || null })} />
        {err && <div className="err">{err}</div>}
        <div className="btns"><button className="btn sm" disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Log receipt'}</button></div>
      </div>
      {list.length ? (
        <table className="items stack" style={{ marginTop: 10 }}>
          <thead><tr><th>Date</th><th>Vendor</th><th>Type</th><th className="num">Amount</th><th /></tr></thead>
          <tbody>{list.map((r) => (
            <tr key={r.id}>
              <td data-l="Date">{fmtDate(r.purchased_on)}</td>
              <td data-l="Description">{r.vendor}{(r.paid_by || r.note) && <div className="small muted">{[r.paid_by && 'Paid by ' + r.paid_by, r.note].filter(Boolean).join(' · ')}</div>}</td>
              <td data-l="Type">{r.category}</td>
              <td data-l="Amount" className="num">{fmt$(r.amount)}</td>
              <td data-l="" className="num">{r.storage_path && <button className="link small" onClick={() => open(r)}>photo</button>} <button className="link small" onClick={() => del(r)}>delete</button></td>
            </tr>))}</tbody>
        </table>) : <p className="muted">No receipts yet. Snap a photo at the register and log it here so the job's costs add up.</p>}
    </div>
  );
}
