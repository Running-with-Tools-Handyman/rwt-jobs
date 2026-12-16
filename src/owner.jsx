import { CountUp } from './motion.jsx';
import React, { useEffect, useMemo, useState } from 'react';
import {
  sb, link, appBase, fmt$, fmtDate, fmtDateTime, telHref, smsHref, mailHref, mapHref, round2, lineTotal, totalsFor, STATUS_LABEL, CUSTOMER_STAGE, fmtVisit, FILTERS, jobHref,
} from './lib.js';
import { AddressBlock, AddressInput, NameFields, joinAddress, splitAddress } from './address.jsx';
import { UNITS, TIME_UNITS, buildFromScope, driveFor, lineHours } from './pricing.js';
import { suggestParts, partsSearchUrl } from './parts.js';
import { questionsFor, QuestionBlock, AnswerList } from './questions.jsx';
import { MediaGrid } from './public.jsx';
import { SpotMap, navUrl, crowMiles } from './map.jsx';
import { NavRow } from './nav.jsx';
import { Sidebar } from './sidebar.jsx';
import { CLIENT_ROLES, CLIENT_ROLE_LABEL, clientRole, agreementFor, COMMERCIAL_AGREEMENT } from './agreements.js';
import { SubPacketNew, SubPacketPanel, SubTrainingsPanel } from './subs_onboard.jsx';
import { AccessList } from './access.jsx';
import { GoogleSettings } from './google.jsx';

// ---------------- shared bits ----------------
const SITE_URL = 'https://runningwithtoolshandyman.com/';
const LOGO_URL = 'https://runningwithtoolshandyman.com/wp-content/uploads/2023/01/my-project-12.png?w=96';
function OwnerBar() {
  const h = window.location.hash;
  const on = (p) => (p === '/' ? h === '' || h === '#/' || h.startsWith('#/request') : h.startsWith('#' + p)) ? 'on' : '';
  return (
    <div className="bar noprint owner-top">
      <a className="brand brandlink" href={SITE_URL} title="Back to runningwithtoolshandyman.com"><img src={LOGO_URL} alt="" className="brandlogo" /><span>Running With Tools<small>Jobs · back to website</small></span></a>
      <div className="nav">
        <a className={on('/')} href="#/">Jobs</a>
        <a className={on('/new')} href="#/new">+ New</a>
        <a className={on('/inspections')} href="#/inspections">Inspections</a>
        <a className={on('/subs')} href="#/subs">Subs</a>
        <a className={on('/people')} href="#/people">Clients</a>
        <a className={on('/settings')} href="#/settings">Settings</a>
        <button className="link" onClick={() => sb.auth.signOut()}>Sign out</button>
      </div>
    </div>
  );
}
// Phone-only bottom tab bar (the sidebar is tucked away on small screens; "More" slides it in).
function TabBar({ onMore, moreOpen }) {
  const h = window.location.hash;
  const on = (p) => (p === '/' ? h === '' || h === '#/' || h.startsWith('#/?') || h.startsWith('#/request') : h.startsWith('#' + p)) ? ' on' : '';
  return (
    <nav className="tabbar noprint">
      <a className={'tab' + on('/')} href="#/"><span className="ti">⌂</span>Today</a>
      <a className={'tab' + on('/new')} href="#/new"><span className="ti">＋</span>New</a>
      <a className={'tab' + on('/inspection')} href="#/inspections"><span className="ti">☰</span>Inspect</a>
      <a className={'tab' + on('/subs')} href="#/subs"><span className="ti">⚒</span>Subs</a>
      <button className={'tab' + (moreOpen ? ' on' : '')} onClick={onMore} aria-expanded={moreOpen}><span className="ti">⋯</span>More</button>
    </nav>
  );
}
export function Page({ children, glassy = false }) {
  const [drawer, setDrawer] = useState(false);
  return (
    <div className={'shell' + (glassy ? ' glassy' : '')}>
      <Sidebar open={drawer} onClose={() => setDrawer(false)} />
      <div className="shellmain">
        <OwnerBar /><NavRow /><div className="wrap owner">{children}</div>
        <TabBar moreOpen={drawer} onMore={() => setDrawer(!drawer)} />
      </div>
    </div>
  );
}

export async function q(promise) {
  const { data, error } = await promise;
  if (error) throw new Error(error.message);
  return data;
}
async function logActivity(request_id, event, detail) {
  await sb.from('activity').insert({ request_id, actor: 'owner', event, detail: detail || null });
}
const first = (n) => String(n || '').split(' ')[0] || 'there';

function SendBox({ url, phone, email, smsText, subject, emailText }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => { try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* ignore */ } };
  return (
    <div className="card soft">
      <div className="linkbox"><input readOnly value={url} onFocus={(e) => e.target.select()} /><button className="btn sm" onClick={copy}>{copied ? 'Copied' : 'Copy'}</button></div>
      <div className="btns">
        {phone && <a className="btn sm" href={smsHref(phone, smsText)}>Text it</a>}
        {email && <a className="btn sm alt" href={mailHref(email, subject, emailText || smsText)}>Email it</a>}
        <a className="btn sm alt" href={url} target="_blank" rel="noreferrer">Open</a>
      </div>
    </div>
  );
}

// ---------------- Login ----------------
export function Login() {
  useEffect(() => { try { localStorage.removeItem('rwt_return'); } catch { /* ignore */ } }, []);
  const [mode, setMode] = useState('password');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const go = async (e) => {
    e.preventDefault(); setErr(''); setBusy(true);
    if (mode === 'password') {
      const { error } = await sb.auth.signInWithPassword({ email: email.trim(), password });
      setBusy(false);
      if (error) setErr(error.message === 'Invalid login credentials' ? 'Wrong email or password. If you haven\'t set a password yet, use "Email me a link" once, then set one in Settings.' : error.message);
      return;
    }
    const { error } = await sb.auth.signInWithOtp({ email: email.trim(), options: { emailRedirectTo: appBase() } });
    setBusy(false);
    if (error) setErr(/rate limit/i.test(error.message) ? 'Too many sign-in emails for now (limit 2 per hour). Try again in a little while, or sign in with your password.' : error.message);
    else setSent(true);
  };
  return (
    <div className="glassy glassy-login">
      <div className="bar"><a className="brand brandlink" href={SITE_URL} title="Back to runningwithtoolshandyman.com"><img src={LOGO_URL} alt="" className="brandlogo" /><span>Running With Tools<small>Office sign in</small></span></a></div>
      <NavRow top />
      <div className="wrap narrow glasscard">
        <h1>Sign in</h1>
        <button className="btn" style={{ width: '100%', marginBottom: 18 }} onClick={async () => {
          setErr('');
          const { error } = await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: appBase() } });
          if (error) setErr(/provider is not enabled/i.test(error.message) ? 'Google sign-in isn\'t switched on yet in Supabase.' : error.message);
        }}>Continue with Google</button>
        <p className="small muted" style={{ textAlign: 'center' }}>or</p>
        <div className="tabs">
          <button className={'btn sm' + (mode === 'password' ? '' : ' alt')} onClick={() => { setMode('password'); setErr(''); }}>Password</button>
          <button className={'btn sm' + (mode === 'link' ? '' : ' alt')} onClick={() => { setMode('link'); setErr(''); }}>Email me a link</button>
        </div>
        {sent ? <div className="ok">Check your email for a sign-in link and tap it. It works on any device.</div> : (
          <form onSubmit={go}>
            <label>Email</label>
            <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" />
            {mode === 'password' && (<><label>Password</label>
              <input type="password" required value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" /></>)}
            {err && <div className="err">{err}</div>}
            <div className="btns"><button className="btn" disabled={busy}>{mode === 'password' ? 'Sign in' : 'Email me a sign-in link'}</button></div>
          </form>)}
        <p className="small muted" style={{ marginTop: 30 }}>Homeowners and realtors: <a href="#/portal">sign in to your portal here</a>, or <a href="#/quote">request a quote</a>.</p>
      </div>
    </div>
  );
}

function PasswordCard() {
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [msg, setMsg] = useState('');
  const save = async (e) => {
    e.preventDefault();
    if (pw.length < 10) return setMsg('Use at least 10 characters.');
    if (pw !== pw2) return setMsg("Passwords don't match.");
    const { error } = await sb.auth.updateUser({ password: pw });
    setMsg(error ? error.message : 'Password saved. You can now sign in with email + password.');
    if (!error) { setPw(''); setPw2(''); }
  };
  return (
    <form className="card" onSubmit={save}>
      <h2>Your sign-in password</h2>
      <p className="small muted">Set a password so you don't need an email link each time.</p>
      <div className="row">
        <div><label>New password</label><input type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} /></div>
        <div><label>Type it again</label><input type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} /></div>
      </div>
      {msg && <div className="small" style={{ marginTop: 8 }}>{msg}</div>}
      <div className="btns"><button className="btn sm">Save password</button></div>
    </form>
  );
}

// ---------------- Dashboard ----------------

