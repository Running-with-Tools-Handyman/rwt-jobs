// The Commercial side of the office (#/commercial...): its own overview, projects list, department schedule, bids and
// "add project", for large contracting projects only. A project page itself is project.jsx + commercial_project.jsx.
// Tables: supabase/migrations/20261228_commercial.sql.
import React, { useEffect, useMemo, useState } from 'react';
import { sb, fmt$, fmtDate, FILTERS, todayET } from './lib.js';
import { Page, q, COMMERCIAL_TYPES } from './owner.jsx';
import { AddressBlock, NameFields } from './address.jsx';
import { CLIENT_ROLES } from './agreements.js';
import { notSetUp } from './division.js';
import { OverviewHead, MoneyCard, MapCard, DoPanel, CrewCard, useCrew } from './overview.jsx';
import { CrewOnDay, DayPick, NotSetUp, RecordLog, dates, note, num, usePeople } from './commercial_parts.jsx';
import { TradeBoard } from './commercial_schedule.jsx';
import { ACTIVE, addDays, alertsFor, crewOn, deadlinesFor, nice, retainageHeld, tradeColor, withCommercial } from './commercial_calc.js';

const SELECT = `id, number, status, urgency, progress_pct, contract_amount, work_types, description, business_name, created_at, customers(name, phone),
  properties(address, town, lat, lng, pin_lat, pin_lng), commercial_projects!inner(*),
  trade_schedule(*), pay_apps(*), sub_contracts(*), sub_payments(*), city_inspections(*), project_permits(*),
  rfis(id, number, subject, status, due_on), submittals(id, number, title, trade, status, due_on), punch_items(id, status),
  project_documents(id, kind, is_current), project_photos(id),
  invoices(status, sent_at, created_at, invoice_totals(total, paid), payments(amount, paid_at))`;

// Every commercial project with its lists. big (its commercial_projects row) is what marks it for the shared screens.
function useProjects() {
  const [d, setD] = useState({ rows: null, err: '' });
  const load = async () => {
    try {
      const rows = await q(sb.from('requests').select(SELECT).order('created_at', { ascending: false }).limit(500));
      const one = (v) => (Array.isArray(v) ? v[0] : v);
      setD({ rows: rows.filter((r) => one(r.commercial_projects)).map((r) => ({ ...r, big: one(r.commercial_projects) })), err: '' });
    } catch (e) { setD({ rows: null, err: e.message }); }
  };
  useEffect(() => { load(); }, []);
  return { ...d, load };
}
const Problem = ({ err }) => (notSetUp(err) ? <NotSetUp /> : <div className="err">{err}</div>);
const where = (r) => `${r.properties?.address || ''}${r.properties?.town ? ', ' + r.properties.town : ''}`;
const money0 = (v) => fmt$(v).replace('.00', '');
const PATH = (r, tab) => `#/project/${r.id}${tab ? '?tab=' + tab : ''}`;

