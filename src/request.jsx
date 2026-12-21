// One job, from the request to the bill, in five steps with one on screen at a time:
// Review (what needs doing) > Price (yours or a sub's) > Estimate > Work order > Bill.
// Everything typed here saves by itself. Things used less often sit behind the More button.
import React, { useEffect, useRef, useState } from 'react';
import {
  sb, link, fmt$, fmtDate, fmtDateTime, telHref, smsHref, mailHref, mapHref, round2, lineTotal, totalsFor, STATUS_LABEL,
} from './lib.js';
import {
  Page, q, logActivity, first, words, propertyLabel, hw, SendBox, DeleteJob, JobSpot, CustomerInfo, SubQuestions, TrackerBox,
  PartsSection, HomeProfile, ViewAs, VisitBox, JobsSection, InvoicesSection, JobPhotosPayout, payDue,
} from './owner.jsx';
import { UNITS, UNIT_LABEL, lineHours } from './pricing.js';
import { newTask, tasksFromWords, cleanTasks, withHours, taskListText, defaultRates, priceTasks, taskPrice, ratesBehind } from './scope.js';
import { CLIENT_ROLE_LABEL, clientRole, agreementFor } from './agreements.js';
import { navUrl, crowMiles } from './map.jsx';

const STEPS = [['review', 'Review'], ['price', 'Price'], ['estimate', 'Estimate'], ['work', 'Work order'], ['bill', 'Bill']];
const PRIORITY = { 1: 'Safety', 2: 'Active damage', 3: 'Code', 4: 'Preventive', 5: 'Cosmetic' };
const BEFORE_YES = ['new', 'assigned', 'priced', 'estimate_sent'];
const UNDER_WAY = ['approved', 'scheduled', 'in_progress'];
const isOpenAsk = (a) => !['withdrawn', 'declined'].includes(a.status);
const person = (c, W) => (String(c?.name || '').trim() ? first(c.name) : `the ${W.who}`);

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
      const oldest = (a, b) => a.created_at.localeCompare(b.created_at);
      req.assignments.sort(oldest); req.estimates.sort(oldest); req.invoices.sort(oldest);
      req.activity.sort((a, b) => b.created_at.localeCompare(a.created_at));
      req.assignments.forEach((a) => a.sub_price_items.sort((x, y) => x.sort - y.sort));
      req.estimates.forEach((e) => e.estimate_items.sort((a, b) => a.sort - b.sort));
      req.invoices.forEach((v) => v.invoice_items.sort((a, b) => a.sort - b.sort));
      setD({ req, subs, settings });
    } catch (e) { setErr(e.message); }
  };
  useEffect(() => { setD(null); setErr(''); load(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (err) return <Page><div className="err">{err}</div></Page>;
  if (!d) return <Page>Loading…</Page>;
  return <Page><JobPage key={d.req.id} d={d} load={load} /></Page>;
}

// ---------------- What is being worked on, and saving it ----------------
const goodUntil = (settings) => {
  const x = new Date(); x.setDate(x.getDate() + Number(settings.estimate_valid_days || 30));
  return x.toLocaleDateString('en-CA');
};

// The estimate being written: its form, its rates (or hand-written lines), from a saved draft or from Settings.
function pricingFrom(est, lines, req, settings) {
  const s = settings;
  if (!est) return {
    form: { scope_text: '', markup_pct: s.default_markup_pct ?? 0, tax_rate_pct: s.tax_rate_pct ?? 0, deposit_pct: s.default_deposit_pct ?? 0, agreement_text: agreementFor(req, s), valid_until: goodUntil(s), assignment_id: null },
    ownWords: false, mode: 'simple', rates: defaultRates(s), extras: [], items: [],
  };
  const all = est.estimate_items || [];
  const extras = all.filter((i) => i.kind === 'other' && i.unit === 'ea');
  const worked = all.filter((i) => !extras.includes(i));
  const rates = est.assignment_id ? null : !all.length ? defaultRates(s) : ratesBehind(worked, lines, s, req.properties);
  const text = (est.scope_text || '').trim();
  return {
    form: { scope_text: est.scope_text || '', markup_pct: est.markup_pct, tax_rate_pct: est.tax_rate_pct, deposit_pct: est.deposit_pct, agreement_text: est.agreement_text, valid_until: est.valid_until, assignment_id: est.assignment_id || null },
    ownWords: !!text && text !== taskListText(lines) && text !== (req.description || '').trim(),
    mode: rates ? 'simple' : 'lines', rates: rates || defaultRates(s), extras: rates ? extras : [], items: rates ? [] : all,
  };
}
const draftOf = (req) => [...req.estimates].reverse().find((e) => e.status === 'draft') || null;

function startWork({ req, settings }) {
  const saved = Array.isArray(req.scope) ? req.scope : [];
  const suggest = !saved.length && !req.estimates.length && ['new', 'assigned'].includes(req.status);
  const lines = suggest ? tasksFromWords(req.description) : saved;
  const draft = draftOf(req);
  return { lines, suggested: suggest && lines.length > 0, notes: req.internal_notes || '', draftId: draft?.id || null, ...pricingFrom(draft, lines, req, settings), dirty: {}, logged: false, error: '', busy: false };
}

function useWork(d, load) {
  const ref = useRef(null);
  if (!ref.current) ref.current = startWork(d);
  const now = useRef(null);
  now.current = { ...d, load };
  const [, redraw] = useState(0);
  const timer = useRef(null);
  const chain = useRef(Promise.resolve(true));
  const alive = useRef(true);
  const show = () => { if (alive.current) redraw((n) => n + 1); };

  // Estimate lines as they stand: worked out from the tasks and rates, or written by hand.
  const items = () => {
    const w = ref.current;
    const rows = w.mode === 'simple' ? [...priceTasks(w.lines, now.current.settings, w.rates, now.current.req.properties).items, ...w.extras] : w.items;
    return rows.filter((i) => String(i.description || '').trim());
  };
  // A trip charge on its own is not a price for the work.
  const priced = () => {
    const rows = items().filter((i) => Number(i.unit_price) > 0 && Number(i.qty) !== 0);
    return ref.current.mode === 'simple' && !rows.some((i) => i.kind !== 'other' || i.unit === 'ea') ? [] : rows;
  };

  const saveDraft = async () => {
    const w = ref.current, { req, settings } = now.current;
    const f = w.form;
    const num = (v) => Number(v) || 0;
    const row = {
      scope_text: w.ownWords ? f.scope_text : taskListText(w.lines) || req.description, markup_pct: num(f.markup_pct), tax_rate_pct: num(f.tax_rate_pct),
      deposit_pct: num(f.deposit_pct), valid_until: f.valid_until || null, agreement_text: f.agreement_text, assignment_id: f.assignment_id || null,
    };
    const rows = items().map((i, k) => ({
      sort: k, kind: i.kind, description: String(i.description).trim(), qty: i.qty === '' || i.qty == null ? 1 : num(i.qty), unit: i.unit || null,
      unit_cost: num(i.unit_cost), unit_price: num(i.unit_price), taxable: !!i.taxable,
    }));
    let made = false;
    if (w.draftId) {
      const hit = await q(sb.from('estimates').update(row).eq('id', w.draftId).eq('status', 'draft').select('id'));
      if (!hit.length) throw new Error('This estimate was already sent or cancelled somewhere else. Reload the page to see it.');
      await q(sb.from('estimate_items').delete().eq('estimate_id', w.draftId));
    } else {
      w.draftId = (await q(sb.from('estimates').insert({ request_id: req.id, ...row }).select('id').single())).id;
      made = true;
    }
    if (rows.length) await q(sb.from('estimate_items').insert(rows.map((r) => ({ estimate_id: w.draftId, ...r }))));
    if (made) await logActivity(req.id, 'Estimate drafted', f.assignment_id ? 'from a sub\'s price' : 'from hours and rates');
    return made;
  };

  const run = async (makeDraft) => {
    const w = ref.current, { req } = now.current;
    const took = w.dirty;
    w.dirty = {}; w.error = '';
    if (Object.keys(took).length || makeDraft) { w.busy = true; show(); }
    let made = false;
    try {
      if (took.notes) { await q(sb.from('requests').update({ internal_notes: w.notes }).eq('id', req.id)); delete took.notes; }
      if (took.scope) {
        const clean = cleanTasks(w.lines);
        await q(sb.from('requests').update({ scope: clean }).eq('id', req.id));
        delete took.scope;
        if (!w.logged) { w.logged = true; await logActivity(req.id, 'Scope of work updated', `${clean.length} task${clean.length === 1 ? '' : 's'}`); }
      }
      if (w.draftId ? took.price : (took.price || makeDraft) && priced().length) made = await saveDraft();
    } catch (e) {
      w.dirty = { ...took, ...w.dirty }; w.error = e.message; w.busy = false; show();
      return false;
    }
    w.busy = false;
    if (made) await now.current.load();
    show();
    return true;
  };
  const flush = (makeDraft) => {
    clearTimeout(timer.current);
    chain.current = chain.current.then(() => run(makeDraft));
    return chain.current;
  };
  const change = (patch, ...kinds) => {
    const w = ref.current;
    Object.assign(w, patch);
    kinds.forEach((k) => { w.dirty[k] = true; });
    show();
    clearTimeout(timer.current);
    if (kinds.length) timer.current = setTimeout(() => flush(), 800);
  };
  useEffect(() => {
    alive.current = true;
    const hide = () => { if (document.visibilityState === 'hidden' && Object.keys(ref.current.dirty).length) flush(); };
    document.addEventListener('visibilitychange', hide);
    return () => { alive.current = false; document.removeEventListener('visibilitychange', hide); if (Object.keys(ref.current.dirty).length) flush(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const w = ref.current;
  return {
    ...w, items: items(), typed: w.items, priced: priced(), flush, change, work: ref,
    setLines: (lines) => change({ lines, suggested: false }, 'scope', ...(ref.current.draftId ? ['price'] : [])),
    setForm: (patch) => change({ form: { ...ref.current.form, ...patch } }, 'price'),
    setRates: (patch) => change({ rates: { ...ref.current.rates, ...patch } }, 'price'),
    keepSuggested: () => { if (ref.current.suggested) change({ suggested: false }, 'scope'); },
  };
}

// ---------------- The page ----------------
function firstStep(req) {
  if (req.jobs.some((j) => j.payout_status === 'submitted')) return 'bill';
  if (draftOf(req) && BEFORE_YES.includes(req.status)) return 'estimate';
  if (['assigned', 'priced'].includes(req.status)) return 'price';
  if (req.status === 'estimate_sent') return 'estimate';
  if (UNDER_WAY.includes(req.status)) return 'work';
  if (['completed', 'invoiced', 'paid', 'closed'].includes(req.status)) return 'bill';
  return 'review';
}

function JobPage({ d, load }) {
  const { subs, settings } = d;
  const w = useWork(d, load);
  const req = { ...d.req, scope: w.lines };
  const c = req.customers || {}, p = req.properties || {};
  const W = words(req);
  const who = person(c, W);
  const [step, setStep] = useState(() => firstStep(d.req));
  const [pricer, setPricer] = useState(() => {
    const est = draftOf(d.req) || [...d.req.estimates].reverse().find((e) => e.status !== 'void');
    if (est) return est.assignment_id ? 'sub' : 'me';
    return d.req.assignments.some(isOpenAsk) ? 'sub' : 'me';
  });
  const [msg, setMsg] = useState('');
  const [more, setMore] = useState(false);
  const top = useRef(null);

  const draft = req.estimates.find((e) => e.id === w.draftId && e.status === 'draft') || null;
  const open = [...req.estimates].reverse().find((e) => ['sent', 'viewed', 'signed'].includes(e.status)) || null;
  const current = draft || open || [...req.estimates].reverse().find((e) => e.status === 'declined') || null;
  const locked = !draft && !!open;    // the client has it: price changes need a new one
  const signed = req.estimates.some((e) => e.status === 'signed');
  const saidYes = signed || ![...BEFORE_YES, 'cancelled'].includes(req.status);
  const activeJobs = req.jobs.filter((j) => j.status !== 'cancelled');
  const done = {
    review: (w.lines.length > 0 && !w.suggested) || !!current || saidYes,
    price: !!current || saidYes, estimate: !!open || saidYes,
    work: activeJobs.length > 0 || ['completed', 'invoiced', 'paid', 'closed'].includes(req.status), bill: ['paid', 'closed'].includes(req.status),
  };

  const setStatus = async (status) => {
    try {
      await q(sb.from('requests').update({ status }).eq('id', req.id));
      await logActivity(req.id, 'Status changed', STATUS_LABEL[status]);
      await load();
      return true;
    } catch (e) { setMsg(e.message); return false; }
  };
  const go = async (to) => {
    setMsg('');
    if (step === 'review') w.keepSuggested();
    if (!await w.flush(to === 'estimate' && pricer === 'me' && !locked && !saidYes)) return;
    setStep(to);
    top.current?.scrollIntoView({ block: 'start' });
  };
  const next = (to) => {
    if (step === 'review' && !w.lines.some((l) => String(l.title || '').trim())) return setMsg('Add at least one task first.');
    if (step === 'price' && !locked && !w.priced.length) return setMsg('Put hours or materials on at least one task first.');
    return go(to);
  };
  // The client has the estimate but the price has to change: take it back and start a new one from it.
  const revise = async (est) => {
    if (est.status !== 'declined' && !window.confirm(`Change the price? ${who}'s link to this estimate stops working until you send the new one.`)) return;
    setMsg('');
    try {
      if (est.status !== 'declined') {
        const hit = await q(sb.from('estimates').update({ status: 'void' }).eq('id', est.id).in('status', ['sent', 'viewed']).select('id'));
        if (!hit.length) { await load(); return setMsg('This estimate was just signed or cancelled, so it was left alone.'); }
        await logActivity(req.id, 'Estimate voided', `#${est.number}, to change the price`);
      }
      const from = pricingFrom(est, w.lines, req, settings);
      w.change({ ...from, form: { ...from.form, valid_until: goodUntil(settings) }, draftId: null }, 'price');
      setPricer(est.assignment_id ? 'sub' : 'me');
      if (await w.flush(true)) { await load(); setStep('price'); top.current?.scrollIntoView({ block: 'start' }); }
    } catch (e) { setMsg(e.message); }
  };

  const nav = p.pin_lat != null ? navUrl(p.pin_lat, p.pin_lng) : mapHref([p.address, p.town].filter(Boolean).join(', '));
  const all = { req, c, p, W, who, w, subs, settings, load, go, next, setStatus, setMsg, pricer, setPricer, draft, open, current, locked, saidYes, revise, activeJobs };
  const Step = { review: ReviewStep, price: PriceStep, estimate: EstimateStep, work: WorkStep, bill: BillStep }[step];
  return (
    <div className="rq" ref={top}>
      <header className="rqhead">
        <div className="rqwho">
          <h1>{W.commercial && req.business_name ? <>{req.business_name} <span className="muted">({c.name})</span></> : c.name} <span className="rqnum">#{req.number}</span></h1>
          <div className="rqtags">
            <span className="muted">{[p.address, p.town].filter(Boolean).join(', ')}</span>
            {(req.work_types || []).map((t) => <span key={t} className="badge">{t}</span>)}
            {W.commercial && <span className="badge">Commercial</span>}
            {req.source === 'tenant report' && <span className="badge">Tenant report</span>}
            {req.urgency && <span className={'badge ' + (/emergency/i.test(req.urgency) ? 'urgent' : 'rqwhen')}>{req.urgency}</span>}
          </div>
        </div>
        <div className="rqacts noprint">
          {c.phone && <a className="btn alt" href={telHref(c.phone)}><Icon name="call" />Call</a>}
          {c.phone && <a className="btn alt" href={smsHref(c.phone, `Hi ${first(c.name)}, this is ${settings.business_name}. `)}><Icon name="text" />Text</a>}
          <a className="btn alt" href={nav} target="_blank" rel="noreferrer"><Icon name="pin" />Directions</a>
          <button className="btn alt" onClick={() => setMore(true)}><Icon name="more" />More</button>
        </div>
      </header>

      {req.status === 'cancelled' && (
        <div className="card rqoff"><div><strong>This request is declined or cancelled.</strong><div className="small muted">Nothing goes out to {who} from here.</div></div>
          <div className="btns">
            {c.phone && <a className="btn sm alt" href={smsHref(c.phone, `Hi ${first(c.name)}, it's ${settings.business_name}. Thanks for reaching out. I'm not able to take this job on, but I appreciate you asking.`)}>Text {who}</a>}
            <button className="btn sm" onClick={() => setStatus('new')}>Reopen it</button></div></div>)}

      <nav className="rqsteps noprint" aria-label="Job steps">
        {STEPS.map(([k, t], i) => (
          <button key={k} type="button" className={(k === step ? 'on' : '') + (done[k] ? ' done' : '')} aria-current={k === step ? 'step' : undefined} onClick={() => go(k)}>
            <span className="n">{done[k] && k !== step ? <><Icon name="check" /><span className="sr">Done: </span></> : i + 1}</span><span>{t}</span></button>))}
      </nav>
      <Step {...all} note={msg || w.error ? <div className="err small" role="alert">{msg || `Not saved yet: ${w.error}`}</div> : null}
        saved={<span className="small muted rqsaved" aria-live="polite">{w.error ? 'Not saved' : w.busy ? 'Saving…' : 'Saved as you go'}</span>} />
      {more && <MoreSheet {...all} onClose={() => setMore(false)} />}
    </div>);
}

const ICONS = {
  call: 'M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2',
  text: 'M4 5h16v11H9l-5 4z', pin: 'M12 21s7-6.2 7-11a7 7 0 1 0-14 0c0 4.8 7 11 7 11zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  more: 'M5 12h.01M12 12h.01M19 12h.01', check: 'M5 12.5l4.5 4.5L19 7.5',
};
const Icon = ({ name }) => <svg className={'rqi i-' + name} viewBox="0 0 24 24" aria-hidden="true"><path d={ICONS[name]} /></svg>;

// Two columns (work on the left, facts on the right) and the bar with Back and the next step.
function Layout({ main, side, foot, note }) {
  return (<>
    <div className={'rqgrid' + (side ? '' : ' one')}><div>{main}</div>{side && <aside>{side}</aside>}</div>
    <div className="rqfoot noprint">{note}<div className="rqfootin">{foot}</div></div>
  </>);
}
const Back = ({ to, go }) => <button className="btn alt" onClick={() => go(to)}>Back</button>;
const Choice = ({ name, on, pick, title, children }) => (
  <label className={'rqchoice' + (on ? ' on' : '')}><input type="radio" name={name} checked={on} onChange={pick} /><span><strong>{title}</strong><span className="small muted">{children}</span></span></label>);

function AskedFor({ req, c, p, who, load, W }) {
  const facts = [
    ['Phone', c.phone && <a href={telHref(c.phone)}>{c.phone}</a>], ['Email', c.email && <a href={`mailto:${c.email}`}>{c.email}</a>],
    ['Prefers', c.contact_method], ['Property', propertyLabel(req)],
    ['Client is', <>{CLIENT_ROLE_LABEL[clientRole(req)]}{req.client_role ? '' : ' (guessed)'}{p.own_rent ? `, ${String(p.own_rent).toLowerCase()}` : ''}</>],
    ['Tenant', p.tenant_name && [p.tenant_name, p.tenant_phone].filter(Boolean).join(' ')], ['Getting in', p.access_notes],
  ].filter(([, v]) => v);
  return (
    <div className="card">
      <h2>What {who} asked for</h2>
      <p className="rqquote">{req.description || `No description. ${W.Who} left it blank.`}</p>
      <CustomerInfo req={req} reload={load} />
      <dl className="rqfacts">{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
    </div>);
}

// ---------------- 1. Review ----------------
function ReviewStep({ req, c, p, W, who, w, settings, load, next, setStatus, setMsg, pricer, setPricer, locked, note, saved }) {
  const [adding, setAdding] = useState('');
  const [edit, setEdit] = useState(null);
  const lines = w.lines;
  const upd = (i, patch) => w.setLines(lines.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  const add = () => { if (!adding.trim()) return; w.setLines([...lines, newTask(adding.trim())]); setAdding(''); };
  const fromInspection = async () => {
    const { data } = await sb.from('inspections').select('ai_items').eq('property_id', req.property_id).in('status', ['ready', 'converted']).order('created_at', { ascending: false }).limit(1);
    const pick = (data?.[0]?.ai_items?.items || []).filter((i) => i.include ?? (!i.licensed_trade_required && (Number(i.priority) || 4) <= 4));
    if (!pick.length) return setMsg(`No inspection found for this ${W.place}.`);
    setMsg('');
    w.setLines([...w.work.current.lines, ...pick.map((i) => newTask(`${i.title}${i.location ? ' (' + i.location + ')' : ''}`, { detail: i.scope_of_work || i.description || '', qty: Number(i.labor_hours) || null, unit: i.labor_hours ? 'hr' : '', priority: Number(i.priority) || null, code_refs: i.code_refs || [] }))]);
  };
  const decline = async () => { if (window.confirm(`Decline this request from ${c.name || who}? You can reopen it later.`)) await setStatus('cancelled'); };
  return <Layout note={note}
    main={<>
      <SubQuestions req={req} c={c} settings={settings} reload={load} />
      <div className="card">
        <h2>What needs doing</h2>
        <p className="small muted">{w.suggested ? `Started from ${who}'s words. Fix anything that reads wrong. One line for each task.` : 'One line for each task.'}{locked ? ` ${who} already has the estimate, so changes here don't change its price.` : ''}</p>
        <ol className="rqtasks">
          {lines.map((l, i) => (
            <li key={l.id || i}>
              <span className="n">{i + 1}</span>
              {edit !== (l.id || i) ? (<>
                <div className="t"><strong>{l.title || 'Untitled task'}</strong>
                  {(l.detail || l.qty || l.priority) && <div className="small muted">{[l.detail, l.qty && l.unit ? `${l.qty} ${(UNIT_LABEL[l.unit] || l.unit).toLowerCase()}` : null, l.priority && PRIORITY[l.priority]].filter(Boolean).join(' · ')}</div>}</div>
                <button type="button" className="link rqlink" aria-label={`Edit task ${i + 1}`} onClick={() => setEdit(l.id || i)}>Edit</button>
              </>) : (
                <div className="t rqedit">
                  <label htmlFor={`t-${i}`}>Task</label><input id={`t-${i}`} autoFocus value={l.title || ''} onChange={(e) => upd(i, { title: e.target.value })} onKeyDown={(e) => { if (e.key === 'Enter') setEdit(null); }} />
                  <label htmlFor={`d-${i}`}>Details for whoever does it</label><textarea id={`d-${i}`} value={l.detail || ''} onChange={(e) => upd(i, { detail: e.target.value })} placeholder="What to do, which materials, the finish" />
                  <div className="row">
                    <div><label htmlFor={`q-${i}`}>How much (optional)</label><input id={`q-${i}`} type="number" inputMode="decimal" step="0.25" value={l.qty ?? ''} onChange={(e) => upd(i, { qty: e.target.value })} /></div>
                    <div><label htmlFor={`u-${i}`}>Measured in</label><select id={`u-${i}`} value={l.unit || ''} onChange={(e) => upd(i, { unit: e.target.value })}><option value="">Choose…</option>{UNITS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}{l.unit && !UNIT_LABEL[l.unit] && <option value={l.unit}>{l.unit}</option>}</select></div>
                    <div><label htmlFor={`p-${i}`}>Why it matters</label><select id={`p-${i}`} value={l.priority || ''} onChange={(e) => upd(i, { priority: e.target.value })}><option value="">Not set</option>{Object.entries(PRIORITY).map(([n, t]) => <option key={n} value={n}>{t}</option>)}</select></div>
                  </div>
                  {(l.code_refs || []).length > 0 && <div className="small muted">Code: {l.code_refs.map((x) => x.authority).join(' · ')}</div>}
                  <div className="btns"><button type="button" className="btn sm" onClick={() => setEdit(null)}>Done</button><button type="button" className="btn sm danger" onClick={() => { setEdit(null); w.setLines(lines.filter((_, j) => j !== i)); }}>Remove task</button></div>
                </div>)}
            </li>))}
        </ol>
        <form className="rqadd" onSubmit={(e) => { e.preventDefault(); add(); }}>
          <input aria-label="Add a task" value={adding} onChange={(e) => setAdding(e.target.value)} placeholder={lines.length ? 'Type another task and press Enter' : 'Type a task and press Enter'} />
          <button className="btn alt" disabled={!adding.trim()}>Add</button>
        </form>
        <div className="rqlinks">
          {!lines.length && req.description && <button type="button" className="link rqlink" onClick={() => w.setLines(tasksFromWords(req.description))}>Start from {who}'s words</button>}
          <button type="button" className="link rqlink" onClick={fromInspection}>Add tasks from an inspection</button>
        </div>
      </div>
      {!locked && <fieldset className="card rqpick"><legend>Who is pricing it?</legend>
        <div className="rqchoices">
          <Choice name="pricer" on={pricer === 'me'} pick={() => setPricer('me')} title="I'll price it">Uses your hourly rate and materials markup.</Choice>
          <Choice name="pricer" on={pricer === 'sub'} pick={() => setPricer('sub')} title="Send it to a sub">They price each task from their phone.</Choice>
        </div>
      </fieldset>}
    </>}
    side={<>
      <AskedFor {...{ req, c, p, who, load, W }} />
      <div className="card"><label className="rqh" htmlFor="rq-notes">Private notes</label>
        <textarea id="rq-notes" value={w.notes} onChange={(e) => w.change({ notes: e.target.value }, 'notes')} placeholder="Only you see these" /></div>
    </>}
    foot={<>
      {BEFORE_YES.includes(req.status) ? <button className="btn alt" onClick={decline}><span className="wide">Decline this request</span><span className="slim">Decline</span></button> : <span />}
      {saved}<button className="btn go" onClick={() => next('price')}>{locked ? 'Next: price' : pricer === 'me' ? 'Next: price it' : 'Next: pick a sub'}</button></>} />;
}

// ---------------- 2. Price ----------------
function PriceStep(x) {
  const { w, who, go, next, pricer, setPricer, locked, open, current, saidYes, revise, note, saved } = x;
  if (locked || (saidYes && !x.draft)) return <Layout note={note}
    main={<div className="card"><h2>{open ? (open.status === 'signed' ? `${who} signed this price` : `${who} has this price`) : 'No price to work out'}</h2>
      {open ? (<><EstimateLines items={open.estimate_items} form={open} />
        {open.status !== 'signed' && <div className="btns"><button className="btn alt" onClick={() => revise(open)}>Change the price</button></div>}</>)
        : <p className="muted">This job was agreed without an estimate in the app.</p>}</div>}
    side={open && <TotalsCard who={who} items={open.estimate_items} form={open} />}
    foot={<><Back to="review" go={go} /><button className="btn go" onClick={() => go('estimate')}>Next: the estimate</button></>} />;
  if (pricer === 'sub' && !w.form.assignment_id) return <SubPrice {...x} />;
  const fromSub = w.form.assignment_id && x.req.assignments.find((a) => a.id === w.form.assignment_id);
  return <Layout note={note}
    main={<>
      {w.mode === 'simple' ? <TaskPrices {...x} /> : <LinePrices {...x} fromSub={fromSub} />}
      <RatesCard {...x} />
      {!w.form.assignment_id && !current && <p className="small muted rqswitch">Changed your mind? <button className="link rqlink" onClick={() => setPricer('sub')}>Send it to a sub instead</button></p>}
    </>}
    side={<><TotalsCard who={who} items={w.items} form={w.form} mine /><AskedFor {...x} /></>}
    foot={<><Back to="review" go={go} />{saved}<button className="btn go" onClick={() => next('estimate')}>Next: check the estimate</button></>} />;
}

// Two boxes per task. The price works itself out.
function TaskPrices({ req, w, settings }) {
  const { lines, rates, extras } = w;
  const worked = priceTasks(lines, settings, rates, req.properties);
  const rest = worked.items.filter((i) => i.kind === 'other');
  const upd = (i, l) => w.setLines(lines.map((o, j) => (j === i ? l : o)));
  const setExtras = (e) => w.change({ extras: e }, 'price');
  const updX = (i, patch) => setExtras(extras.map((e, j) => (j === i ? { ...e, ...patch } : e)));
  const none = lines.filter((l) => l.title && !lineHours(l) && !Number(l.materials));
  return (
    <div className="card">
      <h2>Hours and materials</h2>
      <p className="small muted">Fill in two boxes for each task. The price works itself out from your rates. Materials is what you pay for them.</p>
      {!Number(rates.hourly) && <div className="err small">Your hourly rate is $0, so labor adds nothing. Set it below, or in <a href="#/settings">Settings</a> for every job.</div>}
      <div className="rqprices">
        <div className="hd" aria-hidden="true"><span>Task</span><span>Hours</span><span>Materials $</span><span>Price</span></div>
        {lines.map((l, i) => (
          <div key={l.id || i}>
            <span className="t">{l.title || 'Untitled task'}</span>
            <span data-l="Hours"><input type="number" inputMode="decimal" min="0" step="0.25" aria-label={`Hours for ${l.title}`} value={l.unit === 'day' ? (l.qty ? lineHours(l) : '') : (l.unit === 'hr' ? l.qty : l.hours) ?? ''} onChange={(e) => upd(i, withHours(l, e.target.value))} /></span>
            <span data-l="Materials $"><input type="number" inputMode="decimal" min="0" step="1" aria-label={`Materials for ${l.title}`} value={l.materials ?? ''} onChange={(e) => upd(i, { ...l, materials: e.target.value })} /></span>
            <span data-l="Price" className="amt">{fmt$(taskPrice(l, settings, rates))}</span>
          </div>))}
        {rest.map((i) => <div key={i.description} className="fix"><span className="t">{i.description}</span><span className="amt">{fmt$(i.qty * i.unit_price)}</span></div>)}
        {extras.map((e, i) => (
          <div key={i} className="extra">
            <span className="t"><input aria-label="What it is" value={e.description} placeholder="Dump fee, permit, rental" onChange={(v) => updX(i, { description: v.target.value })} /></span>
            <span data-l="Your cost $"><input type="number" inputMode="decimal" min="0" aria-label="Your cost" value={e.unit_cost} onChange={(v) => updX(i, { unit_cost: v.target.value })} /></span>
            <span data-l="Price $"><input type="number" inputMode="decimal" min="0" aria-label="Price" value={e.unit_price} onChange={(v) => updX(i, { unit_price: v.target.value })} /></span>
            <button type="button" className="link rqlink" aria-label={`Remove ${e.description || 'this line'}`} onClick={() => setExtras(extras.filter((_, j) => j !== i))}>Remove</button>
          </div>))}
      </div>
      <div className="rqlinks">
        <button type="button" className="link rqlink" onClick={() => w.change({ extras: [...extras, { kind: 'other', unit: 'ea', description: '', qty: 1, unit_cost: '', unit_price: '', taxable: false }] })}>Add something else, like a dump fee</button>
        <button type="button" className="link rqlink" onClick={() => w.change({ mode: 'lines', items: w.items, extras: [] })}>Fine-tune every line</button>
      </div>
      {none.length > 0 && none.length < lines.length && <p className="small rqwarn">No price yet on: {none.map((l) => l.title).join(', ')}.</p>}
      {worked.notes.filter((n) => /map yet|Lake Wylie|minimum/.test(n)).map((n) => <p key={n} className="small muted">{n}</p>)}
    </div>);
}

// Every estimate line by hand: used for a sub's price, or when hours and rates don't fit the job.
function LinePrices({ w, fromSub, who, setPricer }) {
  const rows = w.typed;
  const setRows = (items) => w.change({ items }, 'price');
  const upd = (i, k, v) => setRows(rows.map((it, j) => (j === i ? { ...it, [k]: v } : it)));
  const markup = () => { const m = 1 + (Number(w.form.markup_pct) || 0) / 100; setRows(rows.map((i) => ({ ...i, unit_price: round2(Number(i.unit_cost) * m) }))); };
  const redo = () => {
    if (rows.length && !window.confirm('Drop these lines and work the price out from hours and your rates?')) return;
    setPricer('me');
    w.change({ mode: 'simple', items: [], extras: [], form: { ...w.form, assignment_id: null } }, 'price');
  };
  return (
    <div className="card">
      <h2>{fromSub ? `${fromSub.subcontractors.name}'s price, plus yours` : 'Every line'}</h2>
      <p className="small muted">{fromSub ? `They charge ${fmt$(lineTotal(fromSub.sub_price_items, 'unit_cost'))}. Set your markup, or change any price. ${who} never sees the cost.` : `Your cost stays private. ${who} sees the price.`}</p>
      <div className="linkbox rqmark"><label htmlFor="rq-markup">Markup %</label><input id="rq-markup" type="number" inputMode="decimal" value={w.form.markup_pct} onChange={(e) => w.setForm({ markup_pct: e.target.value })} /><button className="btn sm alt" onClick={markup}>Apply to every line</button></div>
      <table className="items stack"><thead><tr><th>Type</th><th>Description</th><th>Qty</th><th>Unit</th><th>Your cost</th><th>Price</th><th>Tax</th><th className="num">Amount</th><th /></tr></thead>
        <tbody>{rows.map((it, i) => (
          <tr key={i}>
            <td data-l="Type"><select aria-label="Type" value={it.kind} onChange={(e) => upd(i, 'kind', e.target.value)}><option value="labor">Labor</option><option value="material">Material</option><option value="other">Other</option></select></td>
            <td data-l="Description"><input aria-label="Description" value={it.description} onChange={(e) => upd(i, 'description', e.target.value)} /></td>
            <td data-l="Qty" style={{ width: 66 }}><input aria-label="Qty" type="number" step="0.25" value={it.qty} onChange={(e) => upd(i, 'qty', e.target.value)} /></td>
            <td data-l="Unit" style={{ width: 66 }}><input aria-label="Unit" value={it.unit || ''} onChange={(e) => upd(i, 'unit', e.target.value)} /></td>
            <td data-l="Your cost" style={{ width: 92 }}><input aria-label="Your cost" type="number" step="0.01" value={it.unit_cost} onChange={(e) => upd(i, 'unit_cost', e.target.value)} /></td>
            <td data-l="Price" style={{ width: 92 }}><input aria-label="Price" type="number" step="0.01" value={it.unit_price} onChange={(e) => upd(i, 'unit_price', e.target.value)} /></td>
            <td data-l="Tax"><input aria-label="Taxed" type="checkbox" checked={!!it.taxable} onChange={(e) => upd(i, 'taxable', e.target.checked)} /></td>
            <td data-l="Amount" className="num">{fmt$((Number(it.qty) || 0) * (Number(it.unit_price) || 0))}</td>
            <td data-l=""><button className="link" aria-label={`Remove ${it.description || 'line'}`} onClick={() => setRows(rows.filter((_, j) => j !== i))}>✕</button></td>
          </tr>))}</tbody></table>
      <div className="rqlinks">
        <button className="link rqlink" onClick={() => w.change({ items: [...rows, { kind: 'labor', description: '', qty: 1, unit: '', unit_cost: 0, unit_price: 0, taxable: false }] })}>Add a line</button>
        <button className="link rqlink" onClick={redo}>{fromSub ? 'Price it myself instead' : 'Go back to hours and rates'}</button>
      </div>
    </div>);
}

function RatesCard({ w, settings }) {
  const [open, setOpen] = useState(false);
  const { rates, form } = w;
  const simple = w.mode === 'simple';
  const box = (id, label, value, set) => <div key={id}><label htmlFor={id}>{label}</label><input id={id} type="number" inputMode="decimal" min="0" step="any" value={value ?? ''} onChange={(e) => set(e.target.value)} /></div>;
  return (
    <div className="card rqrates">
      <div className="spread">
        <span className="rqratelist">{simple && <><span>{fmt$(rates.hourly)} an hour</span><span>{Number(rates.materials) || 0}% on materials</span></>}<span>{Number(form.deposit_pct) || 0}% deposit</span>{Number(form.tax_rate_pct) > 0 && <span>{Number(form.tax_rate_pct)}% tax</span>}</span>
        <button type="button" className="link rqlink" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Done' : 'Change for this job'}</button>
      </div>
      {open && <div className="row">
        {simple && box('r-hour', '$ an hour', rates.hourly, (v) => w.setRates({ hourly: v }))}
        {simple && box('r-mat', '% on materials', rates.materials, (v) => w.setRates({ materials: v }))}
        {simple && box('r-trip', 'Trip charge $', rates.trip, (v) => w.setRates({ trip: v }))}
        {box('r-dep', 'Deposit %', form.deposit_pct, (v) => w.setForm({ deposit_pct: v }))}
        {box('r-tax', 'Tax %', form.tax_rate_pct, (v) => w.setForm({ tax_rate_pct: v }))}
      </div>}
      {open && simple && Number(settings.min_charge) > 0 && <p className="small muted">Your {fmt$(settings.min_charge)} minimum still applies. Change the usual rates in <a href="#/settings">Settings</a>.</p>}
    </div>);
}

function money(items, form) {
  const t = totalsFor(items, form.tax_rate_pct);
  const cost = lineTotal(items, 'unit_cost');
  return { ...t, cost, left: round2(t.subtotal - cost), deposit: round2(t.total * (Number(form.deposit_pct) || 0) / 100) };
}
function TotalsCard({ who, items, form }) {
  const m = money(items, form);
  return (
    <div className="card rqtotals">
      <div className="big"><span>{who} pays</span><span>{fmt$(m.total)}</span></div>
      {m.tax > 0 && <div><span>Tax in that</span><span>{fmt$(m.tax)}</span></div>}
      {m.deposit > 0 && <div><span>Deposit to start</span><span>{fmt$(m.deposit)}</span></div>}
      <div><span>Your costs</span><span>{fmt$(m.cost)}</span></div>
      <div><span>Left after costs</span><span>{fmt$(m.left)}{m.subtotal > 0 ? ` (${Math.round((m.left / m.subtotal) * 100)}%)` : ''}</span></div>
    </div>);
}

// ----- a sub prices it -----
const ASK_STATE = { sent: 'Sent, not opened yet', viewed: 'Opened, no price yet', priced: 'Price is in', declined: 'Passed on it', withdrawn: 'Withdrawn' };
function SubPrice({ req, c, p, W, who, w, subs, settings, load, go, setPricer, setMsg, note }) {
  const [subId, setSubId] = useState('');
  const [text, setText] = useState('');
  const [all, setAll] = useState(false);
  const [busy, setBusy] = useState(false);
  const spot = p.pin_lat != null ? { lat: p.pin_lat, lng: p.pin_lng } : p.lat != null ? { lat: p.lat, lng: p.lng } : null;
  const asked = req.assignments.filter((a) => a.status !== 'withdrawn');
  const free = subs.filter((s) => !req.assignments.some((a) => a.sub_id === s.id && isOpenAsk(a)))
    .map((s) => ({ s, mi: crowMiles(s.home_lat != null ? { lat: s.home_lat, lng: s.home_lng } : null, spot) })).sort((x, y) => (x.mi ?? 1e9) - (y.mi ?? 1e9));
  const picked = free.find((x) => x.s.id === subId)?.s;
  const shown = all ? free : free.slice(0, 5);
  const n = w.lines.length;
  const pitch = (s, url, extra) => `Hi ${first(s.name)}, new job for pricing from ${settings.business_name}: #${req.number}, ${(req.work_types || []).join(', ') || 'handyman work'} in ${p.town || 'the area'}.${extra ? ' Note: ' + extra : ''} Details and price form: ${url}`;
  // Make the sub's link, then open a text or email to them right away.
  const send = async (how) => {
    if (!picked || busy) return;
    setBusy(true); setMsg('');
    try {
      if (!await w.flush()) return;
      const a = await q(sb.from('assignments').insert({ request_id: req.id, sub_id: picked.id, message: text || null }).select('id, token').single());
      if (req.status === 'new') await q(sb.from('requests').update({ status: 'assigned' }).eq('id', req.id));
      await logActivity(req.id, 'Sent to sub for pricing', `${picked.name}${how ? ' by ' + how : ''}`);
      const url = link(`/s/${a.token}`);
      if (how === 'text') window.location.href = smsHref(picked.phone, pitch(picked, url, text));
      if (how === 'email') window.location.href = mailHref(picked.email, `Job #${req.number} for pricing`, pitch(picked, url, text));
      setSubId(''); setText('');
      await load();
    } catch (e) { setMsg(e.message); } finally { setBusy(false); }
  };
  const take = async (a) => {
    if (w.draftId && !window.confirm(`Use ${a.subcontractors.name}'s price in place of the estimate you started?`)) return;
    const m = 1 + Number(settings.default_markup_pct || 0) / 100;
    w.change({
      mode: 'lines', extras: [], form: { ...w.form, assignment_id: a.id, markup_pct: settings.default_markup_pct ?? 0 },
      items: a.sub_price_items.map((i) => ({ kind: i.kind, description: i.description, qty: i.qty, unit: i.unit, unit_cost: i.unit_cost, unit_price: round2(i.unit_cost * m), taxable: false })),
    }, 'price');
    await w.flush(true);
  };
  const withdraw = async (a) => {
    if (!window.confirm(`Take this job back from ${a.subcontractors.name}? Their link will stop working.`)) return;
    try { await q(sb.from('assignments').update({ status: 'withdrawn' }).eq('id', a.id)); await load(); } catch (e) { setMsg(e.message); }
  };
  return <Layout note={note}
    main={<>
      <SubQuestions req={req} c={c} settings={settings} reload={load} />
      {asked.map((a) => {
        const s = a.subcontractors, url = link(`/s/${a.token}`);
        return (
          <div key={a.id} className="card">
            <div className="spread"><h2>{s.name}{s.company ? <span className="muted small"> {s.company}</span> : null}</h2><span className={'badge' + (a.status === 'priced' ? ' solid' : '')}>{ASK_STATE[a.status] || a.status}</span></div>
            {a.travel_miles != null && <div className="small muted">{Number(a.travel_miles)} mi, {a.travel_minutes} min each way</div>}
            {a.status === 'priced' && (<>
              <div className="rqlines">{a.sub_price_items.map((i) => <div key={i.id}><span>{i.description} <span className="muted small">{Number(i.qty)} {i.unit || ''}</span></span><span>{fmt$(i.qty * i.unit_cost)}</span></div>)}
                <div className="sum"><span>{first(s.name)} charges</span><span>{fmt$(lineTotal(a.sub_price_items, 'unit_cost'))}</span></div></div>
              {a.sub_days_estimate && <div className="small">Time: {a.sub_days_estimate}</div>}
              {a.sub_notes && <div className="small" style={{ whiteSpace: 'pre-wrap' }}>Notes: {a.sub_notes}</div>}
            </>)}
            {a.status === 'declined' && a.sub_notes && <div className="small muted">Reason: {a.sub_notes}</div>}
            <VisitBox a={a} req={req} settings={settings} reload={load} />
            <div className="btns">
              {a.status === 'priced' && <button className="btn" onClick={() => take(a)}>Use {first(s.name)}'s price</button>}
              {isOpenAsk(a) && <button className="btn sm alt" onClick={() => withdraw(a)}>Take it back</button>}
            </div>
            {['sent', 'viewed'].includes(a.status) && <details className="rqagain"><summary>Send the link again</summary><SendBox url={url} phone={s.phone} email={s.email} smsText={pitch(s, url)} subject={`Job #${req.number} for pricing`} /></details>}
          </div>);
      })}
      {!subs.length ? <div className="card"><h2>No subs yet</h2><p className="muted">Add your subs on the <a href="#/subs">Subs page</a> first.</p></div> : free.length > 0 && (
        <fieldset className="card rqpick"><legend>{asked.some(isOpenAsk) ? 'Ask someone else too' : 'Pick a sub'}</legend>
          {spot && <p className="small muted">Closest first.</p>}
          <div className="rqchoices list">{shown.map(({ s, mi }) => (
            <Choice key={s.id} name="sub" on={subId === s.id} pick={() => setSubId(s.id)} title={s.name}>{[s.trades || 'No trade listed', mi != null && `about ${Math.round(mi * 1.25)} miles`].filter(Boolean).join(', ')}</Choice>))}</div>
          {free.length > shown.length && <button type="button" className="link rqlink" onClick={() => setAll(true)}>Show all {free.length} subs</button>}
          <label htmlFor="sub-note">Note, if you need one</label><input id="sub-note" value={text} onChange={(e) => setText(e.target.value)} placeholder={`${who} is ${W.onsite} after 3`} />
          {picked && !picked.phone && !picked.email && <p className="small rqwarn">No phone or email on file for {picked.name}. Add one on the <a href="#/subs">Subs page</a>, or make the link and copy it.</p>}
          {picked && <button type="button" className="link rqlink" disabled={busy} onClick={() => send(null)}>Just make the link, I'll send it myself</button>}
        </fieldset>)}
      <p className="small muted rqswitch">Changed your mind? <button className="link rqlink" onClick={() => setPricer('me')}>Price it yourself</button></p>
    </>}
    side={<>
      <div className="card"><h2>What {picked ? first(picked.name) : 'the sub'} gets</h2><p>The {n} task{n === 1 ? '' : 's'}, the photos, the address, and a box to price each task. They can ask a question or pass.</p>
        <p className="small muted">They never see your rates or what {who} pays.</p></div>
      <AskedFor {...{ req, c, p, who, load, W }} />
    </>}
    foot={<><Back to="review" go={go} /><span />
      {picked?.email && picked?.phone && <button className="btn alt" disabled={busy} onClick={() => send('email')}>Email it</button>}
      {picked && (picked.phone || picked.email)
        ? <button className="btn go" disabled={busy} onClick={() => send(picked.phone ? 'text' : 'email')}>{picked.phone ? 'Text' : 'Email'} it to {first(picked.name)}</button>
        : asked.some(isOpenAsk) ? <span className="small muted">{asked.some((a) => a.status === 'priced') ? 'Use a price above to build the estimate' : 'Waiting on a price'}</span> : <button className="btn go" disabled>Pick a sub to send it</button>}
    </>} />;
}

// ---------------- 3. Estimate ----------------
function EstimateLines({ items, form }) {
  const m = money(items, form);
  return (
    <div className="rqlines">
      {items.map((i, k) => <div key={k}><span>{i.description}{Number(i.qty) !== 1 && <span className="muted small"> {Number(i.qty)} {i.unit || ''}</span>}</span><span>{fmt$(i.qty * i.unit_price)}</span></div>)}
      {m.tax > 0 && <div><span>Tax</span><span>{fmt$(m.tax)}</span></div>}
      <div className="sum"><span>Total</span><span>{fmt$(m.total)}</span></div>
      {m.deposit > 0 && <div><span>Deposit to start</span><span>{fmt$(m.deposit)}</span></div>}
    </div>);
}

function EstimateStep(x) {
  const { req, W, who, w, go, draft, current, saidYes, revise, note, load, setMsg } = x;
  const older = req.estimates.filter((e) => e.id !== current?.id).reverse();
  const cancelIt = async (est) => {
    if (!window.confirm(`Cancel this estimate? ${who}'s link will stop working.`)) return;
    try { await q(sb.from('estimates').update({ status: 'void' }).eq('id', est.id).neq('status', 'signed')); await logActivity(req.id, 'Estimate voided', `#${est.number}`); await load(); } catch (e) { setMsg(e.message); }
  };
  const Older = older.length > 0 && (
    <details className="card"><summary><strong>Other estimates ({older.length})</strong></summary>
      {older.map((e) => <div key={e.id} className="rqolder"><div className="spread"><strong>#{e.number}</strong><span className="badge">{e.status === 'void' ? 'cancelled' : e.status}</span></div>
        <EstimateLines items={e.estimate_items} form={e} /><Signature est={e} />
        {['draft', 'sent', 'viewed'].includes(e.status) && <button className="btn sm danger" onClick={() => cancelIt(e)}>Cancel it</button>}</div>)}
    </details>);
  if (draft) return <EstimateDraft {...x} older={Older} />;
  if (!current) return <Layout note={note}
    main={<><div className="card"><h2>{saidYes ? 'No estimate on this job' : 'No estimate yet'}</h2>
      <p className="muted">{saidYes ? 'It was agreed without one.' : 'Price the tasks first. The estimate writes itself from there.'}</p></div>{Older}</>}
    foot={<><Back to="price" go={go} />{saidYes ? <button className="btn go" onClick={() => go('work')}>Next: work order</button> : <button className="btn go" onClick={() => go('price')}>Go to price</button>}</>} />;

  const est = current, c = req.customers, url = link(`/e/${est.token}`);
  const title = { sent: `Waiting for ${who} to sign`, viewed: `${who} opened it, not signed yet`, signed: `${who} signed`, declined: `${who} said no` }[est.status];
  return <Layout note={note}
    main={<><div className="card">
      <div className="spread"><h2>{title}</h2><span className="muted small">Estimate #{est.number}</span></div>
      <p className="small muted">{[est.sent_at && `Sent ${fmtDateTime(est.sent_at)}`, est.viewed_at && `Opened ${fmtDateTime(est.viewed_at)}`, est.valid_until && `Good until ${fmtDate(est.valid_until)}`].filter(Boolean).join(' · ')}</p>
      {est.status === 'declined' && est.declined_reason && <div className="err small">They said: {est.declined_reason}</div>}
      <EstimateLines items={est.estimate_items} form={est} />
      {est.scope_text && <div className="rqwords"><strong>What it covers</strong><div>{est.scope_text}</div></div>}
      <Signature est={est} />
      <details className="rqagain"><summary>Read the agreement</summary><div className="agreement">{est.agreement_text}</div></details>
    </div>{Older}</>}
    side={<>
      {['sent', 'viewed'].includes(est.status) && <div className="card"><h2>Send it again</h2><SendBox url={url} phone={c.phone} email={c.email} smsText={estimateText(c, x.settings, url)} subject={`Your estimate from ${x.settings.business_name}`} /></div>}
      <div className="card rqstack">
        {est.status !== 'signed' && <button className="btn alt" onClick={() => revise(est)}>{est.status === 'declined' ? 'Change the price and send again' : 'Change the price'}</button>}
        <a className="btn alt" href={url} target="_blank" rel="noreferrer">See the {W.who}'s page</a>
        {['sent', 'viewed'].includes(est.status) && <button className="btn danger" onClick={() => cancelIt(est)}>Cancel this estimate</button>}
      </div>
      <TotalsCard who={who} items={est.estimate_items} form={est} />
    </>}
    foot={<><Back to="price" go={go} />{est.status === 'signed' || saidYes ? <button className="btn go" onClick={() => go('work')}>Next: work order</button> : <span className="small muted">After {who} signs: the work order</span>}</>} />;
}
const Signature = ({ est }) => { const s = est.signatures?.[0]; return s ? (
  <div className="card soft"><strong>Signed by {s.signer_name}</strong> · {fmtDateTime(s.signed_at)}<br /><img className="sigimg" src={s.signature_png} alt="Signature" />
    <div className="small muted">Fingerprint {String(s.doc_hash || '').slice(0, 16)}… · IP {s.ip || 'n/a'}</div></div>) : null; };
const estimateText = (c, settings, url) => `Hi ${first(c.name)}, here's your estimate from ${settings.business_name}: ${url}\nYou can review it, sign, and pick a time right from your phone. Questions? Call ${settings.business_phone}.`;

const calm = (t) => (t && t === t.toUpperCase() ? t[0] + t.slice(1).toLowerCase() : t);    // titles written in capitals

function EstimateDraft({ req, c, W, who, w, settings, draft, load, go, setMsg, note, saved, older }) {
  const [open, setOpen] = useState('');
  const [busy, setBusy] = useState(false);
  const f = w.form;
  const m = money(w.items, f);
  const scopeText = w.ownWords ? f.scope_text : taskListText(w.lines) || req.description || '';
  const standard = agreementFor(req, settings);
  const agreement = String(f.agreement_text || '').trim();
  const extra = agreement.match(/ADDITIONAL TERMS: [^\n]+/g) || [];
  const unpriced = w.mode === 'simple' ? w.lines.filter((l) => l.title && !lineHours(l) && !Number(l.materials)) : [];
  const url = link(`/e/${draft.token}`);
  const send = async (how) => {
    setMsg('');
    if (!w.priced.length) return setMsg('Nothing has a price yet. Go back to Price first.');
    if (!window.confirm(`Send ${who} the ${fmt$(m.total)} estimate? It locks once it's sent. You can still cancel it and redo it.`)) return undefined;
    setBusy(true);
    try {
      if (!await w.flush()) return undefined;
      const hit = await q(sb.from('estimates').update({ status: 'sent', sent_at: new Date().toISOString() }).eq('id', draft.id).eq('status', 'draft').select('id'));
      if (!hit.length) throw new Error('This estimate was already sent or cancelled somewhere else. Reload the page to see it.');
      w.change({ draftId: null });
      if (['new', 'assigned', 'priced'].includes(req.status)) await q(sb.from('requests').update({ status: 'estimate_sent' }).eq('id', req.id));
      await logActivity(req.id, 'Estimate sent', `#${draft.number} · ${fmt$(m.total)}`);
      await load();
      if (how === 'text') window.location.href = smsHref(c.phone, estimateText(c, settings, url));
    } catch (e) { setMsg(e.message); } finally { setBusy(false); }
    return undefined;
  };
  const Row = ({ k, label, value }) => <div className="rqset"><span className="muted">{label}</span><strong>{value}</strong><button type="button" className="link rqlink" aria-label={`Change ${label.toLowerCase()}`} aria-expanded={open === k} onClick={() => setOpen(open === k ? '' : k)}>{open === k ? 'Done' : 'Change'}</button></div>;
  const main = c.phone ? ['text', 'Text the estimate'] : c.email ? ['email', 'Email the estimate'] : [null, 'Lock it and get the link'];
  return <Layout note={note}
    main={<><div className="card">
      <div className="spread"><h2>Your estimate</h2><span className="small muted">What {who} sees</span></div>
      <EstimateLines items={w.items} form={f} />
      {unpriced.length > 0 && <p className="small rqwarn">No price on: {unpriced.map((l) => l.title).join(', ')}. It's still listed below as part of the job.</p>}
      <div className="rqwords">
        <div className="spread"><strong>What it covers</strong><button type="button" className="link rqlink" aria-label="Change what it covers" onClick={() => setOpen(open === 'words' ? '' : 'words')}>{open === 'words' ? 'Done' : 'Change'}</button></div>
        {open === 'words' ? (<>
          <textarea aria-label="What it covers" value={scopeText} onChange={(e) => w.change({ ownWords: true, form: { ...f, scope_text: e.target.value } }, 'price')} />
          {w.ownWords && <button type="button" className="link rqlink" onClick={() => w.change({ ownWords: false }, 'price')}>Use the task list again</button>}
        </>) : <div>{scopeText}</div>}
      </div>
      <a className="rqlink" href={`${url}?preview=1`} target="_blank" rel="noreferrer">See the full page {who} gets</a>
    </div>{older}</>}
    side={<>
      <div className="card"><h2>Before you send</h2>
        {Row({ k: 'date', label: 'Good until', value: f.valid_until ? fmtDate(f.valid_until) : 'No end date' })}
        {open === 'date' && <input type="date" aria-label="Good until" value={f.valid_until || ''} onChange={(e) => w.setForm({ valid_until: e.target.value })} />}
        {Row({ k: 'dep', label: 'Deposit', value: `${Number(f.deposit_pct) || 0}%` })}
        {open === 'dep' && <input type="number" inputMode="decimal" min="0" max="100" aria-label="Deposit %" value={f.deposit_pct ?? ''} onChange={(e) => w.setForm({ deposit_pct: e.target.value })} />}
        {Row({ k: 'agr', label: 'Agreement', value: calm(agreement.split('\n')[0]) || 'None' })}
        {extra.length > 0 && <div className="small muted">{extra.map((t) => <div key={t}>{t.replace('ADDITIONAL TERMS: ', 'Extra terms: ')}</div>)}</div>}
        {agreement !== standard.trim() && <div className="small muted">Changed from the standard one for this job. <button type="button" className="link rqlink" onClick={() => w.setForm({ agreement_text: standard })}>Put the standard one back</button></div>}
        {open === 'agr' && <textarea className="rqagr" aria-label="Agreement text" value={f.agreement_text || ''} onChange={(e) => w.setForm({ agreement_text: e.target.value })} />}
      </div>
      <div className="card rqstack"><h2>Send to {who}</h2>
        <button className="btn" disabled={busy} onClick={() => send(main[0])}>{main[0] === 'text' && <Icon name="text" />}{main[1]}</button>
        {c.phone && c.email && <button className="btn alt" disabled={busy} onClick={() => send('email')}>Just email it</button>}
        <p className="small muted">{c.email ? `An email with the link goes to ${c.email} by itself when you send. ` : c.phone ? 'Opens a text with the link, ready to send. ' : `There's no phone or email for ${who}, so copy the link after. `}{who} signs and picks a day from the same link.</p>
      </div>
      <TotalsCard who={who} items={w.items} form={f} />
    </>}
    foot={<><Back to="price" go={go} />{saved}<span className="small muted wide">After {who} signs: the work order</span><button className="btn go slim" disabled={busy} onClick={() => send(main[0])}>{main[1]}</button></>} />;
}

// ---------------- 4. Work order ----------------
function WorkStep({ req, W, who, subs, settings, load, go, setStatus, open, activeJobs, saidYes, note }) {
  const ready = open?.status === 'signed' || activeJobs.length > 0 || req.status === 'approved';
  return <Layout note={note}
    main={ready ? <><JobsSection req={req} subs={subs} settings={settings} reload={load} /><PartsSection req={req} property={req.properties || {}} reload={load} /></> : (
      <div className="card"><h2>{saidYes ? 'No work order on this job' : open ? `Waiting for ${who} to sign` : 'The estimate comes first'}</h2>
        <p className="muted">{saidYes ? 'It was finished without one.' : open ? `Once ${who} signs, pick the day and who's doing it here.` : `Send ${who} an estimate. Once it's signed, pick the day and who's doing it here.`}</p>
        {BEFORE_YES.includes(req.status) && <div className="btns"><button className="btn alt" onClick={() => { if (window.confirm(`Skip the signature? Use this only if ${who} already agreed some other way.`)) setStatus('approved'); }}>{who} already said yes, go ahead</button></div>}
      </div>)}
    side={[...UNDER_WAY, 'completed', 'invoiced'].includes(req.status) && (
      <a className="card rqdash" href={`#/project/${req.id}`}><strong>Project dashboard</strong><span className="small muted">Crew, materials, change orders, daily reports, photos, receipts and the money for this job</span><span className="rqlink">Open it</span></a>)}
    foot={<><Back to="estimate" go={go} /><button className={'btn go' + (ready ? '' : ' alt')} onClick={() => go('bill')}>Next: bill</button></>} />;
}

// ---------------- 5. Bill ----------------
function BillStep({ req, W, who, settings, load, go, open, activeJobs, note }) {
  const pay = activeJobs.filter(payDue);
  const ready = open?.status === 'signed' || req.invoices.length > 0 || ['completed', 'invoiced'].includes(req.status);
  return <Layout note={note}
    main={<>
      {pay.map((j) => <div key={j.id} className="card"><h2>{j.payout_status === 'paid' ? `${j.subcontractors.name} is paid` : `Check the photos and pay ${j.subcontractors.name}`}</h2><JobPhotosPayout j={j} req={req} reload={load} /></div>)}
      {ready ? <InvoicesSection req={req} settings={settings} reload={load} />
        : <div className="card"><h2>Nothing to bill yet</h2><p className="muted">The invoice fills itself in from the estimate {who} signs. The deposit shows up here too.</p></div>}
    </>}
    foot={<><Back to="work" go={go} /><span /></>} />;
}

// ---------------- More ----------------
function MoreSheet({ req, c, p, W, settings, load, setStatus, onClose }) {
  const ref = useRef(null);
  useEffect(() => { const el = ref.current; if (el && !el.open) el.showModal(); }, []);
  return (
    <dialog ref={ref} className="rqmore" aria-labelledby="rqmore-h" onClose={onClose} onClick={(e) => { if (e.target === ref.current) ref.current.close(); }}>
      <div className="rqmorein">
        <div className="spread"><h2 id="rqmore-h">More for #{req.number}</h2><button className="btn sm alt" onClick={() => ref.current.close()}>Close</button></div>
        <div className="card"><label htmlFor="rq-status">Status</label>
          <select id="rq-status" value={req.status} onChange={(e) => setStatus(e.target.value)}>{Object.entries(STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          <TrackerBox req={req} c={c} settings={settings} />
          <JobSpot req={req} c={c} p={p} settings={settings} /></div>
        <ViewAs req={req} />
        <HomeProfile property={p} reload={load} req={req} />
        <details className="card"><summary><strong>Activity ({req.activity.length})</strong></summary>
          <div className="timeline">{req.activity.map((a) => <div key={a.id}><strong>{hw(a.event, W)}</strong> <span className="muted">· {hw(a.actor, W)} · {fmtDateTime(a.created_at)}</span>{a.detail ? <div className="muted">{hw(a.detail, W)}</div> : null}</div>)}</div></details>
        <DeleteJob req={req} />
      </div>
    </dialog>);
}
