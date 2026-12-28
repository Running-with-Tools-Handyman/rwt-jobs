// Pieces the Commercial screens share: the department timeline and its form, and RecordLog, the one list-and-form
// used for permits, inspections, RFIs, submittals, safety, punch list, closeout, contacts, sub contracts and bids.
import React, { useEffect, useMemo, useState } from 'react';
import { sb, fmtDate, todayET } from './lib.js';
import { q } from './owner.jsx';
import { TRADES, CORE_TRADES, tradeColor, addDays, daysBetween, realDates, doubleBooked, lanes, nice } from './commercial_calc.js';

export const num = (v) => (v === '' || v == null ? null : Number(String(v).replace(/[$,\s]/g, '')));
export const note = (request_id, event, detail) => sb.from('activity').insert({ request_id, actor: 'owner', event, detail: detail || null });
export const fileSize = (b) => (!b ? '' : b < 1048576 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1048576).toFixed(1)} MB`);

// Files live in the private "project" bucket. Returns what gets saved on the record.
export async function uploadTo(prefix, file) {
  const path = `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}-${file.name.replace(/[^\w.-]+/g, '_').slice(-80)}`;
  const { error } = await sb.storage.from('project').upload(path, file, { contentType: file.type || 'application/octet-stream' });
  if (error) throw new Error(/exceeded|too large|413/i.test(error.message) ? `${file.name} is too big to upload (${fileSize(file.size)}). Try a smaller PDF, or split the set into parts.` : error.message);
  return { path, name: file.name, size: file.size };
}
export async function openFile(path, onErr) {
  const w = window.open('', '_blank');   // opened first, or phones block it as a pop-up
  const { data, error } = await sb.storage.from('project').createSignedUrl(path, 3600);
  if (error || !data?.signedUrl) { if (w) w.close(); onErr?.(error?.message || 'Could not open the file.'); return; }
  if (w) w.location.href = data.signedUrl; else window.location.href = data.signedUrl;
}

export function TradeSelect({ id, value, onChange, blank = 'Pick a department…' }) {
  const known = !value || TRADES.some((t) => t[0] === value);
  return (
    <select id={id} value={value || ''} onChange={(e) => onChange(e.target.value)}>
      <option value="">{blank}</option>
      {TRADES.map(([t]) => <option key={t}>{t}</option>)}
      {!known && <option>{value}</option>}
    </select>);
}

export function NotSetUp({ what = 'The Commercial side' }) {
  return <div className="card soft"><h2>{what} isn't switched on yet</h2><p style={{ marginBottom: 0 }}>The database setup for commercial projects hasn't been run. Once it is, this page fills in.</p></div>;
}

// ---------------- timeline ----------------
// rows: [{ key, label, sub, href, color, items, span: [start, end] }]. Bars are placed by day across `days` days from `from`.
export function Timeline({ rows, from, days, today, real, booked, labelOf, onPick, onAdd }) {
  const to = addDays(from, days - 1);
  const pct = (n) => `${(n / days) * 100}%`;
  const place = (s, e) => { const a = Math.max(0, daysBetween(from, s)), b = Math.min(days - 1, daysBetween(from, e)); return { left: pct(a), width: pct(b - a + 1) }; };
  const shows = (s, e) => s && e && s <= to && e >= from;
  const step = days <= 14 ? 1 : 7;
  const ticks = Array.from({ length: Math.ceil(days / step) }, (_, i) => addDays(from, i * step));
  const weekend = (d) => [0, 6].includes(new Date(d + 'T12:00:00').getDay());
  return (
    <div className="tl-scroll" tabIndex={0} role="region" aria-label="Schedule timeline, scrolls sideways">
      <div className="tl" style={{ '--tl-w': `${days <= 14 ? 14 * 62 : days <= 42 ? 860 : 1000}px` }}>
        <div className="tl-row tl-top"><div className="tl-label" />
          <div className="tl-track">{ticks.map((d) => (
            <span key={d} className={'tl-tick' + (step === 1 && weekend(d) ? ' off' : '') + (d <= today && today < addDays(d, step) ? ' now' : '')} style={{ width: pct(step) }}>
              {step === 1 ? <><b>{new Date(d + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short' })}</b>{nice(d)}</> : <><b>Week of</b>{nice(d)}</>}</span>))}</div></div>
        {rows.map((r) => {
          const inView = r.items.filter((i) => shows(i.starts_on, i.ends_on));
          const stack = lanes(inView);
          return (
            <div key={r.key} className="tl-row">
              <div className="tl-label">
                {r.color && <i style={{ background: r.color }} />}
                <span>{r.href ? <a href={r.href}><b>{r.label}</b></a> : <b>{r.label}</b>}{r.sub && <small>{r.sub}</small>}</span>
                {onAdd && <button type="button" className="tl-add" aria-label={`Add crew: ${r.label}`} title="Add crew" onClick={() => onAdd(r.key)}>+</button>}
              </div>
              <div className="tl-track" style={{ backgroundSize: `${pct(step)} 100%`, minHeight: Math.max(1, stack.length) * 40 + 8 }}>
                {r.span && shows(r.span[0], r.span[1]) && <span className="tl-span" style={place(r.span[0], r.span[1])} title={`Project runs ${nice(r.span[0])} to ${nice(r.span[1])}`} />}
                {shows(today, today) && <span className="tl-today" style={{ left: pct(daysBetween(from, today) + 0.5) }} />}
                {stack.map((lane, k) => lane.map((i) => {
                  const x = real[i.id] || {}, twice = booked[i.id], warn = x.late > 0 || x.slip > 0 || twice;
                  const text = labelOf(i);
                  const tip = [`${i.trade}: ${i.who || 'nobody picked yet'}`, `${nice(i.starts_on)} to ${nice(i.ends_on)}`, x.late ? `${x.late} days past its finish date` : '', x.slip > 0 ? `pushed ${x.slip} days by ${x.after?.trade}` : '', twice ? 'also booked on another project' : ''].filter(Boolean).join(' · ');
                  return (
                    <button key={i.id} type="button" className={`tl-bar s-${i.status}${warn ? ' warn' : ''}`} title={tip} aria-label={`${text}. ${tip}`} onClick={() => onPick(i)}
                      style={{ ...place(i.starts_on, i.ends_on), top: k * 40 + 6, background: tradeColor(i.trade) }}>
                      <span>{warn ? '⚠ ' : i.status === 'done' ? '✓ ' : ''}{text}</span></button>);
                }))}
                {!inView.length && <span className="tl-none">{r.items.length ? 'Nothing in these dates' : 'Nothing booked'}</span>}
              </div>
            </div>);
        })}
      </div>
    </div>);
}

// Everything the schedule needs to know about people: the sub list and the employee list.
export function usePeople() {
  const [p, setP] = useState({ subs: [], people: [] });
  useEffect(() => {
    let live = true;
    Promise.all([
      sb.from('subcontractors').select('id, name, company, phone, trades, active, insurance_expires, wc_expires, license_expires').order('name').then(({ data, error }) => (error ? [] : data || [])),
      sb.rpc('crew_options').then(({ data, error }) => (error ? [] : data || [])),
    ]).then(([subs, people]) => { if (live) setP({ subs, people }); });
    return () => { live = false; };
  }, []);
  return p;
}

// Add or change one block of work. projects: [{ id, label }]; items: every block, for the "starts after" list.
export function TradeForm({ item, projects, items, subs, people, onDone, onCancel }) {
  const [f, setF] = useState({ request_id: projects.length === 1 ? projects[0].id : '', trade: '', task: '', sub_id: '', employee_ids: [], starts_on: todayET(), ends_on: addDays(todayET(), 4), status: 'planned', after_id: '', note: '', ...item, ...(item?.id ? { sub_id: item.sub_id || '', after_id: item.after_id || '', task: item.task || '', note: item.note || '' } : {}) });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const siblings = items.filter((i) => i.request_id === f.request_id && i.id !== f.id);
  const waits = siblings.find((i) => i.id === f.after_id);
  const tooSoon = waits && waits.status !== 'done' && f.starts_on <= waits.ends_on;
  const clash = doubleBooked([...items.filter((i) => i.id !== f.id), { ...f, id: 'this', status: f.status }]).this || [];
  const name = (id) => projects.find((p) => p.id === id)?.label || 'another project';
  const pickPerson = (id) => setF((x) => ({ ...x, employee_ids: x.employee_ids.includes(id) ? x.employee_ids.filter((y) => y !== id) : [...x.employee_ids, id] }));
  const save = async (e) => {
    e.preventDefault(); setErr('');
    if (!f.request_id) return setErr('Pick the project.');
    if (!f.trade) return setErr('Pick the department.');
    if (!f.starts_on || !f.ends_on || f.ends_on < f.starts_on) return setErr('The finish date has to be on or after the start date.');
    const sub = subs.find((s) => s.id === f.sub_id);
    const emps = people.filter((p) => f.employee_ids.includes(p.id));
    const keptWho = item?.id && f.sub_id === (item.sub_id || '') && String(f.employee_ids) === String(item.employee_ids);   // untouched: keep the saved names
    const row = { request_id: f.request_id, trade: f.trade, task: f.task.trim() || null, sub_id: f.sub_id || null, employee_ids: f.employee_ids,
      who: keptWho ? item.who : [sub?.name, ...emps.map((p) => p.name)].filter(Boolean).join(', ') || null,
      starts_on: f.starts_on, ends_on: f.ends_on, status: f.status, after_id: f.after_id || null, note: f.note.trim() || null };
    setBusy(true);
    try {
      if (f.id) await q(sb.from('trade_schedule').update(row).eq('id', f.id)); else await q(sb.from('trade_schedule').insert(row));
      // Being on the project's crew is what lets an employee clock in there and open the plans.
      const on = await q(sb.from('project_crew').select('employee_id, sub_id').eq('request_id', f.request_id));
      const add = [
        ...emps.filter((p) => !on.some((m) => m.employee_id === p.id)).map((p) => ({ request_id: f.request_id, name: p.name, role: p.job_title || f.trade, trade: f.trade, employee_id: p.id, sub_id: null, hourly_cost: p.pay_rate && p.pay_type !== 'salary' ? p.pay_rate : null })),
        ...(sub && !on.some((m) => m.sub_id === sub.id) ? [{ request_id: f.request_id, name: sub.name, role: f.trade, trade: f.trade, employee_id: null, sub_id: sub.id, hourly_cost: null }] : []),
      ];
      if (add.length) await q(sb.from('project_crew').insert(add));
      await note(f.request_id, f.id ? 'Crew schedule changed' : 'Crew scheduled', `${f.trade}${row.who ? ' · ' + row.who : ''} · ${nice(f.starts_on)} to ${nice(f.ends_on)}`);
      onDone();
    } catch (x) { setErr(x.message); setBusy(false); }
  };
  const remove = async () => {
    if (!window.confirm(`Take ${f.trade} (${nice(f.starts_on)} to ${nice(f.ends_on)}) off the schedule?`)) return;
    const { error } = await sb.from('trade_schedule').delete().eq('id', f.id);
    if (error) setErr(error.message); else onDone();
  };
  return (
    <form className="card tradeform" onSubmit={save} aria-label={f.id ? 'Change crew' : 'Add crew'}>
      <h2>{f.id ? 'Change crew' : 'Add crew to the schedule'}</h2>
      <div className="row">
        {!(projects.length === 1 && !f.id) && <div><label htmlFor="ts-proj">Project</label><select id="ts-proj" value={f.request_id} disabled={!!f.id} onChange={(e) => setF((x) => ({ ...x, request_id: e.target.value, after_id: '' }))}><option value="">Pick a project…</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</select></div>}
        <div><label htmlFor="ts-trade">Department</label><TradeSelect id="ts-trade" value={f.trade} onChange={(t) => setF((x) => ({ ...x, trade: t }))} /></div>
        <div><label htmlFor="ts-task">Work (optional)</label><input id="ts-task" value={f.task} onChange={set('task')} placeholder="Rough-in, 2nd floor" /></div>
      </div>
      <div className="row">
        <div><label htmlFor="ts-start">Starts</label><input id="ts-start" type="date" required value={f.starts_on} onChange={(e) => { const v = e.target.value; setF((x) => ({ ...x, starts_on: v, ends_on: v && x.starts_on && x.ends_on ? addDays(v, Math.max(0, daysBetween(x.starts_on, x.ends_on))) : x.ends_on })); }} /></div>
        <div><label htmlFor="ts-end">Finishes</label><input id="ts-end" type="date" required value={f.ends_on} onChange={set('ends_on')} /></div>
        <div><label htmlFor="ts-status">Where is it at?</label><select id="ts-status" value={f.status} onChange={set('status')}><option value="planned">Planned</option><option value="working">Working on it</option><option value="done">Done</option></select></div>
        <div><label htmlFor="ts-after">Can't start until this is done</label><select id="ts-after" value={f.after_id} onChange={set('after_id')}><option value="">Nothing, it can start any time</option>{siblings.map((i) => <option key={i.id} value={i.id}>{i.trade}{i.task ? `: ${i.task}` : ''} (to {nice(i.ends_on)})</option>)}</select></div>
      </div>
      <label htmlFor="ts-sub">Sub</label>
      <select id="ts-sub" value={f.sub_id} onChange={set('sub_id')}><option value="">No sub, my own crew</option>{subs.filter((s) => s.active !== false || s.id === f.sub_id).map((s) => <option key={s.id} value={s.id}>{s.name}{s.trades ? ` (${s.trades})` : ''}</option>)}</select>
      {people.length > 0 && <><label id="ts-emps">My employees</label><div className="chips" role="group" aria-labelledby="ts-emps">{people.map((p) => <button key={p.id} type="button" className={'chip' + (f.employee_ids.includes(p.id) ? ' on' : '')} aria-pressed={f.employee_ids.includes(p.id)} onClick={() => pickPerson(p.id)}>{p.name}</button>)}</div>
        <p className="small muted">Anyone you pick joins the project's crew, so they can clock in there and see the plans.</p></>}
      <label htmlFor="ts-note">Note (optional)</label><input id="ts-note" value={f.note} onChange={set('note')} />
      {tooSoon && <div className="cwarn">⚠ {waits.trade} runs through {nice(waits.ends_on)}, so this can't start until after that. <button type="button" className="link" onClick={() => setF((x) => ({ ...x, starts_on: addDays(waits.ends_on, 1), ends_on: addDays(waits.ends_on, 1 + daysBetween(x.starts_on, x.ends_on)) }))}>Move it to {nice(addDays(waits.ends_on, 1))}</button></div>}
      {clash.length > 0 && <div className="cwarn">⚠ Already booked those days on {[...new Set(clash.map((c) => name(c.request_id)))].join(', ')}.</div>}
      {err && <div className="err">{err}</div>}
      <div className="btns"><button className="btn sm" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button><button type="button" className="btn sm alt" onClick={onCancel}>Cancel</button>
        {f.id && <button type="button" className="btn sm danger" style={{ marginLeft: 'auto' }} onClick={remove}>Take off schedule</button>}</div>
    </form>);
}

const SPANS = [[14, '2 weeks'], [42, '6 weeks'], [84, '12 weeks']];
const monday = (d) => addDays(d, -((new Date(d + 'T12:00:00').getDay() + 6) % 7));
// The schedule with its controls. projects: [{ id, label, starts_on, ends_on, status }]. solo: one project's page (no "by project" view).
export function TradeBoard({ projects, items, subs, people, reload, solo = false, start = 42 }) {
  const today = todayET();
  const [mode, setMode] = useState('trade');
  const [days, setDays] = useState(start);
  const [from, setFrom] = useState(monday(today));
  const [edit, setEdit] = useState(null);
  const [msg, setMsg] = useState('');
  const real = useMemo(() => realDates(items, today), [items, today]);
  const booked = useMemo(() => doubleBooked(items), [items]);
  const name = (id) => projects.find((p) => p.id === id)?.label || '';
  const pushed = items.filter((i) => real[i.id]?.slip > 0);
  const late = items.filter((i) => real[i.id]?.late > 0);
  const twice = items.filter((i) => booked[i.id]);
  const rows = mode === 'trade' || solo
    ? [...TRADES.map((t) => t[0]), ...new Set(items.map((i) => i.trade).filter((t) => !TRADES.some((x) => x[0] === t)))]
      .map((t) => ({ key: t, label: t, color: tradeColor(t), items: items.filter((i) => i.trade === t) })).filter((r) => r.items.length || CORE_TRADES.includes(r.key))
    : projects.map((p) => ({ key: p.id, label: p.label, href: `#/project/${p.id}?tab=schedule`, sub: p.starts_on || p.ends_on ? `${nice(p.starts_on) || '?'} to ${nice(p.ends_on) || '?'}` : 'No dates set',
      span: p.starts_on && p.ends_on ? [p.starts_on, p.ends_on] : null, items: items.filter((i) => i.request_id === p.id) }));
  const applyPush = async () => {
    if (!window.confirm(`Move ${pushed.length} block${pushed.length === 1 ? '' : 's'} of work to the new dates? Nobody gets a message; let the crews know yourself.`)) return;
    try {
      for (const i of pushed) await q(sb.from('trade_schedule').update({ starts_on: real[i.id].starts, ends_on: addDays(real[i.id].starts, daysBetween(i.starts_on, i.ends_on)) }).eq('id', i.id));
      for (const id of new Set(pushed.map((i) => i.request_id))) await note(id, 'Crew schedule pushed', pushed.filter((i) => i.request_id === id).map((i) => `${i.trade} to ${nice(real[i.id].starts)}`).join(' · '));
      setMsg('Dates moved.');
    } catch (e) { setMsg(e.message); }
    reload();
  };
  const open = (x) => { setMsg(''); setEdit(x); window.scrollTo({ top: 0, behavior: 'smooth' }); };
  return (<>
    {edit && <TradeForm key={edit.id || 'new'} item={edit} projects={projects} items={items} subs={subs} people={people} onCancel={() => setEdit(null)} onDone={() => { setEdit(null); reload(); }} />}
    <div className="spread tl-tools">
      <div className="btns" style={{ margin: 0 }}>
        {!solo && <div className="tabs" role="group" aria-label="Group the schedule by"><button type="button" className={'btn sm' + (mode === 'trade' ? '' : ' alt')} aria-pressed={mode === 'trade'} onClick={() => setMode('trade')}>By department</button><button type="button" className={'btn sm' + (mode === 'project' ? '' : ' alt')} aria-pressed={mode === 'project'} onClick={() => setMode('project')}>By project</button></div>}
        <select aria-label="How much to show" value={days} onChange={(e) => setDays(Number(e.target.value))} style={{ width: 'auto' }}>{SPANS.map(([n, l]) => <option key={n} value={n}>{l}</option>)}</select>
        <button type="button" className="btn sm alt" aria-label="Earlier" onClick={() => setFrom(addDays(from, days <= 14 ? -7 : -14))}>‹</button>
        <button type="button" className="btn sm alt" onClick={() => setFrom(monday(today))}>Today</button>
        <button type="button" className="btn sm alt" aria-label="Later" onClick={() => setFrom(addDays(from, days <= 14 ? 7 : 14))}>›</button>
      </div>
      <button type="button" className="btn sm" disabled={!projects.length} onClick={() => open({})}>+ Add crew</button>
    </div>
    {msg && <div className="ok">{msg}</div>}
    {(late.length > 0 || pushed.length > 0 || twice.length > 0) && (
      <div className="cwarn" role="status">
        {late.map((i) => <div key={'l' + i.id}>⚠ <b>{i.trade}</b>{solo ? '' : ` at ${name(i.request_id)}`} is {real[i.id].late} day{real[i.id].late === 1 ? '' : 's'} past its finish date and not marked done.</div>)}
        {pushed.map((i) => <div key={'p' + i.id}>⚠ <b>{i.trade}</b>{solo ? '' : ` at ${name(i.request_id)}`} gets pushed {real[i.id].slip} day{real[i.id].slip === 1 ? '' : 's'} to {nice(real[i.id].starts)}, waiting on {real[i.id].after?.trade}.</div>)}
        {[...new Set(twice.map((i) => i.id))].map((id) => { const i = items.find((x) => x.id === id), o = booked[id][0]; return i.id < o.id ? <div key={'b' + id}>⚠ <b>{i.who || i.trade}</b> booked twice: {name(i.request_id)} ({nice(i.starts_on)} to {nice(i.ends_on)}) and {name(o.request_id)} ({nice(o.starts_on)} to {nice(o.ends_on)}).</div> : null; })}
        {pushed.length > 0 && <div className="btns" style={{ marginBottom: 0 }}><button type="button" className="btn sm" onClick={applyPush}>Move the pushed work to its new dates</button></div>}
      </div>)}
    <Timeline rows={rows} from={from} days={days} today={today} real={real} booked={booked} onPick={open}
      onAdd={projects.length ? (k) => open(mode === 'trade' || solo ? { trade: k } : { request_id: k }) : null}
      labelOf={(i) => (mode === 'trade' && !solo ? [name(i.request_id), i.who] : mode === 'project' && !solo ? [i.trade, i.who] : [i.task || i.trade, i.who]).filter(Boolean).join(' · ')} />
    <p className="small muted">Tap a bar to change it. Work that waits on another department shows a warning when that department runs late.</p>
  </>);
}

