import { suggestParts, homeEquipment, partsSearchUrl } from './parts.js';
import React, { useEffect, useRef, useState } from 'react';
import { sb, portal, fmt$, fmtDate, fmtDateTime, telHref, mapHref, round2, CUSTOMER_STAGE, fmtVisit, isPreview, endPreview } from './lib.js';
import { AddressBlock, NameFields, joinAddress, splitAddress } from './address.jsx';
import { questionsFor, QuestionBlock, AnswerList } from './questions.jsx';
import { PinPicker, SpotMap, navUrl } from './map.jsx';
import { NavRow } from './nav.jsx';
import { SpeechTextarea } from './speech.jsx';

const BIZ = 'Running With Tools Handyman';
const BIZ_PHONE = '(314) 941-4573';

export function PublicBar({ title, phone = BIZ_PHONE }) {
  return (
    <div className="bar">
      <div className="brand">{BIZ}<small>{title}</small></div>
      <a href={telHref(phone)} className="noprint" style={{ fontWeight: 700 }}>{phone}</a>
    </div>
  );
}

function useLoad(fn, deps) {
  const [s, setS] = useState({ loading: true, data: null, error: '' });
  const reload = () => {
    setS((x) => ({ ...x, loading: true }));
    fn().then((data) => setS({ loading: false, data, error: '' })).catch((e) => setS({ loading: false, data: null, error: e.message }));
  };
  useEffect(reload, deps); // eslint-disable-line react-hooks/exhaustive-deps
  return [s, reload];
}

