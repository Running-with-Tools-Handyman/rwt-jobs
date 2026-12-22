// The Work order step on the job page: who is doing it, when, what to do, what to bring and how to get in, then one
// Send button. Below that (once sent) each visit shows how far along it is. The person gets it on their phone at
// #/w/<token> (src/crew_order.jsx). SQL: supabase/migrations/20261221_work_orders.sql.
import React, { useEffect, useState } from 'react';
import { sb, link, fmt$, fmtDateTime, smsHref, round2 } from './lib.js';
import { q, logActivity, first, JobPhotosPayout } from './owner.jsx';
import { Icon, Layout, Back } from './job_ui.jsx';
import { lineHours } from './pricing.js';
import { newId } from './scope.js';
import { suggestParts, partsSearchUrl } from './parts.js';

const BEFORE_YES = ['new', 'assigned', 'priced', 'estimate_sent'];
const WINDOW_START = { Morning: '08:00', Afternoon: '12:00', Evening: '17:00', 'Any time': '09:00' };
const LIVE = ['scheduled', 'in_progress'];
const pad = (n) => String(n).padStart(2, '0');
const dayOf = (iso) => { const d = new Date(iso); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const timeOf = (iso) => { const d = new Date(iso); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const clock = (iso) => new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
const shortDay = (day) => new Date(day + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
const weekday = (day) => new Date(day + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'long' });
const some = (n, one, more = one + 's') => `${n} ${n === 1 ? one : more}`;
const setupDone = (req) => 'work_draft' in req;   // the work order columns are on the database

// The parts list with an id on every line, so a tick stays on its line when the list changes.
const partsOf = (req) => (Array.isArray(req.parts) ? req.parts : []).map((x, i) => ({ ...x, id: x.id || `p${i}` }));
const tasksOf = (req) => (req.scope || []).filter((t) => String(t.title || '').trim()).map((t, i) => ({ ...t, id: t.id || `t${i}` }));

// Everyone who can be sent a work order: { key, name, about, phone, email, employee_id | sub_id }.
function peopleFor(req, subs, crew) {
  const signed = req.estimates.find((e) => e.status === 'signed');
  const pricedBy = req.assignments.find((a) => a.id === signed?.assignment_id)?.sub_id;
  const fits = (s) => (req.work_types || []).some((t) => String(s.trades || '').toLowerCase().includes(String(t).toLowerCase()));
  const rank = (s) => (s.id === pricedBy ? 0 : fits(s) ? 1 : 2);
  const helpers = [...subs].sort((a, b) => rank(a) - rank(b)).map((s) => ({
    key: `s:${s.id}`, sub_id: s.id, name: s.name, phone: s.phone, email: s.email, priced: s.id === pricedBy,
    about: s.id === pricedBy ? 'Sub, priced this job' : ['Sub', String(s.trades || '').split(',')[0].trim().toLowerCase()].filter(Boolean).join(', ') }));
  const team = crew.map((e) => ({ key: `e:${e.id}`, employee_id: e.id, name: e.name, phone: e.phone, about: 'Employee', row: e }));
  return { me: { key: 'me', name: 'Me', about: 'Owner' }, team, helpers, pricedBy: helpers.find((h) => h.priced) };
}

const subPay = (req, sub_id) => {
  const a = req.assignments.filter((x) => x.sub_id === sub_id && x.status === 'priced').sort((x, y) => String(y.priced_at).localeCompare(String(x.priced_at)))[0];
  return a ? round2((a.sub_price_items || []).reduce((t, i) => t + Number(i.qty) * Number(i.unit_cost), 0)) : '';
};

// What the form starts with: a visit being changed, a saved draft, or a fresh one filled from the job.
function startForm(req, people, job) {
  const tasks = tasksOf(req), parts = partsOf(req);
  if (job) {
    const has = (list, x) => !Array.isArray(list) || list.some((y) => y.id === x.id);
    return {
      who: job.sub_id ? `s:${job.sub_id}` : job.employee_id ? `e:${job.employee_id}` : 'me', date: job.scheduled_start ? dayOf(job.scheduled_start) : '', time: job.scheduled_start ? timeOf(job.scheduled_start) : '08:00',
      hours: job.scheduled_end ? round2((new Date(job.scheduled_end) - new Date(job.scheduled_start)) / 3600000) : 4, proposal_id: null, note: job.instructions || '', pay: job.sub_amount ?? (job.sub_id ? subPay(req, job.sub_id) : ''),
      skipTasks: tasks.filter((t) => !has(job.tasks, t)).map((t) => t.id), skipBring: parts.filter((x) => !has(job.bring, x)).map((x) => x.id),
    };
  }
  if (req.work_draft?.who) return { ...req.work_draft };
  const signed = req.estimates.find((e) => e.status === 'signed');
  const picks = signed?.time_proposals || [];
  const visits = req.jobs.filter((j) => j.status !== 'cancelled');
  const elsewhere = tasks.filter((t) => visits.some((j) => Array.isArray(j.tasks) && j.tasks.some((y) => y.id === t.id))).map((t) => t.id);
  const left = tasks.filter((t) => !elsewhere.includes(t.id));
  const skipTasks = left.length ? elsewhere : [];
  const time = tasks.filter((t) => !skipTasks.includes(t.id)).reduce((t, l) => t + lineHours(l), 0);
  const who = people.pricedBy?.key || 'me';
  const p = visits.length ? null : picks[0];
  return {
    who, date: p?.proposed_date || '', time: WINDOW_START[p?.window_label] || '08:00', hours: time ? Math.min(10, Math.ceil(time * 2) / 2) : 4, proposal_id: p?.id || null,
    note: [req.properties?.access_notes, picks[0]?.note].map((x) => String(x || '').trim()).filter(Boolean).join('\n'), pay: people.pricedBy ? subPay(req, people.pricedBy.sub_id) : '', skipTasks, skipBring: [],
  };
}

export function WorkStep(all) {
  const { req, who, subs, load, go, setStatus, open, activeJobs, saidYes, note } = all;
  const ready = open?.status === 'signed' || activeJobs.length > 0 || req.status === 'approved';
  const [crew, setCrew] = useState(null);
  const [form, setForm] = useState(null);      // null = not filling one in; { job } while changing a visit
  const [seen, setSeen] = useState({ emails: [], way: [] });
  useEffect(() => { sb.rpc('crew_options').then(({ data, error }) => setCrew(error ? [] : data || [])); }, []);
  useEffect(() => {
    if (!activeJobs.length) return;
    Promise.all([
      sb.from('customer_notifications').select('kind, ref, status').eq('request_id', req.id).in('kind', ['sub_work_order', 'crew_work_order']),
      sb.from('on_my_way').select('job_id, sent_at, eta_at').eq('request_id', req.id).order('sent_at'),
    ]).then(([a, b]) => setSeen({ emails: a.data || [], way: b.data || [] }));
  }, [req]); // eslint-disable-line react-hooks/exhaustive-deps
  const under = !BEFORE_YES.includes(req.status) && req.status !== 'cancelled' && req.status !== 'approved' && (
    <a className="card rqdash" href={`#/project/${req.id}`}><strong>Project dashboard</strong><span className="small muted">Crew, materials, change orders, daily reports, photos, receipts and the money for this job</span><span className="rqlink">Open it</span></a>);

  if (!ready) return <Layout note={note}
    main={<div className="card"><h2>{saidYes ? 'No work order on this job' : open ? `Waiting for ${who} to sign` : 'The estimate comes first'}</h2>
      <p className="muted">{saidYes ? 'It was finished without one.' : open ? `Once ${who} signs, pick the day and who's doing it here.` : `Send ${who} an estimate. Once it's signed, pick the day and who's doing it here.`}</p>
      {BEFORE_YES.includes(req.status) && <div className="btns"><button className="btn alt" onClick={() => { if (window.confirm(`Skip the signature? Use this only if ${who} already agreed some other way.`)) setStatus('approved'); }}>{who} already said yes, go ahead</button></div>}
    </div>}
    side={under} foot={<><Back to="estimate" go={go} /><button className="btn go alt" onClick={() => go('bill')}>Next: bill</button></>} />;
  if (!crew) return <Layout note={note} main={<div className="card muted">Loading…</div>} foot={<Back to="estimate" go={go} />} />;

  const people = peopleFor(req, subs, setupDone(req) ? crew : []);
  if (form || !activeJobs.length) {
    const job = form?.job || null;
    return <Builder key={job?.id || 'new'} {...all} people={people} job={job} onDone={async () => { await load(); setForm(null); }} onCancel={activeJobs.length ? () => setForm(null) : null} />;
  }
  const finished = !activeJobs.some((j) => LIVE.includes(j.status));
  return <Layout note={note}
    main={<>
      {activeJobs.map((j) => <Visit key={j.id} j={j} {...all} people={people} seen={seen} onChange={() => setForm({ job: j })} />)}
      <div className="btns rqanother"><button className="btn alt" onClick={() => setForm({})}>Add another visit</button></div>
    </>}
    side={under}
    foot={<><Back to="estimate" go={go} /><button className={'btn go' + (finished ? '' : ' alt')} onClick={() => go('bill')}>Next: bill</button></>} />;
}

const Pill = ({ name, on, pick, title, children }) => (
  <label className={'rqchoice rqpill' + (on ? ' on' : '')}><input type="radio" className="sr" name={name} checked={on} onChange={pick} /><span><strong>{title}</strong><span className="small muted">{children}</span></span></label>);

function Builder({ req, c, p, who, subs, settings, load, go, note, people, job, onDone, onCancel }) {
  const [f, setF] = useState(() => startForm(req, people, job));
  const [parts, setParts] = useState(() => partsOf(req));
  const [otherDay, setOtherDay] = useState(false);
  const [add, setAdd] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [saved, setSaved] = useState('');
  const [taken, setTaken] = useState({});      // person key -> why they are not free that day
  const ready = setupDone(req);
  const set = (patch) => { setSaved(''); setErr(''); setF((x) => ({ ...x, ...patch })); };

  const everyone = [people.me, ...people.team, ...people.helpers];
  const pick = everyone.find((x) => x.key === f.who) || people.me;
  const me = pick.key === 'me';
  const name = first(pick.name);
  const shown = [people.me, ...[...(people.pricedBy ? [people.pricedBy] : []), ...people.team.slice(0, 3), ...people.helpers.filter((h) => !h.priced)].slice(0, 4)];
  if (!shown.includes(pick)) shown.push(pick);
  const rest = everyone.filter((x) => !shown.includes(x));
  const choose = (x) => set({ who: x.key, pay: x.sub_id ? (job?.sub_id === x.sub_id && job.sub_amount != null ? job.sub_amount : subPay(req, x.sub_id)) : '' });

  useEffect(() => {
    if (!f.date || !ready) return setTaken({});
    let live = true;
    const from = new Date(`${f.date}T00:00:00`), to = new Date(from.getTime() + 864e5);
    Promise.all([
      sb.from('jobs').select('id, employee_id, sub_id, scheduled_start').in('status', LIVE).gte('scheduled_start', from.toISOString()).lt('scheduled_start', to.toISOString()),
      sb.from('time_off_requests').select('employee_id').eq('status', 'approved').lte('starts', f.date).gte('ends', f.date),
    ]).then(([jobs, off]) => {
      if (!live) return;
      const t = {};
      for (const j of jobs.data || []) if (j.id !== job?.id) t[j.sub_id ? `s:${j.sub_id}` : j.employee_id ? `e:${j.employee_id}` : 'me'] = `has a job at ${clock(j.scheduled_start)}`;
      for (const o of off.data || []) t[`e:${o.employee_id}`] = 'has the day off';
      setTaken(t);
    });
    return () => { live = false; };
  }, [f.date]); // eslint-disable-line react-hooks/exhaustive-deps
  const [photos, setPhotos] = useState(0);
  useEffect(() => {
    sb.from('documents').select('id').eq('request_id', req.id).is('job_id', null).like('storage_path', '%/req-%').then(({ data }) => setPhotos((data || []).length));
  }, [req.id]);
  const about = (x) => [x.about, f.date && ready && (taken[x.key] || (x.sub_id ? '' : `free ${weekday(f.date)}`))].filter(Boolean).join(', ');

  const picks = req.estimates.find((e) => e.status === 'signed')?.time_proposals || [];
  const onPick = !otherDay && picks.find((x) => x.proposed_date === f.date && (!f.proposal_id || x.id === f.proposal_id));
  const tasks = tasksOf(req);
  const doing = tasks.filter((t) => !f.skipTasks.includes(t.id));
  const bringing = parts.filter((x) => !f.skipBring.includes(x.id));
  const flip = (list, id) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  const saveParts = async (next) => {
    const was = parts;
    setErr(''); setParts(next);
    const { error } = await sb.from('requests').update({ parts: next }).eq('id', req.id);
    if (error) { setParts(was); setErr(`The list to bring wasn't saved: ${error.message}`); }
  };
  const addPart = (item, model) => saveParts([...parts, { id: newId(), item, model: model || '', qty: 1, have: false }]);
  const ideas = suggestParts(p, req).filter((g) => !parts.some((x) => x.item === g.label));
  const when = f.date && f.time ? new Date(`${f.date}T${f.time}:00`) : null;
  const emails = c.email && c.email_updates !== false && req.source !== 'tenant report';
  const moved = !job || !when || when.toISOString() !== new Date(job.scheduled_start).toISOString();

  const draft = async () => {
    setBusy(true); setErr('');
    const { error } = await sb.from('requests').update({ work_draft: f }).eq('id', req.id);
    setBusy(false);
    if (error) return setErr(error.message);
    setSaved('Saved. Nothing was sent.'); load();
  };
  const send = async () => {
    if (!f.date) return setErr('Pick a day first.');
    if (!f.time || !(Number(f.hours) > 0)) return setErr('Put in a start time and how many hours.');
    if (tasks.length && !doing.length) return setErr('Tick at least one task.');
    setBusy(true); setErr('');
    try {
      const row = { sub_id: pick.sub_id || null, scheduled_start: when.toISOString(), scheduled_end: new Date(when.getTime() + Number(f.hours) * 3600000).toISOString(), instructions: f.note.trim() || null };
      if (pick.sub_id || job?.sub_id) row.sub_amount = pick.sub_id && f.pay !== '' && f.pay != null ? Number(f.pay) : null;
      if (ready) {
        // Keep what they already ticked off, as it stands right now.
        const now = job ? await q(sb.from('jobs').select('tasks, bring').eq('id', job.id).single()) : {};
        const before = (list, id) => (Array.isArray(list) ? list.find((x) => x.id === id) : null);
        row.employee_id = pick.employee_id || null;
        row.tasks = tasks.length ? doing.map((t) => ({ id: t.id, title: t.title, detail: t.detail || '', qty: t.qty ?? null, unit: t.unit || '', done_at: before(now.tasks, t.id)?.done_at || null })) : null;
        row.bring = bringing.map((x) => ({ id: x.id, item: x.item, model: x.model || '', qty: Number(x.qty) || 1, loaded: !!before(now.bring, x.id)?.loaded }));
      }
      if (pick.employee_id) {   // being on the crew is what shows them the job and lets them clock in to it
        const on = await q(sb.from('project_crew').select('id').eq('request_id', req.id).eq('employee_id', pick.employee_id));
        const e = pick.row;
        if (!on.length) await q(sb.from('project_crew').insert({ request_id: req.id, employee_id: e.id, name: e.name, role: e.job_title || null, hourly_cost: e.pay_rate && e.pay_type !== 'salary' ? e.pay_rate : null }));
      }
      if (job) await q(sb.from('jobs').update(row).eq('id', job.id));
      else await q(sb.from('jobs').insert({ request_id: req.id, estimate_id: req.estimates.find((e) => e.status === 'signed')?.id || null, ...row }));
      if (f.proposal_id) await sb.from('time_proposals').update({ chosen: true }).eq('id', f.proposal_id);
      const patch = { ...(ready && !job ? { work_draft: null } : {}), ...(['in_progress', 'scheduled'].includes(req.status) ? {} : { status: 'scheduled' }) };
      if (Object.keys(patch).length) await q(sb.from('requests').update(patch).eq('id', req.id));
      await logActivity(req.id, job ? 'Work order changed' : 'Job scheduled', `${fmtDateTime(when.toISOString())}${me ? '' : ` · ${pick.name}`}`);
      await onDone();
    } catch (e) { setErr(e.message); setBusy(false); }
  };
  const go1 = busy ? 'Sending…' : job ? 'Save changes' : me ? 'Put it on my schedule' : `Send to ${name}`;

  return <Layout
    note={<>{note}{err && <div className="err small" role="alert">{err}</div>}</>}
    main={<>
      <fieldset className="card rqpick"><legend>Who is doing it?</legend>
        <div className="rqpills">
          {shown.map((x) => <Pill key={x.key} name="who" on={x.key === pick.key} pick={() => choose(x)} title={x.name}>{about(x)}</Pill>)}
          {rest.length > 0 && <label className="rqchoice rqpill rqelse"><span><strong>Someone else</strong>
            <select aria-label="Someone else" value="" onChange={(e) => choose(everyone.find((x) => x.key === e.target.value))}><option value="">Pick from the list</option>{rest.map((x) => <option key={x.key} value={x.key}>{x.name} ({about(x)})</option>)}</select></span></label>}
        </div>
        {!me && taken[pick.key] && <p className="rqwarn small">{name} {taken[pick.key]} on {shortDay(f.date)}.</p>}
        {pick.sub_id && <div className="rqpay"><label htmlFor="rq-pay">What you pay {name} ($)</label><input id="rq-pay" type="number" min="0" step="0.01" inputMode="decimal" value={f.pay ?? ''} onChange={(e) => set({ pay: e.target.value })} placeholder="Agreed amount" /></div>}
      </fieldset>
      <fieldset className="card rqpick"><legend>When?</legend>
        {picks.length > 0 && <div className="rqpills">
          {picks.map((x) => <Pill key={x.id} name="day" on={onPick?.id === x.id} pick={() => { setOtherDay(false); set({ date: x.proposed_date, time: WINDOW_START[x.window_label] || '09:00', proposal_id: x.id }); }} title={shortDay(x.proposed_date)}>{who} picked{x.window_label ? `, ${x.window_label.toLowerCase()}` : ''}</Pill>)}
          <Pill name="day" on={!onPick} pick={() => { setOtherDay(true); set({ proposal_id: null }); }} title="Another day">Open the calendar</Pill></div>}
        <div className="row">
          {!onPick && <div><label htmlFor="rq-day">Day</label><input id="rq-day" type="date" value={f.date} onChange={(e) => set({ date: e.target.value, proposal_id: null })} /></div>}
          <div><label htmlFor="rq-start">Start</label><input id="rq-start" type="time" value={f.time} onChange={(e) => set({ time: e.target.value })} /></div>
          <div><label htmlFor="rq-hours">Hours</label><input id="rq-hours" type="number" min="0.5" step="0.5" inputMode="decimal" value={f.hours} onChange={(e) => set({ hours: e.target.value })} /></div>
        </div>
      </fieldset>
      <div className="card rqtwo">
        <div><h2>To do</h2>
          {tasks.map((t) => <label key={t.id} className="rqtick"><input type="checkbox" checked={!f.skipTasks.includes(t.id)} onChange={() => set({ skipTasks: flip(f.skipTasks, t.id) })} disabled={!ready} /><span>{t.title}{t.detail && <span className="small muted">{t.detail}</span>}</span></label>)}
          {!tasks.length && <p className="small muted">No task list on this job. {me ? 'You' : name} will see what {who} asked for.</p>}
          <button className="link rqlink" onClick={() => go('review')}>Change the task list</button></div>
        <div><h2>Bring</h2>
          {parts.map((x) => <div key={x.id} className="rqtick"><label><input type="checkbox" checked={!f.skipBring.includes(x.id)} onChange={() => set({ skipBring: flip(f.skipBring, x.id) })} disabled={!ready} /><span>{x.item}{Number(x.qty) > 1 ? `, ${x.qty}` : ''}{x.model && <span className="small muted">{x.model} <a href={partsSearchUrl('', x.model, x.item)} target="_blank" rel="noreferrer">Find it</a></span>}</span></label>
            <button className="rqx" aria-label={`Take ${x.item} off the list`} onClick={() => saveParts(parts.filter((y) => y.id !== x.id))}>×</button></div>)}
          <form className="rqadd" onSubmit={(e) => { e.preventDefault(); if (add.trim()) { addPart(add.trim()); setAdd(''); } }}>
            <input aria-label="Add something to bring" placeholder="Add a part or tool" value={add} onChange={(e) => setAdd(e.target.value)} /><button className="btn alt" disabled={!add.trim()}>Add</button></form>
          {ideas.length > 0 && <div className="rqideas"><span className="small muted">From the home profile:</span>{ideas.map((g) => <button key={g.label} type="button" className="btn sm alt" onClick={() => addPart(g.label, [g.brand, g.model || g.detail].filter(Boolean).join(' '))}>+ {g.label}</button>)}</div>}
        </div>
      </div>
      <div className="card"><label className="rqh" htmlFor="rq-note">Getting in and anything to know</label>
        <textarea id="rq-note" className="rqnote" value={f.note} onChange={(e) => set({ note: e.target.value })} placeholder="Which door, pets, parking, where the shutoff is" /></div>
    </>}
    side={<div className="card rqstack"><h2>{me ? 'What goes on your schedule' : `What ${name} gets`}</h2>
      <div className="rqgets"><strong>{when ? `${shortDay(f.date)}, ${clock(when)}` : 'Pick a day'}</strong><span>{[p.address, p.town].filter(Boolean).join(', ') || 'No address on file'}</span>
        <hr /><strong>{some(tasks.length ? doing.length : 0, 'task')}, {some(bringing.length, 'thing')} to bring</strong><span className="small muted">{photos ? `${who}'s ${some(photos, 'photo')}, ` : ''}{f.note.trim() ? 'your notes, ' : ''}directions, and a call button</span></div>
      {!me && <p className="small muted">{pick.sub_id ? `${name} sees their own pay${Number(f.pay) > 0 ? `, ${fmt$(f.pay)}` : ''}, never ${who}'s price.` : `${name} never sees prices.`}</p>}
      <button className="btn wide" disabled={busy} onClick={send}>{!me && !job && <Icon name="text" />}{go1}</button>
      <p className="small muted">{[!me && (moved || job.employee_id !== (pick.employee_id || null) || job.sub_id !== (pick.sub_id || null)) && (pick.sub_id && !pick.email ? `${name} has no email on file, so text it after this.` : pick.sub_id ? `${name} gets it by email. You can text it too.` : `${name} gets it by email if there's one on their file. You can text it too.`),
        moved && (emails ? `${who} gets the date by email at the same time.` : `${who} won't get an email, so let them know the date.`),
        !moved && 'The changes show up on the same link right away.'].filter(Boolean).join(' ')}</p>
      {saved && <p className="small" role="status"><strong>{saved}</strong></p>}
    </div>}
    foot={<>{onCancel ? <button className="btn alt" onClick={onCancel}>{job ? 'Keep it as it was' : 'Cancel'}</button> : <Back to="estimate" go={go} />}
      {ready && !job && <button className="btn alt" disabled={busy} onClick={draft}><span className="wide">Save without sending</span><span className="slim">Save</span></button>}
      <button className="btn go slim" disabled={busy} onClick={send}>{go1}</button></>} />;
}

// One visit that was sent: where it stands and what you can do about it.
function Visit({ j, req, c, p, W, who, settings, load, setMsg, people, seen, onChange }) {
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const person = [...people.team, ...people.helpers].find((x) => x.key === (j.sub_id ? `s:${j.sub_id}` : `e:${j.employee_id}`))
    || (j.subcontractors && { ...j.subcontractors, sub_id: j.sub_id }) || (j.employee_id ? { name: 'Employee', employee_id: j.employee_id } : null);
  const name = person ? first(person.name) : 'you';
  const url = link(`/w/${j.token}`);
  const when = fmtDateTime(j.scheduled_start);
  const tasks = Array.isArray(j.tasks) ? j.tasks : [], done = tasks.filter((t) => t.done_at).length;
  const way = [...seen.way].reverse().find((x) => x.job_id === j.id);
  const mail = [...seen.emails].reverse().find((x) => x.ref.startsWith(`${j.id}:${j.sub_id || j.employee_id}:`));
  const said = req.activity.filter((a) => a.event === 'Message from the job' && a.created_at > j.created_at).slice(0, 5);
  const live = LIVE.includes(j.status);
  const label = j.status === 'completed' ? 'Done' : j.status === 'in_progress' ? 'Working on it' : way ? `On the way, about ${clock(way.eta_at)}` : 'Scheduled';
  const others = req.jobs.some((x) => x.id !== j.id && LIVE.includes(x.status));
  const run = async (fn) => { setBusy(true); setMsg(''); try { await fn(); await load(); } catch (e) { setMsg(e.message); } setBusy(false); };
  const finish = () => window.confirm(`Mark this visit done?${others ? '' : ` ${who} gets an email that the job is finished.`}`) && run(async () => {
    await q(sb.from('jobs').update({ status: 'completed', completed_at: new Date().toISOString() }).eq('id', j.id));
    if (!others) await q(sb.from('requests').update({ status: 'completed' }).eq('id', req.id));
    await logActivity(req.id, others ? 'Visit marked done' : 'Job marked complete');
  });
  const cancel = () => window.confirm(`Cancel this visit? The link stops working. Let ${person ? `${name} and ${who}` : who} know.`) && run(async () => {
    await q(sb.from('jobs').update({ status: 'cancelled' }).eq('id', j.id));
    if (!req.jobs.some((x) => x.id !== j.id && x.status !== 'cancelled')) await q(sb.from('requests').update({ status: 'approved' }).eq('id', req.id));
    await logActivity(req.id, 'Job cancelled', when);
  });
  const copy = async () => { try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* no clipboard: they can open the link instead */ } };
  return (
    <div className="card rqvisit" id={`visit-${j.id}`}>
      <div className="spread"><h2>{when || 'No date yet'} · {person ? person.name : 'You'}</h2><span className={`badge rqst s-${j.status}`}>{label}</span></div>
      {tasks.length > 0 && <div className="rqprog"><div className="pbar" role="progressbar" aria-label="Tasks done" aria-valuenow={done} aria-valuemin={0} aria-valuemax={tasks.length}><span style={{ width: `${(done / tasks.length) * 100}%` }} /></div><span className="small">{done} of {tasks.length} done</span></div>}
      {tasks.length > 0 && <ul className="rqdone">{tasks.map((t) => <li key={t.id} className={t.done_at ? 'yes' : ''}>{t.done_at ? <Icon name="check" /> : <i aria-hidden="true" />}<span>{t.title}{t.done_at && <span className="sr"> (done)</span>}</span></li>)}</ul>}
      {j.instructions && <p className="small muted rqkeep">{j.instructions}</p>}
      {said.map((a) => <p key={a.id} className="rqwarn small"><strong>From the job, {fmtDateTime(a.created_at)}:</strong> {a.detail}</p>)}
      {j.completion_notes && <p className="small rqkeep"><strong>Notes when finished:</strong> {j.completion_notes}</p>}
      <JobPhotosPayout j={j} req={req} reload={load} show="photos" />
      {live && person && <p className="small muted">{mail?.status === 'sent' ? `Emailed to ${name}.` : ['skipped', 'failed'].includes(mail?.status) ? `The email to ${name} didn't go out. Text it instead.` : mail ? `Emailing ${name} now.` : `Send ${name} the link by text if they don't have it.`}</p>}
      <div className="btns">
        {live && person?.phone && <a className="btn" href={smsHref(person.phone, `Hi ${name}, you're booked: job #${req.number} on ${when} at ${[p.address, p.town].filter(Boolean).join(', ')}. Work order: ${url}`)}><Icon name="text" />Text {name}</a>}
        {live && c.phone && <a className="btn alt" href={smsHref(c.phone, `Hi ${first(c.name)}, you're confirmed with ${settings.business_name} for ${when}. We'll let you know when we're on the way. Questions? ${settings.business_phone}`)}>Text {who} the date</a>}
        <a className="btn alt" href={person ? `${url}?preview=1` : url} target="_blank" rel="noopener">{person ? `See what ${name} sees` : 'Open the work order'}</a>
      </div>
      <div className="rqlinks">
        {live && <button className="link rqlink" onClick={onChange}>Change it</button>}
        <button className="link rqlink" onClick={copy}>{copied ? 'Copied' : 'Copy the link'}</button>
        {live && <button className="link rqlink" disabled={busy} onClick={finish}>Mark it done</button>}
        {j.status === 'scheduled' && <button className="link rqlink" disabled={busy} onClick={cancel}>Cancel this visit</button>}
      </div>
    </div>);
}
