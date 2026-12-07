// Homeowner + realtor portal. Everything goes through security-definer database
// functions, so a signed-in person only ever sees their own homes, and never
// owner costs or markup.
import React, { useEffect, useMemo, useState } from 'react';
import { sb, appBase, fmt$, fmtDate, fmtDateTime, CUSTOMER_STAGE, telHref } from './lib.js';
import { AddressBlock, NameFields } from './address.jsx';
import { NavRow } from './nav.jsx';
import { SpeechTextarea } from './speech.jsx';

const BIZ_PHONE = '(314) 941-4573';
const SITE = 'https://runningwithtoolshandyman.com';
const rpc = async (fn, args) => {
  const { data, error } = await sb.rpc(fn, args);
  if (error) throw new Error(error.message);
  return data;
};
export const PORTAL_RETURN = 'rwt_return';

// Invite links look like #/portal?invite=realtor&email=jane@x.com&name=Jane
function readInvite() {
  try {
    const q = new URLSearchParams(window.location.hash.split('?')[1] || '');
    if (q.get('invite') === 'realtor') {
      const inv = { role: 'realtor', email: q.get('email') || '', name: q.get('name') || '' };
      localStorage.setItem('rwt_invite', JSON.stringify(inv));
      return inv;
    }
    return JSON.parse(localStorage.getItem('rwt_invite') || 'null');
  } catch { return null; }
}

// ---------- frame ----------
function PortalBar({ profile }) {
  return (
    <div className="bar noprint">
      <a className="brand" href="#/portal">Running With Tools<small>{profile?.role === 'realtor' ? 'Realtor portal' : profile?.role === 'landlord' ? 'Landlord portal' : 'My home'}</small></a>
      {profile && (
        <div className="nav">
          <a href="#/portal">{profile.role === 'customer' ? 'My homes' : 'Properties'}</a>
          <a href="#/portal/profile">Profile</a>
          <a href={telHref(BIZ_PHONE)}>Call us</a>
          <button className="link" onClick={() => sb.auth.signOut()}>Sign out</button>
        </div>
      )}
    </div>
  );
}
// top: the sign-in, welcome and "waiting for approval" screens, which are top screens whatever address they show on
const Frame = ({ profile, top, children }) => (<><PortalBar profile={profile} /><NavRow top={top} /><div className="wrap">{children}</div></>);

// ---------- sign in / sign up ----------
function PortalLogin() {
  const invite = readInvite();
  const [mode, setMode] = useState('password');
  const [signup, setSignup] = useState(!!invite);
  const [email, setEmail] = useState(invite?.email || '');
  const [pw, setPw] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const remember = () => { try { localStorage.setItem(PORTAL_RETURN, '/portal'); } catch { /* ignore */ } };
  const friendly = (m) => (/rate limit/i.test(m) ? 'Too many emails sent for now. Try again in a little while, or use Google.' : m === 'Invalid login credentials' ? 'Wrong email or password.' : m);
  const go = async (e) => {
    e.preventDefault(); setErr(''); setMsg(''); setBusy(true); remember();
    let error;
    if (mode === 'link') {
      ({ error } = await sb.auth.signInWithOtp({ email: email.trim(), options: { emailRedirectTo: appBase() } }));
      if (!error) setMsg('Check your email and tap the sign-in link. It works on any device.');
    } else if (signup) {
      if (pw.length < 10) { setBusy(false); return setErr('Use at least 10 characters for your password.'); }
      const r = await sb.auth.signUp({ email: email.trim(), password: pw, options: { emailRedirectTo: appBase() } });
      error = r.error;
      if (!error && !r.data.session) setMsg('Almost done: check your email and tap the link to confirm your account.');
    } else {
      ({ error } = await sb.auth.signInWithPassword({ email: email.trim(), password: pw }));
    }
    setBusy(false);
    if (error) setErr(friendly(error.message));
  };
  return (
    <div className="glassy glassy-login">
    <Frame top>
      <div className="narrow glasscard">
        <h1>{invite ? 'Welcome — set up your realtor account' : 'Homeowner & realtor sign in'}</h1>
        {invite && <div className="ok">You've been invited by Running With Tools. Sign in with Google or create a password using <strong>{invite.email || 'the email we invited'}</strong> and your account is approved right away.</div>}
        <p className="muted">See past work, keep your home's details in one place, set up maintenance, and request new jobs. Realtors can upload inspection reports for a fast repair estimate. Landlords and property managers can keep every rental in one account and give tenants a link to report problems.</p>
        <button className="btn" style={{ width: '100%', margin: '8px 0 14px' }} onClick={async () => {
          setErr(''); remember();
          const { error } = await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: appBase() } });
          if (error) setErr(error.message);
        }}>Continue with Google</button>
        <p className="small muted" style={{ textAlign: 'center' }}>or</p>
        <div className="tabs">
          <button className={'btn sm' + (mode === 'password' ? '' : ' alt')} onClick={() => setMode('password')}>Email + password</button>
          <button className={'btn sm' + (mode === 'link' ? '' : ' alt')} onClick={() => setMode('link')}>Email me a link</button>
        </div>
        {msg ? <div className="ok">{msg}</div> : (
          <form onSubmit={go}>
            <label>Email</label><input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" />
            {mode === 'password' && (<><label>{signup ? 'Choose a password (10+ characters)' : 'Password'}</label>
              <input type="password" required value={pw} onChange={(e) => setPw(e.target.value)} autoComplete={signup ? 'new-password' : 'current-password'} /></>)}
            {err && <div className="err">{err}</div>}
            <div className="btns"><button className="btn" disabled={busy}>{mode === 'link' ? 'Email me a link' : signup ? 'Create account' : 'Sign in'}</button></div>
            {mode === 'password' && <p className="small"><button type="button" className="link" onClick={() => { setSignup(!signup); setErr(''); }}>{signup ? 'I already have an account' : 'New here? Create an account'}</button></p>}
          </form>)}
        <p className="small muted" style={{ marginTop: 30 }}>Just need a price? <a href="#/quote">Let's start fixing</a> — no account needed.</p>
        <p className="small muted">Subcontractors and tenants don't need an account: use the link we texted you. Lost it? Call or text <a href={telHref(BIZ_PHONE)}>{BIZ_PHONE}</a>.</p>
      </div>
    </Frame>
    </div>
  );
}