export function Dashboard() {
  const [rows, setRows] = useState(null);
  const [err, setErr] = useState('');
  const [filter, setFilter] = useState('open');
  const [search, setSearch] = useState('');
  const [showAll, setShowAll] = useState(false);
  const [jump, setJump] = useState(0); // bumped when the sidebar asks for the job list, to scroll down to it
  // The sidebar's stage links and search box open the job list here: #/?f=pricing or #/?f=open&q=smith
  useEffect(() => {
    const read = () => {
      const p = new URLSearchParams(window.location.hash.split('?')[1] || '');
      const f = p.get('f');
      if (!f || !FILTERS.some((x) => x[0] === f)) return;
      setFilter(f); setSearch(p.get('q') || ''); setShowAll(true); setJump((n) => n + 1);
    };
    read();
    window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, []);
  useEffect(() => {
    (async () => {
      try {
        const data = await q(sb.from('requests').select(`id, number, status, urgency, work_types, description, created_at, updated_at, customers(name, phone), properties(address, town),
          assignments(id, status, visit_status, visit_date, visit_window, subcontractors(name)),
          request_questions(answer, assignment_id),
          jobs(id, status, scheduled_start, sub_amount, payout_status, subcontractors(name)),
          invoices(status, invoice_totals(total, paid))`).order('created_at', { ascending: false }).limit(500));
        setRows(data);
        // keep the app address current so links in owner emails work
        const s = await q(sb.from('settings').select('app_url').eq('id', 1).single());
        if (s.app_url !== appBase()) await sb.from('settings').update({ app_url: appBase() }).eq('id', 1);
      } catch (e) { setErr(e.message); }
    })();
  }, []);
  useEffect(() => { if (jump && rows) document.getElementById('alljobs')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, [jump, !!rows]);
  const counts = useMemo(() => Object.fromEntries(FILTERS.map(([k, , st]) => [k, (rows || []).filter((r) => st.includes(r.status)).length])), [rows]);
  const board = useMemo(() => buildBoard(rows || []), [rows]);
  const shown = (rows || []).filter((r) => FILTERS.find((f) => f[0] === filter)[2].includes(r.status))
    .filter((r) => !search || JSON.stringify([r.number, r.customers?.name, r.customers?.phone, r.properties?.address, r.description]).toLowerCase().includes(search.toLowerCase()));
  const where = (r) => `${r.properties?.address || ''}${r.properties?.town ? ', ' + r.properties.town : ''}`;
  return (
    <Page glassy>
      <div className="spread"><h1 style={{ margin: 0 }}>Today</h1><div className="btns" style={{ margin: 0 }}><a className="btn alt" href="#/new-project">+ Add project</a><a className="btn" href="#/new">+ New request</a></div></div>
      {err && <div className="err">{err}</div>}
      {!rows ? <p>Loading…</p> : (<>
        <div className="tiles">
          <a className="tile dark" href="#/" onClick={(e) => { e.preventDefault(); document.getElementById('do')?.scrollIntoView({ behavior: 'smooth' }); }}><span className="tnum"><CountUp value={board.doNow.length} /></span><span className="tcap">Do now</span></a>
          <a className="tile" href="#/" onClick={(e) => { e.preventDefault(); document.getElementById('waiting')?.scrollIntoView({ behavior: 'smooth' }); }}><span className="tnum"><CountUp value={board.waiting.length} /></span><span className="tcap">Waiting on others</span></a>
          <a className="tile" href="#/" onClick={(e) => { e.preventDefault(); document.getElementById('coming')?.scrollIntoView({ behavior: 'smooth' }); }}><span className="tnum"><CountUp value={board.coming.length} /></span><span className="tcap">Next 7 days</span></a>
          <a className="tile" href="#/" onClick={(e) => { e.preventDefault(); document.getElementById('waiting')?.scrollIntoView({ behavior: 'smooth' }); }}><span className="tnum"><CountUp value={Math.round(board.owed)} format={(n) => fmt$(n).replace('.00', '')} /></span><span className="tcap">Money owed</span></a>
        </div>
        <ReviewQueue />
        <h2 id="do" className="bighead">Do now</h2>
        {!board.doNow.length && <div className="bigcard quiet">You're all caught up.</div>}
        {board.doNow.map(({ r, what, btn }) => (
          <a key={r.id + what} className="bigcard" href={jobHref(r)}>
            <div className="bigmain">
              <div className="bigwhat">{what}{/emergency/i.test(r.urgency || '') && <span className="badge urgent" style={{ marginLeft: 8 }}>Emergency</span>}</div>
              <div className="bigwho">#{r.number} · {r.customers?.name}</div>
              <div className="small muted">{where(r)}{(r.work_types || []).length ? ' · ' + r.work_types.join(', ') : ''}</div>
            </div>
            <span className="btn bigbtn">{btn} →</span>
          </a>))}
        <h2 id="coming" className="bighead">Next 7 days</h2>
        {!board.coming.length && <div className="bigcard quiet">Nothing scheduled this week.</div>}
        {board.coming.map((c, k) => (
          <a key={k} className="bigcard thin" href={jobHref(c.r)}>
            <div className="bigmain"><div className="bigwho">{c.when}</div><div>{c.label} · #{c.r.number} {c.r.customers?.name} · {where(c.r)}</div></div>
          </a>))}
        <h2 id="waiting" className="bighead">Waiting on others</h2>
        {!board.waiting.length && <div className="bigcard quiet">Nothing waiting.</div>}
        {board.waiting.map(({ r, what }) => (
          <a key={r.id} className="bigcard thin" href={jobHref(r)}>
            <div className="bigmain"><div><strong>{what}</strong></div><div className="small muted">#{r.number} · {r.customers?.name} · {where(r)}</div></div>
          </a>))}
        <div className="btns" style={{ marginTop: 28 }}><button className="btn alt" onClick={() => setShowAll(!showAll)}>{showAll ? 'Hide all jobs' : `All jobs (${rows.length})`}</button></div>
        {showAll && (<div id="alljobs" style={{ marginTop: 14, scrollMarginTop: 16 }}>
          <div className="tabs">{FILTERS.map(([k, label]) => <button key={k} className={'btn sm' + (filter === k ? '' : ' alt')} onClick={() => setFilter(k)}>{label} ({counts[k] || 0})</button>)}</div>
          <input placeholder="Search name, phone, address, job #" value={search} onChange={(e) => setSearch(e.target.value)} style={{ marginBottom: 12 }} />
          {!shown.length ? <p className="muted">Nothing here.</p> : (
            <div className="list">{shown.map((r) => (
              <a key={r.id} className="req" href={jobHref(r)}>
                <div className="spread"><strong>#{r.number} · {r.customers?.name}</strong><span className="badge">{STATUS_LABEL[r.status]}</span></div>
                <div className="small">{where(r)} · {(r.work_types || []).join(', ')}</div>
                <div className="small muted">Received {fmtDateTime(r.created_at)}</div>
              </a>))}</div>)}
        </div>)}
      </>)}
      <p className="small muted" style={{ marginTop: 30 }}>Homeowner quote form: <a href="#/quote">{link('/quote')}</a></p>
    </Page>
  );
}

// Sort every open job into "do now", "waiting" and "coming up".
function buildBoard(rows) {
  const doNow = [], waiting = [], coming = [];
  let owed = 0;
  const now = Date.now(), week = now + 7 * 864e5;
  const one = (x) => (Array.isArray(x) ? x[0] : x) || {};
  for (const r of rows) {
    const asg = (r.assignments || []).filter((a) => !['declined', 'withdrawn'].includes(a.status));
    const W = words(r);
    const sub = (a) => a?.subcontractors?.name || 'the sub';
    const visitReq = asg.find((a) => a.visit_status === 'requested');
    const visitPick = asg.find((a) => a.visit_status === 'customer_choosing');
    const unpaid = (r.invoices || []).filter((v) => !['draft', 'void', 'paid'].includes(v.status)).reduce((t, v) => t + Math.max(Number(one(v.invoice_totals).total || 0) - Number(one(v.invoice_totals).paid || 0), 0), 0);
    owed += unpaid;
    switch (r.status) {
      case 'new': doNow.push({ r, what: 'New request — look it over', btn: 'Review' }); break;
      case 'assigned':
        if (visitReq) doNow.push({ r, what: `${sub(visitReq)} wants to see it — pick a visit time`, btn: 'Set visit' });
        else if (visitPick) waiting.push({ r, what: `${W.Who} picking an estimate visit time` });
        else waiting.push({ r, what: `Waiting on ${asg.map(sub).join(', ') || 'a sub'} for a price` });
        break;
      case 'priced': doNow.push({ r, what: 'Price is in — send the estimate', btn: 'Send estimate' }); break;
      case 'estimate_sent': waiting.push({ r, what: `${W.Who} reviewing the estimate` }); break;
      case 'approved': doNow.push({ r, what: 'Signed! Schedule the job', btn: 'Schedule' }); break;
      case 'completed': doNow.push({ r, what: 'Work done — send the invoice', btn: 'Invoice' }); break;
      case 'invoiced': if (unpaid > 0) waiting.push({ r, what: `Waiting on payment — ${fmt$(unpaid)}` }); break;
      default: break;
    }
    for (const a of asg) {
      if (a.visit_status === 'confirmed' && a.visit_date) {
        const t = new Date(a.visit_date + 'T12:00:00').getTime();
        if (t >= now - 864e5 && t <= week) coming.push({ r, t, when: `${fmtDate(a.visit_date)}${a.visit_window ? ', ' + a.visit_window : ''}`, label: `Estimate visit (${sub(a)})` });
      }
    }
    const openQ = (r.request_questions || []).filter((x) => !x.answer);
    if (openQ.length && !['cancelled', 'closed', 'paid'].includes(r.status)) {
      const a = (r.assignments || []).find((x) => x.id === openQ[0].assignment_id);
      doNow.push({ r, what: `${sub(a)} has ${openQ.length > 1 ? openQ.length + ' questions' : 'a question'} for ${r.customers?.name?.split(' ')[0] || 'the ' + W.who} — nudge them`, btn: 'Nudge' });
    }
    for (const j of r.jobs || []) {
      if (j.payout_status === 'submitted') doNow.push({ r, what: `Photos in — release ${j.subcontractors?.name || 'the sub'}'s pay${j.sub_amount != null ? ' (' + fmt$(j.sub_amount) + ')' : ''}`, btn: 'Check photos' });
      if (['scheduled', 'in_progress'].includes(j.status) && j.scheduled_start) {
        const t = new Date(j.scheduled_start).getTime();
        if (t >= now - 864e5 && t <= week) coming.push({ r, t, when: fmtDateTime(j.scheduled_start), label: `Job${j.subcontractors?.name ? ' (' + j.subcontractors.name + ')' : ''}` });
      }
    }
  }
  const urgentFirst = (x, y) => (/emergency/i.test(y.r.urgency || '') - /emergency/i.test(x.r.urgency || '')) || x.r.created_at.localeCompare(y.r.created_at);
  doNow.sort(urgentFirst);
  coming.sort((x, y) => x.t - y.t);
  return { doNow, waiting, coming, owed };
}

// ---------------- Review requests (a day after a job is completed) ----------------
function reviewMsg(name, business, url) {
  const f = String(name || '').trim().split(' ')[0];
  return `Hi${f ? ' ' + f : ''}, thanks for choosing ${business}! If you were happy with the work, a quick Google review helps a small local business a lot: ${url}`;
}
function ReviewQueue() {
  const [rows, setRows] = useState([]);
  const [st, setSt] = useState(null);
  const load = async () => {
    try {
      const [r, s] = await Promise.all([
        q(sb.from('review_requests').select('*, requests(number)').eq('status', 'pending').lte('due_at', new Date().toISOString()).order('due_at')),
        q(sb.from('settings').select('business_name, google_review_url, review_requests_on').eq('id', 1).single()),
      ]);
      setRows(r); setSt(s);
    } catch { /* ignore */ }
  };
  useEffect(() => { load(); }, []);
  if (!st || !st.review_requests_on || !rows.length) return null;
  const mark = async (r, status, method) => {
    await sb.from('review_requests').update({ status, method: method || null, sent_at: status === 'sent' ? new Date().toISOString() : null }).eq('id', r.id);
    if (status === 'sent') await sb.from('activity').insert({ request_id: r.request_id, actor: 'owner', event: 'Review request sent', detail: method });
    load();
  };
  return (
    <div className="card" style={{ borderColor: '#000', borderWidth: 2 }}>
      <h2>Ask for a review ({rows.length})</h2>
      <p className="small muted">Jobs finished about a day ago. Tap "Text it" to open the message on your phone, then send.</p>
      {rows.map((r) => (
        <div key={r.id} className="spread" style={{ padding: '6px 0', borderBottom: '1px solid #eee' }}>
          <span><strong>{r.name}</strong> <span className="small muted">· Job #{r.requests?.number} · {r.phone}{r.ok_to_text ? '' : ' · hasn’t opted in to texts'}</span></span>
          <span className="btns" style={{ marginTop: 0 }}>
            <a className="btn sm" href={smsHref(r.phone, reviewMsg(r.name, st.business_name, st.google_review_url))} onClick={() => setTimeout(() => mark(r, 'sent', 'manual text'), 500)}>Text it</a>
            <button className="btn sm alt" onClick={() => mark(r, 'skipped')}>Skip</button>
          </span>
        </div>))}
    </div>
  );
}

// ---------------- New request (phone calls etc.) ----------------
export const COMMERCIAL_TYPES = ['Office', 'Retail', 'Mixed-use', 'Restaurant / food service', 'Industrial / warehouse',
  'Multi-family / apartments', 'Medical / dental', 'Hotel / hospitality', 'Church / nonprofit', 'School / daycare', 'Other'];
// Words for the person and the place: homeowner/home, or client/building on commercial jobs.
export const words = (r) => (r?.property_kind === 'commercial'
  ? { commercial: true, who: 'client', Who: 'Client', whos: "client's", home: 'building', Home: 'Building', place: 'property', onsite: 'on site' }
  : { commercial: false, who: 'homeowner', Who: 'Homeowner', whos: "homeowner's", home: 'home', Home: 'Home', place: 'home', onsite: 'home' });
export const propertyLabel = (req) => req.property_kind === 'commercial'
  ? ['Commercial', req.commercial_type, req.business_name].filter(Boolean).join(' · ')
  : req.property_kind === 'homeowner' ? 'Homeowner' : null;

// Where a project starts in the job list. The keys are request statuses.
const PROJECT_STAGES = [['approved', 'Agreed, needs a date'], ['scheduled', 'Scheduled'], ['in_progress', 'Already started']];
const AGREED_BY = ['phone call', 'in person', 'text', 'email', 'repeat customer', 'other'];

// project: the job was already agreed some other way (a phone call, on site), so it skips the request and
// estimate steps and lands straight in the job list at the stage it is really at.
export function NewRequest({ project = false }) {
  const [f, setF] = useState({ property_kind: 'homeowner', client_role: 'homeowner', commercial_type: '', business_name: '', name: '', phone: '', email: '', address: '', town: '', zip: '', lat: null, lng: null, place_id: null, description: '', work_types: '', urgency: 'Flexible', source: project ? 'phone call' : 'phone',
    stage: 'approved', price: '', date: '', time: '08:00', hours: 4, sub_id: '', notes: '' });
  const [subs, setSubs] = useState([]);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  useEffect(() => { if (project) sb.from('subcontractors').select('id, name').eq('active', true).order('name').then(({ data }) => setSubs(data || [])); }, [project]);
  const dated = project && f.stage !== 'approved';
  const save = async (e) => {
    e.preventDefault(); setErr('');
    const price = f.price === '' ? null : Number(String(f.price).replace(/[$,\s]/g, ''));
    if (project && price != null && !(price >= 0)) return setErr('Agreed price should be a number, like 2500.');
    if (dated && !f.date) return setErr('Pick the date the work is (or was) scheduled for.');
    setBusy(true);
    try {
      const digits = f.phone.replace(/\D/g, '').slice(-10);
      const existing = digits ? (await q(sb.from('customers').select('id, phone'))).find((c) => (c.phone || '').replace(/\D/g, '').slice(-10) === digits) : null;
      const cust = existing || await q(sb.from('customers').insert({ name: f.name, phone: f.phone, email: f.email || null }).select('id').single());
      const prop = await q(sb.from('properties').insert({ customer_id: cust.id, address: f.address, town: f.town || null, state: f.state || null, zip: f.zip || null, lat: f.lat, lng: f.lng, place_id: f.place_id }).select('id').single());
      const priceText = price != null ? fmt$(price) : '';
      const r = await q(sb.from('requests').insert({
        customer_id: cust.id, property_id: prop.id, description: f.description, urgency: f.urgency, source: project ? `agreed by ${f.source}` : f.source,
        property_kind: f.property_kind, client_role: f.client_role, commercial_type: f.property_kind === 'commercial' ? f.commercial_type : null,
        business_name: f.property_kind === 'commercial' ? (f.business_name.trim() || null) : null,
        work_types: f.work_types.split(',').map((s) => s.trim()).filter(Boolean),
        ...(project ? {
          status: f.stage,
          internal_notes: [`Agreed by ${f.source}${priceText ? ' for ' + priceText : ''} (added as a project, no estimate).`, f.notes.trim()].filter(Boolean).join('\n'),
        } : {}),
      }).select('id').single());
      if (project) {
        await logActivity(r.id, 'Project added by office', [`agreed by ${f.source}`, priceText && `price ${priceText}`, STATUS_LABEL[f.stage]].filter(Boolean).join(' · '));
        if (dated) {
          const start = new Date(`${f.date}T${f.time || '08:00'}:00`);
          const end = new Date(start.getTime() + Number(f.hours || 0) * 3600000);
          await q(sb.from('jobs').insert({ request_id: r.id, sub_id: f.sub_id || null, status: f.stage, scheduled_start: start.toISOString(), scheduled_end: end.toISOString(), instructions: f.description || null }));
          await logActivity(r.id, 'Job scheduled', fmtDateTime(start.toISOString()));
        }
      } else await logActivity(r.id, 'Request created by office', f.source);
      window.location.hash = `/request/${r.id}`;
    } catch (x) { setErr(x.message); setBusy(false); }
  };
  return (
    <Page>
      <h1>{project ? 'Add project' : 'New request'}</h1>
      <p className="small muted" style={{ marginTop: -6 }}>{project
        ? <>For work that is already agreed (a phone call, a handshake on site). It skips the request and estimate steps and goes straight into your job list. <a href="#/new">Need to price it first? New request</a></>
        : <>Already agreed on the work? <a href="#/new-project">Add it as a project</a> and skip the estimate.</>}</p>
      <form onSubmit={save} className="card">
        <label id="kind-label">Property</label>
        <div className="chips" role="group" aria-labelledby="kind-label">
          {[['homeowner', 'Homeowner'], ['commercial', 'Commercial property']].map(([k, t]) => (
            <button type="button" key={k} className={'chip' + (f.property_kind === k ? ' on' : '')} aria-pressed={f.property_kind === k}
              onClick={() => setF((x) => ({ ...x, property_kind: k, client_role: x.property_kind === k ? x.client_role : CLIENT_ROLES[k][0][0] }))}>{t}</button>))}
        </div>
        <label htmlFor="client-role">Client is</label>
        <select id="client-role" value={f.client_role} onChange={set('client_role')}>
          {CLIENT_ROLES[f.property_kind].map(([k, t]) => <option key={k} value={k}>{t}</option>)}
        </select>
        {f.property_kind === 'commercial' && <>
          <label htmlFor="commercial-type">Type of commercial property</label>
          <select id="commercial-type" required value={f.commercial_type} onChange={set('commercial_type')}>
            <option value="" disabled>Pick one…</option>
            {COMMERCIAL_TYPES.map((t) => <option key={t}>{t}</option>)}
          </select>
          <label htmlFor="business-name">Business name</label>
          <input id="business-name" value={f.business_name} onChange={set('business_name')} placeholder="Main St Dental" />
        </>}
        <NameFields required who={f.property_kind === 'commercial' ? 'Contact ' : 'Homeowner '} value={f.name} onChange={(v) => setF((x) => ({ ...x, name: v }))} />
        <div className="row"><div><label>Phone</label><input required value={f.phone} onChange={set('phone')} /></div>
          <div><label>Email</label><input type="email" value={f.email} onChange={set('email')} /></div></div>
        <AddressBlock required label="Street address" value={f}
          onChange={(p) => setF((x) => ({ ...x, ...p, ...(p.address !== undefined && p.town === undefined ? { place_id: null, lat: null, lng: null } : {}) }))}
          onPicked={(a) => setF((x) => ({ ...x, lat: a.lat ?? null, lng: a.lng ?? null, place_id: a.place_id || null }))} />
        <label>Type of work (comma separated)</label><input value={f.work_types} onChange={set('work_types')} placeholder="Plumbing, Carpentry" />
        <label htmlFor="desc">{project ? 'What was agreed' : 'Description'}</label><textarea id="desc" required value={f.description} onChange={set('description')}
          placeholder={project ? 'Replace rotted deck boards and rail on the back deck, stain to match' : ''} />
        {project ? (<>
          <div className="row">
            <div><label htmlFor="agreed-by">Agreed by</label><select id="agreed-by" value={f.source} onChange={set('source')}>{AGREED_BY.map((u) => <option key={u}>{u}</option>)}</select></div>
            <div><label htmlFor="price">Agreed price (optional)</label><input id="price" inputMode="decimal" value={f.price} onChange={set('price')} placeholder="$2,500" /></div>
          </div>
          <label id="stage-label">Where is it at?</label>
          <div className="chips" role="group" aria-labelledby="stage-label">
            {PROJECT_STAGES.map(([k, t]) => <button type="button" key={k} className={'chip' + (f.stage === k ? ' on' : '')} aria-pressed={f.stage === k} onClick={() => setF((x) => ({ ...x, stage: k }))}>{t}</button>)}
          </div>
          {dated && <div className="row">
            <div><label htmlFor="start-date">{f.stage === 'in_progress' ? 'Started on' : 'Date'}</label><input id="start-date" type="date" required value={f.date} onChange={set('date')} /></div>
            <div><label htmlFor="start-time">Start time</label><input id="start-time" type="time" value={f.time} onChange={set('time')} /></div>
            <div><label htmlFor="hours">Hours</label><input id="hours" type="number" step="0.5" value={f.hours} onChange={set('hours')} /></div>
            <div><label htmlFor="who">Who's doing it</label><select id="who" value={f.sub_id} onChange={set('sub_id')}><option value="">Me</option>{subs.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
          </div>}
          <label htmlFor="notes">Notes for you (optional)</label><textarea id="notes" value={f.notes} onChange={set('notes')} placeholder="50% deposit on start, rest when done" />
        </>) : (
          <div className="row"><div><label>Urgency</label><select value={f.urgency} onChange={set('urgency')}>{['Emergency (active leak, no power, safety issue)', 'Within a week', 'Within a month', 'Flexible'].map((u) => <option key={u}>{u}</option>)}</select></div>
            <div><label>Source</label><select value={f.source} onChange={set('source')}>{['phone', 'website (WordPress form)', 'referral', 'repeat customer', 'other'].map((u) => <option key={u}>{u}</option>)}</select></div></div>)}
        {err && <div className="err">{err}</div>}
        <div className="btns"><button className="btn" disabled={busy}>{project ? 'Add project' : 'Create request'}</button></div>
      </form>
    </Page>
  );
}

// ---------------- Request detail (the whole job lifecycle) ----------------
const blankEstItem = () => ({ kind: 'labor', description: '', qty: 1, unit: '', unit_cost: 0, unit_price: 0, taxable: false });

export function RequestDetail({ id }) {
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  const load = async () => {
    try {
      const [req, subs, settings] = await Promise.all([
        q(sb.from('requests').select(`*, customers(*), properties(*),
          assignments(*, subcontractors(*), sub_price_items(*)),
          estimates(*, estimate_items(*), signatures(signer_name, signed_at, signature_png, doc_hash, ip), time_proposals(*)),
          jobs(*, subcontractors(name, phone, email)),
          invoices(*, invoice_items(*), payments(*)),
          request_questions(*),
          activity(*)`).eq('id', id).single()),
        q(sb.from('subcontractors').select('*').eq('active', true).order('name')),
        q(sb.from('settings').select('*').eq('id', 1).single()),
      ]);
      req.assignments.sort((a, b) => a.created_at.localeCompare(b.created_at));
      req.estimates.sort((a, b) => a.created_at.localeCompare(b.created_at));
      req.invoices.sort((a, b) => a.created_at.localeCompare(b.created_at));
      req.activity.sort((a, b) => b.created_at.localeCompare(a.created_at));
      req.estimates.forEach((e) => e.estimate_items.sort((a, b) => a.sort - b.sort));
      req.invoices.forEach((v) => v.invoice_items.sort((a, b) => a.sort - b.sort));
      setD({ req, subs, settings });
    } catch (e) { setErr(e.message); }
  };
  useEffect(() => { load(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (err) return <Page><div className="err">{err}</div></Page>;
  if (!d) return <Page>Loading…</Page>;
  const { req, subs, settings } = d;
  const c = req.customers, p = req.properties || {};
  const setStatus = async (status) => { await sb.from('requests').update({ status }).eq('id', req.id); await logActivity(req.id, 'Status changed', STATUS_LABEL[status]); load(); };

  return (
    <Page>
      <div className="spread" style={{ marginTop: 6 }}>
        <h1>#{req.number} · {req.property_kind === 'commercial' && req.business_name ? <>{req.business_name} <span className="muted" style={{ fontWeight: 400 }}>({c.name})</span></> : c.name}{req.source === 'tenant report' ? <span className="badge" style={{ marginLeft: 8, verticalAlign: 'middle' }}>Tenant report</span> : null}{req.property_kind === 'commercial' ? <span className="badge" style={{ marginLeft: 8, verticalAlign: 'middle' }}>Commercial</span> : null}</h1>
        <select value={req.status} onChange={(e) => setStatus(e.target.value)} style={{ width: 'auto' }}>
          {Object.entries(STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
      </div>
      {!['cancelled'].includes(req.status) && <JobSteps req={req} />}
      <div className="card">
        <div className="grid2">
          <div><label>Phone</label><a href={telHref(c.phone)}>{c.phone}</a> {c.phone && <a className="small" href={smsHref(c.phone, `Hi ${first(c.name)}, this is ${settings.business_name}. `)}>(text)</a>} {c.ok_to_text ? <span className="small muted">· OK to text</span> : null}</div>
          <div><label>Email</label>{c.email ? <a href={`mailto:${c.email}`}>{c.email}</a> : '—'}</div>
          <div><label>Address</label><a href={mapHref(`${p.address}, ${p.town || ''}`)} target="_blank" rel="noreferrer">{p.address}{p.town ? ', ' + p.town : ''}{p.state ? ', ' + p.state : ''}</a> <span className="small muted">{p.zip || ''} {p.own_rent || ''}{p.place_id || p.records?.status === 'found' ? ' · ✓ verified' : ''}</span></div>
          <div><label>Prefers</label>{c.contact_method || '—'}</div>
          <div><label>Property</label>{propertyLabel(req) || '—'}</div>
          <div><label>Client is</label>{CLIENT_ROLE_LABEL[clientRole(req)]}{req.client_role ? '' : <span className="small muted"> (guessed)</span>}</div>
          <div><label>Type of work</label>{(req.work_types || []).join(', ') || '—'}</div>
          <div><label>Urgency</label>{/emergency/i.test(req.urgency || '') ? <span className="badge urgent">{req.urgency}</span> : req.urgency || '—'}</div>
        </div>
        <label>Description</label><div style={{ whiteSpace: 'pre-wrap' }}>{req.description}</div>
        <JobSpot req={req} c={c} p={p} settings={settings} />
        <CustomerInfo req={req} c={c} settings={settings} reload={load} />
        <TrackerBox req={req} c={c} settings={settings} />
        <InternalNotes req={req} reload={load} />
      </div>
      {['approved', 'scheduled', 'in_progress', 'completed', 'invoiced'].includes(req.status) && (
        <a className="bigcard thin pdlink" href={`#/project/${req.id}`}>
          <div className="bigmain"><strong>Project dashboard</strong><div className="small muted">Crew, materials, change orders, daily reports, photos, receipts and the money for this job</div></div>
          <span className="btn bigbtn">Open →</span>
        </a>)}
      <ViewAs req={req} />
      <HomeProfile property={p} reload={load} req={req} />
      <PartsSection req={req} property={p} reload={load} />
      <PrepSteps req={req} subs={subs} settings={settings} reload={load} />
      <EstimatesSection req={req} settings={settings} reload={load} />
      <JobsSection req={req} subs={subs} settings={settings} reload={load} />
      <InvoicesSection req={req} settings={settings} reload={load} />
      <details className="card"><summary><h2 style={{ display: 'inline' }}>Activity ({req.activity.length})</h2></summary>
        <div className="timeline">{req.activity.map((a) => <div key={a.id}><strong>{hw(a.event, words(req))}</strong> <span className="muted">· {hw(a.actor, words(req))} · {fmtDateTime(a.created_at)}</span>{a.detail ? <div className="muted">{hw(a.detail, words(req))}</div> : null}</div>)}</div>
      </details>
      <DeleteJob req={req} />
      <PhoneActions req={req} c={c} p={p} />
    </Page>
  );
}

// ---------------- Scope of work (the lines the sub prices) ----------------
const newId = () => (crypto.randomUUID ? crypto.randomUUID() : String(Math.random())).slice(0, 8);
const SCOPE_PRI = { 1: 'P1 Safety', 2: 'P2 Active damage', 3: 'P3 Code', 4: 'P4 Preventive', 5: 'P5 Cosmetic' };
function splitDescription(text) {
  return String(text || '').split(/\n|;|(?:^|\s)\d+[.)]\s|•/).map((x) => x.replace(/^(\d+[.)]\s+|[-*\s]+)/, '').trim()).filter((x) => x.length > 2).slice(0, 30);
}
function ScopeEditor({ req, reload, bare, saveRef }) {
  const [lines, setLines] = useState(Array.isArray(req.scope) ? req.scope : []);
  const [dirty, setDirty] = useState(false);
  const [msg, setMsg] = useState('');
  useEffect(() => { setLines(Array.isArray(req.scope) ? req.scope : []); setDirty(false); }, [req.scope]);
  const change = (next) => { setLines(next); setDirty(true); setMsg(''); };
  const upd = (i, k, v) => change(lines.map((l, j) => (j === i ? { ...l, [k]: v } : l)));
  const save = async () => {
    const num = (v) => (v === '' || v == null ? null : Number(v));
    const clean = lines.map((l) => ({ ...l, title: String(l.title || '').trim(), qty: num(l.qty), hours: TIME_UNITS[l.unit] ? null : num(l.hours), materials: num(l.materials), priority: l.priority ? Number(l.priority) : null })).filter((l) => l.title);
    const { error } = await sb.from('requests').update({ scope: clean }).eq('id', req.id);
    if (error) return setMsg(error.message);
    await logActivity(req.id, 'Scope of work updated', `${clean.length} lines`);
    setMsg('Saved. Subs see these lines on their pricing link.'); setDirty(false); reload();
    return true;
  };
  if (saveRef) saveRef.current = dirty ? save : null;
  const fromDescription = () => {
    const parts = splitDescription(req.description);
    if (!parts.length) return setMsg('Nothing to split in the description.');
    change([...lines, ...parts.map((t) => ({ id: newId(), title: t.slice(0, 200), detail: '', qty: null, unit: '', priority: null }))]);
  };
  const fromInspection = async () => {
    const { data } = await sb.from('inspections').select('ai_items').eq('property_id', req.property_id).in('status', ['ready', 'converted']).order('created_at', { ascending: false }).limit(1);
    const items = data?.[0]?.ai_items?.items || [];
    const pick = items.filter((i) => i.include ?? (!i.licensed_trade_required && (Number(i.priority) || 4) <= 4));
    if (!pick.length) return setMsg(`No inspection work order found for this ${words(req).place}.`);
    change([...lines, ...pick.map((i) => ({ id: newId(), title: `${i.title}${i.location ? ' (' + i.location + ')' : ''}`.slice(0, 200), detail: i.scope_of_work || i.description || '', qty: Number(i.labor_hours) || null, unit: i.labor_hours ? 'hr' : '', priority: Number(i.priority) || null, code_refs: i.code_refs || [] }))]);
  };
  return (
    <div className={bare ? '' : 'card'} id={bare ? undefined : 'step-scope'}>
      <div className="spread">{bare ? <span className="small muted">{lines.length} line{lines.length === 1 ? '' : 's'}</span> : <h2 style={{ margin: 0 }}>Scope of work <span className="small muted" style={{ fontWeight: 400 }}>({lines.length} line{lines.length === 1 ? '' : 's'})</span></h2>}
        {dirty && <button className="btn sm" onClick={save}>Save scope</button>}</div>
      <p className="small muted">Each line shows up on the sub's pricing link with a labor line ready to price and its own "Ask about this line" button. Hours and materials are only for your own estimate. Subs and {words(req).who}s never see them.</p>
      {lines.map((l, i) => (
        <div key={l.id || i} className="scopeblock" style={{ borderWidth: 1 }}>
          <div className="row" style={{ alignItems: 'center' }}>
            <div style={{ flex: '0 0 auto', fontWeight: 800 }}>{i + 1}.</div>
            <div style={{ flex: '5 1 220px' }}><input value={l.title || ''} onChange={(e) => upd(i, 'title', e.target.value)} placeholder="What needs doing" /></div>
            <div style={{ flex: '0 0 40px' }}><button className="link" aria-label="Remove line" onClick={() => change(lines.filter((_, j) => j !== i))}>✕</button></div>
          </div>
          <textarea value={l.detail || ''} onChange={(e) => upd(i, 'detail', e.target.value)} placeholder="Details for the sub (optional): what to do, materials, finish" style={{ minHeight: 50, marginTop: 6 }} />
          <div className="row" style={{ marginTop: 4 }}>
            <div><label>Est. qty</label><input type="number" inputMode="decimal" step="0.25" value={l.qty ?? ''} onChange={(e) => upd(i, 'qty', e.target.value)} /></div>
            <div><label>Unit</label><select aria-label="Unit" value={l.unit || ''} onChange={(e) => upd(i, 'unit', e.target.value)}>
              <option value="">Choose…</option>{UNITS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
              {l.unit && !UNITS.some(([v]) => v === l.unit) && <option value={l.unit}>{l.unit}</option>}</select></div>
            {!TIME_UNITS[l.unit] && <div><label>Labor hours</label><input aria-label="Labor hours" type="number" inputMode="decimal" step="0.25" value={l.hours ?? ''} onChange={(e) => upd(i, 'hours', e.target.value)} placeholder="total" /></div>}
            <div><label>Materials $</label><input aria-label="Materials $" type="number" inputMode="decimal" step="1" value={l.materials ?? ''} onChange={(e) => upd(i, 'materials', e.target.value)} placeholder="your cost" /></div>
            <div><label>Priority</label><select value={l.priority || ''} onChange={(e) => upd(i, 'priority', e.target.value)}><option value="">—</option>{[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{SCOPE_PRI[n]}</option>)}</select></div>
          </div>
          {(l.code_refs || []).length > 0 && <div className="small muted" style={{ marginTop: 4 }}>Code: {l.code_refs.map((c) => c.authority).join(' · ')}</div>}
        </div>))}
      <div className="btns">
        <button className="btn sm alt" onClick={() => change([...lines, { id: newId(), title: '', detail: '', qty: null, unit: '', priority: null }])}>+ Add line</button>
        <button className="btn sm alt" onClick={fromDescription}>Fill from description</button>
        <button className="btn sm alt" onClick={fromInspection}>Fill from inspection</button>
        {dirty && <button className="btn sm" onClick={save}>Save scope</button>}
      </div>
      {msg && <div className={/Saved/.test(msg) ? 'ok' : 'small muted'}>{msg}</div>}
    </div>);
}

// Where this job is on the way from request to a signed estimate. Each step jumps to its section.
function JobSteps({ req }) {
  const est = (req.estimates || []).filter((e) => e.status !== 'void');
  const sent = est.some((e) => ['sent', 'viewed', 'signed', 'declined'].includes(e.status));
  const signed = est.some((e) => e.status === 'signed') || ['approved', 'scheduled', 'in_progress', 'completed', 'invoiced', 'paid', 'closed'].includes(req.status);
  const steps = [
    { label: 'Request', to: 'top', done: true },
    { label: 'Scope', to: 'step-scope', done: (req.scope || []).length > 0 || est.length > 0 },
    { label: 'Sub price', to: 'step-sub', done: (req.assignments || []).some((a) => a.status === 'priced') || est.length > 0 },
    { label: 'Estimate', to: 'step-est', done: sent || signed },
    { label: `${words(req).Who} signs`, to: 'step-est', done: signed },
  ];
  const now = steps.findIndex((x) => !x.done);
  const go = jumpTo;
  return (
    <nav className="jobsteps noprint" aria-label="Job progress">
      {steps.map((x, i) => <button key={x.label} className={x.done ? 'done' : i === now ? 'now' : ''} aria-current={i === now ? 'step' : undefined} onClick={() => go(x.to)}>{x.done ? '✓' : `${i + 1}.`} {x.label}</button>)}
    </nav>);
}

// Jump to a part of the job page. Step cards listen for this so they can open the right step first.
function jumpTo(id) {
  if (id === 'top') return window.scrollTo({ top: 0, behavior: 'smooth' });
  window.dispatchEvent(new CustomEvent('rwt-jobstep', { detail: id }));
  setTimeout(() => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 30);
}

// Before the estimate: write the scope, then get a price (a sub's, or your own rates). One step at a time.
const PREP_STEPS = ['Scope of work', 'Get a price'];
function PrepSteps({ req, subs, settings, reload }) {
  const W = words(req);
  const [step, setStep] = useState((req.scope || []).length ? 1 : 0);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const saveRef = React.useRef(null);
  useEffect(() => {
    const on = (e) => { if (e.detail === 'step-scope') setStep(0); if (e.detail === 'step-sub') setStep(1); };
    window.addEventListener('rwt-jobstep', on);
    return () => window.removeEventListener('rwt-jobstep', on);
  }, []);
  const go = async (to) => {
    setMsg('');
    if (to > step && saveRef.current) { setBusy(true); const ok = await saveRef.current(); setBusy(false); if (!ok) return; }
    if (to > step && !(req.scope || []).length && !saveRef.current) return setMsg('Add at least one scope line first, or skip straight to the estimate below.');
    setStep(to);
  };
  const hasEstimate = req.estimates.some((e) => ['draft', 'sent', 'viewed', 'signed'].includes(e.status));
  const ownPrice = async () => {
    setBusy(true);
    try { await createEstimate(req, settings, null, true); reload(); jumpTo('step-est'); } catch (x) { setMsg(x.message); }
    setBusy(false);
  };
  const lines = req.scope || [];
  const hrs = lines.reduce((t, l) => t + lineHours(l), 0);
  const mat = lines.reduce((t, l) => t + (Number(l.materials) || 0), 0);
  const d = driveFor(settings, req.properties);
  return (
    <div className="card wizard" id="step-scope">
      <span id="step-sub" />
      <h2 style={{ margin: 0 }}>1 · Scope and price</h2>
      <ol className="wizsteps" aria-label="Scope and price steps">
        {PREP_STEPS.map((x, i) => (
          <li key={x}><button type="button" className={'wizstep' + (i === step ? ' on' : '') + (i < step ? ' done' : '')} aria-current={i === step ? 'step' : undefined}
            disabled={busy} onClick={() => go(i)}><span className="n">{i < step ? '✓' : i + 1}</span><span className="t">{x}</span></button></li>))}
      </ol>
      <div className="small muted">Step {step + 1} of {PREP_STEPS.length}</div>
      <h3 style={{ margin: '6px 0 4px' }}>{PREP_STEPS[step]}</h3>
      {step === 0 && <ScopeEditor req={req} reload={reload} bare saveRef={saveRef} />}
      {step === 1 && (<>
        <div className="card soft" style={{ margin: '6px 0 12px' }}>
          <strong>Price it yourself</strong>
          <div className="small" style={{ margin: '4px 0' }}>{lines.length} scope line{lines.length === 1 ? '' : 's'} · {Math.round(hrs * 100) / 100} hr labor · {fmt$(mat)} materials{d ? ` · ${d.miles} mi round trip` : ''}</div>
          <p className="small muted" style={{ margin: '4px 0' }}>Fills the estimate from your Settings: hourly rate, materials markup, trip charge, cost per mile{settings.bill_drive_time ? ', drive time' : ''} and minimum job charge.</p>
          {hasEstimate
            ? <p className="small muted">There's already an estimate below. Use "Fill from scope & my rates" on its first step to redo the lines.</p>
            : <button className="btn sm" disabled={busy || !lines.length} onClick={ownPrice}>Build estimate from scope & my rates →</button>}
        </div>
        <strong>Or get a price from a sub</strong>
        <SubsSection req={req} subs={subs} settings={settings} reload={reload} bare />
      </>)}
      {msg && <div className="err small">{msg}</div>}
      <div className="wiznav">
        {step > 0 ? <button className="btn alt" disabled={busy} onClick={() => go(step - 1)}>← Back</button> : <span />}
        {step < PREP_STEPS.length - 1
          ? <button className="btn" disabled={busy} onClick={() => go(step + 1)}>Next: {PREP_STEPS[step + 1]} →</button>
          : <button className="btn alt" onClick={() => jumpTo('step-est')}>Go to the estimate ↓</button>}
      </div>
    </div>);
}

// What the office should do next on this job, for the phone action bar.
function nextStep(req) {
  const jobs = (req.jobs || []).filter((j) => j.status !== 'cancelled');
  if (jobs.some((j) => j.payout_status === 'submitted')) return { label: 'Check photos & pay sub', to: 'step-job' };
  const open = (req.request_questions || []).filter((x) => !x.answer).length;
  switch (req.status) {
    case 'new': return (req.scope || []).length ? { label: 'Send to a sub', to: 'step-sub' } : { label: 'Write the scope', to: 'step-scope' };
    case 'assigned': return (req.assignments || []).some((a) => a.visit_status === 'requested') ? { label: 'Set visit time', to: 'step-sub' } : open ? { label: 'Answer sub question', to: 'top' } : { label: 'Waiting on sub', to: 'step-sub', quiet: true };
    case 'priced': return { label: 'Send the estimate', to: 'step-est' };
    case 'estimate_sent': return { label: `Waiting on ${words(req).who}`, to: 'step-est', quiet: true };
    case 'approved': return { label: 'Schedule the job', to: 'step-job' };
    case 'scheduled': case 'in_progress': return { label: 'Work order', to: 'step-job', quiet: true };
    case 'completed': return { label: 'Send the invoice', to: 'step-inv' };
    case 'invoiced': return { label: 'Record payment', to: 'step-inv' };
    default: return null;
  }
}
function PhoneActions({ req, c, p }) {
  const n = nextStep(req);
  const go = jumpTo;
  const nav = p.pin_lat != null ? navUrl(p.pin_lat, p.pin_lng) : mapHref(`${p.address || ''}, ${p.town || ''}`);
  return (
    <div className="actionbar noprint">
      {c.phone && <a className="ab" href={telHref(c.phone)}>📞<span>Call</span></a>}
      {c.phone && <a className="ab" href={smsHref(c.phone, `Hi ${first(c.name)}, it's Running With Tools. `)}>💬<span>Text</span></a>}
      <a className="ab" href={nav} target="_blank" rel="noreferrer">📍<span>Go</span></a>
      {n && <button className={'abnext' + (n.quiet ? ' quiet' : '')} onClick={() => go(n.to)}>{n.label} →</button>}
    </div>);
}

// Permanently delete a job and everything attached to it.
function DeleteJob({ req }) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const paid = (req.invoices || []).flatMap((v) => v.payments || []).reduce((t, x) => t + Number(x.amount || 0), 0);
  const signed = (req.estimates || []).some((e) => e.status === 'signed');
  const parts = [
    req.assignments?.length && `${req.assignments.length} sub link${req.assignments.length > 1 ? 's' : ''}`,
    req.estimates?.length && `${req.estimates.length} estimate${req.estimates.length > 1 ? 's' : ''}${signed ? ' (incl. a signed one)' : ''}`,
    req.jobs?.length && `${req.jobs.length} work order${req.jobs.length > 1 ? 's' : ''} and photos`,
    req.invoices?.length && `${req.invoices.length} invoice${req.invoices.length > 1 ? 's' : ''}`,
    paid > 0 && `${fmt$(paid)} in recorded payments`,
    `${words(req).who} photos, questions and the activity log`,
  ].filter(Boolean);
  const del = async () => {
    setErr(''); setBusy(true);
    try {
      const { data: paths, error } = await sb.rpc('delete_request', { rid: req.id });
      if (error) throw new Error(error.message);
      if (paths?.length) await sb.storage.from('docs').remove(paths);
      window.location.hash = '/';
    } catch (x) { setErr(x.message); setBusy(false); }
  };
  if (!open) return <div className="btns noprint" style={{ marginTop: 24 }}><button className="btn sm danger" onClick={() => setOpen(true)}>Delete this job…</button></div>;
  return (
    <div className="card noprint" style={{ borderColor: '#b00020', borderWidth: 2 }}>
      <h2>Delete job #{req.number}?</h2>
      <p>This permanently removes the job and: {parts.join(', ')}. Links sent to the {words(req).who} and sub stop working. This can't be undone.</p>
      <p className="small muted">The {words(req).who}, their address and {words(req).place} records stay. To keep a record instead, set the status to Cancelled.</p>
      {(paid > 0 || signed) && <div className="err">This job has {paid > 0 ? 'payments recorded' : 'a signed estimate'}. You'll lose that record. Consider Cancelled instead.</div>}
      <label>Type the job number ({req.number}) to confirm</label>
      <input value={typed} onChange={(e) => setTyped(e.target.value)} inputMode="numeric" style={{ maxWidth: 160 }} />
      {err && <div className="err">{err}</div>}
      <div className="btns">
        <button className="btn danger" disabled={busy || typed.trim() !== String(req.number)} onClick={del}>{busy ? 'Deleting…' : 'Delete permanently'}</button>
        <button className="btn alt" onClick={() => { setOpen(false); setTyped(''); }}>Keep it</button>
      </div>
    </div>);
}

function JobSpot({ req, c, p, settings }) {
  const [show, setShow] = useState(p.pin_lat != null);
  const pt = p.pin_lat != null ? { lat: p.pin_lat, lng: p.pin_lng } : p.lat != null ? { lat: p.lat, lng: p.lng } : null;
  const url = req.track_token ? link(`/track/${req.track_token}`) : '';
  const ask = `Hi ${first(c.name)}, it's ${settings.business_name}. Could you drop a pin on the exact spot for job #${req.number} (driveway or door you want us at)? Takes 10 seconds: ${url}`;
  return (<>
    <label>Location</label>
    <div className="small">
      {p.pin_lat != null ? <strong>✓ {words(req).Who} confirmed the spot</strong> : pt ? <span className="muted">Approximate, from the address</span> : <span className="muted">Not on the map yet. It's placed when a sub or the {words(req).who} opens their link.</span>}
      {pt && <> · <a href={navUrl(pt.lat, pt.lng)} target="_blank" rel="noreferrer">Navigate</a> · <button className="link small" onClick={() => setShow(!show)}>{show ? 'hide map' : 'show map'}</button></>}
      {p.pin_lat == null && url && c.phone && <> · <a href={smsHref(c.phone, ask)}>Ask them to drop a pin</a></>}
    </div>
    {p.pin_note && <div className="small"><strong>Their note:</strong> {p.pin_note}</div>}
    {show && pt && <SpotMap lat={pt.lat} lng={pt.lng} height={220} />}
  </>);
}

// Photos, job-type answers and sub questions that came in from the homeowner.
function CustomerInfo({ req, c, settings, reload }) {
  const W = words(req);
  const [media, setMedia] = useState([]);
  const [editing, setEditing] = useState(false);
  const [answers, setAnswers] = useState(req.answers || {});
  const [reply, setReply] = useState({});
  useEffect(() => {
    (async () => {
      const { data: docs } = await sb.from('documents').select('id, storage_path, mime, created_at').eq('request_id', req.id).is('job_id', null).like('storage_path', '%/req-%').order('created_at');
      if (!docs?.length) return setMedia([]);
      const { data } = await sb.storage.from('docs').createSignedUrls(docs.map((x) => x.storage_path), 3600);
      setMedia(docs.map((x, i) => ({ id: x.id, mime: x.mime, url: data?.[i]?.signedUrl })));
    })();
  }, [req.id]);
  const qs = [...(req.request_questions || [])].sort((a, b) => a.created_at.localeCompare(b.created_at));
  const open = qs.filter((x) => !x.answer);
  const subName = (aid) => (req.assignments || []).find((a) => a.id === aid)?.subcontractors?.name || 'Sub';
  const trackUrl = req.track_token ? link(`/track/${req.track_token}`) : '';
  const nudge = `Hi ${first(c.name)}, it's ${settings.business_name}. Our tech has a quick question about job #${req.number} so we can price it right: "${open[0]?.question || ''}" You can answer here: ${trackUrl}`;
  const answerFor = async (x) => {
    const a = (reply[x.id] || '').trim();
    if (!a) return;
    await sb.from('request_questions').update({ answer: a, answered_by: 'office', answered_at: new Date().toISOString() }).eq('id', x.id);
    await logActivity(req.id, `Office answered a question for the ${W.who}`, `${x.question.slice(0, 80)} → ${a.slice(0, 120)}`);
    reload();
  };
  const saveAnswers = async () => {
    await sb.from('requests').update({ answers }).eq('id', req.id);
    await logActivity(req.id, 'Job questions updated by office');
    setEditing(false); reload();
  };
  const hasAnswers = Object.values(req.answers || {}).some(Boolean);
  return (<>
    <label>Job questions {!editing && <button className="link small" onClick={() => { setAnswers(req.answers || {}); setEditing(true); }}>{hasAnswers ? 'edit' : 'fill in (phone/website requests)'}</button>}</label>
    {!editing ? (hasAnswers ? <AnswerList answers={req.answers} /> : <div className="small muted">No answers yet. The {W.who} can answer from their tracker.</div>) : (<>
      <QuestionBlock sets={questionsFor(req.work_types, req.description)} answers={answers} onChange={setAnswers} />
      <div className="btns"><button className="btn sm" onClick={saveAnswers}>Save answers</button><button className="btn sm alt" onClick={() => setEditing(false)}>Cancel</button></div>
    </>)}
    <label>{W.Who} photos &amp; videos ({media.length})</label>
    {media.length ? <MediaGrid media={media} /> : <div className="small muted">None yet. They can add them from their tracker link.</div>}
    {qs.length > 0 && (<>
      <label>Questions from the sub {open.length > 0 && <span className="badge urgent">{open.length} waiting</span>}</label>
      {qs.map((x) => (
        <div key={x.id} style={{ borderTop: '1px solid #eee', padding: '6px 0' }}>
          <div><strong>{subName(x.assignment_id)}:</strong> {x.question}</div>
          {x.answer ? <div className="small">→ {x.answer} <span className="muted">({x.answered_by === 'office' ? 'answered by office' : 'customer'}{x.answered_at ? ', ' + fmtDateTime(x.answered_at) : ''})</span></div> : (
            <div className="row" style={{ alignItems: 'flex-end' }}>
              <div style={{ flex: '3 1 240px' }}><input value={reply[x.id] || ''} onChange={(e) => setReply({ ...reply, [x.id]: e.target.value })} placeholder="They called? Type their answer here" /></div>
              <div style={{ flex: '0 0 auto' }}><button className="btn sm alt" onClick={() => answerFor(x)}>Answer for them</button></div>
            </div>)}
        </div>))}
      {open.length > 0 && c.phone && trackUrl && <div className="btns"><a className="btn sm" href={smsHref(c.phone, nudge)}>Text {first(c.name)} a nudge</a><a className="btn sm alt" href={telHref(c.phone)}>Call</a></div>}
    </>)}
  </>);
}

function TrackerBox({ req, c, settings }) {
  const [open, setOpen] = useState(false);
  if (!req.track_token) return null;
  const url = link(`/track/${req.track_token}`);
  const visiting = ['new', 'assigned', 'priced'].includes(req.status) && (req.assignments || []).some((x) => ['requested', 'customer_choosing', 'confirmed'].includes(x.visit_status) && !['declined', 'withdrawn'].includes(x.status));
  const stage = visiting ? 'visit' : { new: 'received', assigned: 'preparing', priced: 'preparing', estimate_sent: 'estimate_ready', approved: 'approved', scheduled: 'scheduled', in_progress: 'in_progress', completed: 'complete', invoiced: 'complete', paid: 'paid', closed: 'paid', cancelled: 'cancelled' }[req.status];
  const text = `Hi ${first(c.name)}, it's ${settings.business_name}. You can follow your job #${req.number} here anytime: ${url}`;
  return (<>
    <label>{words(req).Who} job tracker</label>
    <div className="small">They see: <strong>{CUSTOMER_STAGE[stage]}</strong>
      {' '}<button className="link small" onClick={() => setOpen(!open)}>{open ? 'hide link' : 'send tracker link'}</button></div>
    {open && <SendBox url={url} phone={c.phone} email={c.email} smsText={text} subject={`Your job #${req.number} with ${settings.business_name}`} />}
  </>);
}

function InternalNotes({ req, reload }) {
  const [v, setV] = useState(req.internal_notes || '');
  const [saved, setSaved] = useState(false);
  return (<>
    <label>Internal notes (only you see these)</label>
    <textarea value={v} onChange={(e) => { setV(e.target.value); setSaved(false); }} />
    <div className="btns"><button className="btn sm alt" onClick={async () => { await sb.from('requests').update({ internal_notes: v }).eq('id', req.id); setSaved(true); reload(); }}>{saved ? 'Saved' : 'Save notes'}</button></div>
  </>);
}

// ----- Right part, first trip -----
function PartsSection({ req, property, reload }) {
  const [list, setList] = useState(Array.isArray(req.parts) ? req.parts : []);
  const [item, setItem] = useState('');
  const [saved, setSaved] = useState('');
  useEffect(() => setList(Array.isArray(req.parts) ? req.parts : []), [req.parts]);
  const sugg = suggestParts(property, req);
  const save = async (next) => {
    setList(next);
    const { error } = await sb.from('requests').update({ parts: next }).eq('id', req.id);
    setSaved(error ? error.message : 'Saved — shows on the work order.');
  };
  const add = (p) => save([...list, { item: p.item, model: p.model || '', qty: p.qty || 1, have: false }]);
  const has = (label) => list.some((x) => x.item === label);
  return (
    <div className="card">
      <h2>Parts to bring</h2>
      {sugg.length > 0 ? (<>
        <p className="small muted">Matched from this {words(req).place}'s profile and the job description:</p>
        {sugg.map((g, k) => (
          <div key={k} className="spread" style={{ padding: '6px 0', borderBottom: '1px solid #eee' }}>
            <span><strong>{g.label}</strong> <span className="small">{g.detail}</span></span>
            <span className="btns" style={{ marginTop: 0 }}>
              {g.search && <a className="btn sm alt" href={g.search} target="_blank" rel="noreferrer">Find parts</a>}
              <button className="btn sm alt" disabled={has(g.label)} onClick={() => add({ item: g.label, model: [g.brand, g.model || g.detail].filter(Boolean).join(' ') })}>{has(g.label) ? 'Added' : '+ List'}</button>
            </span>
          </div>))}
      </>) : <p className="small muted">No appliance, filter or paint details on file match this job yet. Add model numbers in the {words(req).place} profile (or ask the {words(req).who} to add them in their portal) and matches show up here.</p>}
      <h3 style={{ marginTop: 14 }}>Parts list</h3>
      {list.length ? (<table className="items"><tbody>{list.map((x, k) => (
        <tr key={k}>
          <td><input type="checkbox" checked={!!x.have} onChange={(e) => save(list.map((y, j) => (j === k ? { ...y, have: e.target.checked } : y)))} title="Have it / picked up" /></td>
          <td style={{ textDecoration: x.have ? 'line-through' : 'none' }}>{x.item}{x.model ? <div className="small muted">{x.model}</div> : null}</td>
          <td style={{ width: 70 }}><input type="number" min="1" value={x.qty} onChange={(e) => setList(list.map((y, j) => (j === k ? { ...y, qty: e.target.value } : y)))} onBlur={() => save(list)} /></td>
          <td className="num">{x.model && <a className="small" href={partsSearchUrl('', x.model, x.item)} target="_blank" rel="noreferrer">find</a>} <button className="link small" onClick={() => save(list.filter((_, j) => j !== k))}>remove</button></td>
        </tr>))}</tbody></table>) : <p className="small muted">Nothing on the list yet.</p>}
      <div className="row" style={{ marginTop: 8 }}>
        <input placeholder="Add a part (e.g. Moen 1225 cartridge)" value={item} onChange={(e) => setItem(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && item.trim()) { add({ item: item.trim() }); setItem(''); } }} />
        <button className="btn sm" style={{ flex: '0 0 auto' }} disabled={!item.trim()} onClick={() => { add({ item: item.trim() }); setItem(''); }}>Add</button>
      </div>
      {saved && <div className="small muted" style={{ marginTop: 6 }}>{saved}</div>}
    </div>
  );
}

const PROFILE_FIELDS = [['home_type', 'Home type'], ['stories', 'Stories'], ['year_built', 'Year built'], ['features', 'Basement / crawl / attic / garage'],
  ['water_heater', 'Water heater (type / age)'], ['hvac', 'HVAC (age)'], ['filter_size', 'HVAC filter size'], ['roof_age', 'Roof age'],
  ['water_sewer', 'Water / sewer'], ['shutoffs', 'Shutoffs & panel location'], ['landlord_contact', 'Landlord contact'], ['access_notes', 'Access notes']];

function HomeProfile({ property, reload, req }) {
  const W = words(req);
  const fields = W.commercial ? PROFILE_FIELDS.map(([k, l]) => [k, k === 'home_type' ? 'Building type' : k === 'features' ? 'Basement / crawl / attic / loading dock' : l]) : PROFILE_FIELDS;
  const [open, setOpen] = useState(false);
  const [f, setF] = useState(property);
  useEffect(() => setF(property), [property]);
  const filled = PROFILE_FIELDS.filter(([k]) => property[k]).length;
  if (!property.id) return null;
  return (
    <div className="card">
      <div className="spread"><h2 style={{ margin: 0 }}>{W.commercial ? 'Property' : 'Home'} profile</h2><button className="link" onClick={() => setOpen((o) => !o)}>{open ? 'Close' : `Edit (${filled}/${PROFILE_FIELDS.length} filled)`}</button></div>
      {(property.nickname || property.tenant_name) && <div className="small" style={{ marginTop: 6 }}>{property.nickname ? <strong>{property.nickname}</strong> : null}{property.tenant_name ? ` · Tenant: ${property.tenant_name}${property.tenant_phone ? ' ' + property.tenant_phone : ''}` : ''}</div>}
      {(Array.isArray(property.appliances) && property.appliances.length > 0) && <div className="small" style={{ marginTop: 6 }}><strong>Appliances:</strong> {property.appliances.map((a) => [a.item, a.brand, a.model].filter(Boolean).join(' ')).join(' · ')}</div>}
      {(Array.isArray(property.paint_colors) && property.paint_colors.length > 0) && <div className="small" style={{ marginTop: 4 }}><strong>Paint:</strong> {property.paint_colors.map((c) => `${c.room || ''}: ${[c.brand, c.color, c.sheen].filter(Boolean).join(' ')}`).join(' · ')}</div>}
      <CountyFacts property={property} reload={reload} />
      {open && (<>
        <div className="grid2">{fields.map(([k, label]) => <div key={k}><label>{label}</label><input value={f[k] || ''} onChange={(e) => setF((x) => ({ ...x, [k]: e.target.value }))} /></div>)}</div>
        <div className="btns"><button className="btn sm" onClick={async () => {
          const patch = Object.fromEntries(PROFILE_FIELDS.map(([k]) => [k, f[k] || null]));
          await sb.from('properties').update(patch).eq('id', property.id); setOpen(false); reload();
        }}>Save {W.commercial ? 'property' : 'home'} profile</button></div>
      </>)}
    </div>
  );
}

// Open the homeowner's and sub's pages exactly as they see them (preview mode: read-only, nothing marked seen)
function ViewAs({ req }) {
  const pv = (path) => `${appBase()}#${path}?preview=1`;
  const cust = [], sub = [];
  const tenant = req.source === 'tenant report';
  if (req.track_token) cust.push([tenant ? 'Tenant job tracker' : 'Job tracker', pv(`/track/${req.track_token}`)]);
  req.estimates.filter((e) => e.status !== 'void').forEach((e) => cust.push([`Estimate #${e.number}${e.status === 'draft' ? ' (draft)' : ''}`, pv(`/e/${e.token}`)]));
  req.invoices.filter((v) => v.status !== 'void').forEach((v) => cust.push([`${v.kind === 'deposit' ? 'Deposit' : 'Invoice'} #${v.number}${v.status === 'draft' ? ' (draft)' : ''}`, pv(`/i/${v.token}`)]));
  const boards = new Map();
  req.assignments.filter((a) => a.status !== 'withdrawn').forEach((a) => {
    sub.push([`${a.subcontractors?.name || 'Sub'}: pricing page`, pv(`/s/${a.token}`)]);
    if (a.subcontractors?.portal_token) boards.set(a.subcontractors.portal_token, a.subcontractors.name);
  });
  req.jobs.filter((j) => j.status !== 'cancelled').forEach((j) => sub.push([`${j.subcontractors?.name || 'Crew'}: work order`, pv(`/w/${j.token}`)]));
  boards.forEach((name, t) => sub.push([`${name}: job board`, pv(`/sub/${t}`)]));
  const Row = ({ label, list, none }) => (
    <div style={{ marginTop: 10 }}><div className="small muted" style={{ fontWeight: 700 }}>{label}</div>
      {list.length ? <div className="btns" style={{ marginTop: 6 }}>{list.map(([t, href]) => <a key={href} className="btn sm alt" href={href} target="_blank" rel="noopener noreferrer">{t} ↗</a>)}</div>
        : <div className="small muted">{none}</div>}</div>);
  return (
    <details className="card noprint">
      <summary><strong>See what they see</strong> <span className="small muted">open the {words(req).whos} and sub's pages exactly as they look</span></summary>
      <p className="small muted" style={{ margin: '8px 0 0' }}>Opens in a new tab, read-only. Nothing is marked as seen, and their buttons are turned off. Drafts show too, so you can check before sending.</p>
      <Row label={tenant ? 'Tenant / landlord' : words(req).Who} list={cust} none="Nothing to show yet." />
      <Row label="Sub" list={sub} none="No sub on this job yet." />
    </details>);
}

// County record facts (filled automatically when the address is saved)
function CountyFacts({ property: p, reload }) {
  const [busy, setBusy] = useState(false);
  const st = p.records?.status;
  const refresh = async () => {
    setBusy(true);
    try { const { error } = await sb.rpc('refresh_property_records', { pid: p.id }); if (error) throw error; await new Promise((r) => setTimeout(r, 6000)); reload(); } catch { /* shown below */ }
    setBusy(false);
  };
  const baths = p.baths ? `${Number(p.baths)} full${Number(p.half_baths) ? ` + ${Number(p.half_baths)} half` : ''} bath` : '';
  const facts = [p.year_built && `Built ${p.year_built}`, p.sqft && `${Number(p.sqft).toLocaleString()} sq ft`, p.stories && `${p.stories} stor${p.stories === '1' ? 'y' : 'ies'}`, baths, p.acres && `${p.acres} acres`].filter(Boolean);
  return (
    <div className="small" style={{ marginTop: 8 }}>
      {st === 'found' ? (<>
        <div><strong>County record:</strong> {facts.join(' · ') || '—'}</div>
        <div className="muted">{[p.jurisdiction, p.county, p.flood_zone && `Flood zone ${p.flood_zone}`, p.owner_occupied && 'Owner-occupied (legal residence)', p.parcel_id && `Parcel ${p.parcel_id}`].filter(Boolean).join(' · ')}</div>
      </>) : <span className="muted">{st === 'not found' ? 'No county record found for this address.' : st === 'several matches' ? 'Several county records match this street; fix the address to pick one.' : busy ? '' : 'County record not looked up yet.'}</span>}
      {' '}<button className="link small" disabled={busy} onClick={refresh}>{busy ? 'Looking up…' : st ? 'Refresh' : 'Look it up'}</button>
    </div>
  );
}

// ----- Step 2: send to a sub -----
function SubsSection({ req, subs, settings, reload, bare }) {
  const [subId, setSubId] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const p = req.properties || {};
  const spot = p.pin_lat != null ? { lat: p.pin_lat, lng: p.pin_lng } : p.lat != null ? { lat: p.lat, lng: p.lng } : null;
  const picked = subs.find((s) => s.id === subId);
  const pitch = (s, url) => `Hi ${first(s.name)}, new job for pricing from ${settings.business_name}: #${req.number}, ${(req.work_types || []).join(', ') || 'handyman work'} in ${req.properties?.town || 'the area'}.${msg ? ' Note: ' + msg : ''} Details and price form: ${url}`;
  // Create the sub's link, then open a text or email to them right away.
  const assign = async (how) => {
    if (!picked) return;
    setBusy(true);
    try {
      const existing = req.assignments.find((x) => x.sub_id === picked.id && !['withdrawn', 'declined'].includes(x.status));
      const a = existing || await q(sb.from('assignments').insert({ request_id: req.id, sub_id: picked.id, message: msg || null }).select('id, token').single());
      if (!existing) {
        if (req.status === 'new') await sb.from('requests').update({ status: 'assigned' }).eq('id', req.id);
        await logActivity(req.id, 'Sent to sub for pricing', `${picked.name}${how ? ' by ' + how : ''}`);
      }
      const url = link(`/s/${a.token}`);
      if (how === 'text') window.location.href = smsHref(picked.phone, pitch(picked, url));
      if (how === 'email') window.location.href = mailHref(picked.email, `Job #${req.number} for pricing`, pitch(picked, url));
      setSubId(''); setMsg('');
    } catch (x) { window.alert(x.message); }
    setBusy(false); reload();
  };
  return (
    <div className={bare ? '' : 'card'} id={bare ? undefined : 'step-sub'}>
      {!bare && <h2>1 · Get a price from a sub</h2>}
      {req.assignments.map((a) => {
        const url = link(`/s/${a.token}`);
        const total = lineTotal(a.sub_price_items, 'unit_cost');
        const s = a.subcontractors;
        const text = `Hi ${first(s.name)}, new job for pricing from ${settings.business_name}: #${req.number}, ${(req.work_types || []).join(', ') || 'handyman work'} in ${req.properties?.town || 'the area'}. Details and price form: ${url}`;
        return (
          <div key={a.id} style={{ borderTop: '1px solid #ddd', paddingTop: 10, marginTop: 10 }}>
            <div className="spread"><strong>{s.name}{s.company ? ` (${s.company})` : ''}</strong><span className="badge">{a.status}</span></div>
            {a.travel_miles != null && <div className="small muted">🚗 {Number(a.travel_miles)} mi · {a.travel_minutes} min each way from {first(s.name)}'s start</div>}
            {a.status === 'priced' && (<>
              <table className="small"><tbody>{a.sub_price_items.sort((x, y) => x.sort - y.sort).map((i) => <tr key={i.id}><td>{i.kind}</td><td>{i.description}</td><td className="num">{Number(i.qty)} {i.unit || ''}</td><td className="num">{fmt$(i.qty * i.unit_cost)}</td></tr>)}</tbody></table>
              <div className="spread"><span className="small muted">{a.sub_days_estimate ? `Time: ${a.sub_days_estimate}` : ''}</span><strong>Sub cost: {fmt$(total)}</strong></div>
              {a.sub_notes && <div className="small" style={{ whiteSpace: 'pre-wrap' }}>Notes: {a.sub_notes}</div>}
            </>)}
            {a.status === 'declined' && a.sub_notes && <div className="small muted">Reason: {a.sub_notes}</div>}
            <VisitBox a={a} req={req} settings={settings} reload={reload} />
            {['sent', 'viewed'].includes(a.status) && <SendBox url={url} phone={s.phone} email={s.email} smsText={text} subject={`Job #${req.number} for pricing`} />}
            {a.status !== 'withdrawn' && <div className="btns"><button className="btn sm alt" onClick={async () => { if (window.confirm('Withdraw this job from the sub? Their link will stop working.')) { await sb.from('assignments').update({ status: 'withdrawn' }).eq('id', a.id); reload(); } }}>Withdraw</button></div>}
          </div>);
      })}
      {subs.length ? (
        <div style={{ marginTop: 12 }}>
          <div className="row">
            <div><label>Send to</label><select value={subId} onChange={(e) => setSubId(e.target.value)}><option value="">Choose a sub…</option>{[...subs].map((s) => ({ s, mi: crowMiles(s.home_lat != null ? { lat: s.home_lat, lng: s.home_lng } : null, spot) })).sort((x, y) => (x.mi ?? 1e9) - (y.mi ?? 1e9)).map(({ s, mi }) => <option key={s.id} value={s.id}>{s.name}{s.trades ? ` (${s.trades})` : ''}{mi != null ? ` · ~${Math.round(mi * 1.25)} mi away` : ''}</option>)}</select></div>
            <div style={{ flex: '2 1 260px' }}><label>Note to the sub (optional)</label><input value={msg} onChange={(e) => setMsg(e.target.value)} placeholder={`e.g. ${words(req).Who} is ${words(req).onsite} after 3pm`} /></div>
          </div>
          <div className="btns">
            {picked?.phone && <button className="btn" disabled={busy} onClick={() => assign('text')}>Text it to {first(picked.name)} →</button>}
            {picked?.email && <button className={'btn' + (picked?.phone ? ' alt' : '')} disabled={busy} onClick={() => assign('email')}>Email it</button>}
            <button className="btn sm alt" disabled={!subId || busy} onClick={() => assign(null)}>Just create the link</button>
          </div>
          {picked && !picked.phone && !picked.email && <p className="small muted">No phone or email on file for {picked.name}. Add one on the <a href="#/subs">Subs page</a>, or create the link and copy it.</p>}
        </div>) : <p className="muted">Add your subs on the <a href="#/subs">Subs page</a> first.</p>}
      {!bare && <p className="small muted">Or skip this and write the estimate yourself below.</p>}
    </div>
  );
}

// ----- estimate visit (sub wants to see the job before pricing) -----
function VisitBox({ a, req, settings, reload }) {
  if (!a.visit_status || ['cancelled', 'done'].includes(a.visit_status) || ['declined', 'withdrawn'].includes(a.status)) return null;
  const c = req.customers, s = a.subcontractors;
  const opts = Array.isArray(a.visit_options) ? a.visit_options : [];
  const trackUrl = req.track_token ? link(`/track/${req.track_token}`) : '';
  const confirm = async (o) => {
    await sb.from('assignments').update({ visit_status: 'confirmed', visit_date: o.date, visit_window: o.window, visit_confirmed_at: new Date().toISOString() }).eq('id', a.id);
    await logActivity(req.id, 'Estimate visit confirmed', `${o.date} ${o.window} · ${s.name}`); reload();
  };
  const set = async (patch, ev) => { await sb.from('assignments').update(patch).eq('id', a.id); await logActivity(req.id, ev, s.name); reload(); };
  return (
    <div className="card soft" style={{ marginTop: 8 }}>
      <strong>Estimate visit</strong>
      {a.visit_status === 'requested' && (<>
        <div className="small">{s.name} wants to see the job before pricing. Their open times:{a.visit_note ? ` (${a.visit_note})` : ''}</div>
        <div className="btns">{opts.map((o, k) => <button key={k} className="btn sm" onClick={() => confirm(o)}>Confirm {fmtVisit(o.date, o.window)}</button>)}</div>
        <div className="btns"><button className="btn sm alt" onClick={() => set({ visit_status: 'customer_choosing' }, 'Visit times sent to customer')}>Let the {words(req).who} pick (on their tracker)</button></div>
      </>)}
      {a.visit_status === 'customer_choosing' && (<>
        <div className="small">Waiting for {first(c.name)} to pick one of: {opts.map((o) => fmtVisit(o.date, o.window)).join(' · ')}</div>
        {trackUrl && <div className="btns"><a className="btn sm" href={smsHref(c.phone, `Hi ${first(c.name)}, it's ${settings.business_name}. Please pick a time for your free estimate visit here: ${trackUrl}`)}>Text {first(c.name)} the tracker</a></div>}
        <div className="btns">{opts.map((o, k) => <button key={k} className="btn sm alt" onClick={() => confirm(o)}>They called: {fmtVisit(o.date, o.window)}</button>)}</div>
      </>)}
      {a.visit_status === 'confirmed' && (<>
        <div><strong>{fmtVisit(a.visit_date, a.visit_window)}</strong> · {s.name}</div>
        <div className="btns">
          {s.phone && <a className="btn sm" href={smsHref(s.phone, `Hi ${first(s.name)}, estimate visit for job #${req.number} is confirmed: ${fmtVisit(a.visit_date, a.visit_window)} at ${req.properties?.address || ''}${req.properties?.town ? ', ' + req.properties.town : ''}. Price it on the same link afterwards: ${link('/s/' + a.token)}`)}>Text {first(s.name)}</a>}
          {c.phone && <a className="btn sm alt" href={smsHref(c.phone, `Hi ${first(c.name)}, it's ${settings.business_name}. Your free estimate visit is set for ${fmtVisit(a.visit_date, a.visit_window)}.${trackUrl ? ' Track your job: ' + trackUrl : ''}`)}>Text {first(c.name)}</a>}
          <button className="btn sm alt" onClick={() => set({ visit_status: 'done' }, 'Estimate visit done')}>Mark visit done</button>
          <button className="btn sm alt" onClick={() => set({ visit_status: 'requested', visit_date: null, visit_window: null }, 'Estimate visit reopened')}>Change time</button>
        </div>
      </>)}
    </div>
  );
}

// ----- Step 3: estimate -----
// Make a draft estimate: from a sub's price, from the scope and your rates, or blank.
async function createEstimate(req, settings, assignment, fromScope) {
  const valid = new Date(); valid.setDate(valid.getDate() + Number(settings.estimate_valid_days || 30));
  const e = await q(sb.from('estimates').insert({
    request_id: req.id, assignment_id: assignment?.id || null,
    scope_text: Array.isArray(req.scope) && req.scope.length ? req.scope.map((l, i) => `${i + 1}. ${l.title}`).join('\n') : req.description,
    markup_pct: settings.default_markup_pct, tax_rate_pct: settings.tax_rate_pct, deposit_pct: settings.default_deposit_pct,
    agreement_text: agreementFor(req, settings), valid_until: valid.toISOString().slice(0, 10),
  }).select('id').single());
  const m = 1 + Number(settings.default_markup_pct) / 100;
  let items;
  if (assignment) {
    items = assignment.sub_price_items.sort((x, y) => x.sort - y.sort).map((i, k) => ({
      estimate_id: e.id, sort: k, kind: i.kind, description: i.description, qty: i.qty, unit: i.unit, unit_cost: i.unit_cost, unit_price: round2(i.unit_cost * m),
    }));
  } else if (fromScope) {
    items = buildFromScope(req.scope, settings, req.properties).items.map((i, k) => ({ estimate_id: e.id, sort: k, ...i }));
  }
  if (!items?.length) items = [{ estimate_id: e.id, sort: 0, ...blankEstItem() }];
  await q(sb.from('estimate_items').insert(items));
  await logActivity(req.id, 'Estimate drafted', assignment ? `from ${assignment.subcontractors.name}'s price` : fromScope ? 'from scope and your rates' : 'blank');
}

function EstimatesSection({ req, settings, reload }) {
  const [busy, setBusy] = useState(false);
  const priced = req.assignments.filter((a) => a.status === 'priced');
  const create = async (assignment, fromScope) => {
    setBusy(true);
    try { await createEstimate(req, settings, assignment, fromScope); } catch (x) { window.alert(x.message); }
    setBusy(false); reload();
  };
  const hasScope = (req.scope || []).length > 0;
  return (
    <div className="card" id="step-est">
      <h2>2 · Estimate to {words(req).who}</h2>
      {req.estimates.map((e) => <EstimateEditor key={e.id} est={e} req={req} settings={settings} reload={reload} />)}
      {!req.estimates.some((e) => ['draft', 'sent', 'viewed', 'signed'].includes(e.status)) && (<>
        <p className="small muted">Pick where the price comes from. Then go step by step: price lines, tax and deposit, scope, agreement, review and send.</p>
        <div className="btns">
          {hasScope && <button className="btn sm" disabled={busy} onClick={() => create(null, true)}>Build from scope & my rates</button>}
          {priced.map((a) => <button key={a.id} className="btn sm" disabled={busy} onClick={() => create(a)}>Build from {a.subcontractors.name}'s price ({fmt$(lineTotal(a.sub_price_items, 'unit_cost'))})</button>)}
          <button className="btn sm alt" disabled={busy} onClick={() => create(null)}>Start a blank estimate</button>
        </div></>)}
    </div>
  );
}

// The steps of building a draft estimate. Next saves the draft, so nothing is lost between steps.
const EST_STEPS = ['Price lines', 'Tax & deposit', 'Scope', 'Agreement', 'Review & send'];

function EstimateEditor({ est, req, settings, reload }) {
  const W = words(req);
  const locked = !['draft'].includes(est.status);
  const [f, setF] = useState(est);
  const [items, setItems] = useState(est.estimate_items.length ? est.estimate_items : [blankEstItem()]);
  const [busy, setBusy] = useState(false);
  const [showAgreement, setShowAgreement] = useState(false);
  const [msg, setMsg] = useState('');
  const [step, setStep] = useState(0);
  useEffect(() => { setF(est); setItems(est.estimate_items.length ? est.estimate_items : [blankEstItem()]); }, [est]);
  const upd = (i, k, v) => setItems((x) => x.map((it, j) => (j === i ? { ...it, [k]: v } : it)));
  const cost = lineTotal(items, 'unit_cost');
  const t = totalsFor(items, f.tax_rate_pct);
  const profit = round2(t.subtotal - cost);
  const applyMarkup = () => { const m = 1 + Number(f.markup_pct) / 100; setItems((x) => x.map((i) => ({ ...i, unit_price: round2(Number(i.unit_cost) * m) }))); };
  const priced = items.filter((i) => i.description && Number(i.unit_price) > 0);
  const [notes, setNotes] = useState([]);
  const refill = () => {
    const hasLines = items.some((i) => i.description);
    if (hasLines && !window.confirm('Replace these price lines with ones worked out from the scope and your rates?')) return;
    const b = buildFromScope(req.scope, settings, req.properties);
    setItems(b.items.length ? b.items : [blankEstItem()]);
    setNotes(b.notes);
  };

  const save = async () => {
    await q(sb.from('estimates').update({
      scope_text: f.scope_text, markup_pct: f.markup_pct || 0, tax_rate_pct: f.tax_rate_pct || 0, deposit_pct: f.deposit_pct || 0,
      valid_until: f.valid_until || null, agreement_text: f.agreement_text,
    }).eq('id', est.id));
    await q(sb.from('estimate_items').delete().eq('estimate_id', est.id));
    const rows = items.filter((i) => i.description).map((i, k) => ({
      estimate_id: est.id, sort: k, kind: i.kind, description: i.description, qty: Number(i.qty) || 1, unit: i.unit || null,
      unit_cost: Number(i.unit_cost) || 0, unit_price: Number(i.unit_price) || 0, taxable: !!i.taxable,
    }));
    if (rows.length) await q(sb.from('estimate_items').insert(rows));
  };
  const doSave = async () => { setBusy(true); try { await save(); setMsg('Saved.'); reload(); } catch (e) { setMsg(e.message); } setBusy(false); };
  // Move between steps. Going forward saves the draft first; the first step needs a priced line.
  const go = async (to) => {
    setMsg('');
    if (to > step && step === 0 && !priced.length) return setMsg('Add at least one line with a description and a price first.');
    if (to > step) {
      setBusy(true);
      try { await save(); } catch (e) { setBusy(false); return setMsg(e.message); }
      setBusy(false);
    }
    setStep(to);
  };
  const send = async () => {
    if (!priced.length) return setMsg('Add at least one priced line first.');
    if (!window.confirm(`Send estimate for ${fmt$(t.total)}? After sending it's locked. You can void it and make a new one if needed.`)) return;
    setBusy(true);
    try {
      await save();
      await q(sb.from('estimates').update({ status: 'sent', sent_at: new Date().toISOString() }).eq('id', est.id));
      if (['new', 'assigned', 'priced'].includes(req.status)) await sb.from('requests').update({ status: 'estimate_sent' }).eq('id', req.id);
      await logActivity(req.id, 'Estimate sent', `#${est.number} · ${fmt$(t.total)}`);
      reload();
    } catch (e) { setMsg(e.message); }
    setBusy(false);
  };
  const voidIt = async () => {
    if (!window.confirm(`Void this estimate? The ${W.who} link will stop working.`)) return;
    await sb.from('estimates').update({ status: 'void' }).eq('id', est.id);
    await logActivity(req.id, 'Estimate voided', `#${est.number}`); reload();
  };

  const c = req.customers;
  const url = link(`/e/${est.token}`);
  const text = `Hi ${first(c.name)}, here's your estimate from ${settings.business_name}: ${url}\nYou can review it, sign, and pick a time right from your phone. Questions? Call ${settings.business_phone}.`;
  const sig = est.signatures?.[0];
  const deposit = round2(t.total * (Number(f.deposit_pct) || 0) / 100);
  const agreementFits = (f.agreement_text || '').trim() === agreementFor(req, settings).trim();
  const agreementTitle = (f.agreement_text || '').trim().split('\n')[0] || 'No agreement';
  const extras = (f.agreement_text || '').match(/ADDITIONAL TERMS: [^\n]+/g) || [];

  const linesTable = (
    <div style={{ overflowX: 'auto' }}>
      <table className="items stack"><thead><tr><th>Type</th><th style={{ minWidth: 180 }}>Description</th><th>Qty</th><th>Unit</th><th>Your cost</th><th>Price</th><th>Tax</th><th className="num">Amount</th><th></th></tr></thead>
        <tbody>{items.map((it, i) => (
          <tr key={i}>
            <td data-l="Type"><select disabled={locked} value={it.kind} onChange={(e) => upd(i, 'kind', e.target.value)}><option value="labor">Labor</option><option value="material">Material</option><option value="other">Other</option></select></td>
            <td data-l="Description"><input disabled={locked} value={it.description} onChange={(e) => upd(i, 'description', e.target.value)} /></td>
            <td data-l="Qty" style={{ width: 64 }}><input disabled={locked} type="number" step="0.25" value={it.qty} onChange={(e) => upd(i, 'qty', e.target.value)} /></td>
            <td data-l="Unit" style={{ width: 64 }}><input disabled={locked} value={it.unit || ''} onChange={(e) => upd(i, 'unit', e.target.value)} /></td>
            <td data-l="Your cost" style={{ width: 90 }}><input disabled={locked} type="number" step="0.01" value={it.unit_cost} onChange={(e) => upd(i, 'unit_cost', e.target.value)} /></td>
            <td data-l="Price" style={{ width: 90 }}><input disabled={locked} type="number" step="0.01" value={it.unit_price} onChange={(e) => upd(i, 'unit_price', e.target.value)} /></td>
            <td data-l="Tax"><input disabled={locked} type="checkbox" checked={!!it.taxable} onChange={(e) => upd(i, 'taxable', e.target.checked)} /></td>
            <td data-l="Amount" className="num">{fmt$((Number(it.qty) || 0) * (Number(it.unit_price) || 0))}</td>
            <td data-l="">{!locked && <button className="link" aria-label="Remove line" onClick={() => setItems((x) => x.filter((_, j) => j !== i))}>✕</button>}</td>
          </tr>))}</tbody></table>
    </div>);
  const totalsBox = (
    <div className="totals" style={{ marginTop: 10 }}>
      <div className="muted"><span>Your cost</span><span>{fmt$(cost)}</span></div>
      <div className="muted"><span>Your profit</span><span>{fmt$(profit)}{t.subtotal > 0 ? ` (${Math.round((profit / t.subtotal) * 100)}%)` : ''}</span></div>
      <div><span>Subtotal</span><span>{fmt$(t.subtotal)}</span></div>
      {t.tax > 0 && <div><span>Tax</span><span>{fmt$(t.tax)}</span></div>}
      <div className="grand"><span>{W.Who} total</span><span>{fmt$(t.total)}</span></div>
      {deposit > 0 && <div className="muted"><span>Deposit to start ({Number(f.deposit_pct)}%)</span><span>{fmt$(deposit)}</span></div>}
    </div>);
  const setField = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));

  // ----- draft: one step at a time -----
  if (!locked) return (
    <div className="wizard" style={{ borderTop: '1px solid #ddd', paddingTop: 10, marginTop: 10 }}>
      <div className="spread"><strong>Estimate #{est.number}</strong><span className="badge">draft</span></div>
      <ol className="wizsteps" aria-label="Estimate steps">
        {EST_STEPS.map((s, i) => (
          <li key={s}><button type="button" className={'wizstep' + (i === step ? ' on' : '') + (i < step ? ' done' : '')} aria-current={i === step ? 'step' : undefined}
            disabled={busy || (i > step && !priced.length)} onClick={() => go(i)}><span className="n">{i < step ? '✓' : i + 1}</span><span className="t">{s}</span></button></li>))}
      </ol>
      <div className="small muted">Step {step + 1} of {EST_STEPS.length}</div>
      <h3 style={{ margin: '6px 0 4px' }}>{EST_STEPS[step]}</h3>

      {step === 0 && (<>
        <p className="small muted">What the job costs you and what you charge. Use "Apply markup" to fill every price from your cost.</p>
        {linesTable}
        <div className="btns">
          <button className="btn sm alt" onClick={() => setItems((x) => [...x, blankEstItem()])}>+ Add line</button>
          {(req.scope || []).length > 0 && <button className="btn sm alt" onClick={refill}>Fill from scope & my rates</button>}
          <span className="linkbox"><span className="small" style={{ fontWeight: 700 }}>Markup</span><input aria-label="Markup %" type="number" style={{ width: 64 }} value={f.markup_pct} onChange={setField('markup_pct')} /><span className="small">%</span><button className="btn sm alt" style={{ whiteSpace: 'nowrap' }} onClick={applyMarkup}>Apply {Number(f.markup_pct) || 0}% markup</button></span>
        </div>
        {notes.length > 0 && <ul className="small muted" style={{ margin: '8px 0 0 18px' }}>{notes.map((x) => <li key={x}>{x}</li>)}</ul>}
        <div className="spread" style={{ marginTop: 8 }}><span className="small muted">{priced.length} priced line{priced.length === 1 ? '' : 's'}</span><strong>Subtotal {fmt$(t.subtotal)}</strong></div>
      </>)}

      {step === 1 && (<>
        <p className="small muted">How much tax, how much down to start, and how long the price holds.</p>
        <div className="row">
          <div><label>Tax %</label><input type="number" step="0.001" value={f.tax_rate_pct} onChange={setField('tax_rate_pct')} /></div>
          <div><label>Deposit %</label><input type="number" value={f.deposit_pct} onChange={setField('deposit_pct')} /></div>
          <div><label>Valid until</label><input type="date" value={f.valid_until || ''} onChange={setField('valid_until')} /></div>
        </div>
        {totalsBox}
      </>)}

      {step === 2 && (<>
        <p className="small muted">The {W.who} reads this on the estimate. Keep it plain: what you'll do and where.</p>
        <label htmlFor={`scope-${est.id}`}>Scope of work ({W.who} sees this)</label>
        <textarea id={`scope-${est.id}`} style={{ minHeight: 160 }} value={f.scope_text || ''} onChange={setField('scope_text')} />
      </>)}

      {step === 3 && (<>
        <p className="small muted">Picked for this job: <strong>{propertyLabel(req) || (req.property_kind === 'commercial' ? 'Commercial' : 'Homeowner')}</strong> · client is <strong>{CLIENT_ROLE_LABEL[clientRole(req)]}</strong>.</p>
        <div className="card soft" style={{ margin: '6px 0' }}>
          <strong>{agreementTitle}</strong>
          {extras.length > 0 && <ul className="small" style={{ margin: '6px 0 0 18px' }}>{extras.map((x) => <li key={x}>{x.replace('ADDITIONAL TERMS: ', 'Extra terms: ')}</li>)}</ul>}
          {!agreementFits && <div className="small" style={{ marginTop: 6 }}>This has been changed from the standard agreement for this job.{' '}
            <button className="link small" onClick={() => setF((x) => ({ ...x, agreement_text: agreementFor(req, settings) }))}>Put the standard one back</button></div>}
        </div>
        <button className="link small" onClick={() => setShowAgreement((v) => !v)}>{showAgreement ? 'Hide agreement' : 'Read / edit the full agreement'}</button>
        {showAgreement && <textarea aria-label="Agreement" style={{ minHeight: 260, fontSize: '.85rem' }} value={f.agreement_text || ''} onChange={setField('agreement_text')} />}
      </>)}

      {step === 4 && (<>
        <p className="small muted">Check it over. Once sent it's locked (you can void it and start a new one).</p>
        <div className="review">
          <div><span>Sending to</span><span>{c.name}{c.phone ? ` · ${c.phone}` : ''}{c.email ? ` · ${c.email}` : ''}</span></div>
          <div><span>Price lines</span><span>{priced.map((i) => i.description).join(', ')} <button className="link small" onClick={() => go(0)}>Change</button></span></div>
          <div><span>Total</span><span><strong>{fmt$(t.total)}</strong>{t.tax > 0 ? ` incl. ${fmt$(t.tax)} tax` : ''}{deposit > 0 ? ` · ${fmt$(deposit)} deposit` : ''} <button className="link small" onClick={() => go(1)}>Change</button></span></div>
          <div><span>Good until</span><span>{f.valid_until ? fmtDate(f.valid_until) : '—'}</span></div>
          <div><span>Scope</span><span style={{ whiteSpace: 'pre-wrap' }}>{(f.scope_text || '—').slice(0, 400)} <button className="link small" onClick={() => go(2)}>Change</button></span></div>
          <div><span>Agreement</span><span>{agreementTitle}{extras.length ? ` + ${extras.length} extra section${extras.length > 1 ? 's' : ''}` : ''} <button className="link small" onClick={() => go(3)}>Change</button></span></div>
          <div><span>Your profit</span><span>{fmt$(profit)}{t.subtotal > 0 ? ` (${Math.round((profit / t.subtotal) * 100)}%)` : ''}</span></div>
        </div>
        <div className="btns"><a className="btn sm alt" href={url} target="_blank" rel="noreferrer">Preview what the {W.who} sees</a></div>
      </>)}

      {msg && <div className={msg === 'Saved.' ? 'ok small' : 'err small'} style={{ marginTop: 6 }}>{msg}</div>}
      <div className="wiznav">
        {step > 0 ? <button className="btn alt" disabled={busy} onClick={() => go(step - 1)}>← Back</button> : <span />}
        <button className="link small" disabled={busy} onClick={doSave}>Save draft</button>
        {step < EST_STEPS.length - 1
          ? <button className="btn" disabled={busy} onClick={() => go(step + 1)}>Next: {EST_STEPS[step + 1]} →</button>
          : <button className="btn" disabled={busy} onClick={send}>Send to {W.who} →</button>}
      </div>
    </div>);

  // ----- sent, signed, declined or void: read-only -----
  return (
    <div style={{ borderTop: '1px solid #ddd', paddingTop: 10, marginTop: 10 }}>
      <div className="spread"><strong>Estimate #{est.number}</strong><span className={'badge' + (est.status === 'signed' ? ' solid' : '')}>{est.status}</span></div>
      {est.status === 'void' ? <p className="small muted">Voided.</p> : (<>
        {linesTable}
        <div className="row">
          <div><label>Markup %</label><input disabled type="number" value={f.markup_pct} /></div>
          <div><label>Tax %</label><input disabled type="number" value={f.tax_rate_pct} /></div>
          <div><label>Deposit %</label><input disabled type="number" value={f.deposit_pct} /></div>
          <div><label>Valid until</label><input disabled type="date" value={f.valid_until || ''} /></div>
        </div>
        {totalsBox}
        <label>Scope of work ({W.who} sees this)</label>
        <textarea disabled value={f.scope_text || ''} />
        <button className="link small" onClick={() => setShowAgreement((v) => !v)}>{showAgreement ? 'Hide agreement' : 'View agreement for this estimate'}</button>
        {showAgreement && <textarea disabled style={{ minHeight: 260, fontSize: '.85rem' }} value={f.agreement_text || ''} />}
        <div className="btns">
          {['sent', 'viewed', 'declined'].includes(est.status) && <button className="btn sm danger" onClick={voidIt}>Void</button>}
          <a className="btn sm alt" href={url} target="_blank" rel="noreferrer">View {W.who} page</a>
        </div>
        {est.status !== 'signed' && est.status !== 'declined' && <SendBox url={url} phone={c.phone} email={c.email} smsText={text} subject={`Your estimate from ${settings.business_name}`} />}
        <div className="small muted">{est.sent_at && `Sent ${fmtDateTime(est.sent_at)}`}{est.viewed_at && ` · Opened ${fmtDateTime(est.viewed_at)}`}</div>
        {est.status === 'declined' && <div className="err small">Declined{est.declined_reason ? `: ${est.declined_reason}` : ''}</div>}
        {sig && (<div className="card soft" style={{ marginTop: 10 }}>
          <strong>Signed by {sig.signer_name}</strong> · {fmtDateTime(sig.signed_at)}<br />
          <img className="sigimg" src={sig.signature_png} alt="signature" />
          <div className="small muted">Fingerprint {sig.doc_hash.slice(0, 16)}… · IP {sig.ip || 'n/a'}</div>
        </div>)}
      </>)}
    </div>
  );
}

// ----- Step 4: schedule & work order -----
const WINDOW_START = { Morning: '08:00', Afternoon: '12:00', Evening: '17:00', 'Any time': '09:00' };

function JobsSection({ req, subs, settings, reload }) {
  const W = words(req);
  const signed = req.estimates.find((e) => e.status === 'signed');
  const proposals = signed?.time_proposals || [];
  const defaultSub = req.assignments.find((a) => a.id === signed?.assignment_id)?.sub_id || '';
  const [f, setF] = useState(null);
  const [busy, setBusy] = useState(false);
  const pick = (p) => setF({ date: p?.proposed_date || '', time: WINDOW_START[p?.window_label] || '09:00', hours: 4, sub_id: defaultSub, instructions: '', proposal_id: p?.id || null });
  const create = async () => {
    if (!f.date) return;
    setBusy(true);
    const start = new Date(`${f.date}T${f.time}:00`);
    const end = new Date(start.getTime() + Number(f.hours || 0) * 3600000);
    await q(sb.from('jobs').insert({ request_id: req.id, estimate_id: signed?.id || null, sub_id: f.sub_id || null, scheduled_start: start.toISOString(), scheduled_end: end.toISOString(), instructions: f.instructions || null }));
    if (f.proposal_id) await sb.from('time_proposals').update({ chosen: true }).eq('id', f.proposal_id);
    await sb.from('requests').update({ status: 'scheduled' }).eq('id', req.id);
    await logActivity(req.id, 'Job scheduled', fmtDateTime(start.toISOString()));
    setF(null); setBusy(false); reload();
  };
  const c = req.customers;
  const active = req.jobs.filter((j) => j.status !== 'cancelled');
  if (!signed && !active.length && req.status !== 'approved') return null; // agreed projects have no estimate but still need a date
  return (
    <div className="card" id="step-job">
      <h2>3 · Schedule &amp; work order</h2>
      {proposals.length > 0 && !active.length && (<>
        <p>{W.Who} suggested:</p>
        <div className="btns">{proposals.map((p) => <button key={p.id} className="btn sm alt" onClick={() => pick(p)}>{fmtDate(p.proposed_date)} · {p.window_label}</button>)}
          <button className="btn sm alt" onClick={() => pick(null)}>Other time</button></div>
        {proposals[0]?.note && <p className="small muted">{W.Who} note: {proposals[0].note}</p>}
      </>)}
      {!proposals.length && !active.length && <div className="btns"><button className="btn sm" onClick={() => pick(null)}>Schedule job</button></div>}
      {f && (
        <div className="card soft" style={{ marginTop: 10 }}>
          <div className="row">
            <div><label>Date</label><input type="date" value={f.date} onChange={(e) => setF((x) => ({ ...x, date: e.target.value }))} /></div>
            <div><label>Start time</label><input type="time" value={f.time} onChange={(e) => setF((x) => ({ ...x, time: e.target.value }))} /></div>
            <div><label>Hours</label><input type="number" step="0.5" value={f.hours} onChange={(e) => setF((x) => ({ ...x, hours: e.target.value }))} /></div>
            <div><label>Who's doing it</label><select value={f.sub_id} onChange={(e) => setF((x) => ({ ...x, sub_id: e.target.value }))}><option value="">Me</option>{subs.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
          </div>
          <label>Instructions for the work order</label>
          <textarea value={f.instructions} onChange={(e) => setF((x) => ({ ...x, instructions: e.target.value }))} />
          <div className="btns"><button className="btn sm" disabled={busy || !f.date} onClick={create}>Confirm &amp; create work order</button><button className="btn sm alt" onClick={() => setF(null)}>Cancel</button></div>
        </div>)}
      {req.jobs.map((j) => {
        const wo = link(`/w/${j.token}`);
        const when = fmtDateTime(j.scheduled_start);
        const custText = `Hi ${first(c.name)}, you're confirmed with ${settings.business_name} for ${when}. We'll text when we're on the way. Questions? ${settings.business_phone}`;
        const subText = `You're booked: Job #${req.number} on ${when} at ${req.properties?.address}${req.properties?.town ? ', ' + req.properties.town : ''}. Work order: ${wo}`;
        return (
          <div key={j.id} style={{ borderTop: '1px solid #ddd', paddingTop: 10, marginTop: 10 }}>
            <div className="spread"><strong>{when}{j.subcontractors ? ` · ${j.subcontractors.name}` : ' · You'}</strong><span className="badge">{j.status.replace('_', ' ')}</span></div>
            {j.status !== 'cancelled' && (<>
              <p className="small" style={{ margin: '8px 0 0' }}><strong>Confirm with the {W.who}:</strong></p>
              <div className="btns">{c.phone && <a className="btn sm" href={smsHref(c.phone, custText)}>Text {W.who}</a>}{c.email && <a className="btn sm alt" href={mailHref(c.email, `You're scheduled: ${when}`, custText)}>Email {W.who}</a>}</div>
              <p className="small" style={{ margin: '8px 0 0' }}><strong>Work order for {j.subcontractors?.name || 'you'}:</strong>{j.sub_id && (j.subcontractors?.email
                ? <span className="muted"> emailed automatically to {j.subcontractors.email} when scheduled or rescheduled. Text it too if you like:</span>
                : <span className="muted"> add an email for this sub on the Subs page and work orders will email automatically.</span>)}</p>
              <SendBox url={wo} phone={j.subcontractors?.phone} email={j.subcontractors?.email} smsText={subText} subject={`Work order: Job #${req.number}, ${when}`} />
            </>)}
            {j.completion_notes && <div className="small" style={{ whiteSpace: 'pre-wrap' }}>Completion notes: {j.completion_notes}</div>}
            <JobPhotosPayout j={j} req={req} reload={reload} />
            <div className="btns">
              {['scheduled', 'in_progress'].includes(j.status) && <button className="btn sm alt" title="Subs normally finish from their work order with photos" onClick={async () => { await sb.from('jobs').update({ status: 'completed', completed_at: new Date().toISOString() }).eq('id', j.id); await sb.from('requests').update({ status: 'completed' }).eq('id', req.id); await logActivity(req.id, 'Job marked complete'); reload(); }}>Mark complete</button>}
              {j.status === 'scheduled' && <button className="btn sm danger" onClick={async () => { if (window.confirm('Cancel this scheduled job?')) { await sb.from('jobs').update({ status: 'cancelled' }).eq('id', j.id); await sb.from('requests').update({ status: 'approved' }).eq('id', req.id); await logActivity(req.id, 'Job cancelled', when); reload(); } }}>Cancel / reschedule</button>}
            </div>
          </div>);
      })}
    </div>
  );
}

// ----- job photos + releasing the sub's payment -----
const PAY_METHODS = ['Zelle', 'Venmo', 'Cash App', 'Check', 'Cash', 'Other'];
function JobPhotosPayout({ j, req, reload }) {
  const [photos, setPhotos] = useState(null);
  const [amt, setAmt] = useState(j.sub_amount ?? '');
  const [method, setMethod] = useState(j.payout_method || 'Zelle');
  const [note, setNote] = useState(j.payout_note || '');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    (async () => {
      const docs = await q(sb.from('documents').select('id, phase, storage_path, created_at').eq('job_id', j.id).order('created_at'));
      if (!docs.length) return setPhotos([]);
      const { data } = await sb.storage.from('docs').createSignedUrls(docs.map((x) => x.storage_path), 3600);
      setPhotos(docs.map((x, i) => ({ ...x, url: data?.[i]?.signedUrl })));
    })().catch(() => setPhotos([]));
  }, [j.id]);
  useEffect(() => { setAmt(j.sub_amount ?? ''); }, [j.sub_amount]);
  const sub = j.subcontractors;
  const save = async (patch, ev, detail) => {
    setBusy(true);
    await sb.from('jobs').update(patch).eq('id', j.id);
    await logActivity(req.id, ev, detail);
    setBusy(false); reload();
  };
  const after = (photos || []).filter((x) => x.phase === 'after');
  return (<>
    {photos && photos.length > 0 && (
      <div style={{ marginTop: 10 }}>
        {['before', 'after'].map((ph) => (photos.some((x) => x.phase === ph) && <div key={ph}><strong className="small">{ph === 'before' ? 'Before' : 'After'}</strong>
          <div className="photogrid">{photos.filter((x) => x.phase === ph).map((x) => <div key={x.id} className="ph">{x.url && <a href={x.url} target="_blank" rel="noreferrer"><img src={x.url} alt={ph} loading="lazy" /></a>}</div>)}</div></div>))}
      </div>)}
    {sub && (j.status === 'completed' || j.payout_status !== 'not_ready') && (
      <div className={j.payout_status === 'paid' ? 'ok' : 'card soft'} style={{ marginTop: 10 }}>
        <strong>{sub.name}'s pay</strong>
        {j.payout_status === 'paid' ? (
          <div>{fmt$(j.sub_amount)} paid {fmtDate(j.payout_paid_at)} by {j.payout_method}{j.payout_note ? ` · ${j.payout_note}` : ''}</div>
        ) : (<>
          <div className="small">{j.payout_status === 'submitted' ? `Submitted with ${after.length} after photo${after.length === 1 ? '' : 's'} — check them, then release.` : j.payout_status === 'on_hold' ? 'On hold.' : 'Not submitted by the sub (marked complete from the office).'}</div>
          <div className="row">
            <div><label>Amount</label><input type="number" step="0.01" value={amt} onChange={(e) => setAmt(e.target.value)} /></div>
            <div><label>Paid by</label><select value={method} onChange={(e) => setMethod(e.target.value)}>{PAY_METHODS.map((m) => <option key={m}>{m}</option>)}</select></div>
            <div style={{ flex: '2 1 200px' }}><label>Note (check #, etc.)</label><input value={note} onChange={(e) => setNote(e.target.value)} /></div>
          </div>
          <div className="btns">
            <button className="btn" disabled={busy || !Number(amt)} onClick={() => save({ payout_status: 'paid', sub_amount: Number(amt), payout_method: method, payout_note: note || null, payout_paid_at: new Date().toISOString() }, 'Sub paid', `${sub.name} · ${fmt$(amt)} · ${method}`)}>Approve &amp; mark paid</button>
            {j.payout_status !== 'on_hold' && <button className="btn alt" disabled={busy} onClick={() => save({ payout_status: 'on_hold', payout_note: note || null, sub_amount: Number(amt) || null }, 'Sub pay on hold', note)}>Put on hold</button>}
            {sub.phone && <a className="btn alt" href={smsHref(sub.phone, `Hi ${first(sub.name)}, about job #${req.number}: `)}>Text {first(sub.name)}</a>}
          </div>
          <p className="small muted">This records the payment. Send the money your usual way.</p>
        </>)}
      </div>)}
  </>);
}

// ----- Step 5: invoice & payment -----
function InvoicesSection({ req, settings, reload }) {
  const [busy, setBusy] = useState(false);
  const signed = req.estimates.find((e) => e.status === 'signed');
  const hasFinal = req.invoices.some((v) => v.kind === 'final' && v.status !== 'void');
  const createFinal = async () => {
    setBusy(true);
    const due = new Date(); due.setDate(due.getDate() + 15);
    const inv = await q(sb.from('invoices').insert({ request_id: req.id, estimate_id: signed?.id || null, kind: 'final', tax_rate_pct: signed?.tax_rate_pct || settings.tax_rate_pct, due_date: due.toISOString().slice(0, 10) }).select('id').single());
    const rows = (signed?.estimate_items || []).map((i, k) => ({ invoice_id: inv.id, sort: k, description: i.description, qty: i.qty, unit_price: i.unit_price, taxable: i.taxable }));
    const depositPaid = round2(req.invoices.filter((v) => v.kind === 'deposit' && v.status !== 'void').reduce((a, v) => a + v.payments.reduce((s, p) => s + Number(p.amount), 0), 0));
    // Change orders the client approved on the project dashboard (the table may not exist on an older database)
    const { data: cos } = await sb.from('change_orders').select('number, title, amount').eq('request_id', req.id).eq('status', 'approved').order('number');
    for (const co of cos || []) rows.push({ invoice_id: inv.id, sort: rows.length, description: `Change order #${co.number}: ${co.title}`, qty: 1, unit_price: Number(co.amount), taxable: false });
    if (depositPaid > 0) rows.push({ invoice_id: inv.id, sort: rows.length, description: 'Less deposit received', qty: 1, unit_price: -depositPaid, taxable: false });
    if (!rows.length) {
      // A project added by the office has no estimate: bill the price agreed on the phone, if one was written down.
      const added = (req.activity || []).find((a) => a.event === 'Project added by office');
      const m = /price \$([\d,]+(?:\.\d+)?)/.exec(added?.detail || '');
      rows.push({ invoice_id: inv.id, sort: 0, description: m ? 'Labor and materials, as agreed' : 'Labor and materials', qty: 1, unit_price: m ? Number(m[1].replace(/,/g, '')) : 0, taxable: false });
    }
    await sb.from('invoice_items').insert(rows);
    await logActivity(req.id, 'Final invoice drafted');
    setBusy(false); reload();
  };
  if (!signed && !req.invoices.length && !['completed', 'invoiced'].includes(req.status)) return null;
  return (
    <div className="card" id="step-inv">
      <h2>4 · Invoice &amp; payment</h2>
      {req.invoices.map((v) => <InvoiceEditor key={v.id} inv={v} req={req} settings={settings} reload={reload} />)}
      {!hasFinal && <div className="btns"><button className="btn sm" disabled={busy} onClick={createFinal}>Create final invoice{signed ? ' from estimate' : ''}</button></div>}
    </div>
  );
}

function InvoiceEditor({ inv, req, settings, reload }) {
  const locked = inv.status !== 'draft';
  const [items, setItems] = useState(inv.invoice_items);
  const [due, setDue] = useState(inv.due_date || '');
  const [notes, setNotes] = useState(inv.notes || '');
  const [pay, setPay] = useState({ amount: '', method: 'check', note: '' });
  const [busy, setBusy] = useState(false);
  useEffect(() => { setItems(inv.invoice_items); }, [inv]);
  const upd = (i, k, v) => setItems((x) => x.map((it, j) => (j === i ? { ...it, [k]: v } : it)));
  const t = totalsFor(items, inv.tax_rate_pct);
  const paid = round2(inv.payments.reduce((a, p) => a + Number(p.amount), 0));
  const balance = round2(t.total - paid);
  const save = async () => {
    await q(sb.from('invoices').update({ due_date: due || null, notes: notes || null }).eq('id', inv.id));
    await q(sb.from('invoice_items').delete().eq('invoice_id', inv.id));
    const rows = items.filter((i) => i.description).map((i, k) => ({ invoice_id: inv.id, sort: k, description: i.description, qty: Number(i.qty) || 1, unit_price: Number(i.unit_price) || 0, taxable: !!i.taxable }));
    if (rows.length) await q(sb.from('invoice_items').insert(rows));
  };
  const send = async () => {
    if (!window.confirm(`Send invoice for ${fmt$(t.total)}?`)) return;
    setBusy(true);
    await save();
    await sb.from('invoices').update({ status: 'sent', sent_at: new Date().toISOString() }).eq('id', inv.id);
    if (inv.kind === 'final') await sb.from('requests').update({ status: 'invoiced' }).eq('id', req.id);
    await logActivity(req.id, 'Invoice sent', `#${inv.number} · ${fmt$(t.total)}`);
    setBusy(false); reload();
  };
  const record = async () => {
    const amount = Number(pay.amount);
    if (!(amount > 0)) return;
    setBusy(true);
    await sb.from('payments').insert({ invoice_id: inv.id, amount, method: pay.method, note: pay.note || null });
    const newPaid = round2(paid + amount);
    const full = newPaid >= t.total - 0.005;
    await sb.from('invoices').update({ status: full ? 'paid' : 'partial', paid_at: full ? new Date().toISOString() : null }).eq('id', inv.id);
    if (full && inv.kind === 'final') await sb.from('requests').update({ status: 'paid' }).eq('id', req.id);
    await logActivity(req.id, 'Payment recorded', `${fmt$(amount)} ${pay.method} on invoice #${inv.number}`);
    setPay({ amount: '', method: 'check', note: '' }); setBusy(false); reload();
  };
  const c = req.customers;
  const url = link(`/i/${inv.token}`);
  const text = `Hi ${first(c.name)}, here's your ${inv.kind === 'deposit' ? 'deposit ' : ''}invoice from ${settings.business_name} for ${fmt$(balance)}: ${url}\nThank you!`;
  return (
    <div style={{ borderTop: '1px solid #ddd', paddingTop: 10, marginTop: 10 }}>
      <div className="spread"><strong>{inv.kind === 'deposit' ? 'Deposit' : 'Invoice'} #{inv.number}</strong><span className={'badge' + (inv.status === 'paid' ? ' solid' : '')}>{inv.status}</span></div>
      {inv.status === 'void' ? <p className="small muted">Voided.</p> : (<>
        <table className="items"><thead><tr><th>Description</th><th>Qty</th><th>Price</th><th>Tax</th><th className="num">Amount</th><th></th></tr></thead>
          <tbody>{items.map((it, i) => (
            <tr key={i}>
              <td><input disabled={locked} value={it.description} onChange={(e) => upd(i, 'description', e.target.value)} /></td>
              <td style={{ width: 64 }}><input disabled={locked} type="number" value={it.qty} onChange={(e) => upd(i, 'qty', e.target.value)} /></td>
              <td style={{ width: 100 }}><input disabled={locked} type="number" step="0.01" value={it.unit_price} onChange={(e) => upd(i, 'unit_price', e.target.value)} /></td>
              <td><input disabled={locked} type="checkbox" checked={!!it.taxable} onChange={(e) => upd(i, 'taxable', e.target.checked)} /></td>
              <td className="num">{fmt$((Number(it.qty) || 0) * (Number(it.unit_price) || 0))}</td>
              <td>{!locked && <button className="link" onClick={() => setItems((x) => x.filter((_, j) => j !== i))}>✕</button>}</td>
            </tr>))}</tbody></table>
        {!locked && <div className="btns"><button className="btn sm alt" onClick={() => setItems((x) => [...x, { description: '', qty: 1, unit_price: 0, taxable: false }])}>+ Add line</button></div>}
        {!locked && <div className="row"><div><label>Due date</label><input type="date" value={due} onChange={(e) => setDue(e.target.value)} /></div><div style={{ flex: '2 1 260px' }}><label>Note on invoice</label><input value={notes} onChange={(e) => setNotes(e.target.value)} /></div></div>}
        <div className="totals" style={{ marginTop: 10 }}>
          <div><span>Total</span><span>{fmt$(t.total)}</span></div>
          <div><span>Paid</span><span>{fmt$(paid)}</span></div>
          <div className="grand"><span>Balance</span><span>{fmt$(balance)}</span></div>
        </div>
        <div className="btns">
          {!locked && <button className="btn sm alt" disabled={busy} onClick={async () => { setBusy(true); await save(); setBusy(false); reload(); }}>Save draft</button>}
          {!locked && <button className="btn sm" disabled={busy} onClick={send}>Send invoice</button>}
          {inv.status !== 'paid' && <button className="btn sm danger" onClick={async () => { if (window.confirm('Void this invoice?')) { await sb.from('invoices').update({ status: 'void' }).eq('id', inv.id); reload(); } }}>Void</button>}
          {locked && <a className="btn sm alt" href={url} target="_blank" rel="noreferrer">View {words(req).who} page</a>}
        </div>
        {locked && balance > 0 && <SendBox url={url} phone={c.phone} email={c.email} smsText={text} subject={`Invoice #${inv.number} from ${settings.business_name}`} />}
        {inv.payments.length > 0 && <div className="small">{inv.payments.map((p) => <div key={p.id}>{fmtDate(p.paid_at)} · {fmt$(p.amount)} · {p.method}{p.note ? ` · ${p.note}` : ''}</div>)}</div>}
        {locked && balance > 0 && (
          <div className="row" style={{ marginTop: 8 }}>
            <div><label>Record payment</label><input type="number" step="0.01" placeholder={String(balance)} value={pay.amount} onChange={(e) => setPay((x) => ({ ...x, amount: e.target.value }))} /></div>
            <div><label>Method</label><select value={pay.method} onChange={(e) => setPay((x) => ({ ...x, method: e.target.value }))}>{['check', 'cash', 'zelle', 'card', 'other'].map((m) => <option key={m}>{m}</option>)}</select></div>
            <div><label>Note</label><input value={pay.note} onChange={(e) => setPay((x) => ({ ...x, note: e.target.value }))} placeholder="Check #" /></div>
            <div style={{ flex: '0 0 auto' }}><button className="btn sm" disabled={busy} onClick={record}>Record</button></div>
          </div>)}
      </>)}
    </div>
  );
}

// ---------------- Subs ----------------
const blankSub = { name: '', company: '', phone: '', email: '', trades: '', sc_registration: '', insurance_expires: '', notes: '', active: true };
export function Subs() {
  const [list, setList] = useState(null);
  const [f, setF] = useState(null);
  const [err, setErr] = useState('');
  const [showRemoved, setShowRemoved] = useState(false);
  const [packet, setPacket] = useState(false);
  const load = async () => setList(await q(sb.from('subcontractors').select('*').order('active', { ascending: false }).order('name')));
  const remove = async (s) => {
    if (!window.confirm(`Delete ${s.name}? They come off your sub list and their links stop working.`)) return;
    try {
      const { data, error } = await sb.rpc('remove_subcontractor', { sid: s.id });
      if (error) throw error;
      setF(null); await load();
      if (data === 'removed') setErr(`${s.name} is off your list. Their past jobs and pay records are kept, so you can bring them back under "Show deleted subs".`);
    } catch (x) { setErr(x.message); }
  };
  const restore = async (s) => { try { const { error } = await sb.rpc('restore_subcontractor', { sid: s.id }); if (error) throw error; load(); } catch (x) { setErr(x.message); } };
  useEffect(() => { load().catch((e) => setErr(e.message)); }, []);
  const save = async (e) => {
    e.preventDefault(); setErr('');
    const row = { ...f, insurance_expires: f.insurance_expires || null, cost_per_mile: Number(f.cost_per_mile ?? 0.7) || 0 };
    delete row.created_at; delete row._addr;
    const before = (list || []).find((x) => x.id === f.id);
    if (!before || (before.home_address || '') !== (f.home_address || '')) { row.home_lat = null; row.home_lng = null; }
    try {
      if (f.id) await q(sb.from('subcontractors').update(row).eq('id', f.id)); else { delete row.id; await q(sb.from('subcontractors').insert(row)); }
      setF(null); load();
    } catch (x) { setErr(x.message); }
  };
  const soon = (d) => d && new Date(d) < new Date(Date.now() + 30 * 86400000);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));
  return (
    <Page>
      <div className="spread"><h1>Subcontractors</h1><span className="btns" style={{ margin: 0 }}><button className="btn sm" onClick={() => { setF(null); setPacket(true); }}>Send onboarding packet</button><button className="btn sm alt" onClick={() => { setPacket(false); setF({ ...blankSub }); }}>+ Add sub myself</button></span></div>
      {err && <div className="err">{err}</div>}
      {packet && <SubPacketNew onClose={() => setPacket(false)} onMade={load} />}
      {f && (
        <form className="card" onSubmit={save}>
          <NameFields required value={f.name} onChange={(v) => setF((x) => ({ ...x, name: v }))} />
          <label>Company</label><input value={f.company || ''} onChange={set('company')} />
          <div className="row"><div><label>Mobile</label><input value={f.phone || ''} onChange={set('phone')} /></div><div><label>Email</label><input type="email" value={f.email || ''} onChange={set('email')} /></div></div>
          <label>Trades</label><input value={f.trades || ''} onChange={set('trades')} placeholder="Plumbing, drywall" />
          <AddressBlock label="Starts from (home or shop): street" value={f._addr || splitAddress(f.home_address)} onChange={(p) => setF((x) => { const a = { ...(x._addr || splitAddress(x.home_address)), ...p }; return { ...x, _addr: a, home_address: joinAddress(a) }; })} />
          <div className="row"><div style={{ flex: '0 1 160px' }}><label>Cost per mile</label><input type="number" step="0.01" min="0" max="5" value={f.cost_per_mile ?? 0.7} onChange={set('cost_per_mile')} /></div></div>
          <p className="small muted" style={{ margin: 0 }}>Used for drive time and fuel cost on the sub's job links. The sub can also set it themselves. Never shown to homeowners.</p>
          <div className="row"><div><label>SC registration / license #</label><input value={f.sc_registration || ''} onChange={set('sc_registration')} /></div><div><label>Insurance expires</label><input type="date" value={f.insurance_expires || ''} onChange={set('insurance_expires')} /></div></div>
          <label>Notes</label><textarea value={f.notes || ''} onChange={set('notes')} />
          <label className="check"><input type="checkbox" checked={!!f.active} onChange={set('active')} />Active</label>
          <div className="btns"><button className="btn sm">Save</button><button type="button" className="btn sm alt" onClick={() => setF(null)}>Cancel</button>
            {f.id && <button type="button" className="link" style={{ marginLeft: 'auto', color: '#b00020' }} onClick={() => remove(f)}>Delete sub</button>}</div>
          {f.id && <SubPacketPanel sub={f} onChanged={() => { setF(null); load(); }} />}
          {f.id && <SubTrainingsPanel sub={f} />}
        </form>)}
      {!list ? <p>Loading…</p> : !list.filter((s) => !s.removed_at).length && !showRemoved ? <p className="muted">No subs yet. Add your first one.</p> : (
        <table><thead><tr><th>Name</th><th className="hide-sm">Trades</th><th>Phone</th><th className="hide-sm">Insurance</th><th></th></tr></thead>
          <tbody>{list.filter((s) => showRemoved || !s.removed_at).map((s) => (
            <tr key={s.id} style={{ opacity: s.active ? 1 : 0.5 }}>
              <td><strong>{s.name}</strong>{s.company ? <div className="small muted">{s.company}</div> : null}
                {s.onboarding_status === 'sent' && <div><span className="badge">Packet sent</span></div>}
                {s.onboarding_status === 'submitted' && <div><button type="button" className="badge urgent" style={{ cursor: 'pointer' }} onClick={() => setF({ ...blankSub, ...s })}>Packet in, review it</button></div>}</td>
              <td className="hide-sm">{s.trades}</td>
              <td><a href={telHref(s.phone)}>{s.phone}</a></td>
              <td className="hide-sm">{s.insurance_expires ? <span className={soon(s.insurance_expires) ? 'badge urgent' : ''}>{fmtDate(s.insurance_expires)}</span> : s.has_gl_insurance === false ? <span className="badge urgent">No insurance</span> : <span className="muted">not on file</span>}</td>
              <td className="num">
                {s.portal_token && s.active && s.phone && <a className="btn sm" href={smsHref(s.phone, `Hi ${first(s.name)}, here's your Running With Tools job board. Save it to your home screen — every job we send you shows up here: ${link('/sub/' + s.portal_token)}`)}>Text dashboard link</a>}{' '}
                {s.portal_token && <a className="btn sm alt" href={`#/sub/${s.portal_token}`} target="_blank" rel="noreferrer">View</a>}{' '}
                {s.removed_at ? <button className="link" onClick={() => restore(s)}>Bring back</button>
                  : <><button className="link" onClick={() => setF({ ...blankSub, ...s })}>Edit</button>{' · '}<button className="link" style={{ color: '#b00020' }} onClick={() => remove(s)}>Delete</button></>}</td>
            </tr>))}</tbody></table>)}
      {list && list.some((s) => s.removed_at) && <p><button className="link" onClick={() => setShowRemoved((v) => !v)}>{showRemoved ? 'Hide deleted subs' : 'Show deleted subs'}</button></p>}
      <p className="small muted">Each sub has one permanent dashboard link showing every job you've sent them. Turning a sub off also turns off their dashboard.</p>
      <p className="small muted" style={{ marginTop: 20 }}>Keep each sub's SC registration and certificate of insurance on file before sending them to a homeowner's home.</p>
    </Page>
  );
}

// Older log lines say "customer"; show them as "homeowner" (or "client" on commercial jobs).
const hw = (t, W = words(null)) => (t == null ? t : String(t).replace(/\bcustomer(s?)\b/g, W.who + '$1').replace(/\bCustomer(s?)\b/g, W.Who + '$1')
  .replace(/\bhomeowner(s?)\b/g, W.who + '$1').replace(/\bHomeowner(s?)\b/g, W.Who + '$1'));

// ---------------- Settings ----------------
const SETTINGS_TABS = [['general', 'General'], ['google', 'Google']];

export function Settings({ sub }) {
  const tab = sub === 'google' ? 'google' : 'general';
  return (
    <Page>
      <h1>Settings</h1>
      <div className="tabs noprint" role="tablist" aria-label="Settings sections">
        {SETTINGS_TABS.map(([k, label]) => (
          <a key={k} role="tab" href={k === 'general' ? '#/settings' : '#/settings/' + k} className={'btn sm' + (tab === k ? '' : ' alt')} aria-selected={tab === k}>{label}</a>
        ))}
      </div>
      {tab === 'google' ? <GoogleSettings /> : <GeneralSettings />}
    </Page>
  );
}

function GeneralSettings() {
  const [f, setF] = useState(null);
  const [msg, setMsg] = useState('');
  useEffect(() => { q(sb.from('settings').select('*').eq('id', 1).single()).then(setF).catch((e) => setMsg(e.message)); }, []);
  if (!f) return <p>{msg || 'Loading…'}</p>;
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const save = async () => {
    const row = { ...f, updated_at: new Date().toISOString() };
    delete row.id;
    try { await q(sb.from('settings').update(row).eq('id', 1)); setMsg('Saved.'); } catch (e) { setMsg(e.message); }
  };
  return (
    <>
      <PasswordCard />
      <AccessList />
      <div className="card">
        <div className="row"><div><label>Business name</label><input value={f.business_name} onChange={set('business_name')} /></div><div><label>Phone</label><input value={f.business_phone} onChange={set('business_phone')} /></div><div><label>Email</label><input value={f.business_email} onChange={set('business_email')} /></div></div>
        <label>Service area</label><input value={f.service_area} onChange={set('service_area')} />
        <div className="row">
          <div><label>Default markup %</label><input type="number" value={f.default_markup_pct} onChange={set('default_markup_pct')} /></div>
          <div><label>Sales tax %</label><input type="number" step="0.001" value={f.tax_rate_pct} onChange={set('tax_rate_pct')} /></div>
          <div><label>Default deposit %</label><input type="number" value={f.default_deposit_pct} onChange={set('default_deposit_pct')} /></div>
          <div><label>Estimates valid (days)</label><input type="number" value={f.estimate_valid_days} onChange={set('estimate_valid_days')} /></div>
        </div>
        <label>Google Maps key (for address autocomplete)</label>
        <input value={f.maps_api_key || ''} onChange={set('maps_api_key')} placeholder="AIza…" autoComplete="off" />
        <p className="small muted">Optional. Without it, address suggestions come from county property records plus a free map search.</p>
        <h2 style={{ marginTop: 24 }}>County property records</h2>
        <p className="small muted" style={{ marginTop: 0 }}>When an address is saved, the app looks up the county record and fills in year built, size, stories, baths, flood zone and whether it's inside town limits. It never overwrites what someone typed. York County, SC is always on.</p>
        <label className="check"><input type="checkbox" checked={!!f.records_nc} onChange={(e) => setF((x) => ({ ...x, records_nc: e.target.checked }))} /> Also look up Gaston County, NC (Belmont, Cramerton, Mount Holly, Gastonia)</label>
        <p className="small muted">Gaston County's GIS terms say its data may not be "used for trade or commercial purposes" (N.C.G.S. 132-10). Check with Gaston County GIS (tax_gis@gastongov.com, 704-810-5827) before turning this on.</p>
        <h2 style={{ marginTop: 24 }} id="price-book">Price book (fills estimates from the scope, and guides the inspection AI)</h2>
        <div className="row">
          <div><label>Hourly labor rate $</label><input type="number" value={f.hourly_rate ?? ''} onChange={set('hourly_rate')} /></div>
          <div><label>Your labor cost per hour $</label><input type="number" value={f.labor_cost_hourly ?? ''} onChange={set('labor_cost_hourly')} placeholder="for profit math" /></div>
          <div><label>Minimum job $</label><input type="number" value={f.min_charge ?? ''} onChange={set('min_charge')} /></div>
          <div><label>Material markup %</label><input type="number" value={f.material_markup_pct ?? ''} onChange={set('material_markup_pct')} /></div>
        </div>
        <div className="row">
          <div><label>Trip charge $</label><input type="number" value={f.trip_charge ?? ''} onChange={set('trip_charge')} /></div>
          <div><label>Drive cost per mile $</label><input type="number" step="0.01" value={f.drive_cost_per_mile ?? ''} onChange={set('drive_cost_per_mile')} placeholder="0.70" /></div>
          <div style={{ flex: '2 1 260px' }}><label>Shop / starting address (drive is measured from here)</label>
            <AddressInput value={f.shop_address || ''} onText={(t) => setF((x) => ({ ...x, shop_address: t, shop_lat: null, shop_lng: null }))}
              onPick={(a) => setF((x) => ({ ...x, shop_address: a.formatted || [a.street, a.town, a.state].filter(Boolean).join(', '), shop_lat: a.lat ?? null, shop_lng: a.lng ?? null }))} />
            <div className="small muted">{f.shop_lat != null ? '✓ On the map' : f.shop_address ? 'Pick the address from the list so it can be found on the map.' : 'Not set: drive is measured from Lake Wylie.'}</div></div>
        </div>
        <label className="check"><input type="checkbox" checked={!!f.bill_drive_time} onChange={(e) => setF((x) => ({ ...x, bill_drive_time: e.target.checked }))} /> Also charge drive time at the hourly rate (round trip)</label>
        <p className="small muted">"Build from scope & my rates" on a job makes: a labor line per scope line (hours × hourly rate), a materials line (your cost + markup), one trip and drive line (trip charge + round-trip miles × cost per mile{f.bill_drive_time ? ' + drive time' : ''}), and tops it up to the minimum job charge.</p>
        <label>Pricing notes for the AI</label>
        <textarea value={f.ai_pricing_notes || ''} onChange={set('ai_pricing_notes')} placeholder="e.g. We don't do roofing or panel work. GFCI swap is 0.5 hr. Use Lowe's prices." />
        <h2 style={{ marginTop: 24 }}>Google review requests</h2>
        <label className="check"><input type="checkbox" checked={!!f.review_requests_on} onChange={(e) => setF((x) => ({ ...x, review_requests_on: e.target.checked }))} /> Ask homeowners for a Google review after each completed job</label>
        <div className="row">
          <div style={{ flex: '3 1 300px' }}><label>Google review link</label><input value={f.google_review_url || ''} onChange={set('google_review_url')} placeholder="https://g.page/r/…/review" /></div>
          <div><label>Hours after completion</label><input type="number" min="1" value={f.review_delay_hours ?? 24} onChange={set('review_delay_hours')} /></div>
        </div>
        <p className="small muted">Best link: in your Google Business Profile, choose "Ask for reviews" and copy that link — it opens the review box directly. Texts go out automatically once a texting service is connected; until then they wait on your Jobs page for one-tap sending.</p>
        <label>Payment instructions (shown on invoices)</label><textarea value={f.payment_instructions} onChange={set('payment_instructions')} />
        <label>Residential agreement (copied onto new estimates for homeowner jobs)</label>
        <textarea style={{ minHeight: 400, fontSize: '.85rem' }} value={f.agreement_text} onChange={set('agreement_text')} />
        <label>Commercial agreement (copied onto new estimates for commercial jobs)</label>
        <textarea style={{ minHeight: 400, fontSize: '.85rem' }} value={f.commercial_agreement_text || COMMERCIAL_AGREEMENT} onChange={set('commercial_agreement_text')} />
        <p className="small muted">Each new estimate also gets extra terms for the kind of building (restaurant, medical, school…) and the kind of client (landlord, realtor job, business tenant, property manager) added at the end. You can still change the agreement on any estimate before sending it.</p>
        <p className="small muted">Have a local attorney review these agreements before relying on them.</p>
        {msg && <div className="ok">{msg}</div>}
        <div className="btns"><button className="btn" onClick={save}>Save settings</button></div>
      </div>
    </>
  );
}