const PREVIEW_WHO = [[/^#\/track\//, 'the homeowner sees on their job tracker'], [/^#\/e\//, 'the homeowner sees on their estimate'], [/^#\/i\//, 'the homeowner sees on their invoice'],
  [/^#\/s\//, 'the sub sees on their pricing page'], [/^#\/w\//, 'the sub sees on their work order'], [/^#\/sub\//, 'the sub sees on their job board'], [/^#\/t\//, 'the tenant sees']];
function PreviewBanner() {
  if (!isPreview()) return null;
  const who = (PREVIEW_WHO.find(([re]) => re.test(window.location.hash)) || [0, 'they see'])[1];
  return (<div className="previewbar noprint"><span><strong>Preview:</strong> exactly what {who}. Nothing is marked as seen, and buttons are turned off.</span>
    <button className="link" onClick={() => { endPreview(); window.close(); }}>Close preview</button></div>);
}
function Shell({ title, children, narrow = true }) {
  return (<><PreviewBanner /><PublicBar title={title} /><NavRow /><div className={'wrap' + (narrow ? ' narrow' : '')}>{children}</div></>);
}

// ---------- photos / videos attached to a request (via the tracker link) ----------
const MAX_MB = 50;
async function uploadRequestMedia(track, files, onStep) {
  let media = null;
  const list = [...(files || [])];
  for (let i = 0; i < list.length; i++) {
    const f = list[i];
    if (f.size > MAX_MB * 1024 * 1024) throw new Error(`${f.name} is over ${MAX_MB} MB. Try a shorter video.`);
    onStep?.(`Uploading ${i + 1} of ${list.length}…`);
    const mime = f.type || (/\.mov$/i.test(f.name) ? 'video/quicktime' : 'image/jpeg');
    const u = await portal('track_media_url', { token: track, mime });
    const { error } = await sb.storage.from('docs').uploadToSignedUrl(u.path, u.upload_token, f, { contentType: mime });
    if (error) throw new Error(error.message);
    const r = await portal('track_media_saved', { token: track, path: u.path, filename: f.name, mime, size: f.size });
    media = r.media;
  }
  return media;
}

export function MediaGrid({ media }) {
  if (!media?.length) return null;
  return (
    <div className="photogrid">{media.map((m) => (
      <div key={m.id} className="ph">{!m.url ? <span className="small">file</span>
        : String(m.mime || '').startsWith('video/') ? <video src={m.url} controls playsInline preload="metadata" />
          : <a href={m.url} target="_blank" rel="noreferrer"><img src={m.url} alt="Homeowner photo" loading="lazy" /></a>}</div>))}
    </div>);
}

function MediaPicker({ files, setFiles }) {
  return (
    <div>
      <label className="btn alt" style={{ margin: '6px 0' }}>+ Add photos or a video<input type="file" accept="image/*,video/*" multiple hidden onChange={(e) => { setFiles([...files, ...e.target.files].slice(0, 10)); e.target.value = ''; }} /></label>
      {files.length > 0 && <div className="small">{files.map((f, i) => <div key={i}>{f.type.startsWith('video/') ? '🎥' : '📷'} {f.name} <button type="button" className="link" onClick={() => setFiles(files.filter((_, j) => j !== i))}>remove</button></div>)}</div>}
    </div>);
}

// ================= Quote request form =================
const WORK = ['Carpentry', 'Painting', 'Drywall', 'Plumbing', 'Electrical', 'Doors / windows', 'Outdoor / deck / fence', 'General repairs / to-do list', 'Other'];
const URGENCY = ['Emergency (active leak, no power, safety issue)', 'Within a week', 'Within a month', 'Flexible'];

function Radio({ name, options, value, onChange }) {
  return (
    <div className={'choices' + (options.length === 3 && options.every((o) => o.length < 8) ? ' row3' : '')}>{options.map((o) => (
      <label key={o} className={'check choice' + (value === o ? ' on' : '')}><input type="radio" name={name} checked={value === o} onChange={() => onChange(o)} />{o}</label>
    ))}</div>
  );
}

const QUOTE_DRAFT = 'rwt_quote_draft';
const blankQuote = { work_types: [], description: '', urgency: '', address: '', town: '', state: '', zip: '', lat: null, lng: null, place_id: '', verified: false, own_rent: '', name: '', phone: '', email: '', contact_method: '', notes: '', website: '' };
export function QuoteForm() {
  // Picks up where they left off if they leave the page (no files, nothing sensitive)
  const [f, setF] = useState(() => { try { const d = { ...blankQuote, ...JSON.parse(localStorage.getItem(QUOTE_DRAFT) || '{}'), website: '' }; if (d.town === 'Other nearby area') d.town = ''; return d; } catch { return blankQuote; } });
  useEffect(() => { try { localStorage.setItem(QUOTE_DRAFT, JSON.stringify({ ...f, website: '' })); } catch { /* ignore */ } }, [f]);
  const onPicked = (a) => setF((x) => ({ ...x, lat: a.lat ?? null, lng: a.lng ?? null, place_id: a.place_id || '', verified: !!a.verified }));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [done, setDone] = useState(null);
  const [answers, setAnswers] = useState({});
  const [files, setFiles] = useState([]);
  const [upMsg, setUpMsg] = useState('');
  const [formKey, setFormKey] = useState(0);
  const [confirmClear, setConfirmClear] = useState(false);
  const dirty = JSON.stringify({ ...f, website: '' }) !== JSON.stringify(blankQuote) || files.length > 0 || Object.keys(answers).length > 0;
  const startOver = () => {
    try { localStorage.removeItem(QUOTE_DRAFT); } catch { /* ignore */ }
    setF(blankQuote); setAnswers({}); setFiles([]); setErr(''); setUpMsg(''); setConfirmClear(false);
    setFormKey((k) => k + 1); // remounts the form so name/address fields drop anything they hold
    window.scrollTo(0, 0);
  };
  const clearBar = dirty && (confirmClear
    ? <div className="card soft" role="alert"><strong>Clear everything you've entered?</strong> This can't be undone.
        <div className="btns"><button type="button" className="btn" onClick={startOver}>Yes, start over</button><button type="button" className="btn alt" onClick={() => setConfirmClear(false)}>Keep my info</button></div></div>
    : <p className="small" style={{ margin: '8px 0' }}><button type="button" className="link" onClick={() => setConfirmClear(true)}>Clear all and start over</button></p>);
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v }));
  const toggleWork = (w) => setF((x) => ({ ...x, work_types: x.work_types.includes(w) ? x.work_types.filter((y) => y !== w) : [...x.work_types, w] }));

  const submit = async (e) => {
    e.preventDefault();
    setErr('');
    if (!f.work_types.length) return setErr('Please pick at least one type of work.');
    if (!f.urgency) return setErr('Please tell us how soon you need it.');
    if (!f.town || !f.state || !f.zip) return setErr('Please add your city, state and ZIP.');
    if (!f.contact_method) return setErr('Please pick the best way to reach you.');
    setBusy(true);
    try {
      const r = await portal('intake', { ...f, answers, returning: false, ok_to_text: f.contact_method !== 'Call' });
      try { localStorage.removeItem(QUOTE_DRAFT); } catch { /* ignore */ }
      let note = '';
      if (files.length && r.track) {
        try { await uploadRequestMedia(r.track, files, setUpMsg); note = `${files.length} photo${files.length > 1 ? 's/videos' : ''} added to your request.`; }
        catch (x) { note = `Your request went through, but a file didn't upload (${x.message}). You can add it from your job tracker.`; }
      }
      setDone({ number: r.number, track: r.track, note });
      window.scrollTo(0, 0);
    } catch (e2) { setErr(e2.message); } finally { setBusy(false); }
  };

  if (done) return (
    <Shell title="Request a quote">
      <h1>Thanks, we got your request!</h1>
      <p>We'll reach out soon to talk through the job and set up your free estimate.</p>
      {done.note && <div className="ok">{done.note}</div>}
      {done.track && <div className="card" style={{ borderColor: '#000', borderWidth: 2 }}><strong>Track your job{done.number ? ` #${done.number}` : ''}</strong>
        <p className="small" style={{ margin: '4px 0 10px' }}>See where your request is, pick an estimate visit time, sign your estimate and pay — all from one link. Bookmark it or save it in your notes.</p>
        <a className="btn" href={`#/track/${done.track}`}>Open my job tracker</a></div>}
      {!files.length && <div className="card soft"><strong>Have photos of the problem?</strong><br />Add them from your job tracker, or text them to <a href={`sms:+13149414573`}>{BIZ_PHONE}</a> with your name. They help us quote accurately.</div>}
    </Shell>
  );

  return (
    <Shell title="Request a quote">
      <h1>Let's start fixing</h1>
      <p className="muted">Tell us what needs fixing. Free estimate, no obligation, about a minute.</p>
      {clearBar}
      <form key={formKey} onSubmit={submit} className="qform">
        <input className="hp" tabIndex={-1} autoComplete="off" value={f.website} onChange={(e) => set('website')(e.target.value)} aria-hidden="true" />
        <div className="card">
          <h2>The job</h2>
          <label id="q-work">What do you need done? <span className="small muted">(pick all that apply)</span></label>
          <div className="chips workchips" role="group" aria-labelledby="q-work">{WORK.map((w) => <button type="button" key={w} className={'chip' + (f.work_types.includes(w) ? ' on' : '')} aria-pressed={f.work_types.includes(w)} onClick={() => toggleWork(w)}>{w}</button>)}</div>
          <label htmlFor="q-desc">Describe the problem or project</label>
          <SpeechTextarea id="q-desc" required value={f.description} onChange={set('description')} placeholder="e.g. Kitchen faucet drips constantly, and the cabinet door under the sink won't close." />
          {f.work_types.length > 0 && (<div className="card soft" style={{ marginTop: 10 }}>
            <strong>A few quick questions</strong> <span className="small muted">(optional — helps us price it without a second trip)</span>
            <QuestionBlock sets={questionsFor(f.work_types, f.description)} answers={answers} onChange={setAnswers} />
          </div>)}
          <label>Photos or a short video (optional)</label>
          <p className="small muted" style={{ margin: 0 }}>A wide shot plus a close-up works best. Any model numbers or labels help too.</p>
          <MediaPicker files={files} setFiles={setFiles} />
          <label>How soon do you need it?</label>
          <Radio name="urg" options={URGENCY} value={f.urgency} onChange={set('urgency')} />
          {/^Emergency/.test(f.urgency) && <div className="card" style={{ borderColor: '#b00020', borderWidth: 2, marginTop: 8 }}>
            <strong>For an emergency, call or text us now</strong> so we can help right away. You can still send this form too.
            <div className="btns"><a className="btn" href="tel:+13149414573">Call {BIZ_PHONE}</a><a className="btn alt" href="sms:+13149414573">Text</a></div></div>}
        </div>
        <div className="card">
          <h2>Where</h2>
          <AddressBlock required value={f} onPicked={onPicked}
            onChange={(p) => setF((x) => ({ ...x, ...p, ...(p.address !== undefined ? { place_id: '', lat: null, lng: null, verified: false } : {}) }))} />
          <label>Do you own or rent?</label>
          <Radio name="own" options={['Own', 'Rent', 'Property manager / landlord']} value={f.own_rent} onChange={set('own_rent')} />
        </div>
        <div className="card">
          <h2>How to reach you</h2>
          <NameFields required value={f.name} onChange={set('name')} />
          <label>Mobile phone</label>
          <input required type="tel" inputMode="tel" enterKeyHint="next" value={f.phone} onChange={(e) => set('phone')(e.target.value)} autoComplete="tel" />
          <label>Email <span className="muted small">(optional — your estimate and job updates come here)</span></label>
          <input type="email" inputMode="email" enterKeyHint="next" autoCapitalize="off" spellCheck={false} value={f.email} onChange={(e) => set('email')(e.target.value)} autoComplete="email" />
          <label>Best way to reach you</label>
          <Radio name="cm" options={['Call', 'Text', 'Either']} value={f.contact_method} onChange={set('contact_method')} />
          {f.contact_method && f.contact_method !== 'Call' && <p className="small muted" style={{ margin: 0 }}>We'll text you about this request. Reply STOP any time.</p>}
          <label>Anything else we should know? (optional)</label>
          <textarea value={f.notes} onChange={(e) => set('notes')(e.target.value)} placeholder="Best times to reach you, gate or parking info, pets, landlord contact if renting…" />
          <p className="small muted">Please don't include alarm codes, lockbox codes or payment details. We'll get anything like that by phone.</p>
        </div>
        <div className="qsubmit">
          {err && <div className="err" role="alert">{err}</div>}
          <button className="btn" disabled={busy} style={{ width: '100%' }}>{busy ? (upMsg || 'Sending…') : 'Get my free quote'}</button>
        </div>
        {dirty && !confirmClear && <p className="small" style={{ textAlign: 'center' }}><button type="button" className="link" onClick={() => { setConfirmClear(true); window.scrollTo(0, 0); }}>Clear all and start over</button></p>}
      </form>
    </Shell>
  );
}

// ================= Subcontractor page (magic link) =================
const blankSubItem = () => ({ kind: 'labor', description: '', qty: 1, unit: '', unit_cost: '' });

export function SubPage({ token }) {
  const [s, reload] = useLoad(() => portal('sub_view', { token }), [token]);
  const [items, setItems] = useState([blankSubItem()]);
  const [notes, setNotes] = useState('');
  const [days, setDays] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState({ ok: '', err: '' });
  const [qs, setQs] = useState([]);

  useEffect(() => {
    if (s.data) {
      // Start from the sub's saved price; add a labor line for every scope line not priced yet.
      const scope = s.data.scope || [];
      const saved = (s.data.items || []).map((i) => ({ ...i }));
      const missing = scope.filter((l) => !saved.some((i) => i.scope_ref === l.id))
        .map((l) => ({ kind: 'labor', description: l.title, qty: l.qty || 1, unit: l.unit || (l.qty ? 'hr' : 'ea'), unit_cost: '', scope_ref: l.id }));
      const all = [...saved, ...missing];
      setItems(all.length ? all : [blankSubItem()]);
      setNotes(s.data.notes || '');
      setDays(s.data.days || '');
      setQs(s.data.questions || []);
    }
  }, [s.data]);

  if (s.loading && !s.data) return <Shell title="Job for pricing">Loading…</Shell>;
  if (s.error) return <Shell title="Job for pricing"><div className="err">{s.error}</div></Shell>;
  const d = s.data, r = d.request;
  const upd = (i, k, v) => setItems((x) => x.map((it, j) => (j === i ? { ...it, [k]: v } : it)));
  const total = round2(items.reduce((a, i) => a + (Number(i.qty) || 0) * (Number(i.unit_cost) || 0), 0));

  const submit = async (decline = false) => {
    setMsg({ ok: '', err: '' });
    if (decline && !window.confirm('Pass on this job?')) return;
    setBusy(true);
    try {
      await portal('sub_submit', { token, decline, items, notes, days });
      setMsg({ ok: decline ? 'Got it. We marked you as passing on this one.' : 'Price sent. Thanks! We\'ll let you know if it\'s approved.', err: '' });
      reload();
    } catch (e) { setMsg({ ok: '', err: e.message }); } finally { setBusy(false); }
  };

  return (
    <Shell title={`Job #${r.number} · for pricing`} narrow={false}>
      <div className="spread"><h1>Job #{r.number}</h1><span className="badge solid">{d.status}</span></div>
      <p className="muted">Hi {d.sub?.name?.split(' ')[0] || 'there'}, please price this job. Your price comes to us, not the homeowner.</p>
      {d.message && <div className="card soft"><strong>Note from the office:</strong><br />{d.message}</div>}
      <div className="card">
        <div className="grid2">
          <div><label>Homeowner</label>{r.customer_first_name}</div>
          <div><label>Address</label><a href={mapHref(`${r.address}, ${r.town || ''}`)} target="_blank" rel="noreferrer">{r.address}{r.town ? ', ' + r.town : ''}</a></div>
          <div><label>Type of work</label>{(r.work_types || []).join(', ') || '—'}</div>
          <div><label>Urgency</label>{r.urgency || '—'}</div>
        </div>
        <HouseFacts r={r} />
        <label>Description</label><div style={{ whiteSpace: 'pre-wrap' }}>{r.description}</div>
        {r.access_notes && (<><label>Access notes</label><div style={{ whiteSpace: 'pre-wrap' }}>{r.access_notes}</div></>)}
        {Object.keys(r.answers || {}).length > 0 && (<><label>Homeowner's answers</label><AnswerList answers={r.answers} /></>)}
        {(d.media || []).length > 0 && (<><label>Homeowner's photos &amp; videos ({d.media.length})</label><MediaGrid media={d.media} /></>)}
      </div>

      <SubTrip token={token} d={d} reload={reload} />
      <AskCustomer token={token} questions={qs.filter((x) => !x.scope_ref)} onChange={setQs} closed={['declined', 'withdrawn'].includes(d.status)}
        hint={(d.scope || []).length ? 'For a question about one line, use "Ask about this line" in the price list below.' : null} />
      <SubVisitCard token={token} d={d} reload={reload} />
      <div className="card">
        <h2>Your price</h2>
        <p className="small muted">{(d.scope || []).length ? `Every line of the scope is listed below with a labor line ready for your price. Add materials to each line, change hours, or ask about anything unclear. This is what you'd charge us.` : `List labor and materials. This is what you'd charge us.`}</p>
        {(d.scope || []).map((l, n) => (
          <ScopeBlock key={l.id} n={n + 1} line={l} token={token} closed={['declined', 'withdrawn'].includes(d.status)}
            rows={items.map((it, i) => ({ it, i })).filter((x) => x.it.scope_ref === l.id)} upd={upd}
            remove={(i) => setItems((x) => x.filter((_, j) => j !== i))}
            add={(kind) => setItems((x) => { const at = x.map((y) => y.scope_ref).lastIndexOf(l.id); const row = { kind, description: kind === 'material' ? '' : l.title, qty: 1, unit: kind === 'material' ? 'ea' : 'hr', unit_cost: '', scope_ref: l.id }; return [...x.slice(0, at + 1), row, ...x.slice(at + 1)]; })}
            questions={qs.filter((x) => x.scope_ref === l.id)} onQuestions={setQs} />))}
        {(d.scope || []).length > 0 && <h3 style={{ marginTop: 16 }}>Other lines</h3>}
        {items.map((it, i) => ({ it, i })).filter((x) => !x.it.scope_ref || !(d.scope || []).some((l) => l.id === x.it.scope_ref)).map(({ it, i }) => (
          <PriceRow key={i} it={it} onChange={(k, v) => upd(i, k, v)} onRemove={() => setItems((x) => x.filter((_, j) => j !== i))} />))}
        <div className="btns"><button className="btn alt sm" onClick={() => setItems((x) => [...x, blankSubItem()])}>+ Add line</button></div>
        {(r.parts || []).length > 0 && (<div className="card soft" style={{ marginTop: 10 }}>
          <strong>Parts the office flagged for this job</strong>
          {r.parts.map((x, k) => {
            const desc = `${x.item}${x.model ? ' (' + x.model + ')' : ''}`;
            const added = items.some((i) => i.description === desc);
            return (<div key={k} className="spread small" style={{ padding: '4px 0' }}><span>{desc} ×{x.qty || 1}</span>
              <span><a href={priceCheck(desc, 'hd')} target="_blank" rel="noreferrer">price check</a>{' '}
                <button className="link" disabled={added} onClick={() => setItems((y) => [...y.filter((i) => i.description), { kind: 'material', description: desc, qty: x.qty || 1, unit: 'ea', unit_cost: '' }])}>{added ? 'added' : '+ add as material'}</button></span></div>);
          })}
        </div>)}
        <div className="totals"><div className="grand"><span>Your total</span><span>{fmt$(total)}</span></div></div>
        <SubNumbers items={items} d={d} />
        <label>How long will it take?</label>
        <input value={days} onChange={(e) => setDays(e.target.value)} placeholder="e.g. 1 day, or 4 hours" />
        <label>Notes for the office (questions, assumptions, exclusions)</label>
        <textarea value={notes} onChange={(e) => setNotes(e.target.value)} />
        {msg.err && <div className="err">{msg.err}</div>}
        {msg.ok && <div className="ok">{msg.ok}</div>}
        <div className="btns">
          <button className="btn" disabled={busy} onClick={() => submit(false)}>{d.status === 'priced' ? 'Update my price' : 'Send my price'}</button>
          <button className="btn alt" disabled={busy} onClick={() => submit(true)}>Pass on this job</button>
        </div>
      </div>
      <p className="small muted">Questions? Call the office at <a href={telHref(d.business?.phone)}>{d.business?.phone}</a>.</p>
    </Shell>
  );
}

// One price line, stacked so it fits a phone.
function PriceRow({ it, onChange, onRemove }) {
  return (
    <div className="pricerow">
      <div className="pr1">
        <select value={it.kind} onChange={(e) => onChange('kind', e.target.value)}><option value="labor">Labor</option><option value="material">Material</option><option value="other">Other</option></select>
        <input value={it.description} onChange={(e) => onChange('description', e.target.value)} placeholder={it.kind === 'material' ? 'e.g. GFCI outlet, 2x4 PT lumber' : 'e.g. Replace kitchen faucet'} />
        <button className="link" aria-label="Remove line" onClick={onRemove}>✕</button>
      </div>
      <div className="pr2">
        <label>Qty<input type="number" inputMode="decimal" step="0.25" value={it.qty} onChange={(e) => onChange('qty', e.target.value)} /></label>
        <label>Unit<input value={it.unit || ''} onChange={(e) => onChange('unit', e.target.value)} placeholder="hr, ea" /></label>
        <label>{it.kind === 'labor' ? 'Your rate' : 'Your cost'}<input type="number" inputMode="decimal" step="0.01" value={it.unit_cost} onChange={(e) => onChange('unit_cost', e.target.value)} placeholder={it.kind === 'labor' && /^h/i.test(it.unit || '') ? '$/hr' : '$ each'} /></label>
        <div className="prtot">{fmt$((Number(it.qty) || 0) * (Number(it.unit_cost) || 0))}</div>
      </div>
      {it.kind !== 'labor' && it.description && <div className="small muted">Check price: <a href={priceCheck(it.description, 'hd')} target="_blank" rel="noreferrer">Home Depot</a> · <a href={priceCheck(it.description, 'lowes')} target="_blank" rel="noreferrer">Lowe's</a></div>}
    </div>);
}

const PRI_LABEL = { 1: 'Safety', 2: 'Active damage', 3: 'Code', 4: 'Preventive', 5: 'Cosmetic' };
// A scope line from the office with its price lines and its own questions.
function ScopeBlock({ n, line, token, closed, rows, upd, remove, add, questions, onQuestions }) {
  const [asking, setAsking] = useState(false);
  const [q, setQ] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const sub = round2(rows.reduce((t, { it }) => t + (Number(it.qty) || 0) * (Number(it.unit_cost) || 0), 0));
  const open = questions.filter((x) => !x.answer).length;
  const send = async () => {
    setErr(''); setBusy(true);
    try { const r = await portal('sub_ask', { token, question: q, scope_ref: line.id }); onQuestions(r.questions); setQ(''); setAsking(false); }
    catch (x) { setErr(x.message); }
    setBusy(false);
  };
  return (
    <div className="scopeblock">
      <div className="spread" style={{ alignItems: 'flex-start' }}>
        <div><strong>{n}. {line.title}</strong>{line.priority ? <span className={'badge' + (line.priority <= 2 ? ' urgent' : '')} style={{ marginLeft: 6 }}>P{line.priority} {PRI_LABEL[line.priority]}</span> : null}</div>
        <strong>{fmt$(sub)}</strong>
      </div>
      {line.detail && <div className="small" style={{ whiteSpace: 'pre-wrap', margin: '4px 0' }}>{line.detail}</div>}
      {line.refs?.length > 0 && <div className="small muted">Code: {line.refs.join(' · ')}</div>}
      {rows.map(({ it, i }) => <PriceRow key={i} it={it} onChange={(k, v) => upd(i, k, v)} onRemove={() => remove(i)} />)}
      <div className="btns" style={{ marginTop: 6 }}>
        <button className="btn sm alt" onClick={() => add('material')}>+ Material</button>
        <button className="btn sm alt" onClick={() => add('labor')}>+ Labor</button>
        {!closed && <button className="btn sm alt" onClick={() => setAsking(!asking)}>? Ask about this line{open ? ` (${open} waiting)` : ''}</button>}
      </div>
      {questions.map((x) => (
        <div key={x.id} className="small" style={{ borderTop: '1px dashed #bbb', paddingTop: 6, marginTop: 6 }}>
          <div><strong>Q:</strong> {x.question.replace(/^About "[^"]*": /, '')}</div>
          {x.answer ? <div className="ok" style={{ margin: '4px 0 0', padding: 6 }}><strong>A:</strong> {x.answer}</div> : <div className="muted">Waiting for an answer…</div>}
        </div>))}
      {asking && (<div style={{ marginTop: 8 }}>
        <textarea value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Question about "${line.title}"`} style={{ minHeight: 70 }} />
        {err && <div className="err">{err}</div>}
        <div className="btns"><button className="btn sm" disabled={busy || q.trim().length < 2} onClick={send}>{busy ? 'Sending…' : 'Send question'}</button><button className="btn sm alt" onClick={() => setAsking(false)}>Cancel</button></div>
        <p className="small muted" style={{ margin: '4px 0 0' }}>It goes to the homeowner's job tracker, tagged with this line. The office sees it too.</p>
      </div>)}
    </div>);
}

const priceCheck = (q, store) => store === 'lowes' ? `https://www.lowes.com/search?searchTerm=${encodeURIComponent(q)}` : `https://www.homedepot.com/s/${encodeURIComponent(q)}`;
const isHours = (u) => /^\s*(h|hr|hrs|hour|hours)\s*$/i.test(u || '');

// Where the job is, how far it is from the sub, and their starting address.
function SubTrip({ token, d, reload }) {
  const [edit, setEdit] = useState(!d.home?.found);
  const [addr, setAddr] = useState(() => splitAddress(d.home?.address));
  const [cpm, setCpm] = useState(String(d.home?.cost_per_mile ?? 0.7));
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const loc = d.location, t = d.travel;
  const save = async () => {
    setErr(''); setBusy(true);
    try { await portal('sub_set_home', { token, address: joinAddress(addr), cost_per_mile: cpm }); setEdit(false); reload(); }
    catch (x) { setErr(x.message); }
    setBusy(false);
  };
  return (
    <div className="card">
      <div className="spread"><h2 style={{ margin: 0 }}>Location &amp; drive</h2>{loc && <a className="btn sm" href={navUrl(loc.lat, loc.lng)} target="_blank" rel="noreferrer">Navigate →</a>}</div>
      {t && <div className="bigwhat" style={{ marginTop: 8 }}>🚗 {t.miles} mi · about {t.minutes} min each way<span className="small muted" style={{ fontWeight: 400 }}> from your start{t.source === 'estimate' ? ' (rough estimate)' : ''}</span></div>}
      {loc ? (<>
        <SpotMap lat={loc.lat} lng={loc.lng} />
        <div className="small" style={{ marginTop: 4 }}>{loc.pinned ? <strong>✓ The homeowner confirmed this spot.</strong> : <span className="muted">Approximate spot from the address. The homeowner hasn't confirmed it yet.</span>}</div>
        {loc.note && <div className="small"><strong>Homeowner note:</strong> {loc.note}</div>}
      </>) : <p className="small muted">We couldn't place this address on the map yet. Use the address above.</p>}
      {!edit ? (
        <p className="small muted" style={{ marginBottom: 0 }}>Starting from: {d.home.address} · ${Number(d.home.cost_per_mile).toFixed(2)}/mile <button className="link small" onClick={() => setEdit(true)}>change</button></p>
      ) : (<div className="card soft" style={{ marginTop: 10 }}>
        <strong>Where do you start from?</strong>
        <p className="small" style={{ margin: '4px 0' }}>Add your home or shop address to see the drive time and fuel cost for every job. Only the office sees it.</p>
        <AddressBlock value={addr} onChange={(p) => setAddr((x) => ({ ...x, ...p }))} />
        <div className="row"><div style={{ flex: '0 1 160px' }}><label>Your cost per mile</label><input type="number" step="0.01" min="0" max="5" value={cpm} onChange={(e) => setCpm(e.target.value)} /></div></div>
        <p className="small muted" style={{ margin: '4px 0' }}>Cost per mile covers gas and wear on your truck. $0.70 is a common rule of thumb. Use your own number if you know it.</p>
        {err && <div className="err">{err}</div>}
        <div className="btns"><button className="btn sm" disabled={busy || !addr.address?.trim() || !addr.town?.trim() || !addr.state} onClick={save}>{busy ? 'Finding it…' : 'Save'}</button>{d.home?.found && <button className="btn sm alt" onClick={() => setEdit(false)}>Cancel</button>}</div>
      </div>)}
    </div>);
}

function SubStartBox({ token, home, reload }) {
  const [open, setOpen] = useState(!home?.found);
  const [addr, setAddr] = useState(() => splitAddress(home?.address));
  const [cpm, setCpm] = useState(String(home?.cost_per_mile ?? 0.7));
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setErr(''); setBusy(true);
    try { await portal('sub_set_home', { token, address: joinAddress(addr), cost_per_mile: cpm }); setOpen(false); reload(); } catch (x) { setErr(x.message); }
    setBusy(false);
  };
  if (!open) return <p className="small muted" style={{ marginTop: 24 }}>Drive times are from: {home.address} · ${Number(home.cost_per_mile).toFixed(2)}/mile <button className="link small" onClick={() => setOpen(true)}>change</button></p>;
  return (
    <div className="card" style={{ marginTop: 24, borderColor: '#000', borderWidth: 2 }}>
      <h2>See drive time on every job</h2>
      <p className="small" style={{ marginTop: 0 }}>Add the address you start from. Each job then shows miles, drive time and what the drive costs you. Only the office sees it.</p>
      <AddressBlock value={addr} onChange={(p) => setAddr((x) => ({ ...x, ...p }))} />
      <div className="row"><div style={{ flex: '0 1 160px' }}><label>Cost per mile</label><input type="number" step="0.01" min="0" max="5" value={cpm} onChange={(e) => setCpm(e.target.value)} /></div></div>
      {err && <div className="err">{err}</div>}
      <div className="btns"><button className="btn" disabled={busy || !addr.address?.trim() || !addr.town?.trim() || !addr.state} onClick={save}>{busy ? 'Finding it…' : 'Save'}</button>{home?.found && <button className="btn alt" onClick={() => setOpen(false)}>Cancel</button>}</div>
    </div>);
}

// What the sub actually keeps after materials and driving.
function SubNumbers({ items, d }) {
  const visit = ['requested', 'customer_choosing', 'confirmed', 'done'].includes(d.visit?.status);
  const [trips, setTrips] = useState(visit ? 2 : 1);
  const laborHrs = items.filter((i) => i.kind === 'labor' && isHours(i.unit)).reduce((t, i) => t + (Number(i.qty) || 0), 0);
  const [hrs, setHrs] = useState('');
  const sum = (f) => round2(items.filter(f).reduce((t, i) => t + (Number(i.qty) || 0) * (Number(i.unit_cost) || 0), 0));
  const price = sum(() => true), labor = sum((i) => i.kind === 'labor'), costs = sum((i) => i.kind !== 'labor');
  const t = d.travel, cpm = Number(d.home?.cost_per_mile ?? 0.7);
  const miles = t ? round2(t.miles * 2 * trips) : 0;
  const driveCost = round2(miles * cpm);
  const driveHrs = t ? (t.minutes * 2 * trips) / 60 : 0;
  const workHrs = Number(hrs) || laborHrs;
  const keep = round2(price - costs - driveCost);
  const allHrs = workHrs + driveHrs;
  if (!price) return null;
  return (
    <div className="card soft" style={{ marginTop: 12 }}>
      <strong>Your numbers</strong> <span className="small muted">(only you see this)</span>
      <div className="row" style={{ marginTop: 6 }}>
        <div><label>Trips to the job</label><input type="number" min="1" max="20" value={trips} onChange={(e) => setTrips(Math.max(1, Number(e.target.value) || 1))} /></div>
        <div><label>Hours on site</label><input type="number" step="0.25" min="0" value={hrs} placeholder={laborHrs ? String(laborHrs) : 'e.g. 3'} onChange={(e) => setHrs(e.target.value)} /></div>
      </div>
      <table className="numbers" style={{ width: '100%' }}><tbody>
        <tr><td>Your price</td><td className="num">{fmt$(price)}</td></tr>
        <tr><td className="muted">— Labor</td><td className="num muted">{fmt$(labor)}</td></tr>
        <tr><td>Materials &amp; other costs</td><td className="num">−{fmt$(costs)}</td></tr>
        <tr><td>Driving{t ? ` (${miles} mi round trip × ${trips === 1 ? '1 trip' : trips + ' trips'} at $${cpm.toFixed(2)})` : ''}</td><td className="num">{t ? '−' + fmt$(driveCost) : <span className="small muted">add your start address</span>}</td></tr>
        <tr className="big"><td>You keep</td><td className="num">{fmt$(keep)}</td></tr>
        {allHrs > 0 && <tr><td>Per hour{t ? ` (${workHrs || 0} hr on site + ${driveHrs.toFixed(1)} hr driving)` : ` (${workHrs} hr)`}</td><td className="num"><strong>{fmt$(keep / allHrs)}/hr</strong></td></tr>}
      </tbody></table>
      {keep < 0 && <div className="err">You'd lose money at this price.</div>}
      <p className="small muted" style={{ margin: '6px 0 0' }}>Enter materials at what you'll pay. Trips assumes {visit ? 'one estimate visit plus one work day' : 'one work day'}. Change it if you'll need more.</p>
    </div>);
}

function AskCustomer({ token, questions, closed, onChange, hint }) {
  const qs = questions;
  const setQs = onChange;
  const [q, setQ] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const send = async () => {
    setErr(''); setBusy(true);
    try { const r = await portal('sub_ask', { token, question: q }); setQs(r.questions); setQ(''); } catch (x) { setErr(x.message); }
    setBusy(false);
  };
  if (closed && !qs.length) return null;
  return (
    <div className="card">
      <h2>Ask the homeowner</h2>
      <p className="small muted" style={{ marginTop: 0 }}>Need a detail before you price it? Your question shows up on the homeowner's job tracker. The office sees it too and will nudge them.</p>
      {hint && <p className="small" style={{ marginTop: 0 }}>{hint}</p>}
      {qs.map((x) => (
        <div key={x.id} style={{ borderTop: '1px solid #ddd', padding: '8px 0' }}>
          <div><strong>Q:</strong> {x.question}</div>
          {x.answer ? <div className="ok" style={{ margin: '4px 0 0' }}><strong>A:</strong> {x.answer}</div> : <div className="small muted">Waiting for an answer…</div>}
        </div>))}
      {!closed && (<>
        <textarea value={q} onChange={(e) => setQ(e.target.value)} placeholder="e.g. Can you send a photo of the label on the water heater? Is there attic access above the hallway?" />
        {err && <div className="err">{err}</div>}
        <div className="btns"><button className="btn" disabled={busy || q.trim().length < 2} onClick={send}>{busy ? 'Sending…' : 'Send question'}</button></div>
      </>)}
    </div>);
}

const VISIT_WINDOWS = ['Morning (8–12)', 'Afternoon (12–4)', 'Evening (4–8)', 'Any time'];
function SubVisitCard({ token, d, reload }) {
  const v = d.visit || {};
  const [open, setOpen] = useState(false);
  const [opts, setOpts] = useState([{ date: '', window: 'Afternoon (12–4)' }, { date: '', window: 'Afternoon (12–4)' }, { date: '', window: 'Afternoon (12–4)' }]);
  const [note, setNote] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const today = new Date().toISOString().slice(0, 10);
  if (['priced', 'declined', 'withdrawn'].includes(d.status) && !v.status) return null;
  if (v.status === 'confirmed') return <div className="card soft"><strong>Estimate visit confirmed:</strong> {fmtVisit(v.date, v.window)}. After the visit, enter your price below.</div>;
  if (v.status === 'requested' || v.status === 'customer_choosing') return <div className="card soft"><strong>Visit requested.</strong> The office is confirming one of your times with the customer: {(v.options || []).map((o) => fmtVisit(o.date, o.window)).join(' · ')}. You'll get a text when it's set.</div>;
  if (v.status === 'done') return null;
  const send = async () => {
    setErr(''); setBusy(true);
    try { await portal('sub_visit', { token, options: opts.filter((o) => o.date), note }); reload(); }
    catch (x) { setErr(x.message); }
    setBusy(false);
  };
  return (
    <div className="card">
      {!open ? (<div className="spread"><span>Need to see it before you can price it?</span><button className="btn sm alt" onClick={() => setOpen(true)}>Request an estimate visit</button></div>) : (<>
        <h2>Request an estimate visit</h2>
        <p className="small muted">Pick up to 3 times that work for you. The office confirms one with the homeowner.</p>
        {opts.map((o, i) => (
          <div key={i} className="row" style={{ marginBottom: 6 }}>
            <div><input type="date" min={today} value={o.date} onChange={(e) => setOpts(opts.map((x, j) => (j === i ? { ...x, date: e.target.value } : x)))} /></div>
            <div><select value={o.window} onChange={(e) => setOpts(opts.map((x, j) => (j === i ? { ...x, window: e.target.value } : x)))}>{VISIT_WINDOWS.map((w) => <option key={w}>{w}</option>)}</select></div>
          </div>))}
        <label>Note (optional)</label><input value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. need attic access, about 20 minutes" />
        {err && <div className="err">{err}</div>}
        <div className="btns"><button className="btn" disabled={busy || !opts.some((o) => o.date)} onClick={send}>Send visit times</button><button className="btn alt" onClick={() => setOpen(false)}>Cancel</button></div>
      </>)}
    </div>
  );
}

// ================= Job photos & sub payment =================
function JobPhotos({ token, d, reload }) {
  const [photos, setPhotos] = useState(d.photos || []);
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  useEffect(() => setPhotos(d.photos || []), [d.photos]);
  const locked = d.job.status === 'completed';
  const upload = async (phase, files) => {
    setErr('');
    const list = [...(files || [])];
    for (let i = 0; i < list.length; i++) {
      const f = list[i];
      setBusy(`Uploading ${phase} photo ${i + 1} of ${list.length}…`);
      try {
        const mime = f.type || 'image/jpeg';
        const u = await portal('job_photo_url', { token, phase, mime });
        const { error } = await sb.storage.from('docs').uploadToSignedUrl(u.path, u.upload_token, f, { contentType: mime });
        if (error) throw new Error(error.message);
        const r = await portal('job_photo_saved', { token, path: u.path, filename: f.name, mime, size: f.size });
        setPhotos(r.photos);
      } catch (x) { setErr(x.message); break; }
    }
    setBusy(''); reload();
  };
  const remove = async (id) => {
    if (!window.confirm('Remove this photo?')) return;
    try { const r = await portal('job_photo_delete', { token, id }); setPhotos(r.photos); } catch (x) { setErr(x.message); }
  };
  const Group = ({ phase, title, hint }) => {
    const mine = photos.filter((x) => x.phase === phase);
    return (
      <div style={{ marginBottom: 16 }}>
        <div className="spread"><h3 style={{ margin: 0 }}>{title} ({mine.length})</h3>
          {!locked && <label className="btn bigbtn" style={{ margin: 0 }}>+ {title} photo<input type="file" accept="image/*" capture="environment" multiple hidden disabled={!!busy} onChange={(e) => { upload(phase, e.target.files); e.target.value = ''; }} /></label>}</div>
        {hint && !mine.length && <p className="small muted">{hint}</p>}
        <div className="photogrid">{mine.map((x) => (
          <div key={x.id} className="ph">{x.url ? <a href={x.url} target="_blank" rel="noreferrer"><img src={x.url} alt={`${phase} photo`} loading="lazy" /></a> : <span className="small">photo</span>}
            {!locked && <button className="phx" onClick={() => remove(x.id)} aria-label="Remove photo">✕</button>}</div>))}</div>
      </div>);
  };
  return (
    <div className="card noprint" style={{ borderColor: '#000', borderWidth: 2 }}>
      <h2>Photos</h2>
      <Group phase="before" title="Before" hint="Snap the problem before you start." />
      <Group phase="after" title="After" hint="Required: show the finished work. These go to the office and the homeowner." />
      {busy && <p className="small"><strong>{busy}</strong></p>}
      {err && <div className="err">{err}</div>}
    </div>
  );
}

const PAYOUT_LABEL = { submitted: 'Waiting for office approval', approved: 'Approved — payment coming', paid: 'Paid', on_hold: 'On hold — call the office', not_ready: 'Not submitted yet' };
function PayoutBox({ p }) {
  return (
    <div className={p.status === 'paid' ? 'ok' : 'card soft'}>
      <strong>Your payment{p.amount != null ? `: ${fmt$(p.amount)}` : ''}</strong> — {PAYOUT_LABEL[p.status] || p.status}
      {p.status === 'paid' && <> on {fmtDate(p.paid_at)}{p.method ? ` (${p.method})` : ''}</>}
    </div>);
}

// ================= Sub dashboard (one permanent link per sub) =================
export function SubHome({ token }) {
  const [s, reload] = useLoad(() => portal('sub_home', { token }), [token]);
  if (s.loading && !s.data) return <Shell title="My jobs">Loading…</Shell>;
  if (s.error) return <Shell title="My jobs"><div className="err">{s.error}</div></Shell>;
  const d = s.data;
  const where = (x) => `${x.address || ''}${x.town ? ', ' + x.town : ''}`;
  const Card = ({ href, what, x, btn, quiet }) => (
    <a className={'bigcard' + (quiet ? ' thin' : '')} href={href}>
      <div className="bigmain"><div className="bigwhat">{what}</div><div className="bigwho">Job #{x.number}{x.work ? ' · ' + x.work : ''}</div><div className="small muted">{where(x)}</div>
        {x.travel && <div className="small"><strong>🚗 {x.travel.miles} mi · {x.travel.minutes} min</strong> each way</div>}</div>
      {btn && <span className="btn bigbtn">{btn} →</span>}
    </a>);
  const todo = d.to_price.length + d.visits.filter((v) => v.status === 'confirmed').length + d.jobs.length;
  return (
    <Shell title="My jobs" narrow={false}>
      <div className="spread"><h1 style={{ margin: 0 }}>Hi {String(d.sub.name || '').split(' ')[0]}</h1><button className="btn alt sm" onClick={reload}>Refresh</button></div>
      <div className="tiles">
        <div className="tile dark"><span className="tnum">{d.to_price.length}</span><span className="tcap">To price</span></div>
        <div className="tile"><span className="tnum">{d.visits.length}</span><span className="tcap">Visits</span></div>
        <div className="tile"><span className="tnum">{d.jobs.length}</span><span className="tcap">Jobs to do</span></div>
        <div className="tile"><span className="tnum">{fmt$((d.payouts || []).filter((x) => x.status !== 'paid').reduce((t, x) => t + Number(x.amount || 0), 0)).replace('.00', '')}</span><span className="tcap">Pay pending</span></div>
      </div>
      {!todo && !d.visits.length && <div className="bigcard quiet" style={{ marginTop: 20 }}>Nothing waiting on you right now. New jobs from {d.business.name} show up here.</div>}
      {d.to_price.length > 0 && <h2 className="bighead">Price these</h2>}
      {d.to_price.map((x) => <Card key={x.token} href={`#/s/${x.token}`} x={x} what={(d.answered || []).includes(x.token) ? 'Homeowner answered your question' : /emergency/i.test(x.urgency || '') ? 'Urgent — needs a price' : 'Needs your price'} btn="Price it" />)}
      {d.visits.length > 0 && <h2 className="bighead">Estimate visits</h2>}
      {d.visits.map((x) => <Card key={x.token} href={`#/s/${x.token}`} x={x}
        what={x.status === 'confirmed' ? `Visit: ${fmtVisit(x.date, x.window)}` : 'Visit time being confirmed'} btn={x.status === 'confirmed' ? 'Open' : null} quiet={x.status !== 'confirmed'} />)}
      {d.jobs.length > 0 && <h2 className="bighead">Your jobs</h2>}
      {d.jobs.map((x) => <Card key={x.token} href={`#/w/${x.token}`} x={x} what={x.status === 'in_progress' ? 'In progress' : x.start ? fmtDateTime(x.start) : 'Date to be set'} btn="Work order" />)}
      {d.priced.length > 0 && <h2 className="bighead">Waiting on the office</h2>}
      {d.priced.map((x) => <Card key={x.token} href={`#/s/${x.token}`} x={x} what="Price sent — waiting on the homeowner" quiet />)}
      {(d.payouts || []).length > 0 && <h2 className="bighead">Payments</h2>}
      {(d.payouts || []).map((x) => <Card key={'p' + x.token} href={`#/w/${x.token}`} x={x} quiet={x.status === 'paid'}
        what={`${x.amount != null ? fmt$(x.amount) + ' · ' : ''}${x.status === 'paid' ? `Paid ${fmtDate(x.paid_at)}${x.method ? ' (' + x.method + ')' : ''}` : PAYOUT_LABEL[x.status]}`} />)}
      {d.done.length > 0 && <h2 className="bighead">Done lately</h2>}
      {d.done.map((x) => <Card key={x.token} href={`#/w/${x.token}`} x={x} what={`Completed ${fmtDate(x.completed_at)}`} quiet />)}
      <SubStartBox token={token} home={d.home} reload={reload} />
      <p className="small muted" style={{ marginTop: 24 }}>Tip: add this page to your phone's home screen. Questions? Call the office at <a href={telHref(d.business.phone)}>{d.business.phone}</a>.</p>
    </Shell>
  );
}

// ================= Homeowner job tracker =================
const TRACK_STEPS = [
  ['received', 'Request received'], ['preparing', 'Preparing your estimate'], ['estimate_ready', 'Estimate ready'],
  ['approved', 'Approved'], ['scheduled', 'Scheduled'], ['complete', 'Work complete'], ['paid', 'Paid'],
];
const STEP_INDEX = { received: 0, preparing: 1, visit: 1, estimate_ready: 2, approved: 3, scheduled: 4, in_progress: 4, complete: 5, paid: 6 };

// The house, from the county record and the office's notes (helps size the job)
export function HouseFacts({ r }) {
  const baths = Number(r.baths) ? `${Number(r.baths)} full${Number(r.half_baths) ? ` + ${Number(r.half_baths)} half` : ''} bath` : '';
  const facts = [r.year_built && `Built ${r.year_built}`, Number(r.sqft) && `${Number(r.sqft).toLocaleString()} sq ft`,
    r.stories && `${r.stories} stor${String(r.stories) === '1' ? 'y' : 'ies'}`, baths, Number(r.acres) && `${Number(r.acres)} acres`].filter(Boolean);
  const more = [r.home_type, r.flood_zone && `Flood zone ${r.flood_zone}`, r.jurisdiction && `Permits: ${r.jurisdiction}`].filter(Boolean);
  if (!facts.length && !more.length) return null;
  return (<><label>The house</label>
    <div>{facts.join(' · ')}</div>
    {more.length > 0 && <div className="small muted">{more.join(' · ')}</div>}</>);
}

// Plain-English "where things stand" for the status card.
function trackStatus(d) {
  const r = d.request, v = d.visit, j = d.job;
  const unpaid = (d.invoices || []).some((x) => Number(x.paid || 0) < Number(x.total || 0) && x.status !== 'paid');
  switch (d.stage) {
    case 'received': return { now: 'We got your request and we’re looking it over.', next: 'Next, we line up the right person to price it.' };
    case 'preparing': return { now: 'We’re pricing your job.', next: r.tenant ? 'Next, the estimate goes to your landlord.' : 'Next, you’ll get an estimate to review and sign.' };
    case 'visit':
      if (v?.status === 'choose') return { now: 'We’d like to stop by for a quick look. Pick a time that works for you.', next: 'After the visit, you’ll get your estimate.' };
      if (v?.status === 'confirmed') return { now: `Estimate visit: ${fmtVisit(v.date, v.window)}.`, next: 'After the visit, you’ll get your estimate.' };
      return { now: 'We’re setting up a quick visit to see the job.', next: 'You’ll be asked to pick a time.' };
    case 'estimate_ready': return r.tenant ? { now: 'Your landlord has the estimate to approve.', next: 'Once approved, we’ll schedule the work.' } : { now: 'Your estimate is ready to review and sign.', next: 'Once you sign, we’ll confirm a date.' };
    case 'approved': return { now: 'Approved! We’re confirming your date.', next: 'You’ll get the scheduled date by email or text.' };
    case 'scheduled': return { now: j?.scheduled_start ? `Scheduled for ${fmtDateTime(j.scheduled_start)}.` : 'Scheduled.', next: 'We’ll let you know if anything changes.' };
    case 'in_progress': return { now: 'Work is underway.', next: 'You’ll see photos of the finished work here.' };
    case 'complete': return { now: 'The work is done.', next: unpaid ? 'Your invoice is ready below.' : 'Thanks for choosing us!' };
    case 'paid': return { now: 'All done and paid. Thank you!', next: '' };
    case 'cancelled': return { now: 'This job was cancelled.', next: '' };
    default: return { now: 'We’re working on it.', next: '' };
  }
}
const goTo = (id) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });

export function TrackPage({ token }) {
  const [s, reload] = useLoad(() => portal('track_view', { token }), [token]);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [qs, setQs] = useState(null);
  const [pinned, setPinned] = useState(false);
  if (s.loading && !s.data) return <Shell title="Job tracker">Loading…</Shell>;
  if (s.error) return <Shell title="Job tracker"><div className="err">{s.error}</div></Shell>;
  const d = s.data, r = d.request;
  const questions = qs || d.questions || [];
  const cur = d.stage === 'cancelled' ? -1 : (STEP_INDEX[d.stage] ?? 0);
  const unpaid = (d.invoices || []).filter((v) => Number(v.paid || 0) < Number(v.total || 0) && v.status !== 'paid');
  const needPin = d.can_add && (d.visit || d.job) && !d.location?.pinned && !pinned;
  const openQ = questions.filter((x) => !x.answer).length;
  const st = trackStatus(d);
  const todo = [
    openQ && { label: `Answer ${openQ === 1 ? 'a question' : openQ + ' questions'} from your technician`, go: () => goTo('t-questions') },
    d.visit?.status === 'choose' && { label: 'Pick a time for the estimate visit', go: () => goTo('t-visit') },
    needPin && { label: 'Confirm where we should go', go: () => goTo('t-pin') },
    !r.tenant && d.estimate?.token && ['sent', 'viewed'].includes(d.estimate.status) && { label: 'Review & sign your estimate', href: `#/e/${d.estimate.token}` },
    ...unpaid.map((v) => ({ label: `Pay ${v.kind === 'deposit' ? 'deposit' : 'invoice'} #${v.number} · ${fmt$(Number(v.total) - Number(v.paid || 0))}`, href: `#/i/${v.token}` })),
  ].filter(Boolean);
  const pick = async (i) => {
    setErr(''); setBusy(true);
    try { await portal('track_pick_visit', { token, index: i }); reload(); } catch (x) { setErr(x.message); }
    setBusy(false);
  };
  const detail = (key) => {
    if (key === 'received') return `${fmtDate(r.created_at)}`;
    if (key === 'preparing') {
      if (d.visit?.status === 'confirmed') return `Free estimate visit: ${fmtVisit(d.visit.date, d.visit.window)}`;
      if (d.visit?.status === 'choose') return 'Pick a time for your free estimate visit';
      if (d.visit?.status === 'pending') return 'Setting up a quick visit to see the job';
      return 'We’re pricing your job';
    }
    if (key === 'estimate_ready' && d.estimate) return r.tenant ? 'Sent to your landlord for approval' : `Estimate #${d.estimate.number}${d.estimate.total ? ' · ' + fmt$(d.estimate.total) : ''}`;
    if (key === 'scheduled' && d.job?.scheduled_start) return `${fmtDateTime(d.job.scheduled_start)}${d.stage === 'in_progress' ? ' · in progress now' : ''}`;
    if (key === 'complete' && d.job?.completed_at) return fmtDate(d.job.completed_at);
    return '';
  };
  const types = r.work_types || [];
  return (
    <Shell title={`Job #${r.number} tracker`}>
      <h1>{r.first_name ? `Hi ${r.first_name}` : 'Your job'}</h1>
      <div className="small muted">Job #{r.number} · {r.address}{r.town ? ', ' + r.town : ''}{types.length ? ' · ' + types.slice(0, 2).join(', ') + (types.length > 2 ? ` +${types.length - 2} more` : '') : ''}</div>

      <div className={'statuscard' + (d.stage === 'cancelled' ? ' off' : '')}>
        <div className="sclabel">Right now</div>
        <div className="scnow">{st.now}</div>
        {st.next && <div className="scnext">{st.next}</div>}
      </div>

      {d.stage !== 'cancelled' && (todo.length ? (
        <div className="waiton">
          <div className="sclabel">Waiting on you</div>
          {todo.map((t, i) => t.href
            ? <a key={i} className="todoitem" href={t.href}><span>{t.label}</span><span>→</span></a>
            : <button key={i} className="todoitem" onClick={t.go}><span>{t.label}</span><span>↓</span></button>)}
        </div>) : <div className="waiton done">✓ Nothing needed from you right now.</div>)}

      <div className="track">
        {TRACK_STEPS.map(([key, label], i) => {
          const state = cur < 0 ? 'todo' : i < cur ? 'done' : i === cur ? 'now' : 'todo';
          const sub = detail(key);
          return (
            <div key={key} className={'tstep ' + state}>
              <div className="tdot">{state === 'done' ? '✓' : i + 1}</div>
              <div><div className="tlabel">{key === 'preparing' && d.stage === 'visit' ? 'Estimate visit' : label}</div>{(state !== 'todo' || (key === 'preparing' && d.visit)) && sub ? <div className="small muted">{sub}</div> : null}</div>
            </div>);
        })}
      </div>

      {d.visit?.status === 'choose' && (
        <div id="t-visit" className="card" style={{ borderColor: '#000', borderWidth: 2, marginTop: 14 }}>
          <h2>Pick a time for your free estimate visit</h2>
          <p className="small">Someone will stop by to look at the job so we can price it accurately. Usually 15–30 minutes.</p>
          <div className="btns">{(d.visit.options || []).map((o, i) => <button key={i} className="btn" disabled={busy} onClick={() => pick(i)}>{fmtVisit(o.date, o.window)}</button>)}</div>
          <p className="small muted">None of these work? Call or text <a href={telHref(d.business.phone)}>{d.business.phone}</a>.</p>
          {err && <div className="err">{err}</div>}
        </div>)}
      {!r.tenant && d.estimate?.token && ['sent', 'viewed'].includes(d.estimate.status) && (
        <div className="card" style={{ borderColor: '#000', borderWidth: 2, marginTop: 14 }}>
          <h2>Your estimate is ready</h2>
          <p className="small">Review it, sign from your phone and suggest days that work for you.</p>
          <a className="btn" href={`#/e/${d.estimate.token}`}>Review &amp; sign estimate</a>
        </div>)}
      {unpaid.map((v) => (
        <div key={v.number} className="card" style={{ borderColor: '#000', borderWidth: 2, marginTop: 14 }}>
          <div className="spread"><strong>{v.kind === 'deposit' ? 'Deposit' : 'Invoice'} #{v.number} · {fmt$(Number(v.total) - Number(v.paid || 0))} due</strong><a className="btn sm" href={`#/i/${v.token}`}>View &amp; pay</a></div>
        </div>))}
      <TrackQuestions token={token} questions={questions} onChange={setQs} canAdd={d.can_add} />
      {needPin && <div id="t-pin"><TrackPin token={token} d={d} prominent onSaved={() => setPinned(true)} /></div>}
      {(d.done_photos || []).length > 0 && (<div className="card"><h2>Your finished job</h2><div className="photogrid">{d.done_photos.map((u, i) => u && <div key={i} className="ph"><a href={u} target="_blank" rel="noreferrer"><img src={u} alt="Finished work" loading="lazy" /></a></div>)}</div></div>)}
      {d.stage === 'complete' && !unpaid.length && <div className="ok">All done — thanks for choosing {d.business.name}!</div>}
      <WhatsIncluded scope={d.scope || []} />
      {d.can_add && (
        <details className="card adddetails" open={!(d.scope || []).length && !(d.media || []).length}>
          <summary><strong>Add details</strong> <span className="small muted">photos{!needPin ? ', exact spot' : ''}{!(d.scope || []).length ? ', quick questions' : ''}</span></summary>
          {!needPin && <TrackPin token={token} d={d} />}
          <TrackAddInfo token={token} d={d} showQuestions={!(d.scope || []).length} />
        </details>)}
      <p className="small muted" style={{ marginTop: 20 }}>Questions? Call or text <a href={telHref(d.business.phone)}>{d.business.phone}</a> and mention job #{r.number}.</p>
    </Shell>
  );
}

// The work we're doing, by title only (no prices), grouped by priority.
function WhatsIncluded({ scope }) {
  if (!scope.length) return null;
  const groups = [
    ['Safety first', scope.filter((l) => l.priority === 1)],
    ['Repairs', scope.filter((l) => l.priority === 2 || l.priority === 3)],
    ['Also included', scope.filter((l) => !l.priority || l.priority >= 4)],
  ].filter(([, g]) => g.length);
  return (
    <div className="card">
      <h2>What’s included ({scope.length})</h2>
      {groups.map(([name, g]) => (
        <div key={name} style={{ marginTop: 8 }}>
          {groups.length > 1 && <div className="sclabel" style={{ color: '#000' }}>{name}</div>}
          <ul style={{ margin: '4px 0', paddingLeft: 20 }}>{g.map((l) => <li key={l.id}>{l.title}</li>)}</ul>
        </div>))}
      <p className="small muted" style={{ margin: 0 }}>Your estimate shows the price for each item.</p>
    </div>);
}

function TrackQuestions({ token, questions, onChange, canAdd }) {
  const [draft, setDraft] = useState({});
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState('');
  if (!questions.length) return null;
  const open = questions.filter((x) => !x.answer);
  const send = async (id, text) => {
    setErr(''); setBusy(id);
    try { const r = await portal('track_answer_question', { token, id, answer: text }); onChange(r.questions); setDraft((x) => ({ ...x, [id]: '' })); }
    catch (x) { setErr(x.message); }
    setBusy('');
  };
  const photo = async (id, files) => {
    if (!files?.length) return;
    setErr(''); setBusy(id);
    try {
      await uploadRequestMedia(token, files, () => {});
      const n = files.length;
      const typed = (draft[id] || '').trim();
      const r = await portal('track_answer_question', { token, id, answer: `📷 Sent ${n} photo${n > 1 ? 's' : ''}${typed ? ' — ' + typed : ''}` });
      onChange(r.questions); setDraft((x) => ({ ...x, [id]: '' }));
    } catch (x) { setErr(x.message); }
    setBusy('');
  };
  return (
    <div id="t-questions" className="card" style={open.length ? { borderColor: '#000', borderWidth: 2, marginTop: 14 } : { marginTop: 14 }}>
      <h2>{open.length ? `${open.length === 1 ? 'A question' : open.length + ' questions'} from your technician` : 'Questions about your job'}</h2>
      {open.length > 0 && <p className="small" style={{ marginTop: 0 }}>A quick answer helps us price it right the first time.</p>}
      {questions.map((x) => (
        <div key={x.id} className="tq">
          <div className="small muted">{x.who || 'Your technician'}{x.about ? <> · <span className="tqtag">{x.about}</span></> : null}</div>
          <div className="tqtext">{x.text || x.question}</div>
          {x.answer ? <div className="small ok" style={{ margin: '4px 0 0', padding: 6 }}>Your answer: {x.answer}</div> : (<>
            <textarea rows={2} value={draft[x.id] || ''} onChange={(e) => setDraft({ ...draft, [x.id]: e.target.value })} placeholder="Type your answer" style={{ minHeight: 60 }} />
            <div className="btns" style={{ marginTop: 6 }}>
              <button className="btn sm" disabled={busy === x.id || !(draft[x.id] || '').trim()} onClick={() => send(x.id, draft[x.id])}>{busy === x.id ? 'Sending…' : 'Send answer'}</button>
              {canAdd && <label className="btn sm alt" style={{ margin: 0 }}>📷 Answer with a photo<input type="file" accept="image/*,video/*" multiple hidden disabled={busy === x.id} onChange={(e) => { photo(x.id, [...e.target.files]); e.target.value = ''; }} /></label>}
            </div>
          </>)}
        </div>))}
      {err && <div className="err">{err}</div>}
    </div>);
}

// "Confirm your spot" — like a ride-share pickup pin. Goes to the office and the sub.
function TrackPin({ token, d, prominent, onSaved }) {
  const [loc, setLoc] = useState(d.location);
  const [editing, setEditing] = useState(false);
  const [center, setCenter] = useState(null);
  const [note, setNote] = useState(d.location?.note || '');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setErr(''); setBusy(true);
    try { const r = await portal('track_set_pin', { token, lat: center.lat, lng: center.lng, note }); setLoc(r.location); setEditing(false); onSaved?.(); }
    catch (x) { setErr(x.message); }
    setBusy(false);
  };
  if (loc?.pinned && !editing) return (
    <div className="card">
      <div className="spread"><h2 style={{ margin: 0 }}>✓ Your spot is set</h2><button className="btn sm alt" onClick={() => setEditing(true)}>Change</button></div>
      <SpotMap lat={loc.lat} lng={loc.lng} height={180} />
      {loc.note && <p className="small"><strong>Note:</strong> {loc.note}</p>}
    </div>);
  const start = loc || d.home_base;
  return (
    <div className="card" style={prominent ? { borderColor: '#000', borderWidth: 2, marginTop: 14 } : undefined}>
      <h2>{prominent ? 'Confirm where we should go' : 'Set the exact spot (optional)'}</h2>
      <p className="small" style={{ marginTop: 0 }}>{loc ? 'Move the map so the pin sits on your driveway or the door you want us at.' : "We couldn't place your address on the map. Drag the map to your home, or tap \"I'm here now\" if you're there."}</p>
      <PinPicker start={start} zoom={loc ? 18 : 12} onChange={setCenter} />
      <label>Parking, gate or which door (optional)</label>
      <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder="e.g. Park in the driveway, side gate on the left, basement door in back" />
      <p className="small muted">Please don't include gate or lock codes. We'll get those by phone.</p>
      {err && <div className="err">{err}</div>}
      <div className="btns">
        <button className="btn" disabled={busy || !center} onClick={save}>{busy ? 'Saving…' : 'Save this spot'}</button>
        {editing && <button className="btn alt" onClick={() => setEditing(false)}>Cancel</button>}
      </div>
    </div>);
}

function TrackAddInfo({ token, d, showQuestions = true }) {
  const [media, setMedia] = useState(d.media || []);
  const [answers, setAnswers] = useState(d.answers || {});
  const [msg, setMsg] = useState({ ok: '', err: '', step: '' });
  const [saving, setSaving] = useState(false);
  const sets = questionsFor(d.request.work_types, d.request.description);
  const pick = async (files) => {
    setMsg({ ok: '', err: '', step: 'Starting…' });
    try { const m = await uploadRequestMedia(token, files, (step) => setMsg((x) => ({ ...x, step }))); if (m) setMedia(m); setMsg({ ok: 'Added. Thanks!', err: '', step: '' }); }
    catch (x) { setMsg({ ok: '', err: x.message, step: '' }); }
  };
  const save = async () => {
    setSaving(true); setMsg({ ok: '', err: '', step: '' });
    try { const r = await portal('track_answers', { token, answers }); setAnswers(r.answers); setMsg({ ok: 'Answers saved. Thanks!', err: '', step: '' }); }
    catch (x) { setMsg({ ok: '', err: x.message, step: '' }); }
    setSaving(false);
  };
  return (<>
    <div className="card">
      <h2>Photos &amp; videos</h2>
      <p className="small muted" style={{ marginTop: 0 }}>A wide shot plus a close-up works best. Labels and model numbers help us bring the right part the first time.</p>
      <MediaGrid media={media} />
      <label className="btn alt" style={{ marginTop: 8 }}>+ Add photos or a video<input type="file" accept="image/*,video/*" multiple hidden disabled={!!msg.step} onChange={(e) => { pick(e.target.files); e.target.value = ''; }} /></label>
      {msg.step && <p className="small"><strong>{msg.step}</strong></p>}
    </div>
    {showQuestions && <div className="card">
      <h2>Help us price it</h2>
      <p className="small muted" style={{ marginTop: 0 }}>Optional quick questions about the job.</p>
      <QuestionBlock sets={sets} answers={answers} onChange={setAnswers} />
      <div className="btns"><button className="btn sm" disabled={saving} onClick={save}>{saving ? 'Saving…' : 'Save answers'}</button></div>
    </div>}
    {msg.err && <div className="err">{msg.err}</div>}
    {msg.ok && <div className="ok">{msg.ok}</div>}
  </>);
}

// ================= Signature pad =================
function SignaturePad({ onChange }) {
  const ref = useRef(null);
  const drawing = useRef(false);
  const dirty = useRef(false);
  useEffect(() => {
    const c = ref.current;
    const ratio = window.devicePixelRatio || 1;
    const rect = c.getBoundingClientRect();
    c.width = rect.width * ratio; c.height = rect.height * ratio;
    const ctx = c.getContext('2d');
    ctx.scale(ratio, ratio); ctx.lineWidth = 2.5; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#000';
    const pos = (e) => { const r = c.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    const down = (e) => { e.preventDefault(); drawing.current = true; const [x, y] = pos(e); ctx.beginPath(); ctx.moveTo(x, y); c.setPointerCapture?.(e.pointerId); };
    const move = (e) => { if (!drawing.current) return; e.preventDefault(); const [x, y] = pos(e); ctx.lineTo(x, y); ctx.stroke(); dirty.current = true; };
    const up = () => { if (!drawing.current) return; drawing.current = false; if (dirty.current) onChange(c.toDataURL('image/png')); };
    c.addEventListener('pointerdown', down); c.addEventListener('pointermove', move);
    c.addEventListener('pointerup', up); c.addEventListener('pointerleave', up);
    return () => { c.removeEventListener('pointerdown', down); c.removeEventListener('pointermove', move); c.removeEventListener('pointerup', up); c.removeEventListener('pointerleave', up); };
  }, [onChange]);
  const clear = () => { const c = ref.current; c.getContext('2d').clearRect(0, 0, c.width, c.height); dirty.current = false; onChange(''); };
  return (<div><canvas ref={ref} className="sigpad" /><div className="spread small"><span className="muted">Sign above with your finger or mouse</span><button type="button" className="link" onClick={clear}>Clear</button></div></div>);
}

// ================= Homeowner estimate page =================
const WINDOWS = ['Morning', 'Afternoon', 'Evening', 'Any time'];

function EstimateDoc({ d }) {
  const e = d.estimate;
  return (
    <>
      <div className="spread">
        <h1>Estimate #{e.number}</h1>
        <span className="badge solid">{e.status === 'signed' ? 'Signed' : e.status === 'declined' ? 'Declined' : 'Awaiting approval'}</span>
      </div>
      <div className="grid2">
        <div><label>Prepared for</label>{d.customer?.name}</div>
        <div><label>Property</label>{d.property?.address}{d.property?.town ? ', ' + d.property.town : ''}</div>
        <div><label>Date</label>{fmtDate(e.sent_at)}</div>
        {e.valid_until && <div><label>Valid until</label>{fmtDate(e.valid_until)}</div>}
      </div>
      {e.scope_text && (<><h2 style={{ marginTop: 18 }}>Scope of work</h2><div style={{ whiteSpace: 'pre-wrap' }}>{e.scope_text}</div></>)}
      <h2 style={{ marginTop: 18 }}>Pricing</h2>
      <table><thead><tr><th>Description</th><th className="num">Qty</th><th className="num hide-sm">Price</th><th className="num">Amount</th></tr></thead>
        <tbody>{d.items.map((i, k) => (
          <tr key={k}><td>{i.description}</td><td className="num">{Number(i.qty)}{i.unit ? ' ' + i.unit : ''}</td><td className="num hide-sm">{fmt$(i.unit_price)}</td><td className="num">{fmt$(i.qty * i.unit_price)}</td></tr>))}
        </tbody></table>
      <div className="totals" style={{ marginTop: 10 }}>
        <div><span>Subtotal</span><span>{fmt$(d.totals.subtotal)}</span></div>
        {d.totals.tax > 0 && <div><span>Tax ({Number(e.tax_rate_pct)}%)</span><span>{fmt$(d.totals.tax)}</span></div>}
        <div className="grand"><span>Total</span><span>{fmt$(d.totals.total)}</span></div>
        {d.deposit > 0 && <div><span>Deposit due at signing ({Number(e.deposit_pct)}%)</span><span>{fmt$(d.deposit)}</span></div>}
      </div>
      <h2 style={{ marginTop: 18 }}>Agreement</h2>
      <div className="agreement">{e.agreement_text}</div>
    </>
  );
}

export function EstimatePage({ token }) {
  const [s, reload] = useLoad(() => portal('estimate_view', { token }), [token]);
  const [name, setName] = useState('');
  const [sig, setSig] = useState('');
  const [agree, setAgree] = useState(false);
  const [props, setProps] = useState([{ date: '', window: 'Morning' }, { date: '', window: 'Morning' }, { date: '', window: 'Morning' }]);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState('');

  if (s.loading && !s.data) return <Shell title="Your estimate">Loading…</Shell>;
  if (s.error) return <Shell title="Your estimate"><div className="err">{s.error}</div></Shell>;
  const d = s.data, e = d.estimate;
  const today = new Date(); today.setDate(today.getDate() + 1);
  const minDate = today.toISOString().slice(0, 10);

  const sign = async () => {
    setErr('');
    setBusy(true);
    try {
      const r = await portal('estimate_sign', { token, signer_name: name, signature_png: sig, agree, proposals: props.filter((p) => p.date), schedule_note: note });
      if (r.deposit_token) window.location.hash = `/i/${r.deposit_token}`;
      else reload();
      window.scrollTo(0, 0);
    } catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  const decline = async () => {
    setBusy(true);
    try { await portal('estimate_decline', { token, reason }); reload(); } catch (x) { setErr(x.message); } finally { setBusy(false); }
  };

  return (
    <Shell title={`Estimate #${e.number}`}>
      {e.status === 'signed' && (
        <div className="ok noprint"><strong>Thank you! Your estimate is signed.</strong><br />
          {d.job?.scheduled_start ? <>Your job is scheduled for <strong>{fmtDateTime(d.job.scheduled_start)}</strong>.</> : <>We'll confirm one of your suggested times shortly.</>}
          {d.deposit_invoice && d.deposit_invoice.status !== 'paid' && <><br /><a href={`#/i/${d.deposit_invoice.token}`}>Pay your deposit →</a></>}
        </div>)}
      {e.status === 'declined' && <div className="card soft noprint">You declined this estimate. If you change your mind, give us a call.</div>}
      {e.expired && <div className="err">This estimate has expired. Please call us for an updated one.</div>}
      <div className="card"><EstimateDoc d={d} />
        {d.signature && (
          <div style={{ marginTop: 18 }}>
            <label>Signed by</label>
            <img className="sigimg" src={d.signature.signature_png} alt="Signature" />
            <div className="small">{d.signature.signer_name} · {fmtDateTime(d.signature.signed_at)}</div>
            {d.proposals?.length > 0 && <div className="small muted" style={{ marginTop: 6 }}>Times suggested: {d.proposals.map((p) => `${fmtDate(p.proposed_date)} (${p.window_label})`).join(', ')}</div>}
          </div>)}
      </div>

      {['sent', 'viewed'].includes(e.status) && !e.expired && (
        <div className="card noprint">
          <h2>Approve and schedule</h2>
          <label>When works for you? Suggest up to 3 days</label>
          {props.map((p, i) => (
            <div className="row" key={i}>
              <input type="date" min={minDate} value={p.date} onChange={(ev) => setProps((x) => x.map((y, j) => (j === i ? { ...y, date: ev.target.value } : y)))} />
              <select value={p.window} onChange={(ev) => setProps((x) => x.map((y, j) => (j === i ? { ...y, window: ev.target.value } : y)))}>{WINDOWS.map((w) => <option key={w}>{w}</option>)}</select>
            </div>))}
          <label>Scheduling notes (optional)</label>
          <input value={note} onChange={(ev) => setNote(ev.target.value)} placeholder="e.g. Please call before coming, dog in the backyard" />
          <label className="check" style={{ marginTop: 16 }}><input type="checkbox" checked={agree} onChange={(ev) => setAgree(ev.target.checked)} />I've read and accept this estimate and the agreement above, and I agree to sign electronically.</label>
          <label>Your full name</label>
          <input value={name} onChange={(ev) => setName(ev.target.value)} autoComplete="name" />
          <label>Signature</label>
          <SignaturePad onChange={setSig} />
          {err && <div className="err">{err}</div>}
          <div className="btns">
            <button className="btn" disabled={busy || !agree || !name || !sig} onClick={sign}>{busy ? 'Signing…' : d.deposit > 0 ? `Sign & continue to deposit (${fmt$(d.deposit)})` : 'Sign & approve'}</button>
            <button className="btn alt" onClick={() => setDeclining((v) => !v)}>Decline</button>
          </div>
          {declining && (<div style={{ marginTop: 12 }}><label>Mind telling us why? (optional)</label><textarea value={reason} onChange={(ev) => setReason(ev.target.value)} />
            <button className="btn danger" disabled={busy} onClick={decline}>Decline estimate</button></div>)}
        </div>)}
      <div className="btns noprint"><button className="btn alt" onClick={() => window.print()}>Print / save as PDF</button></div>
      <p className="small muted">Questions? Call {d.business.name} at <a href={telHref(d.business.phone)}>{d.business.phone}</a>.</p>
    </Shell>
  );
}

// ================= Invoice page =================
export function InvoicePage({ token }) {
  const [s, reload] = useLoad(() => portal('invoice_view', { token }), [token]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const justPaid = window.location.hash.includes('paid=1');
  useEffect(() => {
    if (!justPaid) return;
    const t = setTimeout(reload, 4000); // give the payment confirmation a moment to arrive
    return () => clearTimeout(t);
  }, [justPaid]); // eslint-disable-line react-hooks/exhaustive-deps

  if (s.loading && !s.data) return <Shell title="Invoice">Loading…</Shell>;
  if (s.error) return <Shell title="Invoice"><div className="err">{s.error}</div></Shell>;
  const d = s.data, inv = d.invoice;
  const pay = async () => {
    setErr(''); setBusy(true);
    try { const r = await portal('invoice_checkout', { token }); window.location.href = r.url; } catch (x) { setErr(x.message); setBusy(false); }
  };
  return (
    <Shell title={`Invoice #${inv.number}`}>
      {justPaid && d.balance > 0 && <div className="ok">Thanks! We're confirming your payment. This page will update in a moment.</div>}
      {d.balance <= 0 && <div className="ok"><strong>Paid in full. Thank you!</strong></div>}
      <div className="card">
        <div className="spread"><h1>{inv.kind === 'deposit' ? 'Deposit invoice' : 'Invoice'} #{inv.number}</h1><span className="badge solid">{d.balance <= 0 ? 'Paid' : 'Due'}</span></div>
        <div className="grid2">
          <div><label>Bill to</label>{d.customer?.name}</div>
          <div><label>Property</label>{d.property?.address}{d.property?.town ? ', ' + d.property.town : ''}</div>
          <div><label>Date</label>{fmtDate(inv.sent_at)}</div>
          {inv.due_date && <div><label>Due</label>{fmtDate(inv.due_date)}</div>}
        </div>
        <table style={{ marginTop: 14 }}><thead><tr><th>Description</th><th className="num">Qty</th><th className="num">Amount</th></tr></thead>
          <tbody>{d.items.map((i, k) => <tr key={k}><td>{i.description}</td><td className="num">{Number(i.qty)}</td><td className="num">{fmt$(i.qty * i.unit_price)}</td></tr>)}</tbody></table>
        <div className="totals" style={{ marginTop: 10 }}>
          <div><span>Subtotal</span><span>{fmt$(d.totals.subtotal)}</span></div>
          {d.totals.tax > 0 && <div><span>Tax</span><span>{fmt$(d.totals.tax)}</span></div>}
          <div><span>Total</span><span>{fmt$(d.totals.total)}</span></div>
          {d.paid > 0 && <div><span>Paid</span><span>−{fmt$(d.paid)}</span></div>}
          <div className="grand"><span>Balance due</span><span>{fmt$(d.balance)}</span></div>
        </div>
        {inv.notes && <p className="small muted">{inv.notes}</p>}
      </div>
      {d.balance > 0 && (
        <div className="card noprint">
          {d.card_enabled && <button className="btn" style={{ width: '100%' }} disabled={busy} onClick={pay}>{busy ? 'Opening secure checkout…' : `Pay ${fmt$(d.balance)} by card`}</button>}
          {d.card_enabled && <p className="small muted" style={{ textAlign: 'center' }}>Secure checkout by Stripe. Your card details never touch our system.</p>}
          {d.payment_instructions && <p style={{ whiteSpace: 'pre-wrap' }}>{d.card_enabled ? 'Other ways to pay: ' : ''}{d.payment_instructions}</p>}
          {err && <div className="err">{err}</div>}
        </div>)}
      <div className="btns noprint"><button className="btn alt" onClick={() => window.print()}>Print / save as PDF</button></div>
      <p className="small muted">Questions? Call <a href={telHref(d.business.phone)}>{d.business.phone}</a>.</p>
    </Shell>
  );
}

// ================= Work order page (sub) =================
export function WorkOrderPage({ token }) {
  const [s, reload] = useLoad(() => portal('job_view', { token }), [token]);
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  if (s.loading && !s.data) return <Shell title="Work order">Loading…</Shell>;
  if (s.error) return <Shell title="Work order"><div className="err">{s.error}</div></Shell>;
  const d = s.data, j = d.job, p = d.property || {};
  const update = async (status) => {
    if (status === 'completed' && !window.confirm('Mark this job complete?')) return;
    setErr(''); setBusy(true);
    try { await portal('job_update', { token, status, notes }); setNotes(''); reload(); } catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  const addr = `${p.address || ''}${p.town ? ', ' + p.town : ''}`;
  return (
    <Shell title={`Work order · Job #${d.request_number}`}>
      <div className="spread"><h1>Work order: Job #{d.request_number}</h1><span className="badge solid">{j.status.replace('_', ' ')}</span></div>
      <div className="card">
        <div className="grid2">
          <div><label>Scheduled</label><strong>{fmtDateTime(j.scheduled_start) || 'TBD'}</strong>{j.scheduled_end ? <div className="small muted">until {fmtDateTime(j.scheduled_end)}</div> : null}</div>
          <div><label>Assigned to</label>{d.sub?.name || '—'}</div>
          <div><label>Homeowner</label>{d.customer?.name}<br /><a href={telHref(d.customer?.phone)}>{d.customer?.phone}</a></div>
          <div><label>Address</label><a href={d.location ? navUrl(d.location.lat, d.location.lng) : mapHref(addr)} target="_blank" rel="noreferrer">{addr}</a></div>
        </div>
        {d.location?.pinned && (<div className="noprint"><label>Homeowner's spot</label><SpotMap lat={d.location.lat} lng={d.location.lng} height={200} />
          {d.location.note && <div className="small"><strong>Note:</strong> {d.location.note}</div>}
          <div className="btns"><a className="btn sm" href={navUrl(d.location.lat, d.location.lng)} target="_blank" rel="noreferrer">Navigate →</a></div></div>)}
        {p.access_notes && <><label>Access notes</label><div style={{ whiteSpace: 'pre-wrap' }}>{p.access_notes}</div></>}
        {j.instructions && <><label>Instructions from the office</label><div style={{ whiteSpace: 'pre-wrap' }}>{j.instructions}</div></>}
      </div>
      <div className="card">
        <h2>Scope of work</h2>
        {d.scope_text && <p style={{ whiteSpace: 'pre-wrap' }}>{d.scope_text}</p>}
        {d.scope?.length ? (<table><tbody>{d.scope.map((i, k) => <tr key={k}><td>{i.description}</td><td className="num">{Number(i.qty)}{i.unit ? ' ' + i.unit : ''}</td></tr>)}</tbody></table>) : <p style={{ whiteSpace: 'pre-wrap' }}>{d.description}</p>}
        <p className="small muted">Do only the work listed. Any change must be approved by the office first.</p>
      </div>
      {(() => {
        const list = Array.isArray(d.parts) ? d.parts : [];
        const sugg = suggestParts(p, { description: d.description, work_types: d.work_types }).filter((g) => !list.some((x) => x.item === g.label));
        if (!list.length && !sugg.length) return null;
        return (
          <div className="card" style={{ borderColor: '#000', borderWidth: 2 }}>
            <h2>Bring this — right part, first trip</h2>
            {list.length > 0 && <table><tbody>{list.map((x, k) => <tr key={k}><td style={{ width: 28 }}>☐</td><td><strong>{x.item}</strong>{x.model ? <div className="small">{x.model}</div> : null}</td><td className="num">×{x.qty || 1}</td><td className="num noprint">{x.model ? <a className="small" href={partsSearchUrl('', x.model, x.item)} target="_blank" rel="noreferrer">find</a> : null}</td></tr>)}</tbody></table>}
            {sugg.length > 0 && (<>
              <p className="small muted" style={{ marginTop: 10 }}>From this home's profile, likely related to this job:</p>
              {sugg.map((g, k) => <div key={k} className="small" style={{ padding: '3px 0' }}><strong>{g.label}:</strong> {g.detail} {g.search && <a className="noprint" href={g.search} target="_blank" rel="noreferrer">(find parts)</a>}</div>)}
            </>)}
          </div>);
      })()}
      <div className="card">
        <h2>Home profile (fill in while on site)</h2>
        <table><tbody>
          {[['Home type', p.home_type], ['Year built', p.year_built], ['Size', [Number(p.sqft) && `${Number(p.sqft).toLocaleString()} sq ft`, p.stories && `${p.stories} stor${String(p.stories) === '1' ? 'y' : 'ies'}`, Number(p.baths) && `${Number(p.baths)} full bath`].filter(Boolean).join(' · ')], ['Water heater', p.water_heater], ['HVAC / filter size', [p.hvac, p.filter_size].filter(Boolean).join(' / ')], ['Roof age', p.roof_age], ['Water / sewer', p.water_sewer], ['Shutoffs & panel', p.shutoffs], ...homeEquipment(p)].map(([k, v], i) => <tr key={k + i}><th style={{ width: '40%' }}>{k}</th><td>{v || ''}</td></tr>)}
        </tbody></table>
        <p className="small muted">Add anything missing to your completion notes below.</p>
      </div>
      <JobPhotos token={token} d={d} reload={reload} />
      {d.payout && j.status === 'completed' && <PayoutBox p={d.payout} />}
      {j.status !== 'completed' ? (
        <div className="card noprint">
          <label>Notes (work done, materials used, home profile details, anything the office should know)</label>
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} />
          {err && <div className="err">{err}</div>}
          {!(d.photos || []).some((x) => x.phase === 'after') && <p className="small"><strong>Add at least one After photo above to finish the job{d.payout ? ' and release your payment' : ''}.</strong></p>}
          <div className="btns">
            {j.status === 'scheduled' && <button className="btn alt" disabled={busy} onClick={() => update('in_progress')}>Start job</button>}
            <button className="btn" disabled={busy || !(d.photos || []).some((x) => x.phase === 'after')} onClick={() => update('completed')}>{d.payout ? 'Mark complete & submit for payment' : 'Mark complete'}</button>
          </div>
        </div>) : <div className="ok">Marked complete. Thanks!{j.completion_notes ? <><br /><span className="small">{j.completion_notes}</span></> : null}</div>}
      <div className="btns noprint"><button className="btn alt" onClick={() => window.print()}>Print</button></div>
    </Shell>
  );
}

// ---------------- Tenant problem report (link from a landlord) ----------------
export function TenantPage({ token }) {
  const [s] = useLoad(() => portal('tenant_view', { token }), [token]);
  const [f, setF] = useState({ name: '', phone: '', email: '', location: '', description: '', urgency: 'Within a week', access: '', website: '' });
  const [answers, setAnswers] = useState({});
  const [files, setFiles] = useState([]);
  const [upMsg, setUpMsg] = useState('');
  const [done, setDone] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  if (s.loading && !s.data) return <Shell title="Report a problem">Loading…</Shell>;
  if (s.error) return <Shell title="Report a problem"><div className="err">{s.error}</div></Shell>;
  const d = s.data;
  const send = async (e) => {
    e.preventDefault(); setErr(''); setBusy(true);
    try {
      const r = await portal('tenant_submit', { token, ...f, answers });
      let note = '';
      if (files.length && r.track) {
        try { await uploadRequestMedia(r.track, files, setUpMsg); note = 'Your photos were added.'; }
        catch (x) { note = `Your report went through, but a file didn't upload (${x.message}). You can add it from the tracker.`; }
      }
      setDone({ number: r.number, track: r.track, note });
    }
    catch (x) { setErr(x.message); }
    setBusy(false);
  };
  if (done) return (
    <Shell title="Report a problem">
      <h1>Got it, thanks{f.name ? `, ${f.name.split(' ')[0]}` : ''}.</h1>
      <div className="ok">Your report{done.number ? ` (#${done.number})` : ''} is in. We'll check with your landlord and reach out to schedule.</div>
      {done.note && <p className="small">{done.note}</p>}
      {done.track && <p><a className="btn" href={`#/track/${done.track}`}>Track this repair</a></p>}
      <p>For an emergency — active leak, no heat in freezing weather, sparking or burning smell — call us now at <a href={telHref(d.business.phone)}>{d.business.phone}</a>. If there's fire or a gas smell, leave and call 911.</p>
    </Shell>);
  return (
    <Shell title="Report a problem">
      <h1>Report a maintenance problem</h1>
      <div className="card soft"><strong>{d.property.nickname ? `${d.property.nickname} · ` : ''}{d.property.address}{d.property.town ? ', ' + d.property.town : ''}</strong>
        <div className="small">{d.business.name} handles repairs here{d.landlord ? ` for ${d.landlord}` : ''}.</div></div>
      <p className="small">Emergency (active leak, no heat in freezing weather, electrical sparking)? Call <a href={telHref(d.business.phone)}>{d.business.phone}</a> right away. Fire or gas smell: leave and call 911.</p>
      <form onSubmit={send}>
        <NameFields required value={f.name} onChange={(v) => setF((x) => ({ ...x, name: v }))} />
        <label>Mobile phone</label><input required type="tel" value={f.phone} onChange={set('phone')} autoComplete="tel" />
        <label>Email (optional)</label><input type="email" value={f.email} onChange={set('email')} autoComplete="email" />
        <label>Where is the problem?</label><input value={f.location} onChange={set('location')} placeholder="e.g. upstairs bathroom, kitchen sink" />
        <label htmlFor="t-desc">What's wrong?</label><SpeechTextarea id="t-desc" required value={f.description} onChange={(v) => setF((x) => ({ ...x, description: v }))} placeholder="What's happening, when it started, anything you've tried." />
        <label>Photos or a short video (optional)</label>
        <MediaPicker files={files} setFiles={setFiles} />
        <div className="card soft" style={{ marginTop: 10 }}><strong>Quick questions</strong> <span className="small muted">(optional)</span>
          <QuestionBlock sets={questionsFor([], `${f.location} ${f.description}`)} answers={answers} onChange={setAnswers} /></div>
        <label>How urgent?</label>
        <select value={f.urgency} onChange={set('urgency')}>{['Emergency (active leak, no heat, safety issue)', 'Within a few days', 'Within a week', 'Whenever is convenient'].map((u) => <option key={u}>{u}</option>)}</select>
        <label>Best times to come by / pets / access</label><input value={f.access} onChange={set('access')} placeholder="e.g. weekdays after 4pm, friendly dog. Please don't include door or alarm codes." />
        <input className="hp" tabIndex={-1} autoComplete="off" value={f.website} onChange={set('website')} aria-hidden="true" />
        {err && <div className="err">{err}</div>}
        <div className="btns"><button className="btn" disabled={busy}>{busy ? (upMsg || 'Sending…') : 'Send report'}</button></div>
      </form>
    </Shell>
  );
}
