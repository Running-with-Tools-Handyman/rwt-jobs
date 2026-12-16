// Subcontractor onboarding packet. The office sends a private link (#/subjoin/<token>, no login needed);
// the sub fills in business, W-9, license, insurance, payment and emergency details, uploads papers and
// signs an independent contractor acknowledgment. Tables and functions: supabase/migrations/20261216_sub_onboarding.sql.
import React, { useEffect, useState } from 'react';
import { sb, fmtDate, link, smsHref, mailHref } from './lib.js';
import { NavRow } from './nav.jsx';
import { SignBlock, SignedLine } from './signature.jsx';
import { TakeTest, Lesson, Links, trainingState, STATE_BADGE } from './hr.jsx';
import { RequiredVideos, requiredVideos, subLog, videoSummary } from './training_videos.jsx';

export const INSURANCE_REFERRAL = 'https://refer.nextinsurance.com/swbkYix';
const W9_FORM = 'https://www.irs.gov/pub/irs-pdf/fw9.pdf';

export const SUB_DOCS = [
  ['w9', 'Signed W-9', true],
  ['coi', 'Certificate of insurance (general liability)', false],
  ['wc', "Workers' comp certificate", false],
  ['wc_exemption', "Workers' comp exemption", false],
  ['license', 'License / SC registration card', false],
  ['id', "Driver's license or photo ID", false],
  ['other', 'Other', false],
];
const docLabel = (k) => SUB_DOCS.find((d) => d[0] === k)?.[1] || k;
const BUSINESS = [['sole', 'Sole proprietor / just me'], ['llc', 'LLC'], ['s_corp', 'S corporation'], ['c_corp', 'C corporation'], ['partnership', 'Partnership']];
const PAY = [['check', 'Check'], ['ach', 'Direct deposit (ACH)'], ['zelle', 'Zelle'], ['other', 'Other']];
export const subPacketLink = (token) => link('/subjoin/' + token);
const packetText = (first, url) => `Hi ${first || 'there'}, it's Running With Tools Handyman. Before we send you work, please fill out our subcontractor packet: your business info, W-9, license and insurance. It takes about 10 minutes and you can do it on your phone: ${url}`;
const onPhone = () => /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '');
const gmailHref = (to, subject, body) => `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(to || '')}&su=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* fall back */ }
  try {
    const t = document.createElement('textarea'); t.value = text; t.setAttribute('readonly', ''); t.style.position = 'fixed'; t.style.opacity = '0';
    document.body.append(t); t.select(); const ok = document.execCommand('copy'); t.remove(); return ok;
  } catch { return false; }
}

// ---------------- office: send the link ----------------
export function SubPacketShare({ sub, token }) {
  const [done, setDone] = useState('');
  const url = subPacketLink(token);
  const msg = packetText(String(sub.name || '').split(' ')[0], url);
  const subject = 'Running With Tools subcontractor packet';
  const phone = onPhone();
  const copy = async (what, text) => setDone((await copyText(text)) ? what : 'fail');
  return (<>
    <div className="linkbox small" style={{ wordBreak: 'break-all', userSelect: 'all' }}>{url}</div>
    <div className="btns">
      <button type="button" className="btn sm" onClick={() => copy('message', msg)}>{done === 'message' ? 'Message copied ✓' : 'Copy message'}</button>
      <button type="button" className="btn sm alt" onClick={() => copy('link', url)}>{done === 'link' ? 'Link copied ✓' : 'Copy link'}</button>
      {phone && sub.phone && <a className="btn sm alt" href={smsHref(sub.phone, msg)}>Text it</a>}
      {phone ? <a className="btn sm alt" href={mailHref(sub.email || '', subject, msg)}>Email it</a>
        : <a className="btn sm alt" href={gmailHref(sub.email, subject, msg)} target="_blank" rel="noopener">Email with Gmail</a>}
    </div>
    {done === 'fail' && <div className="err">Couldn't copy here. Select the link above and copy it by hand.</div>}
    <p className="small muted" style={{ margin: '4px 0 0' }}>The link works for 30 days. They can come back to it and fix things until then.</p>
  </>);
}

// New sub: name and contact, then a link. They start inactive until you approve the packet.
export function SubPacketNew({ onClose, onMade }) {
  const [f, setF] = useState({ name: '', phone: '', email: '' });
  const [made, setMade] = useState(null);
  const [err, setErr] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const create = async (ev) => {
    ev.preventDefault(); setErr('');
    try {
      const { data: sub, error } = await sb.from('subcontractors').insert({ name: f.name.trim(), phone: f.phone.trim() || null, email: f.email.trim().toLowerCase() || null, active: false, onboarding_status: 'sent' }).select('*').single();
      if (error) throw error;
      const inv = await sb.from('sub_invites').insert({ sub_id: sub.id }).select('token').single();
      if (inv.error) throw inv.error;
      setMade({ sub, token: inv.data.token }); onMade?.();
    } catch (x) { setErr(x.message); }
  };
  if (made) return (
    <div className="card"><h2 style={{ marginTop: 0 }}>Packet link for {made.sub.name}</h2>
      <SubPacketShare sub={made.sub} token={made.token} />
      <div className="btns"><button className="btn sm alt" onClick={onClose}>Done</button></div></div>);
  return (
    <form className="card" onSubmit={create}>
      <h2 style={{ marginTop: 0 }}>Send an onboarding packet</h2>
      <p className="small muted" style={{ marginTop: 0 }}>They fill in their own business info, W-9, license and insurance, upload the papers, and sign. They stay off your active list until you approve it.</p>
      {err && <div className="err">{err}</div>}
      <label>Name</label><input required value={f.name} onChange={set('name')} />
      <div className="row"><div><label>Mobile</label><input type="tel" value={f.phone} onChange={set('phone')} /></div><div><label>Email</label><input type="email" value={f.email} onChange={set('email')} /></div></div>
      <div className="btns"><button className="btn sm">Make the link</button><button type="button" className="btn sm alt" onClick={onClose}>Cancel</button></div>
    </form>);
}

// ---------------- office: what came back ----------------
export function SubPacketPanel({ sub, onChanged }) {
  const [docs, setDocs] = useState(null);
  const [share, setShare] = useState(null);
  const [err, setErr] = useState('');
  const load = () => sb.from('sub_documents').select('*').eq('sub_id', sub.id).order('created_at').then(({ data, error }) => { if (error) setErr(error.message); else setDocs(data || []); });
  useEffect(() => { load(); }, [sub.id]);
  const open = async (d) => {
    const { data, error } = await sb.storage.from('subs').createSignedUrl(d.file_path, 300);
    if (error) setErr(error.message); else window.open(data.signedUrl, '_blank', 'noopener');
  };
  const send = async () => {
    setErr('');
    const { data, error } = await sb.from('sub_invites').insert({ sub_id: sub.id }).select('token').single();
    if (error) return setErr(error.message);
    if (!sub.onboarding_status) await sb.from('subcontractors').update({ onboarding_status: 'sent' }).eq('id', sub.id);
    setShare(data.token);
  };
  const approve = async () => {
    setErr('');
    const { error } = await sb.from('subcontractors').update({ onboarding_status: 'approved', onboarded_at: new Date().toISOString(), active: true }).eq('id', sub.id);
    if (error) setErr(error.message); else onChanged?.();
  };
  const R = ({ k, v }) => (v ? <div className="small"><span className="muted">{k}:</span> {v}</div> : null);
  const ins = sub.has_gl_insurance === false ? 'No general liability insurance' : sub.has_gl_insurance ? `${sub.insurance_carrier || 'Carrier not given'}${sub.insurance_policy ? ' #' + sub.insurance_policy : ''}${sub.insurance_expires ? ', expires ' + fmtDate(sub.insurance_expires) : ''}` : '';
  const wc = { yes: `Has workers' comp${sub.wc_expires ? ', expires ' + fmtDate(sub.wc_expires) : ''}`, exempt: 'Exempt from workers\' comp', no: "No workers' comp" }[sub.has_workers_comp];
  return (
    <div className="card soft" style={{ marginTop: 12 }}>
      <div className="spread"><strong>Onboarding packet</strong>
        <span className={sub.onboarding_status === 'submitted' ? 'badge urgent' : 'badge'}>{{ sent: 'Sent, not filled in', submitted: 'Filled in, review it', approved: 'Approved' }[sub.onboarding_status] || 'Not sent'}</span></div>
      {err && <div className="err">{err}</div>}
      {sub.agreement_signed_on ? (<>
        <R k="Business" v={[BUSINESS.find((b) => b[0] === sub.business_type)?.[1], sub.years_in_business ? `${sub.years_in_business} years` : '', sub.website].filter(Boolean).join(' · ')} />
        <R k="Tax ID (last 4)" v={sub.ein_last4} />
        <R k="License" v={[sub.sc_registration && `SC ${sub.sc_registration}`, sub.nc_license && `NC ${sub.nc_license}`, sub.license_expires && `expires ${fmtDate(sub.license_expires)}`].filter(Boolean).join(', ')} />
        <R k="Insurance" v={ins} />
        <R k="Workers' comp" v={wc} />
        <R k="Paid by" v={[PAY.find((p) => p[0] === sub.payment_method)?.[1], sub.payment_note].filter(Boolean).join(': ')} />
        <R k="Emergency contact" v={[sub.emergency_name, sub.emergency_phone].filter(Boolean).join(', ')} />
        <SignedLine png={sub.agreement_sig_png} name={sub.agreement_signer} date={sub.agreement_signed_on} />
      </>) : <p className="small muted">Nothing filled in yet.</p>}
      {docs && docs.length > 0 && (<div style={{ marginTop: 8 }}><span className="small muted">Papers:</span>
        {docs.map((d) => <div key={d.id} className="small"><button type="button" className="link" onClick={() => open(d)}>{docLabel(d.kind)}</button> <span className="muted">({fmtDate(d.created_at)})</span></div>)}</div>)}
      {share && <div style={{ marginTop: 8 }}><SubPacketShare sub={sub} token={share} /></div>}
      <div className="btns">
        {!share && <button type="button" className="btn sm alt" onClick={send}>{sub.onboarding_status ? 'Send a new packet link' : 'Send onboarding packet'}</button>}
        {sub.onboarding_status === 'submitted' && <button type="button" className="btn sm" onClick={approve}>Approve and make active</button>}
      </div>
    </div>);
}