function Onboard({ session, onDone }) {
  const meta = session.user.user_metadata || {};
  const invite = readInvite();
  const [f, setF] = useState({ role: invite ? 'realtor' : 'customer', name: meta.full_name || meta.name || invite?.name || '', phone: '', brokerage: '', license: '' });
  const [err, setErr] = useState('');
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const save = async (e) => {
    e.preventDefault(); setErr('');
    try {
      await rpc('ensure_profile', { p_role: f.role, p_name: f.name, p_phone: f.phone, p_brokerage: f.brokerage || null, p_license: f.license || null });
      try { localStorage.removeItem('rwt_invite'); } catch { /* ignore */ }
      onDone();
    } catch (x) { setErr(x.message); }
  };
  return (
    <Frame top>
      <form className="narrow" onSubmit={save}>
        <h1>Welcome</h1>
        <p className="muted">Signed in as {session.user.email}. Tell us a little about you.</p>
        <label>I am a…</label>
        <div className="chips">
          {[['customer', 'Homeowner'], ['landlord', 'Landlord / property manager'], ['realtor', 'Realtor']].map(([k, l]) => (
            <span key={k} className={'chip' + (f.role === k ? ' on' : '')} onClick={() => setF((x) => ({ ...x, role: k }))}>{l}</span>))}
        </div>
        <NameFields required value={f.name} onChange={(v) => setF((x) => ({ ...x, name: v }))} />
        <label>Mobile phone</label><input required type="tel" value={f.phone} onChange={set('phone')} />
        {f.role === 'landlord' && (<><label>Company (optional)</label><input value={f.brokerage} onChange={set('brokerage')} placeholder="e.g. Lakeside Rentals LLC" /></>)}
        {f.role === 'landlord' && <p className="small muted">Add each rental, then send its tenant link so tenants can report problems straight to us. Estimates come to you to approve.</p>}
        {f.role === 'realtor' && (<div className="row">
          <div><label>Brokerage</label><input required value={f.brokerage} onChange={set('brokerage')} /></div>
          <div><label>License # (SC or NC)</label><input value={f.license} onChange={set('license')} /></div></div>)}
        {f.role === 'realtor' && !invite && <p className="small muted">Realtor accounts are approved by our office, usually within one business day.</p>}
        {f.role === 'realtor' && invite && invite.email && invite.email.toLowerCase() !== session.user.email.toLowerCase() && <div className="err">You were invited as {invite.email} but signed in as {session.user.email}. Sign out and use the invited email for instant access, or continue and our office will approve you.</div>}
        {f.role === 'customer' && <p className="small muted">If we've worked for you before at this email address, your past jobs will show up automatically.</p>}
        {err && <div className="err">{err}</div>}
        <div className="btns"><button className="btn">Continue</button></div>
      </form>
    </Frame>
  );
}

// ---------- entry ----------
export function Portal({ sub, id }) {
  const [st, setSt] = useState({ loading: true });
  const load = async (session) => {
    if (!session) return setSt({ loading: false });
    if (window.location.hash.includes('access_token')) window.history.replaceState(window.history.state, '', window.location.pathname + '#/portal');
    // The owner signs in through the same website button: send them to the office dashboard
    try {
      const { data: admin } = await sb.rpc('is_admin');
      if (admin && !sub) {
        // In place, so Back from the dashboard doesn't land on this address and get sent forward again.
        window.history.replaceState(window.history.state, '', window.location.pathname + '#/');
        window.dispatchEvent(new HashChangeEvent('hashchange'));
        return;
      }
    } catch { /* not the owner */ }
    try { const ov = await rpc('portal_overview'); setSt({ loading: false, session, ov }); }
    catch (e) { setSt({ loading: false, session, err: e.message }); }
  };
  useEffect(() => {
    let alive = true;
    sb.auth.getSession().then(({ data }) => alive && load(data.session));
    const { data: s } = sb.auth.onAuthStateChange((ev, session) => { if (alive && ev !== 'TOKEN_REFRESHED') load(session); });
    return () => { alive = false; s.subscription.unsubscribe(); };
  }, []);
  const reload = () => load(st.session);
  if (st.loading) return <div className="wrap">Loading…</div>;
  if (!st.session) return <PortalLogin />;
  if (st.err) return <Frame top><div className="err">{st.err}</div></Frame>;
  const profile = st.ov?.profile;
  if (!profile) return <Onboard session={st.session} onDone={reload} />;
  if (profile.status === 'pending') return (
    <Frame profile={profile} top><div className="narrow"><h1>Thanks, {profile.full_name || 'there'}</h1>
      <div className="card soft">Your realtor account is waiting for approval from our office. We'll let you know as soon as it's ready — usually within one business day. Questions? Call <a href={telHref(BIZ_PHONE)}>{BIZ_PHONE}</a>.</div>
      <button className="btn alt sm" onClick={reload}>Check again</button></div></Frame>);
  if (profile.status === 'rejected') return (
    <Frame profile={profile} top><div className="narrow"><div className="card soft">This account isn't active. Please call <a href={telHref(BIZ_PHONE)}>{BIZ_PHONE}</a> if you think that's a mistake.</div></div></Frame>);

  let page;
  if (sub === 'home' && id) page = <HomePage pid={id} profile={profile} onChange={reload} />;
  else if (sub === 'profile') page = <ProfilePage profile={profile} onSaved={reload} />;
  else if (sub === 'add') page = profile.role === 'realtor' ? <RealtorAdd /> : <CustomerAdd landlord={profile.role === 'landlord'} />;
  else page = <Overview ov={st.ov} />;
  return <Frame profile={profile}>{page}</Frame>;
}

// ---------- helpers for request lists ----------
function needsAction(r) {
  const out = [];
  (r.estimates || []).forEach((e) => { if (['sent', 'viewed'].includes(e.status)) out.push({ kind: 'estimate', label: `Estimate #${e.number} · ${fmt$(e.total)}`, href: `#/e/${e.token}` }); });
  (r.invoices || []).forEach((v) => { if (Number(v.paid) < Number(v.total) && v.status !== 'paid') out.push({ kind: 'invoice', label: `Invoice #${v.number} · ${fmt$(Number(v.total) - Number(v.paid))} due`, href: `#/i/${v.token}` }); });
  return out;
}
const upcomingJobs = (reqs) => reqs.flatMap((r) => (r.jobs || []).filter((j) => j.scheduled_start && !j.completed_at && new Date(j.scheduled_start) > new Date(Date.now() - 864e5)).map((j) => ({ ...j, req: r })));
const isDone = (r) => ['complete', 'paid'].includes(r.status);

function RequestCard({ r, role }) {
  const actions = needsAction(r);
  return (
    <div className="card">
      <div className="spread"><strong>Job #{r.number}{(r.work_types || []).length ? ' · ' + r.work_types.join(', ') : ''}</strong><span className="badge">{CUSTOMER_STAGE[r.status] || r.status}</span></div>
      <div className="small muted">Requested {fmtDate(r.created_at)}</div>
      <p style={{ whiteSpace: 'pre-wrap', margin: '8px 0' }}>{(r.description || '').slice(0, 400)}</p>
      {(r.jobs || []).map((j, k) => <div key={k} className="small">{j.completed_at ? `Completed ${fmtDate(j.completed_at)}` : `Scheduled ${fmtDateTime(j.scheduled_start)}`}{j.completion_notes ? ` — ${j.completion_notes}` : ''}</div>)}
      <div className="btns">
        {r.track_token && <a className="btn sm alt" href={`#/track/${r.track_token}`}>Track this job</a>}
        {(r.estimates || []).map((e) => <a key={'e' + e.number} className={'btn sm' + (['sent', 'viewed'].includes(e.status) ? '' : ' alt')} href={`#/e/${e.token}`}>{['sent', 'viewed'].includes(e.status) ? (role === 'realtor' ? 'View estimate (client signs)' : 'Review & sign estimate') : `Estimate #${e.number} (${e.status})`}</a>)}
        {(r.invoices || []).map((v) => <a key={'i' + v.number} className={'btn sm' + (actions.some((a) => a.href.endsWith(v.token)) ? '' : ' alt')} href={`#/i/${v.token}`}>{v.status === 'paid' ? `Receipt #${v.number}` : `Invoice #${v.number} · ${fmt$(v.total)}`}</a>)}
      </div>
    </div>
  );
}

// ---------- overview ----------
function Overview({ ov }) {
  const p = ov.profile;
  const homes = ov.homes || [];
  const realtor = p.role === 'realtor';
  const landlord = p.role === 'landlord';
  const allReqs = homes.flatMap((h) => (h.requests || []).map((r) => ({ ...r, home: h })));
  const actions = allReqs.flatMap((r) => needsAction(r).map((a) => ({ ...a, home: r.home })));
  const jobs = upcomingJobs(allReqs);
  return (
    <>
      <div className="spread"><h1>Hi {String(p.full_name || '').split(' ')[0] || 'there'}</h1>
        <a className="btn sm" href="#/portal/add">{realtor || landlord ? '+ Add a property' : '+ Add a home'}</a></div>
      {actions.length > 0 && (<div className="card" style={{ borderColor: '#000', borderWidth: 2 }}>
        <h2>Needs your attention</h2>
        {actions.map((a, k) => <div key={k} className="spread" style={{ padding: '6px 0' }}><span>{a.label}<span className="small muted"> · {a.home.address}</span></span><a className="btn sm" href={a.href}>{a.kind === 'invoice' ? 'Pay' : realtor ? 'View' : 'Review & sign'}</a></div>)}
      </div>)}
      {jobs.length > 0 && (<div className="card soft"><h2>Coming up</h2>
        {jobs.map((j, k) => <div key={k}><strong>{fmtDateTime(j.scheduled_start)}</strong> — Job #{j.req.number} at {j.req.home.address}</div>)}</div>)}
      {!homes.length && (<div className="card soft">
        {landlord ? <p>Add your first rental. Each one gets its own tenant link, so tenants can report problems straight to us and you approve the estimate.</p>
          : realtor ? <p>Add a listing or a buyer's new home to upload an inspection report and get a repair estimate.</p>
          : <p>No homes on your account yet. Add your home to keep its details and maintenance plan here, or <a href="#/quote">request a quote</a>.</p>}
      </div>)}
      {homes.map((h) => {
        const reqs = h.requests || [];
        const open = reqs.filter((r) => !isDone(r) && r.status !== 'cancelled').length;
        return (
          <a key={h.id} className="card" href={`#/portal/home/${h.id}`} style={{ display: 'block', textDecoration: 'none' }}>
            <div className="spread"><h2 style={{ margin: 0 }}>{h.nickname ? `${h.nickname} · ` : ''}{h.address}{h.town ? ', ' + h.town : ''}</h2><span className="btn sm alt">Open</span></div>
            {landlord && <div className="small">Tenant: {h.tenant_name || '—'} · {reqs.filter((r) => r.status === 'received').length} new report{reqs.filter((r) => r.status === 'received').length === 1 ? '' : 's'}</div>}
            {realtor && <div className="small">Client: {h.client_name || '—'}{h.client_side ? ` (${h.client_side})` : ''}{h.closing_date ? ` · Closing ${fmtDate(h.closing_date)}` : ''}{h.repair_deadline ? ` · Repairs due ${fmtDate(h.repair_deadline)}` : ''}</div>}
            <div className="small muted">{open} open job{open === 1 ? '' : 's'} · {reqs.filter(isDone).length} completed{realtor ? ` · ${(h.inspections || []).length} inspection upload${(h.inspections || []).length === 1 ? '' : 's'}` : ''}</div>
          </a>);
      })}
    </>
  );
}

// ---------- add home / property ----------
function CustomerAdd({ landlord }) {
  const [f, setF] = useState({ address: '', town: '', zip: '', nickname: '', tenant_name: '', tenant_phone: '' });
  const [err, setErr] = useState('');
  const save = async (e) => {
    e.preventDefault(); setErr('');
    try {
      const pid = await rpc('add_my_home', { p_address: f.address, p_town: f.town, p_zip: f.zip, p_nickname: f.nickname || null, p_tenant_name: f.tenant_name || null, p_tenant_phone: f.tenant_phone || null });
      window.location.hash = `/portal/home/${pid}`;
    }
    catch (x) { setErr(x.message); }
  };
  return (
    <form className="narrow" onSubmit={save}><h1>{landlord ? 'Add a rental property' : 'Add a home'}</h1>
      {landlord && (<><label>Nickname (optional)</label><input value={f.nickname} onChange={(e) => setF({ ...f, nickname: e.target.value })} placeholder="e.g. Oak St duplex – Unit B" /></>)}
      <label>Street address</label>
      <AddressBlock required value={f} onChange={(p) => setF((x) => ({ ...x, ...p }))} onPicked={(a) => setF((x) => ({ ...x, state: a.state || '' }))} label="" />
      {landlord && (<>
        <NameFields who="Tenant " value={f.tenant_name} onChange={(v) => setF((x) => ({ ...x, tenant_name: v }))} />
        <label>Tenant phone (optional)</label><input type="tel" value={f.tenant_phone} onChange={(e) => setF({ ...f, tenant_phone: e.target.value })} /></>)}
      {err && <div className="err">{err}</div>}
      <div className="btns"><button className="btn">{landlord ? 'Add property' : 'Add home'}</button><a className="btn alt" href="#/portal">Cancel</a></div>
    </form>
  );
}

function RealtorAdd() {
  const [f, setF] = useState({ name: '', email: '', phone: '', side: 'buyer', address: '', town: '', zip: '', closing: '', deadline: '' });
  const [err, setErr] = useState('');
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const save = async (e) => {
    e.preventDefault(); setErr('');
    try {
      const pid = await rpc('realtor_add_property', { p_client_name: f.name, p_client_email: f.email, p_client_phone: f.phone, p_client_side: f.side, p_address: f.address, p_town: f.town, p_zip: f.zip, p_closing: f.closing || null, p_deadline: f.deadline || null });
      window.location.hash = `/portal/home/${pid}`;
    } catch (x) { setErr(x.message); }
  };
  return (
    <form className="narrow" onSubmit={save}><h1>Add a property</h1>
      <label>Property address</label>
      <AddressBlock required value={f} onChange={(p) => setF((x) => ({ ...x, ...p }))} onPicked={(a) => setF((x) => ({ ...x, state: a.state || '' }))} label="" />
      <h2 style={{ marginTop: 20 }}>Your client</h2>
      <NameFields required who="Client " value={f.name} onChange={(v) => setF((x) => ({ ...x, name: v }))} />
      <div className="row"><div><label>I represent the</label><select value={f.side} onChange={set('side')}><option value="buyer">Buyer</option><option value="seller">Seller</option></select></div></div>
      <div className="row"><div><label>Client email</label><input type="email" value={f.email} onChange={set('email')} /></div><div><label>Client phone</label><input type="tel" value={f.phone} onChange={set('phone')} /></div></div>
      <p className="small muted">Your client signs the estimate. With their email on file, they can also sign in to see the work on their home.</p>
      <div className="row"><div><label>Closing date</label><input type="date" value={f.closing} onChange={set('closing')} /></div><div><label>Repair deadline</label><input type="date" value={f.deadline} onChange={set('deadline')} /></div></div>
      {err && <div className="err">{err}</div>}
      <div className="btns"><button className="btn">Add property</button><a className="btn alt" href="#/portal">Cancel</a></div>
    </form>
  );
}

// ---------- profile ----------
function ProfilePage({ profile, onSaved }) {
  const [f, setF] = useState({ name: profile.full_name || '', phone: profile.phone || '', brokerage: profile.brokerage || '', license: profile.license_no || '' });
  const [msg, setMsg] = useState('');
  const [pw, setPw] = useState('');
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const save = async (e) => {
    e.preventDefault();
    try { await rpc('update_my_profile', { p_name: f.name, p_phone: f.phone, p_brokerage: f.brokerage || null, p_license: f.license || null }); setMsg('Saved.'); onSaved(); }
    catch (x) { setMsg(x.message); }
  };
  const savePw = async (e) => {
    e.preventDefault();
    if (pw.length < 10) return setMsg('Use at least 10 characters.');
    const { error } = await sb.auth.updateUser({ password: pw });
    setMsg(error ? error.message : 'Password saved.'); if (!error) setPw('');
  };
  return (
    <div className="narrow">
      <h1>Profile</h1>
      <form className="card" onSubmit={save}>
        <div className="small muted">Email: {profile.email} · {profile.role === 'realtor' ? 'Realtor' : profile.role === 'landlord' ? 'Landlord / property manager' : 'Homeowner'}</div>
        <NameFields value={f.name} onChange={(v) => setF((x) => ({ ...x, name: v }))} />
        <label>Mobile phone</label><input value={f.phone} onChange={set('phone')} />
        {profile.role === 'landlord' && <><label>Company</label><input value={f.brokerage} onChange={set('brokerage')} /></>}
        {profile.role === 'realtor' && <div className="row"><div><label>Brokerage</label><input value={f.brokerage} onChange={set('brokerage')} /></div><div><label>License #</label><input value={f.license} onChange={set('license')} /></div></div>}
        <div className="btns"><button className="btn sm">Save</button></div>
      </form>
      <form className="card" onSubmit={savePw}>
        <h2>Password</h2><p className="small muted">Optional — lets you sign in without Google or an email link.</p>
        <input type="password" autoComplete="new-password" placeholder="New password (10+ characters)" value={pw} onChange={(e) => setPw(e.target.value)} />
        <div className="btns"><button className="btn sm alt">Save password</button></div>
      </form>
      {msg && <div className="ok">{msg}</div>}
    </div>
  );
}

// ---------- one home ----------
const TABS = [['work', 'Work history'], ['profile', 'Home profile'], ['plan', 'Maintenance plan'], ['docs', 'Documents'], ['request', 'Request work']];

function HomePage({ pid, profile }) {
  const realtor = profile.role === 'realtor';
  const landlord = profile.role === 'landlord';
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  const [tab, setTab] = useState(realtor ? 'inspect' : 'work');
  const load = async () => { try { setD(await rpc('portal_property', { pid })); } catch (e) { setErr(e.message); } };
  useEffect(() => { load(); }, [pid]);
  if (err) return <div className="err">{err}</div>;
  if (!d) return <p>Loading…</p>;
  const p = d.property;
  const tabs = realtor ? [['inspect', 'Inspection → estimate'], ...TABS] : landlord ? [...TABS.slice(0, 1), ['tenant', 'Tenant link'], ...TABS.slice(1)] : TABS;
  return (
    <>
      <h1>{p.nickname ? `${p.nickname} · ` : ''}{p.address}{p.town ? ', ' + p.town : ''}</h1>
      {realtor && d.client && <p className="small">Client: <strong>{d.client.name}</strong>{p.client_side ? ` (${p.client_side})` : ''}{d.client.phone ? ` · ${d.client.phone}` : ''}{d.client.email ? ` · ${d.client.email}` : ''}</p>}
      <div className="tabs">{tabs.map(([k, l]) => <button key={k} className={'btn sm' + (tab === k ? '' : ' alt')} onClick={() => setTab(k)}>{l}</button>)}</div>
      {tab === 'inspect' && <InspectionTab pid={pid} d={d} reload={load} />}
      {tab === 'tenant' && <TenantTab pid={pid} p={p} reload={load} />}
      {tab === 'work' && <WorkTab d={d} role={profile.role} />}
      {tab === 'profile' && <HomeProfileTab pid={pid} p={p} realtor={realtor} reload={load} />}
      {tab === 'plan' && <PlanTab pid={pid} plan={d.plan} reload={load} />}
      {tab === 'docs' && <DocsTab pid={pid} docs={d.documents} reload={load} />}
      {tab === 'request' && <RequestTab pid={pid} reload={load} />}
    </>
  );
}

function WorkTab({ d, role }) {
  const reqs = d.requests || [];
  const open = reqs.filter((r) => !isDone(r) && r.status !== 'cancelled');
  const done = reqs.filter(isDone);
  return (
    <>
      <h2>Open</h2>
      {open.length ? open.map((r) => <RequestCard key={r.id} r={r} role={role} />) : <p className="muted">Nothing open right now.</p>}
      <h2 style={{ marginTop: 24 }}>Completed work</h2>
      {done.length ? done.map((r) => <RequestCard key={r.id} r={r} role={role} />) : <p className="muted">Completed jobs will show here, with receipts.</p>}
    </>
  );
}

// ---- home profile ----
const FIELDS = [
  ['home_type', 'Type of home', 'Single family, townhome…'], ['year_built', 'Year built', ''], ['stories', 'Stories', ''],
  ['roof_age', 'Roof age', 'e.g. replaced 2019'], ['hvac', 'Heating & cooling', 'Brand, age, gas or heat pump'],
  ['filter_size', 'HVAC filter size', 'e.g. 16x25x1'], ['water_heater', 'Water heater', 'Gas/electric/tankless, age'],
  ['water_sewer', 'Water & sewer', 'City water / well, sewer / septic'], ['shutoffs', 'Where the shutoffs are', 'Main water, gas, breaker panel'],
  ['features', 'Other features', 'Deck, pool, crawlspace, basement…'],
];
function HomeProfileTab({ pid, p, realtor, reload }) {
  const [f, setF] = useState(() => ({ ...Object.fromEntries(FIELDS.map(([k]) => [k, p[k] || ''])), access_notes: p.access_notes || '', home_notes: p.home_notes || '', closing_date: p.closing_date || '', repair_deadline: p.repair_deadline || '' }));
  const [paint, setPaint] = useState(Array.isArray(p.paint_colors) ? p.paint_colors : []);
  const [apps, setApps] = useState(Array.isArray(p.appliances) ? p.appliances : []);
  const [msg, setMsg] = useState('');
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const save = async (e) => {
    e.preventDefault(); setMsg('');
    const payload = { ...f, paint_colors: paint.filter((x) => x.room || x.brand || x.color), appliances: apps.filter((x) => x.item || x.brand || x.model) };
    if (!realtor) { delete payload.closing_date; delete payload.repair_deadline; }
    try { await rpc('update_home_profile', { pid, d: payload }); setMsg('Saved.'); reload(); } catch (x) { setMsg(x.message); }
  };
  const editRow = (list, setList, i, k) => (e) => setList(list.map((r, j) => (j === i ? { ...r, [k]: e.target.value } : r)));
  return (
    <form onSubmit={save}>
      <div className="card"><h2>About the home</h2>
        <div className="grid2">{FIELDS.map(([k, l, ph]) => <div key={k}><label>{l}</label><input value={f[k]} placeholder={ph} onChange={set(k)} /></div>)}</div>
        <label>Access notes</label><input value={f.access_notes} onChange={set('access_notes')} placeholder="Gate, pets, parking. Please don't put door or alarm codes here — we'll ask for those by phone." />
        <label>Anything else we should know</label><textarea value={f.home_notes} onChange={set('home_notes')} />
        {realtor && <div className="row"><div><label>Closing date</label><input type="date" value={f.closing_date} onChange={set('closing_date')} /></div><div><label>Repair deadline</label><input type="date" value={f.repair_deadline} onChange={set('repair_deadline')} /></div></div>}
      </div>
      <div className="card"><h2>Paint colors</h2><p className="small muted">So touch-ups always match.</p>
        {paint.map((r, i) => <div key={i} className="row" style={{ marginBottom: 6 }}>
          <input placeholder="Room / area" value={r.room || ''} onChange={editRow(paint, setPaint, i, 'room')} />
          <input placeholder="Brand" value={r.brand || ''} onChange={editRow(paint, setPaint, i, 'brand')} />
          <input placeholder="Color name / code" value={r.color || ''} onChange={editRow(paint, setPaint, i, 'color')} />
          <input placeholder="Sheen" value={r.sheen || ''} onChange={editRow(paint, setPaint, i, 'sheen')} style={{ flex: '0 1 110px' }} />
          <button type="button" className="btn sm alt" style={{ flex: '0 0 auto' }} onClick={() => setPaint(paint.filter((_, j) => j !== i))}>✕</button></div>)}
        <button type="button" className="btn sm alt" onClick={() => setPaint([...paint, {}])}>+ Add a color</button>
      </div>
      <div className="card"><h2>Appliances</h2><p className="small muted">Model numbers make repairs and parts faster.</p>
        {apps.map((r, i) => <div key={i} className="row" style={{ marginBottom: 6 }}>
          <input placeholder="Appliance" value={r.item || ''} onChange={editRow(apps, setApps, i, 'item')} />
          <input placeholder="Brand" value={r.brand || ''} onChange={editRow(apps, setApps, i, 'brand')} />
          <input placeholder="Model #" value={r.model || ''} onChange={editRow(apps, setApps, i, 'model')} />
          <input placeholder="Year installed" value={r.year || ''} onChange={editRow(apps, setApps, i, 'year')} style={{ flex: '0 1 120px' }} />
          <button type="button" className="btn sm alt" style={{ flex: '0 0 auto' }} onClick={() => setApps(apps.filter((_, j) => j !== i))}>✕</button></div>)}
        <button type="button" className="btn sm alt" onClick={() => setApps([...apps, {}])}>+ Add an appliance</button>
      </div>
      {msg && <div className="ok">{msg}</div>}
      <div className="btns"><button className="btn">Save home profile</button></div>
    </form>
  );
}

// ---- maintenance plan ----
const ROOMS = [
  ['the-ultimate', 'Whole house'], ['keeping-up-with-the-kitchen', 'Kitchen'], ['keeping-up-with-the-bathroom', 'Bathroom'],
  ['keeping-up-with-the-laundry', 'Laundry'], ['outside-and-yard', 'Outside & yard'], ['home-safety', 'Safety'],
];
const freqKey = (f) => (/month/i.test(f) ? 'monthly' : /3 months/i.test(f) ? 'quarterly' : /spring/i.test(f) ? 'spring' : /summer/i.test(f) ? 'summer' : /fall/i.test(f) ? 'fall' : /freez/i.test(f) ? 'winter' : 'yearly');

function PlanTab({ pid, plan, reload }) {
  const [tasks, setTasks] = useState(null);
  const [room, setRoom] = useState('all');
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  useEffect(() => { fetch('cal/tasks.json').then((r) => r.json()).then(setTasks).catch(() => setErr('Could not load the checklist.')); }, []);
  const bySlug = useMemo(() => Object.fromEntries((plan || []).map((m) => [m.task_slug, m])), [plan]);
  const setItem = async (slug, t, mode, active) => {
    setBusy(slug); setErr('');
    try { await rpc('set_plan_item', { pid, p_slug: slug, p_title: t.title, p_freq: freqKey(t.freq), p_mode: mode, p_active: active }); await reload(); }
    catch (e) { setErr(e.message); }
    setBusy('');
  };
  const list = Object.entries(tasks || {}).filter(([, t]) => room === 'all' || t.page.includes(room));
  const mine = (plan || []);
  return (
    <>
      <div className="card soft">
        <h2>Your plan</h2>
        <p className="small">Pick the tasks you care about. For each one choose <strong>Remind me</strong> (add it to your calendar) or <strong>We do it</strong> — we'll open a job automatically when it's due and call you to schedule.</p>
        {mine.length ? mine.map((m) => <div key={m.id} className="spread" style={{ padding: '4px 0', borderBottom: '1px solid #ddd' }}>
          <span>{m.title}<span className="small muted"> · {m.mode === 'we_do_it' ? 'We do it' : 'Reminder'} · next {fmtDate(m.next_due)}</span></span></div>)
          : <p className="small muted">Nothing picked yet.</p>}
      </div>
      {err && <div className="err">{err}</div>}
      <div className="tabs">
        <button className={'btn sm' + (room === 'all' ? '' : ' alt')} onClick={() => setRoom('all')}>All</button>
        {ROOMS.map(([k, l]) => <button key={k} className={'btn sm' + (room === k ? '' : ' alt')} onClick={() => setRoom(k)}>{l}</button>)}
      </div>
      {!tasks ? <p>Loading…</p> : list.map(([slug, t]) => {
        const m = bySlug[slug];
        return (
          <div key={slug} className="card" style={m ? { borderColor: '#000' } : null}>
            <div className="spread"><strong>{t.title}</strong><span className="badge">{t.freq}</span></div>
            <div className="small muted" style={{ margin: '4px 0 8px' }}>{t.why}</div>
            <div className="btns" style={{ marginTop: 0 }}>
              <button className={'btn sm' + (m?.mode === 'remind' ? '' : ' alt')} disabled={busy === slug} onClick={() => setItem(slug, t, 'remind', true)}>Remind me</button>
              <button className={'btn sm' + (m?.mode === 'we_do_it' ? '' : ' alt')} disabled={busy === slug} onClick={() => setItem(slug, t, 'we_do_it', true)}>We do it</button>
              <a className="btn sm alt" href={`cal.html?t=${encodeURIComponent(slug)}`} target="_blank" rel="noreferrer">Add to calendar</a>
              {m && <button className="btn sm alt" disabled={busy === slug} onClick={() => setItem(slug, t, m.mode, false)}>Remove</button>}
            </div>
          </div>);
      })}
      <p className="small muted">Full checklists with how-tos: <a href={SITE + '/the-ultimate-home-maintenance-checklist-a-comprehensive-guide-to-keeping-your-home-in-top-shape/'} target="_blank" rel="noreferrer">home maintenance checklist</a>.</p>
    </>
  );
}

// ---- documents ----
const safeName = (n) => String(n || 'file').replace(/[^\w.\-]+/g, '_').slice(-80);
export async function uploadDoc(pid, file, kind) {
  const path = `${pid}/${crypto.randomUUID()}-${safeName(file.name)}`;
  const { error } = await sb.storage.from('docs').upload(path, file, { contentType: file.type || 'application/octet-stream' });
  if (error) throw new Error(error.message);
  return rpc('add_document', { pid, p_kind: kind, p_path: path, p_filename: file.name, p_mime: file.type || null, p_size: file.size });
}
export async function openDoc(path) {
  const { data, error } = await sb.storage.from('docs').createSignedUrl(path, 300);
  if (error) return alert(error.message);
  window.open(data.signedUrl, '_blank', 'noopener');
}
const KINDS = [['photo', 'Photo'], ['warranty', 'Warranty'], ['manual', 'Manual'], ['receipt', 'Receipt'], ['inspection', 'Inspection report'], ['other', 'Other']];

function DocsTab({ pid, docs, reload }) {
  const [kind, setKind] = useState('photo');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const up = async (e) => {
    const files = [...(e.target.files || [])]; e.target.value = '';
    if (!files.length) return;
    setBusy(true); setErr('');
    try { for (const f of files) { if (f.size > 50e6) throw new Error(`${f.name} is over 50 MB.`); await uploadDoc(pid, f, kind); } await reload(); }
    catch (x) { setErr(x.message); }
    setBusy(false);
  };
  return (
    <>
      <div className="card soft">
        <h2>Upload</h2>
        <p className="small">Warranties, manuals, receipts and photos — all in one place for this home. Only people on this home's account and our office can see them.</p>
        <div className="row"><div><label>Type</label><select value={kind} onChange={(e) => setKind(e.target.value)}>{KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
          <div><label>Files</label><input type="file" multiple disabled={busy} onChange={up} accept="image/*,application/pdf,.doc,.docx,.txt" /></div></div>
        {busy && <p className="small">Uploading…</p>}
        {err && <div className="err">{err}</div>}
      </div>
      {(docs || []).length ? (
        <table><thead><tr><th>File</th><th>Type</th><th className="hide-sm">Added</th></tr></thead>
          <tbody>{docs.map((d) => <tr key={d.id}><td><button className="link" onClick={() => openDoc(d.path)}>{d.filename}</button></td><td>{d.kind}</td><td className="hide-sm small">{fmtDate(d.created_at)}</td></tr>)}</tbody></table>
      ) : <p className="muted">No documents yet.</p>}
    </>
  );
}

// ---- request work ----
const WORK = ['Carpentry', 'Drywall', 'Painting', 'Plumbing', 'Electrical (minor)', 'Doors & windows', 'Flooring', 'Deck & fence', 'Assembly / mounting', 'Pressure washing', 'Other'];
function RequestTab({ pid, reload }) {
  const [types, setTypes] = useState([]);
  const [desc, setDesc] = useState('');
  const [urg, setUrg] = useState('Flexible');
  const [done, setDone] = useState(null);
  const [err, setErr] = useState('');
  const send = async (e) => {
    e.preventDefault(); setErr('');
    try { setDone(await rpc('create_portal_request', { pid, p_work_types: types, p_description: desc, p_urgency: urg })); reload(); }
    catch (x) { setErr(x.message); }
  };
  if (done) return <div className="ok">Got it — request #{done} is in. We'll be in touch soon. You'll see it under Work history.</div>;
  return (
    <form className="card" onSubmit={send}>
      <h2>Request work at this home</h2>
      <label>Type of work</label>
      <div className="chips">{WORK.map((w) => <span key={w} className={'chip' + (types.includes(w) ? ' on' : '')} onClick={() => setTypes(types.includes(w) ? types.filter((x) => x !== w) : [...types, w])}>{w}</span>)}</div>
      <label htmlFor="p-desc">What needs doing?</label><SpeechTextarea id="p-desc" required value={desc} onChange={setDesc} placeholder="Describe the problem and where it is. You can add photos in the Documents tab." />
      <label>How soon?</label>
      <select value={urg} onChange={(e) => setUrg(e.target.value)}>{['Emergency (active leak, no power, safety issue)', 'Within a week', 'Within a month', 'Flexible'].map((u) => <option key={u}>{u}</option>)}</select>
      {err && <div className="err">{err}</div>}
      <div className="btns"><button className="btn">Send request</button></div>
    </form>
  );
}

// ---- landlord: tenant report link ----
function TenantTab({ pid, p, reload }) {
  const [f, setF] = useState({ nickname: p.nickname || '', tenant_name: p.tenant_name || '', tenant_phone: p.tenant_phone || '' });
  const [msg, setMsg] = useState('');
  const [copied, setCopied] = useState(false);
  const url = `${appBase()}#/t/${p.tenant_token}`;
  const first = String(f.tenant_name || '').split(' ')[0];
  const text = `Hi${first ? ' ' + first : ''}, for any maintenance problems at ${p.address}, you can report them here and Running With Tools Handyman will reach out to schedule: ${url}`;
  const copy = async (t) => { try { await navigator.clipboard.writeText(t); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* ignore */ } };
  return (
    <>
      <div className="card">
        <h2>Tenant problem-report link</h2>
        <p className="small">Give this to your tenant. They can report a problem without an account; it comes to us and shows up under Work history here. Estimates still come to you to approve.</p>
        <div className="linkbox"><input readOnly value={url} onFocus={(e) => e.target.select()} /><button className="btn sm" onClick={() => copy(url)}>{copied ? 'Copied' : 'Copy'}</button></div>
        <div className="btns">
          {f.tenant_phone && <a className="btn sm" href={`sms:${f.tenant_phone.replace(/[^\d+]/g, '')}?&body=${encodeURIComponent(text)}`}>Text it to {first || 'tenant'}</a>}
          <button className="btn sm alt" onClick={() => copy(text)}>Copy message</button>
          <button className="btn sm alt" onClick={async () => {
            if (!window.confirm('Make a new link? The old link will stop working (use this when a tenant moves out).')) return;
            try { await rpc('new_tenant_link', { pid }); await reload(); setMsg('New link made. The old one no longer works.'); } catch (x) { setMsg(x.message); }
          }}>New link (tenant moved out)</button>
        </div>
      </div>
      <form className="card" onSubmit={async (e) => { e.preventDefault(); try { await rpc('update_home_profile', { pid, d: f }); setMsg('Saved.'); reload(); } catch (x) { setMsg(x.message); } }}>
        <h2>Property &amp; tenant</h2>
        <label>Nickname</label><input value={f.nickname} onChange={(e) => setF({ ...f, nickname: e.target.value })} placeholder="e.g. Oak St duplex – Unit B" />
        <NameFields who="Tenant " value={f.tenant_name} onChange={(v) => setF((x) => ({ ...x, tenant_name: v }))} />
        <label>Tenant phone</label><input type="tel" value={f.tenant_phone} onChange={(e) => setF({ ...f, tenant_phone: e.target.value })} />
        <div className="btns"><button className="btn sm">Save</button></div>
      </form>
      {msg && <div className="ok">{msg}</div>}
    </>
  );
}

// ---- realtor: inspection → AI work order ----
function InspectionTab({ pid, d, reload }) {
  const [report, setReport] = useState(null);
  const [photos, setPhotos] = useState([]);
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const insps = d.inspections || [];
  const working = insps.some((i) => ['uploaded', 'processing'].includes(i.status));
  useEffect(() => {
    if (!working) return undefined;
    const t = setInterval(reload, 6000);
    return () => clearInterval(t);
  }, [working]);
  const run = async (iid) => {
    const { error } = await sb.functions.invoke('inspection-ai', { body: { inspection_id: iid } });
    if (error) throw new Error(error.message);
  };
  const submit = async (e) => {
    e.preventDefault(); setErr('');
    if (!report && !photos.length) return setErr('Add the inspection report (PDF) or some photos.');
    if (report && report.size > 30e6) return setErr('The report is over 30 MB. Try a smaller PDF.');
    const tooBig = photos.find((p) => p.size > 5e6);
    if (tooBig) return setErr(`${tooBig.name} is over 5 MB. Photos straight from a phone usually work; screenshots of very large images may not.`);
    try {
      setBusy('Uploading report…');
      const rid = report ? await uploadDoc(pid, report, 'inspection') : null;
      const pids = [];
      for (let i = 0; i < photos.length; i++) { setBusy(`Uploading photo ${i + 1} of ${photos.length}…`); pids.push(await uploadDoc(pid, photos[i], 'photo')); }
      setBusy('Starting…');
      const iid = await rpc('start_inspection', { pid, p_report: rid, p_photos: pids, p_notes: notes });
      await run(iid);
      setReport(null); setPhotos([]); setNotes('');
      await reload();
    } catch (x) { setErr(x.message); }
    setBusy('');
  };
  const label = { uploaded: 'Uploaded', processing: 'Reading the report…', ready: 'With our office for pricing', error: 'Needs attention', converted: 'Estimate created' };
  return (
    <>
      <form className="card" onSubmit={submit}>
        <h2>Upload a home inspection</h2>
        <p className="small">Upload the inspection report and any photos. We read it, turn each finding into a repair line item, and our office prices it. You'll see the estimate here once it's ready — your client signs it.</p>
        <label>Inspection report (PDF, up to 30 MB)</label>
        <input type="file" accept="application/pdf" onChange={(e) => setReport(e.target.files[0] || null)} />
        <label>Photos (optional, JPG/PNG up to 5 MB each, up to 20)</label>
        <input type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={(e) => setPhotos([...(e.target.files || [])].slice(0, 20))} />
        <label>Notes for us (optional)</label>
        <textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. Buyer only wants the safety items. Seller already fixed the gutter." />
        {err && <div className="err">{err}</div>}
        <div className="btns"><button className="btn" disabled={!!busy}>{busy || 'Upload and start'}</button></div>
      </form>
      {insps.length > 0 && <h2>Uploads</h2>}
      {insps.map((i) => (
        <div key={i.id} className="card">
          <div className="spread"><strong>{fmtDateTime(i.created_at)}</strong><span className={'badge' + (i.status === 'ready' || i.status === 'converted' ? ' solid' : '')}>{label[i.status] || i.status}</span></div>
          {i.summary && <p style={{ margin: '8px 0' }}>{i.summary}</p>}
          {i.item_count > 0 && <div className="small muted">{i.item_count} repair items found. Pricing comes from our office.</div>}
          {i.status === 'error' && <div className="small">We couldn't read this one automatically — our office has it and will follow up. <button className="link" onClick={async () => { try { await run(i.id); reload(); } catch (x) { setErr(x.message); } }}>Try again</button></div>}
          {i.notes && <div className="small muted">Your notes: {i.notes}</div>}
        </div>
      ))}
    </>
  );
}