// ---------------- overview ----------------
export function CommercialDashboard() {
  const { rows: all, err } = useProjects();
  const { subs } = usePeople();
  const [bids, setBids] = useState([]);
  const crew = useCrew();
  const [tab, setTab] = useState('now');
  const [picked, setPicked] = useState(null);
  const today = todayET();
  useEffect(() => { sb.from('commercial_bids').select('*').limit(1000).then(({ data, error }) => setBids(error ? [] : data || [])); }, []);
  // The shared cards read invoices and the client's name; here that means pay applications too, and the project's name.
  const rows = useMemo(() => (all || []).map((r) => ({ ...withCommercial(r, r), customers: { ...r.customers, name: r.big.name } })), [all]);
  const active = rows.filter((r) => ACTIVE.includes(r.status));
  const board = useMemo(() => {
    const doNow = [], waiting = [], coming = [], week = addDays(today, 7);
    for (const r of active) {
      for (const a of alertsFor(r, subs, today)) doNow.push({ r, what: a.what, btn: a.btn, href: PATH(r, a.tab), urgent: a.urgent });
      const soon = (d, what, t) => { if (d && d >= today && d <= week) coming.push({ r, t: new Date(d + 'T12:00:00').getTime(), when: what, label: nice(d), href: PATH(r, t) }); };
      for (const i of r.trade_schedule) if (i.status === 'planned') soon(i.starts_on, `${i.trade} starts${i.who ? ` (${i.who})` : ''}`, 'schedule');
      for (const i of r.city_inspections) if (i.status === 'scheduled') soon(i.inspect_on, `Inspection: ${i.name}`, 'permits');
      for (const x of r.pay_apps) if (x.status === 'sent') waiting.push({ r, what: `Payment on application #${x.number}: ${money0(x.due)}`, href: PATH(r, 'billing') });
      for (const x of r.rfis) if (x.status === 'open' && !(x.due_on && x.due_on < today)) waiting.push({ r, what: `Answer to RFI #${x.number}: ${x.subject}`, href: PATH(r, 'rfis') });
      for (const x of r.submittals) if (x.status === 'sent' && !(x.due_on && x.due_on < today)) waiting.push({ r, what: `Approval of submittal #${x.number}: ${x.title}`, href: PATH(r, 'submittals') });
      for (const x of r.project_permits) if (x.status === 'applied') waiting.push({ r, what: `${x.name} permit`, href: PATH(r, 'permits') });
    }
    doNow.sort((a, b) => b.urgent - a.urgent);
    coming.sort((a, b) => a.t - b.t);
    return { doNow, waiting, coming };
  }, [rows, subs, today]);
  const pickTab = (k) => { setTab(k); if (window.matchMedia('(max-width: 1100px)').matches) document.getElementById('do')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  const ids = new Set(active.map((r) => r.id));
  const out = crew.crew.filter((c) => c.state === 'on' && ids.has(c.request_id)).length;
  return (
    <Page overview>
      <OverviewHead board={board} onCount={out} crumb="Commercial" title="Commercial projects" booked="coming up this week">
        <div className="btns" style={{ margin: 0 }}><a className="btn alt" href="#/commercial/bids">Bids</a><a className="btn" href="#/commercial/new">+ Add project</a></div>
      </OverviewHead>
      {err ? <Problem err={err} /> : !all ? <p>Loading…</p> : (<>
        {!rows.length && <div className="card soft"><h2>No commercial projects yet</h2><p>Add your first one, or open a commercial job you already have and tap "Move to Commercial".</p><a className="btn sm" href="#/commercial/new">+ Add project</a></div>}
        <div className="ovgrid">
          <MoneyCard rows={rows} />
          <MapCard rows={rows} board={board} crew={crew.crew} tab={tab} setTab={pickTab} picked={picked || active[0]?.id} setPicked={(id) => { setPicked(id); document.getElementById('p-' + id)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }} />
          <DoPanel board={board} tab={tab} setTab={setTab} />
          <CrewCard crew={crew.crew} ready={crew.ready} rows={rows} />
          <BidsAndRetainage bids={bids} rows={rows} today={today} />
          <DepartmentsNow rows={active} today={today} />
          <div className="ovcard" style={{ gridArea: 'track' }}>
            <div className="ovhd"><h2>Active projects</h2><a className="ovft" href="#/commercial/projects">See all</a></div>
            {!active.length ? <div className="ovempty">No active projects.</div> : <div className="cplist">{active.map((r) => <ProjectRow key={r.id} r={r} today={today} on={picked === r.id} />)}</div>}
          </div>
        </div>
      </>)}
    </Page>);
}

function BidsAndRetainage({ bids, rows, today }) {
  const open = bids.filter((b) => ['bidding', 'submitted'].includes(b.status));
  const next = bids.filter((b) => b.status === 'bidding' && b.due_on && b.due_on >= today).sort((a, b) => a.due_on.localeCompare(b.due_on))[0];
  const won = bids.filter((b) => b.status === 'won').length, lost = bids.filter((b) => b.status === 'lost').length;
  const held = rows.reduce((a, r) => a + retainageHeld(r.pay_apps), 0);
  return (
    <div className="ovtwo" style={{ gridArea: 'two' }}>
      <a className="ovcard ovmini" href="#/commercial/bids"><div className="ovlab">Open bids</div><div className="ovnum">{open.length}</div><div className="ovft">{next ? `Next due ${nice(next.due_on)}: ${next.name}` : 'Nothing due'}{won + lost ? ` · won ${won} of ${won + lost}` : ''}</div></a>
      <div className="ovcard ovmini"><div className="ovlab">Retainage held</div><div className="ovnum">{money0(held)}</div><div className="ovft">Kept back by clients until the end</div></div>
    </div>);
}

function DepartmentsNow({ rows, today }) {
  const end = addDays(today, 6);
  const on = rows.flatMap((r) => r.trade_schedule.filter((i) => i.status !== 'done' && i.starts_on <= end && i.ends_on >= today).map((i) => ({ ...i, r })));
  const by = [...new Set(on.map((i) => i.trade))];
  return (
    <div className="ovcard" style={{ gridArea: 'week' }}>
      <div className="ovhd"><h2>Departments this week</h2><a className="ovft" href="#/commercial/schedule">Schedule</a></div>
      {!by.length && <div className="ovempty">Nobody booked in the next 7 days.</div>}
      {by.map((t) => { const at = [...new Set(on.filter((i) => i.trade === t).map((i) => i.r.big.name))]; return <a key={t} className="deptrow" href="#/commercial/schedule"><i style={{ background: tradeColor(t) }} /><b>{t}</b><span>{at.join(', ')}</span></a>; })}
    </div>);
}

// day: whose crew to list. Crews move between jobs from day to day, so the projects page can look at any day.
function ProjectRow({ r, today, day = today, on = false }) {
  const b = r.big, left = b.ends_on ? Math.round((new Date(b.ends_on + 'T12:00:00') - new Date(today + 'T12:00:00')) / 864e5) : null;
  const plans = r.project_documents.filter((d) => d.kind === 'plans' && d.is_current !== false).length;
  const done = ['closed', 'paid'].includes(r.status), pct = r.progress_pct || 0;
  return (
    <div className={'cprow' + (on ? ' on' : '')} id={'p-' + r.id}>
      <div className="cpname"><a href={PATH(r)}><b>{b.name}</b></a><span>#{r.number} · {[r.business_name, where(r)].filter(Boolean).join(' · ')}</span></div>
      <div className="cpprog"><span className="pbar"><span style={{ width: `${pct}%` }} /></span><small>{pct}% done{r.contract_amount != null ? ` · ${money0(r.contract_amount)}` : ''}</small></div>
      <div className="cpwhen"><b>{done ? 'Finished' : r.status === 'approved' ? 'Not started' : left == null ? 'No finish date' : left < 0 ? `${-left} days over` : `${left} days left`}</b></div>
      <div className="btns cpbtns"><a className="btn sm alt" href={PATH(r, 'schedule')}>Schedule</a><a className="btn sm alt" href={PATH(r, 'plans')}>Plans{plans ? ` (${plans})` : ''}</a><a className="btn sm alt" href={PATH(r, 'photos')}>Photos{r.project_photos.length ? ` (${r.project_photos.length})` : ''}</a></div>
      {!done && <CrewOnDay items={r.trade_schedule} day={day} today={today} label />}
    </div>);
}

// ---------------- projects ----------------
const LISTS = [['active', 'Active', ACTIVE], ['bill', 'To bill / collect', FILTERS.find((f) => f[0] === 'bill')[2]], ['done', 'Finished', FILTERS.find((f) => f[0] === 'done')[2]]];
export function CommercialProjects() {
  const { rows, err } = useProjects();
  const today = todayET();
  const fromHash = () => new URLSearchParams(window.location.hash.split('?')[1] || '').get('q') || '';
  const [term, setTerm] = useState(fromHash);
  const [list, setList] = useState('active');
  const [day, setDay] = useState(today);
  useEffect(() => { const on = () => { if (window.location.hash.startsWith('#/commercial/projects')) setTerm(fromHash()); }; window.addEventListener('hashchange', on); return () => window.removeEventListener('hashchange', on); }, []);
  const inList = (k) => (rows || []).filter((r) => LISTS.find((l) => l[0] === k)[2].includes(r.status) || (k === 'active' && !LISTS.some((l) => l[2].includes(r.status))));
  const hit = (r) => JSON.stringify([r.big.name, r.number, r.business_name, r.customers?.name, r.customers?.phone, where(r), r.description]).toLowerCase().includes(term.trim().toLowerCase());
  const shown = term.trim() ? (rows || []).filter(hit) : inList(list);   // a search looks through every project, finished ones too
  const crews = shown.filter((r) => !['closed', 'paid'].includes(r.status)).map((r) => crewOn(r.trade_schedule, day, today)).filter((c) => c.length);
  const count = new Set(crews.flat().flatMap((c) => c.names)).size;
  return (
    <Page>
      <div className="spread"><h1 style={{ margin: 0 }}>Projects</h1><a className="btn sm" href="#/commercial/new">+ Add project</a></div>
      {err ? <Problem err={err} /> : !rows ? <p>Loading…</p> : (<>
        <div className="spread" style={{ margin: '12px 0' }}>
          <div className="tabs" role="group" aria-label="Which projects">{LISTS.filter(([k]) => k !== 'bill' || inList(k).length).map(([k, l]) => <button key={k} type="button" aria-pressed={!term && list === k} className={'btn sm' + (!term && list === k ? '' : ' alt')} onClick={() => { setTerm(''); setList(k); }}>{l} ({inList(k).length})</button>)}</div>
          <input style={{ maxWidth: 300 }} value={term} onChange={(e) => setTerm(e.target.value)} placeholder="Search name, client, address, #" aria-label="Search projects" /></div>
        {list !== 'done' && shown.length > 0 && <div className="spread crewday"><DayPick day={day} setDay={setDay} today={today} />
          <span className="small muted">{crews.length ? `${count} assigned across ${crews.length} project${crews.length === 1 ? '' : 's'}` : 'Nobody assigned this day'} · <a href="#/commercial/schedule">Move crews</a></span></div>}
        <div className="card">{!shown.length ? <p className="muted" style={{ margin: 0 }}>{term ? 'No project matches that.' : list === 'active' ? 'No active projects yet.' : 'Nothing here.'}</p> : <div className="cplist">{shown.map((r) => <ProjectRow key={r.id} r={r} today={today} day={day} />)}</div>}</div>
      </>)}
    </Page>);
}

// ---------------- schedule ----------------
export function CommercialSchedule() {
  const { rows, err, load } = useProjects();
  const { subs, people } = usePeople();
  const active = (rows || []).filter((r) => ACTIVE.includes(r.status));
  return (
    <Page>
      <h1>Schedule</h1>
      {err ? <Problem err={err} /> : !rows ? <p>Loading…</p> : (<>
        {!active.length && <div className="card soft">No active projects to schedule yet. <a href="#/commercial/new">Add one</a></div>}
        <TradeBoard projects={active.map((r) => ({ id: r.id, label: r.big.name, starts_on: r.big.starts_on, ends_on: r.big.ends_on }))} deadlines={active.flatMap((r) => deadlinesFor(r, r.big))} items={active.flatMap((r) => r.trade_schedule)} subs={subs} people={people} reload={load} />
      </>)}
    </Page>);
}

// ---------------- bids ----------------
const BID_STATUS = [['bidding', 'Working on it', 'wait'], ['submitted', 'Sent, waiting', 'wait'], ['won', 'Won', 'good'], ['lost', 'Lost', 'bad'], ['passed', 'Passed on it']];
export function Bids() {
  const [rows, setRows] = useState(null);
  const [err, setErr] = useState('');
  const today = todayET();
  const load = async () => { try { setRows(await q(sb.from('commercial_bids').select('*').order('due_on', { ascending: true, nullsFirst: false }).limit(1000))); } catch (e) { setErr(e.message); } };
  useEffect(() => { load(); }, []);
  const all = rows || [], is = (...s) => all.filter((b) => s.includes(b.status));
  const open = is('bidding', 'submitted'), done = is('won', 'lost', 'passed');
  const total = (l) => l.reduce((a, b) => a + Number(b.amount || 0), 0);
  const decided = is('won', 'lost').length;
  const stamp = (v, r) => (v === 'submitted' ? { submitted_on: r.submitted_on || today, decided_on: null } : ['won', 'lost', 'passed'].includes(v) ? { decided_on: r.decided_on || today } : { decided_on: null });
  const props = {
    table: 'commercial_bids', reload: load, one: 'Bid', prefix: 'bids/bid', filesLabel: 'Bid documents (optional)',
    fields: [{ k: 'name', label: 'Project', need: true, wide: true, ph: 'Main St Dental build-out' }, { k: 'client', label: 'Who it is for', ph: 'Main St Dental' }, { k: 'amount', label: 'Your bid', type: 'money', ph: '$185,000' }, { k: 'due_on', label: 'Bid due', type: 'date' }, { k: 'walk_on', label: 'Site walk', type: 'date' },
      { k: 'contact_name', label: 'Contact' }, { k: 'phone', label: 'Phone' }, { k: 'email', label: 'Email' }, { k: 'address', label: 'Street address' }, { k: 'town', label: 'Town' }, { k: 'state', label: 'State', ph: 'SC' }, { k: 'zip', label: 'Zip' }, { k: 'notes', label: 'Notes', type: 'area', ph: 'Why you won or lost helps next time' }],
    status: { k: 'status', options: BID_STATUS, stamp }, head: (r) => r.name,
    line: (r) => [r.client, r.amount != null && fmt$(r.amount), r.status === 'bidding' && r.due_on && r.due_on < today ? `DUE DATE PASSED ${fmtDate(r.due_on)}` : r.due_on && `due ${fmtDate(r.due_on)}`, dates(['site walk', r.walk_on], ['sent', r.submitted_on], ['decided', r.decided_on]), r.notes].filter(Boolean).join(' · '),
    more: (r) => r.status === 'won' && (r.request_id ? <a className="btn sm alt" style={{ marginTop: 6 }} href={PATH({ id: r.request_id })}>Open the project</a> : <a className="btn sm" style={{ marginTop: 6 }} href={`#/commercial/new?bid=${r.id}`}>Make it a project</a>),
  };
  return (
    <Page>
      <h1>Bids</h1>
      {err ? <Problem err={err} /> : !rows ? <p>Loading…</p> : (<>
        <div className="tiles">
          <div className="tile"><span className="tnum">{is('bidding').length}</span><span className="tcap">Working on</span></div>
          <div className="tile"><span className="tnum">{is('submitted').length}</span><span className="tcap">Sent, waiting</span></div>
          <div className="tile"><span className="tnum">{money0(total(is('submitted')))}</span><span className="tcap">Dollars waiting</span></div>
          <div className="tile dark"><span className="tnum">{decided ? `${Math.round((is('won').length / decided) * 100)}%` : '—'}</span><span className="tcap">Won</span></div>
        </div>
        <RecordLog {...props} rows={open} title="Open bids" empty="No open bids. Add the next one you're pricing." />
        {done.length > 0 && <RecordLog {...props} rows={done} title="Won and lost" empty="" readOnlyAdd />}
      </>)}
    </Page>);
}

// ---------------- add a project ----------------
export function NewCommercial() {
  const bidId = new URLSearchParams(window.location.hash.split('?')[1] || '').get('bid');
  const [f, setF] = useState({ project: '', business_name: '', name: '', phone: '', email: '', client_role: CLIENT_ROLES.commercial[0][0], commercial_type: '', address: '', town: '', state: '', zip: '', lat: null, lng: null, place_id: null,
    amount: '', retainage: '10', starts_on: '', ends_on: '', stage: 'approved', description: '' });
  const [ready, setReady] = useState(!bidId);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  useEffect(() => { // coming from a won bid: carry over what was typed there
    if (!bidId) return;
    sb.from('commercial_bids').select('*').eq('id', bidId).maybeSingle().then(({ data: b }) => {
      if (b) setF((x) => ({ ...x, project: b.name || '', business_name: b.client || '', name: b.contact_name || '', phone: b.phone || '', email: b.email || '', address: b.address || '', town: b.town || '', state: b.state || '', zip: b.zip || '', amount: b.amount ?? '', description: b.notes || '' }));
      setReady(true);
    });
  }, [bidId]);
  const save = async (e) => {
    e.preventDefault(); setErr('');
    const amount = num(f.amount), ret = num(f.retainage);
    if (amount != null && !(amount >= 0)) return setErr('Contract amount should be a number, like 185000.');
    if (ret == null || !(ret >= 0 && ret <= 100)) return setErr('Retainage should be a percent, like 10. Type 0 if there is none.');
    if (f.starts_on && f.ends_on && f.ends_on < f.starts_on) return setErr('The target finish has to be after the start date.');
    setBusy(true);
    let made = null;
    try {
      // Checked first, so a project never lands half-made on the handyman side when the Commercial setup is missing.
      await q(sb.from('commercial_projects').select('request_id').limit(1));
      const digits = f.phone.replace(/\D/g, '').slice(-10);
      const existing = digits.length === 10 ? (await q(sb.from('customers').select('id, phone'))).find((c) => (c.phone || '').replace(/\D/g, '').slice(-10) === digits) : null;
      const cust = existing || await q(sb.from('customers').insert({ name: f.name, phone: f.phone, email: f.email || null }).select('id').single());
      const prop = await q(sb.from('properties').insert({ customer_id: cust.id, address: f.address, town: f.town || null, state: f.state || null, zip: f.zip || null, lat: f.lat, lng: f.lng, place_id: f.place_id }).select('id').single());
      const r = await q(sb.from('requests').insert({ customer_id: cust.id, property_id: prop.id, description: f.description, urgency: 'Flexible', source: 'commercial contract', property_kind: 'commercial', client_role: f.client_role,
        commercial_type: f.commercial_type, business_name: f.business_name.trim() || null, work_types: ['Commercial'], status: f.stage, contract_amount: amount }).select('id').single());
      made = r.id;
      await q(sb.from('commercial_projects').insert({ request_id: r.id, name: f.project.trim(), starts_on: f.starts_on || null, ends_on: f.ends_on || null, retainage_pct: ret }));
      await note(r.id, 'Project added by office', ['commercial project', amount != null && `price ${fmt$(amount)}`].filter(Boolean).join(' · '));
      if (bidId) await sb.from('commercial_bids').update({ request_id: r.id, status: 'won', decided_on: todayET() }).eq('id', bidId);
      window.location.hash = `/project/${r.id}`;
    } catch (x) {
      if (made) await sb.from('requests').delete().eq('id', made);   // don't leave half a project behind
      setErr(notSetUp(x.message) ? "The Commercial side isn't switched on yet, so this can't be saved." : x.message); setBusy(false);
    }
  };
  return (
    <Page>
      <h1>Add commercial project</h1>
      {!ready ? <p>Loading…</p> : (
        <form onSubmit={save} className="card">
          {bidId && <p className="small muted" style={{ marginTop: 0 }}>Filled in from your winning bid.</p>}
          <label htmlFor="cp-name">Project name</label><input id="cp-name" required value={f.project} onChange={set('project')} placeholder="Main St Dental build-out" />
          <div className="row"><div><label htmlFor="cp-biz">Client company</label><input id="cp-biz" value={f.business_name} onChange={set('business_name')} placeholder="Main St Dental" /></div>
            <div><label htmlFor="cp-role">Client is</label><select id="cp-role" value={f.client_role} onChange={set('client_role')}>{CLIENT_ROLES.commercial.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></div>
            <div><label htmlFor="cp-type">Type of building</label><select id="cp-type" required value={f.commercial_type} onChange={set('commercial_type')}><option value="" disabled>Pick one…</option>{COMMERCIAL_TYPES.map((t) => <option key={t}>{t}</option>)}</select></div></div>
          <NameFields required who="Contact " value={f.name} onChange={(v) => setF((x) => ({ ...x, name: v }))} />
          <div className="row"><div><label htmlFor="cp-phone">Phone</label><input id="cp-phone" type="tel" required value={f.phone} onChange={set('phone')} /></div><div><label htmlFor="cp-email">Email</label><input id="cp-email" type="email" value={f.email} onChange={set('email')} /></div></div>
          <AddressBlock required label="Jobsite street address" value={f} onChange={(p) => setF((x) => ({ ...x, ...p, ...(p.address !== undefined && p.town === undefined ? { place_id: null, lat: null, lng: null } : {}) }))}
            onPicked={(a) => setF((x) => ({ ...x, lat: a.lat ?? null, lng: a.lng ?? null, place_id: a.place_id || null }))} />
          <div className="row"><div><label htmlFor="cp-amt">Contract amount</label><input id="cp-amt" inputMode="decimal" value={f.amount} onChange={set('amount')} placeholder="$185,000" /></div>
            <div><label htmlFor="cp-ret">Retainage the client holds back (%)</label><input id="cp-ret" inputMode="decimal" value={f.retainage} onChange={set('retainage')} /></div>
            <div><label htmlFor="cp-s">Starts</label><input id="cp-s" type="date" value={f.starts_on} onChange={set('starts_on')} /></div><div><label htmlFor="cp-e">Target finish</label><input id="cp-e" type="date" value={f.ends_on} onChange={set('ends_on')} /></div></div>
          <label id="cp-stage">Where is it at?</label><div className="chips" role="group" aria-labelledby="cp-stage">{[['approved', 'Not started'], ['in_progress', 'Already started']].map(([k, t]) => <button key={k} type="button" className={'chip' + (f.stage === k ? ' on' : '')} aria-pressed={f.stage === k} onClick={() => setF((x) => ({ ...x, stage: k }))}>{t}</button>)}</div>
          <label htmlFor="cp-desc">What the job covers</label><textarea id="cp-desc" required value={f.description} onChange={set('description')} placeholder="Full interior build-out, 3,200 sq ft: framing, plumbing, HVAC, electrical, drywall, paint" />
          {err && <div className="err">{err}</div>}
          <div className="btns"><button className="btn" disabled={busy}>{busy ? 'Saving…' : 'Add project'}</button></div>
          <p className="small muted" style={{ marginBottom: 0 }}>Nobody gets an email when you save this. Next you can upload the plans and schedule the crews.</p>
        </form>)}
    </Page>);
}