// ---------------- the sub's side ----------------
export function SubJoin({ token }) {
  const [info, setInfo] = useState(null);
  const [f, setF] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState('');
  const [saved, setSaved] = useState(false);
  const [sigName, setSigName] = useState(null);
  const [sig, setSig] = useState('');
  const load = () => sb.rpc('sub_invite_info', { p_token: token }).then(({ data, error }) => {
    const d = error ? { ok: false, reason: error.message } : data;
    setInfo(d);
    if (d.ok && !f) setF(Object.fromEntries(Object.entries(d.sub).map(([k, v]) => [k, v == null ? '' : String(v)])));
  });
  useEffect(() => { load(); }, [token]);
  const wrap = (body) => <div className="glassy glassy-login"><NavRow top /><div className="wrap">{body}</div></div>;
  if (!info) return wrap(<p>Loading…</p>);
  if (!info.ok) return wrap(<div className="narrow"><h1>Subcontractor packet</h1><div className="err">{info.reason}</div></div>);
  if (!f) return wrap(<p>Loading…</p>);
  const set = (k) => (e) => { setSaved(false); setF({ ...f, [k]: e.target.value }); };
  const has = (kind) => (info.docs || []).some((d) => d.kind === kind);
  const upload = async (kind, file) => {
    if (!file) return;
    setBusy(kind); setErr('');
    try {
      const ext = (file.name.split('.').pop() || 'jpg').replace(/[^\w]/g, '').slice(0, 5);
      const path = `${token}/${Date.now()}-${kind}.${ext}`;
      const { error } = await sb.storage.from('subs').upload(path, file, { contentType: file.type || 'application/octet-stream' });
      if (error) throw new Error(error.message);
      const exp = kind === 'coi' ? f.insurance_expires : kind === 'wc' ? f.wc_expires : kind === 'license' ? f.license_expires : '';
      const r = await sb.rpc('sub_add_document', { p_token: token, p_kind: kind, p_path: path, p_expires: exp || null });
      if (r.error) throw new Error(r.error.message);
      await load();
    } catch (x) { setErr(x.message); }
    setBusy('');
  };
  const save = async (ev) => {
    ev.preventDefault(); setErr('');
    if (f.ein_last4 && !/^\d{4}$/.test(f.ein_last4)) return setErr('Tax ID: only the last 4 digits.');
    if (f.has_gl_insurance === '') return setErr('Answer whether you have general liability insurance.');
    const signer = (sigName ?? f.name).trim();
    if (!signer || !sig) return setErr('Print your name and sign at the bottom.');
    const { error } = await sb.rpc('sub_save_onboarding', { p_token: token, p: f, p_signer: signer, p_sig: sig });
    if (error) return setErr(error.message);
    setSaved(true); window.scrollTo({ top: 0, behavior: 'smooth' }); load();
  };
  const Up = ({ k, label }) => (
    <div className="uprow">
      <span>{has(k) ? '✓ ' : ''}{label}</span>
      <label className={'btn sm' + (has(k) ? ' alt' : '')} style={{ cursor: 'pointer' }}>
        {busy === k ? 'Uploading…' : has(k) ? 'Add another' : 'Upload'}
        <input type="file" accept="image/*,application/pdf" style={{ display: 'none' }} aria-label={'Upload ' + label} disabled={!!busy} onChange={(e) => upload(k, e.target.files[0])} />
      </label>
    </div>);
  const noIns = f.has_gl_insurance === 'false';
  return wrap(
    <form className="narrow subjoin" onSubmit={save}>
      <h1>Subcontractor packet</h1>
      {saved && <div className="ok">Thanks! Your packet is in. The office will look it over. {!has('w9') ? 'Please also upload your W-9 below.' : ''}</div>}
      {info.submitted && !saved && <div className="card soft small">You already sent this. You can fix anything and sign again until the link expires.</div>}
      <p className="small muted">For Running With Tools Handyman. Only the office sees what you enter here.</p>

      <div className="card">
        <h2 style={{ marginTop: 0 }}>You and your business</h2>
        <label>Your name</label><input required value={f.name} onChange={set('name')} autoComplete="name" />
        <label>Business name (if any)</label><input value={f.company} onChange={set('company')} autoComplete="organization" />
        <label>Business type</label><select aria-label="Business type" value={f.business_type} onChange={set('business_type')}><option value="">Pick one</option>{BUSINESS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        <div className="row"><div><label>Mobile</label><input required type="tel" value={f.phone} onChange={set('phone')} autoComplete="tel" /></div><div><label>Email</label><input required type="email" value={f.email} onChange={set('email')} autoComplete="email" /></div></div>
        <label>Mailing address</label><input value={f.home_address} onChange={set('home_address')} autoComplete="street-address" placeholder="Street, city, state, ZIP" />
        <label>Trades you do</label><input value={f.trades} onChange={set('trades')} placeholder="Plumbing, drywall, painting…" />
        <div className="row"><div><label>Years in business</label><input type="number" min="0" max="80" value={f.years_in_business} onChange={set('years_in_business')} /></div><div><label>Website or Facebook (optional)</label><input value={f.website} onChange={set('website')} /></div></div>
      </div>

      <div className="card">
        <h2 style={{ marginTop: 0 }}>Taxes (W-9)</h2>
        <p className="small" style={{ marginTop: 0 }}>We need a signed W-9 to pay you and send your 1099. <a href={W9_FORM} target="_blank" rel="noreferrer">Get a blank W-9 from the IRS</a>, fill it in, sign it, and upload a photo or the PDF.</p>
        <label>Tax ID (EIN or SSN), last 4 only</label><input inputMode="numeric" maxLength={4} pattern="\d{4}" value={f.ein_last4} onChange={set('ein_last4')} autoComplete="off" placeholder="1234" />
        <p className="small muted" style={{ margin: '4px 0 0' }}>The full number goes on the W-9 only. Don't type it here.</p>
        <Up k="w9" label="Signed W-9" />
      </div>

      <div className="card">
        <h2 style={{ marginTop: 0 }}>License</h2>
        <div className="row"><div><label>SC license / registration #</label><input value={f.sc_registration} onChange={set('sc_registration')} /></div><div><label>NC license # (if any)</label><input value={f.nc_license} onChange={set('nc_license')} /></div></div>
        <label>Expires</label><input type="date" value={f.license_expires} onChange={set('license_expires')} />
        <Up k="license" label="License / registration card" />
      </div>

      <div className="card" id="insurance">
        <h2 style={{ marginTop: 0 }}>Insurance</h2>
        <label>Do you have general liability insurance?</label>
        <div className="btns" role="radiogroup" aria-label="General liability insurance" style={{ marginTop: 4 }}>
          {[['true', 'Yes'], ['false', 'No']].map(([v, l]) => <button key={v} type="button" role="radio" aria-checked={f.has_gl_insurance === v} className={'btn sm' + (f.has_gl_insurance === v ? '' : ' alt')} onClick={() => setF({ ...f, has_gl_insurance: v })}>{f.has_gl_insurance === v ? '✓ ' : ''}{l}</button>)}
        </div>
        {f.has_gl_insurance === 'true' && (<>
          <div className="row"><div><label>Insurance company</label><input value={f.insurance_carrier} onChange={set('insurance_carrier')} /></div><div><label>Policy #</label><input value={f.insurance_policy} onChange={set('insurance_policy')} /></div></div>
          <label>Expires</label><input type="date" value={f.insurance_expires} onChange={set('insurance_expires')} />
          <Up k="coi" label="Certificate of insurance (COI)" />
          <p className="small muted" style={{ margin: '4px 0 0' }}>Ask your agent for a certificate naming Running With Tools Handyman as certificate holder.</p>
        </>)}
        {noIns && (
          <div className="card getins">
            <strong>You'll need insurance before working on our jobs.</strong>
            <p className="small" style={{ margin: '6px 0 10px' }}>NEXT Insurance sells general liability for contractors online, often in a few minutes, with a certificate you can download right away.</p>
            <a className="btn" href={INSURANCE_REFERRAL} target="_blank" rel="noopener noreferrer">Get insurance</a>
            <p className="small muted" style={{ margin: '8px 0 0' }}>Once you have it, come back to this link, pick Yes and upload your certificate.</p>
          </div>)}
        <label style={{ marginTop: 14 }}>Workers' comp</label>
        <select aria-label="Workers' comp" value={f.has_workers_comp} onChange={set('has_workers_comp')}>
          <option value="">Pick one</option><option value="yes">I carry workers' comp</option><option value="exempt">I'm exempt (no employees, or under the state minimum)</option><option value="no">I don't have it</option>
        </select>
        {f.has_workers_comp === 'yes' && (<><label>Workers' comp expires</label><input type="date" value={f.wc_expires} onChange={set('wc_expires')} /><Up k="wc" label="Workers' comp certificate" /></>)}
        {f.has_workers_comp === 'exempt' && <Up k="wc_exemption" label="Exemption form (if you have one)" />}
      </div>

      <div className="card">
        <h2 style={{ marginTop: 0 }}>Getting paid</h2>
        <label>How do you want to be paid?</label><select aria-label="How do you want to be paid" value={f.payment_method} onChange={set('payment_method')}><option value="">Pick one</option>{PAY.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        <label>Details (Zelle phone or email, who to make checks out to)</label><input value={f.payment_note} onChange={set('payment_note')} />
        <p className="small muted" style={{ margin: '4px 0 0' }}>Don't put bank account numbers here. The office will get those from you directly if you pick direct deposit.</p>
      </div>

      <div className="card">
        <h2 style={{ marginTop: 0 }}>Emergency contact</h2>
        <div className="row"><div><label>Name</label><input value={f.emergency_name} onChange={set('emergency_name')} /></div><div><label>Phone</label><input type="tel" value={f.emergency_phone} onChange={set('emergency_phone')} /></div></div>
        <Up k="id" label="Driver's license or photo ID (optional)" />
      </div>

      <div className="card">
        <h2 style={{ marginTop: 0 }}>Sign</h2>
        <ul className="small" style={{ marginTop: 0, paddingLeft: 20 }}>
          <li>I work as an independent contractor, not an employee of Running With Tools Handyman. I set my own methods and supply my own tools, and I pay my own taxes.</li>
          <li>I'll keep my license and insurance current, and tell the office right away if either one lapses.</li>
          <li>I'll follow safety rules on every job and treat homeowners and their homes with respect.</li>
          <li>The information I entered is true, and the W-9 I upload is correct.</li>
        </ul>
        <SignBlock name={sigName ?? f.name} setName={setSigName} setSig={setSig} />
      </div>
      {err && <div className="err">{err}</div>}
      <div className="btns"><button className="btn">Sign and send my packet</button></div>
    </form>);
}

// ---------------- safety trainings for subs ----------------
export const subTrainLink = (portalToken) => link('/subtrain/' + portalToken);

// The sub's side: #/subtrain/<job board token>. Same lessons, videos and graded tests as employees.
export function SubTrainings({ token }) {
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  const [openT, setOpenT] = useState(null);
  const [testing, setTesting] = useState(null);
  const [left, setLeft] = useState({});
  const videosLeft = (t) => left[t.record_id] ?? requiredVideos(t.links, t.videos).filter((v) => !v.done).length;
  const load = () => sb.rpc('sub_trainings', { p_token: token }).then(({ data, error }) => (error ? setErr(error.message) : setD(data)));
  useEffect(() => { load(); }, [token]);
  const api = { load: (id) => sb.rpc('sub_test', { p_token: token, p_record: id }), submit: (id, answers) => sb.rpc('sub_submit_test', { p_token: token, p_record: id, p_answers: answers }) };
  const wrap = (body) => <div className="glassy glassy-login"><NavRow top /><div className="wrap"><div className="narrow">{body}</div></div></div>;
  if (err) return wrap(<><h1>Safety trainings</h1><div className="err">{err}</div></>);
  if (!d) return wrap(<p>Loading…</p>);
  const due = d.trainings.filter((t) => trainingState(t) !== 'current');
  return wrap(<>
    <h1>Safety trainings</h1>
    <p className="small muted">For {d.name}, from Running With Tools Handyman. <a href={`#/sub/${token}`}>Back to my jobs</a></p>
    <div className="card" id="sub-trainings">
      {!d.trainings.length ? <p className="small muted" style={{ margin: 0 }}>Nothing assigned to you yet.</p> : (<>
        {due.length > 0 && <p className="small" style={{ marginTop: 0 }}><strong>{due.length} to do.</strong> Open each one, read the lesson, watch every video, then take the test. The test unlocks after the videos.</p>}
        {d.trainings.map((t) => { const st = trainingState(t); const isOpen = openT === t.record_id; return (
          <div key={t.record_id} className="trow">
            <div className="spread">
              <button type="button" className="link" style={{ fontWeight: 700, textAlign: 'left' }} aria-expanded={isOpen} onClick={() => { setOpenT(isOpen ? null : t.record_id); setTesting(null); }}>{t.title}</button>
              <span className={STATE_BADGE[st]}>{st}</span></div>
            <div className="small muted">
              {t.completed_on ? `Done ${fmtDate(t.completed_on)}${t.expires_on ? ` · next due ${fmtDate(t.expires_on)}` : ''}` : (t.due_on ? `Due ${fmtDate(t.due_on)}` : '')}
              {t.best_score != null ? ` · best test score ${t.best_score}%` : ''}
              {t.test_passed_on && t.hands_on && !t.completed_on ? ' · test passed, waiting for a hands-on check from the office' : ''}</div>
            {isOpen && (<div style={{ marginTop: 10 }}>
              {t.osha_ref && <div className="small muted">{t.osha_ref}</div>}
              <Lesson text={t.lesson} />
              <RequiredVideos recordId={t.record_id} links={t.links} progress={t.videos} log={subLog(token, t.record_id)} onChange={(v) => setLeft((m) => ({ ...m, [t.record_id]: v.filter((x) => !x.done).length }))} />
              <Links links={t.links} readingOnly />
              {testing === t.record_id
                ? <TakeTest recordId={t.record_id} api={api} onCancel={() => setTesting(null)} onDone={() => { setTesting(null); load(); }} />
                : Number(t.questions) > 0
                  ? (videosLeft(t) > 0
                    ? <div className="btns"><button className="btn sm" disabled title="Watch every video first">Take the test</button><span className="small muted" style={{ alignSelf: 'center' }}>Locked until you watch {videosLeft(t) === 1 ? 'the last video' : `all ${videosLeft(t)} videos`}.</span></div>
                    : <div className="btns"><button className="btn sm" onClick={() => setTesting(t.record_id)}>{t.test_passed_on ? 'Retake the test' : 'Take the test'}</button></div>)
                  : <p className="small muted">No online test for this one. The office signs it off.</p>}
            </div>)}
          </div>); })}
      </>)}
    </div>
  </>);
}

// A card on the sub's job board when they have trainings.
export function SubTrainingCard({ token }) {
  const [d, setD] = useState(null);
  useEffect(() => { sb.rpc('sub_trainings', { p_token: token }).then(({ data, error }) => setD(error ? null : data)); }, [token]);
  if (!d || !d.trainings.length) return null;
  const due = d.trainings.filter((t) => trainingState(t) !== 'current').length;
  return (
    <a className={'bigcard' + (due ? '' : ' thin')} href={`#/subtrain/${token}`}>
      <div className="bigmain"><div className="bigwhat">{due ? `Safety trainings: ${due} to do` : 'Safety trainings: all done'}</div><div className="small muted">Lessons, OSHA videos and a short test for each one.</div></div>
      {due > 0 && <span className="btn bigbtn">Open →</span>}
    </a>);
}

// Office: a sub's trainings, inside their Subs card.
export function SubTrainingsPanel({ sub }) {
  const [d, setD] = useState(null);
  const [pick, setPick] = useState('');
  const [due, setDue] = useState('');
  const [err, setErr] = useState('');
  const [copied, setCopied] = useState(false);
  const load = () => Promise.all([
    sb.from('safety_trainings').select('id, title, active, renew_months, links').eq('active', true).order('sort'),
    sb.from('sub_training_records').select('*').eq('sub_id', sub.id).order('assigned_on', { ascending: false }),
    sb.from('training_video_views').select('*').eq('sub_id', sub.id),
  ]).then(([t, r, v]) => { if (r.error) setErr(r.error.message); else setD({ list: t.data || [], recs: r.data || [], views: v.data || [] }); });
  useEffect(() => { load(); }, [sub.id]);
  if (!d) return err ? <div className="err small">{err}</div> : null;
  const run = async (p) => { setErr(''); const { error } = await p; if (error) setErr(error.message); else load(); };
  const title = (id) => d.list.find((t) => t.id === id)?.title || 'Training';
  const done = (r) => { const t = d.list.find((x) => x.id === r.training_id); const today = new Date().toISOString().slice(0, 10);
    const exp = t?.renew_months ? (() => { const x = new Date(today + 'T12:00:00'); x.setMonth(x.getMonth() + t.renew_months); return x.toISOString().slice(0, 10); })() : null;
    return run(sb.from('sub_training_records').update({ completed_on: today, expires_on: exp, trainer: 'Signed off by the office' }).eq('id', r.id)); };
  return (
    <div className="card soft" style={{ marginTop: 12 }} id="sub-training-panel">
      <div className="spread"><strong>Safety trainings</strong>
        {sub.portal_token && <button type="button" className="btn sm alt" onClick={async () => setCopied(await copyText(subTrainLink(sub.portal_token)))}>{copied ? 'Link copied ✓' : 'Copy trainings link'}</button>}</div>
      {err && <div className="err">{err}</div>}
      {!d.recs.length ? <p className="small muted">None assigned yet.</p> : d.recs.map((r) => { const st = trainingState(r); return (
        <div key={r.id} className="spread trow small">
          <span><strong>{title(r.training_id)}</strong> <span className={STATE_BADGE[st]}>{st}</span>{(() => { const v = !r.completed_on && videoSummary(d.list.find((x) => x.id === r.training_id)?.links, d.views.filter((w) => w.sub_record_id === r.id)); return v ? ` · videos ${v.done} of ${v.total}${v.stuck.length ? ' (one won\'t play)' : ''}` : ''; })()}{r.best_score != null ? ` · test ${r.best_score}%` : ''}{r.completed_on ? ` · done ${fmtDate(r.completed_on)}` : r.due_on ? ` · due ${fmtDate(r.due_on)}` : ''}</span>
          <span>{!r.completed_on && <button type="button" className="link" onClick={() => done(r)}>Mark done</button>}{' '}<button type="button" className="link" onClick={() => window.confirm('Remove this training from the sub?') && run(sb.from('sub_training_records').delete().eq('id', r.id))}>Remove</button></span>
        </div>); })}
      <div className="row" style={{ alignItems: 'end', marginTop: 8 }}>
        <div><label>Assign a training</label><select aria-label="Assign a training" value={pick} onChange={(e) => setPick(e.target.value)}><option value="">Pick one</option>{d.list.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}</select></div>
        <div style={{ flex: '0 1 170px' }}><label>Due by</label><input type="date" aria-label="Training due by" value={due} onChange={(e) => setDue(e.target.value)} /></div>
        <div style={{ flex: '0 0 auto' }}><button type="button" className="btn sm" disabled={!pick} onClick={() => { run(sb.from('sub_training_records').insert({ sub_id: sub.id, training_id: pick, due_on: due || null })); setPick(''); }}>Assign</button></div>
      </div>
      <p className="small muted" style={{ margin: '6px 0 0' }}>To assign many at once, use Assign trainings under HR → Safety trainings. Subs open them from their job board link.</p>
    </div>);
}