// ---------------- one list-and-form for every kind of record ----------------
// fields: [{ k, label, type: text|area|date|money|pct|select|trade|sub, options, need, ph, wide }]
// status: { k: 'status', options: [[value, label, tone]] } with tone '' | 'good' | 'bad' | 'wait'
export function RecordLog({ req, table, rows, reload, title, one, hint, empty, fields, status, numbered, base, head, line, more, onSaved, subs = [], presets, files = true, prefix, filesLabel = 'Files (optional)', defaults = {}, deleteNote = '', readOnlyAdd = false }) {
  const [f, setF] = useState(null);
  const [picked, setPicked] = useState([]);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const id = (k) => `${table}-${k}`;
  const open = (row) => {
    setErr(''); setPicked([]);
    setF(row ? { ...row } : { ...Object.fromEntries(fields.map((x) => [x.k, x.type === 'date' && x.today ? todayET() : ''])), ...(status ? { [status.k]: status.options[0][0] } : {}), ...defaults });
  };
  const fail = (e) => setErr(e.message || String(e));
  const save = async (e) => {
    e.preventDefault(); setErr('');
    const row = {};
    for (const x of fields) {
      let v = f[x.k];
      if (['money', 'pct'].includes(x.type)) { v = num(v); if (Number.isNaN(v)) return setErr(`${x.label} should be a number.`); if (x.type === 'pct' && v != null && (v < 0 || v > 100)) return setErr(`${x.label} should be between 0 and 100.`); } else if (typeof v === 'string') v = v.trim() || null;
      if (v === '' || v === undefined) v = null;
      if (x.need && (v == null || v === '')) return setErr(`Fill in "${x.label}".`);
      if (v == null && x.type === 'money' && x.zero) v = 0;
      if (v == null && x.keep) continue;    // the database fills in its own default
      row[x.k] = v;
    }
    if (status) { row[status.k] = f[status.k]; const was = rows.find((r) => r.id === f.id); if (status.stamp && was?.[status.k] !== f[status.k]) Object.assign(row, status.stamp(f[status.k], { ...f, ...row })); }
    setBusy(true);
    try {
      if (files) row.files = [...(f.files || []), ...(await Promise.all(picked.map((p) => uploadTo(prefix || `${req.id}/rec`, p))))];
      const extra = base ? base(row) : {};
      if (f.id) await q(sb.from(table).update({ ...row, ...extra }).eq('id', f.id));
      else await q(sb.from(table).insert({ ...(req ? { request_id: req.id } : {}), ...row, ...extra, ...(numbered ? { number: Math.max(0, ...rows.map((r) => r.number || 0)) + 1 } : {}) }));
      if (req && !f.id) await note(req.id, `${one} added`, head({ ...row, ...extra }));
      setF(null); setPicked([]); onSaved?.(); await reload();
    } catch (x) { fail(x); }
    setBusy(false);
  };
  const setStatus = async (r, v) => {
    const { error } = await sb.from(table).update({ [status.k]: v, ...(status.stamp ? status.stamp(v, r) : {}) }).eq('id', r.id);
    if (error) return fail(error);
    if (req) await note(req.id, `${one}: ${status.options.find((o) => o[0] === v)[1].toLowerCase()}`, head(r));
    reload();
  };
  const del = async (r) => {
    if (!window.confirm(`Delete ${one.toLowerCase()} "${head(r)}"?${deleteNote ? ' ' + deleteNote : ''}`)) return;
    const { error } = await sb.from(table).delete().eq('id', r.id);
    if (error) return fail(error);
    const paths = (r.files || []).map((x) => x.path);
    if (paths.length) await sb.storage.from('project').remove(paths);
    reload();
  };
  const addPresets = async () => {
    const have = new Set(rows.map((r) => r[presets.k]));
    const { error } = await sb.from(table).insert(presets.list.filter((t) => !have.has(t)).map((t) => ({ request_id: req.id, [presets.k]: t })));
    if (error) return fail(error);
    reload();
  };
  const input = (x) => {
    const v = f[x.k] ?? '', set = (e) => setF({ ...f, [x.k]: e.target.value });
    if (x.type === 'area') return <textarea id={id(x.k)} value={v} onChange={set} placeholder={x.ph} />;
    if (x.type === 'date') return <input id={id(x.k)} type="date" value={v} onChange={set} />;
    if (x.type === 'trade') return <TradeSelect id={id(x.k)} value={v} onChange={(t) => setF({ ...f, [x.k]: t })} />;
    if (x.type === 'sub') return <select id={id(x.k)} value={v} onChange={set}><option value="">Pick a sub…</option>{subs.filter((s) => s.active !== false || s.id === v).map((s) => <option key={s.id} value={s.id}>{s.name}{s.company ? ` (${s.company})` : ''}</option>)}</select>;
    if (x.type === 'select') return <select id={id(x.k)} value={v} onChange={set}>{!v && <option value="">Pick one…</option>}{x.options.map((o) => (Array.isArray(o) ? <option key={o[0]} value={o[0]}>{o[1]}</option> : <option key={o}>{o}</option>))}</select>;
    return <input id={id(x.k)} inputMode={['money', 'pct'].includes(x.type) ? 'decimal' : undefined} value={v} onChange={set} placeholder={x.ph} />;
  };
  const missingPresets = presets && presets.list.some((t) => !rows.some((r) => r[presets.k] === t));
  return (
    <div className="card" id={'log-' + table}>
      <div className="spread"><h2 style={{ margin: 0 }}>{title}</h2>
        <div className="btns" style={{ margin: 0 }}>{missingPresets && <button type="button" className="btn sm alt" onClick={addPresets}>{presets.label}</button>}
          {!f && !readOnlyAdd && <button type="button" className="btn sm" onClick={() => open(null)}>+ Add {one.replace(/^(?!RFI)./, (c) => c.toLowerCase())}</button>}</div></div>
      {hint && <p className="small muted">{hint}</p>}
      {f && (
        <form className="card soft" onSubmit={save} aria-label={f.id ? `Change ${one}` : `Add ${one}`}>
          <div className="recgrid">{fields.map((x) => <div key={x.k} className={x.type === 'area' || x.wide ? 'wide' : ''}><label htmlFor={id(x.k)}>{x.label}</label>{input(x)}</div>)}
            {status && <div><label htmlFor={id(status.k)}>Status</label><select id={id(status.k)} value={f[status.k]} onChange={(e) => setF({ ...f, [status.k]: e.target.value })}>{status.options.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>}
            {files && <div className="wide"><label htmlFor={id('files')}>{filesLabel}</label><input id={id('files')} type="file" multiple onChange={(e) => setPicked([...e.target.files])} /></div>}</div>
          {err && <div className="err">{err}</div>}
          <div className="btns"><button className="btn sm" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button><button type="button" className="btn sm alt" onClick={() => setF(null)}>Cancel</button></div>
        </form>)}
      {!f && err && <div className="err">{err}</div>}
      {!rows.length && !f && <p className="muted" style={{ marginBottom: 0 }}>{empty}</p>}
      <ul className="reclist">{rows.map((r) => {
        const st = status && status.options.find((o) => o[0] === r[status.k]);
        return (
          <li key={r.id} className={st?.[2] ? 'tone-' + st[2] : ''}>
            <div className="rec-main"><strong>{numbered ? `#${r.number} · ` : ''}{head(r)}</strong>
              {line && <div className="small muted">{line(r)}</div>}
              {more?.(r)}
              {(r.files || []).length > 0 && <div className="small">{r.files.map((x) => <button key={x.path} type="button" className="link recfile" onClick={() => openFile(x.path, setErr)}>📎 {x.name}</button>)}</div>}</div>
            <div className="rec-side">
              {status && <select aria-label={`Status of ${head(r)}`} className="recstatus" value={r[status.k]} onChange={(e) => setStatus(r, e.target.value)}>{status.options.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>}
              <span><button type="button" className="link small" onClick={() => open(r)}>edit</button> · <button type="button" className="link small" onClick={() => del(r)}>delete</button></span>
            </div>
          </li>);
      })}</ul>
    </div>);
}
export const dates = (...pairs) => pairs.filter(([, d]) => d).map(([l, d]) => `${l} ${fmtDate(d)}`).join(' · ');
