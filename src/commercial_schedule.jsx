// The Commercial schedule: eight ways to look at the same work, and dragging on all of them.
// Dragging rules are in commercial_drag.js, the date math in commercial_calc.js. Used by #/commercial/schedule (every
// active project) and by a project's own Schedule tab (solo).
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { sb, todayET } from './lib.js';
import { q } from './owner.jsx';
import { TradeSelect, note } from './commercial_parts.jsx';
import { useDrag } from './commercial_drag.js';
import { TRADES, CORE_TRADES, tradeColor, addDays, addMonths, crewKeys, daysBetween, daysFrom, doubleBooked, guessTrade, handTo, lanes, monday, monthStart, nice, onDay, realDates, scaleFor } from './commercial_calc.js';

const weekday = (d, how = 'short') => new Date(d + 'T12:00:00').toLocaleDateString('en-US', { weekday: how });
const plural = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
const range = (a, b) => (a === b ? nice(a) : `${nice(a)} to ${nice(b)}`);

// Being on the project's crew is what lets an employee clock in there and open the plans. Returns the new rows' ids.
async function joinCrew(request_id, trade, sub, emps) {
  if (!sub && !emps.length) return [];
  const on = await q(sb.from('project_crew').select('employee_id, sub_id').eq('request_id', request_id));
  const add = [
    ...emps.filter((p) => !on.some((m) => m.employee_id === p.id)).map((p) => ({ request_id, name: p.name, role: p.job_title || trade, trade, employee_id: p.id, sub_id: null, hourly_cost: p.pay_rate && p.pay_type !== 'salary' ? p.pay_rate : null })),
    ...(sub && !on.some((m) => m.sub_id === sub.id) ? [{ request_id, name: sub.name, role: trade, trade, employee_id: null, sub_id: sub.id, hourly_cost: null }] : []),
  ];
  return add.length ? (await q(sb.from('project_crew').insert(add).select('id'))).map((r) => r.id) : [];
}

// Add or change one block of work. projects: [{ id, label }]; items: every block, for the "starts after" list.
function TradeForm({ item, projects, items, subs, people, onDone, onCancel }) {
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
      await joinCrew(f.request_id, f.trade, sub, emps);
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

// The form opens on top of the schedule, so you don't lose your place.
function Popup({ children, onClose }) {
  const ref = useRef(null);
  useEffect(() => { const d = ref.current; d.showModal(); return () => d.close(); }, []);
  return <dialog ref={ref} className="tl-pop" onCancel={(e) => { e.preventDefault(); onClose(); }}>{children}</dialog>;
}

// ---------------- timeline ----------------
// rows: [{ key, label, sub, href, color, items, span: [start, end], head }]. ghost: { row, starts_on, ends_on, trade } shown while dragging.
// showReal draws, behind a delayed bar, where the work really lands.
function Timeline({ rows, scale, today, real, booked, labelOf, onPick, onAdd, start, dragging, ghost, dropOn, showReal }) {
  const { from, days, ticks, width } = scale, to = addDays(from, days - 1);
  const pct = (n) => `${(n / days) * 100}%`;
  const place = (s, e) => { const a = Math.max(0, daysBetween(from, s)), b = Math.min(days - 1, daysBetween(from, e)); return { left: pct(a), width: pct(b - a + 1) }; };
  const shows = (s, e) => s && e && s <= to && e >= from;
  return (
    <div className="tl-scroll" tabIndex={0} role="region" aria-label="Schedule timeline, scrolls sideways">
      <div className="tl" style={{ '--tl-w': `${width}px` }}>
        <div className="tl-row tl-top"><div className="tl-label" />
          <div className="tl-track">{ticks.map((t) => <span key={t.d} className={'tl-tick' + (t.off ? ' off' : '') + (t.d <= today && today < addDays(t.d, t.n) ? ' now' : '')} style={{ width: pct(t.n) }}><b>{t.top}</b>{t.sub}</span>)}</div></div>
        {rows.map((r) => {
          if (r.head) return <div key={r.key} className="tl-group"><span>{r.href ? <a href={r.href}>{r.label}</a> : r.label}</span></div>;
          const inView = r.items.filter((i) => shows(i.starts_on, i.ends_on) || (showReal && real[i.id]?.slip > 0 && shows(real[i.id].starts, real[i.id].ends)));
          const stack = lanes(inView);
          return (
            <div key={r.key} className="tl-row">
              <div className="tl-label">
                {r.color && <i style={{ background: r.color }} />}
                <span>{r.href ? <a href={r.href}><b>{r.label}</b></a> : <b>{r.label}</b>}{r.sub && <small>{r.sub}</small>}</span>
                {onAdd && <button type="button" className="tl-add" aria-label={`Add crew: ${r.label}`} title="Add crew" onClick={() => onAdd(r.key)}>+</button>}
              </div>
              <div className={'tl-track' + (dropOn === r.key ? ' over' : '')} data-track={r.key} data-from={from} data-days={days} style={{ minHeight: Math.max(1, stack.length) * 40 + 8 }}>
                {ticks.map((t) => <span key={t.d} className={'tl-line' + (t.off ? ' off' : '')} style={{ left: pct(daysBetween(from, t.d)), width: pct(t.n) }} />)}
                {r.span && shows(r.span[0], r.span[1]) && <span className="tl-span" style={place(r.span[0], r.span[1])} title={`Project runs ${nice(r.span[0])} to ${nice(r.span[1])}`} />}
                {shows(today, today) && <span className="tl-today" style={{ left: pct(daysBetween(from, today) + 0.5) }} />}
                {showReal && inView.map((i) => { const x = real[i.id]; return x?.slip > 0 && shows(x.starts, x.ends) ? <span key={'r' + i.id} className="tl-real" title={`Really lands ${range(x.starts, x.ends)}`} style={{ ...place(x.starts, x.ends), top: 6 }} /> : null; })}
                {stack.map((lane, k) => lane.filter((i) => shows(i.starts_on, i.ends_on)).map((i) => {
                  const x = real[i.id] || {}, twice = booked[i.id], warn = x.late > 0 || x.slip > 0 || twice, text = labelOf(i);
                  const tip = [`${i.trade}: ${i.who || 'nobody picked yet'}`, range(i.starts_on, i.ends_on), x.late ? `${plural(x.late, 'day')} past its finish date` : '', x.slip > 0 ? `pushed ${plural(x.slip, 'day')} by ${x.after?.trade}` : '', twice ? 'also booked on another project' : ''].filter(Boolean).join(' · ');
                  return (
                    <button key={i.id} type="button" data-block={i.id} className={`tl-bar s-${i.status}${warn ? ' warn' : ''}${dragging === i.id ? ' lifted' : ''}${dropOn === 'block:' + i.id ? ' target' : ''}`} title={tip} aria-label={`${text}. ${tip}`}
                      onClick={() => onPick(i)} onPointerDown={(e) => start(e, { kind: 'block', item: i })} style={{ ...place(i.starts_on, i.ends_on), top: k * 40 + 6, background: tradeColor(i.trade) }}>
                      <span>{warn ? '⚠ ' : i.status === 'done' ? '✓ ' : ''}{text}</span>
                      {i.ends_on <= to && <i className="tl-grip" aria-hidden="true" title="Drag to change the finish date" onPointerDown={(e) => { e.stopPropagation(); start(e, { kind: 'resize', item: i }); }} />}</button>);
                }))}
                {ghost && ghost.row === r.key && shows(ghost.starts_on, ghost.ends_on) && <span className="tl-ghost" style={{ ...place(ghost.starts_on, ghost.ends_on), background: tradeColor(ghost.trade) }}>{range(ghost.starts_on, ghost.ends_on)}</span>}
                {!inView.length && <span className="tl-none">{r.items.length ? 'Nothing in these dates' : r.free ? 'Free' : 'Nothing booked'}</span>}
              </div>
            </div>);
        })}
      </div>
    </div>);
}

// One piece of work as a small card, for the calendar and the lists.
function Block({ i, text, warn, start, onPick, dragging, dropOn }) {
  return (
    <button type="button" data-block={i.id} className={`calchip s-${i.status}${dragging === i.id ? ' lifted' : ''}${dropOn === 'block:' + i.id ? ' target' : ''}`} style={{ background: tradeColor(i.trade) }} title={`${text} · ${range(i.starts_on, i.ends_on)}`}
      onClick={() => onPick(i)} onPointerDown={(e) => start(e, { kind: 'block', item: i })}>{warn ? '⚠ ' : i.status === 'done' ? '✓ ' : ''}{text}</button>);
}
function Due({ x, name, today, start, dragging }) {
  const late = x.on && x.on < today, label = `${x.kind}: ${x.what}`;
  return (
    <a href={`#/project/${x.request_id}?tab=${x.tab}`} draggable={false} className={`calchip due${late ? ' late' : ''}${x.locked ? ' locked' : ''}${dragging === x.id ? ' lifted' : ''}`} title={`${label}${name ? ' · ' + name : ''}${x.locked ? ' · set by the city, so it can\'t be dragged' : ''}`}
      onPointerDown={x.locked ? undefined : (e) => start(e, { kind: 'due', item: x })}>{x.locked ? '🔒 ' : late ? '⚠ ' : ''}{label}{name ? <small>{name}</small> : null}</a>);
}

// Days as a grid: one day, one week, or a whole month. of(day) gives that day's cards.
function Calendar({ zoom, at, today, of, lit, onDay: openDay, onAdd }) {
  const first = zoom === 'month' ? monday(monthStart(at)) : zoom === 'week' ? monday(at) : at;
  const count = zoom === 'month' ? Math.ceil((daysBetween(first, addMonths(at, 1))) / 7) * 7 : zoom === 'week' ? 7 : 1;
  const max = zoom === 'month' ? 4 : 99;
  return (
    <div className={`cal cal-${zoom}`}>
      {zoom !== 'day' && <div className="cal-hd" aria-hidden="true">{daysFrom(first, 7).map((d) => <span key={d}>{weekday(d)}</span>)}</div>}
      <div className="cal-grid">{daysFrom(first, count).map((d, k) => {
        const cards = of(d);
        return (
          <div key={d} data-day={d} className={'cal-day' + (d === today ? ' now' : '') + (k % 7 > 4 && count > 1 ? ' off' : '') + (zoom === 'month' && d.slice(0, 7) !== at.slice(0, 7) ? ' out' : '') + (lit(d) ? ' lit' : '')}>
            <div className="cal-n"><button type="button" onClick={() => openDay(d)} aria-label={`Open ${weekday(d, 'long')}, ${nice(d)}`}>{zoom === 'month' && !d.endsWith('-01') ? Number(d.slice(8)) : zoom === 'day' ? `${weekday(d, 'long')}, ${nice(d)}` : nice(d)}</button>
              {onAdd && <button type="button" className="cal-add" aria-label={`Add crew on ${nice(d)}`} onClick={() => onAdd(d)}>+</button>}</div>
            {cards.slice(0, cards.length > max ? max - 1 : max)}
            {cards.length > max && <button type="button" className="link cal-more" onClick={() => openDay(d)}>+{cards.length - max + 1} more</button>}
            {zoom === 'day' && !cards.length && <p className="muted" style={{ margin: 0 }}>Nothing on this day.</p>}
          </div>);
      })}</div>
    </div>);
}

// ---------------- the board ----------------
const VIEWS = [
  ['trade', 'By trade', 'week', 'Each row is a department. Drag a bar to new days, or drag its right edge to change the finish.'],
  ['project', 'By project', 'week', 'Each row is a project. Drag a bar to new days, or onto another project to send that crew there.'],
  ['crew', 'By person or sub', 'week', 'Each row is a person or sub. Drag a bar onto someone else to hand them the work.'],
  ['timeline', 'Timeline', 'week', 'Every piece of work on its own line. A striped bar shows where delayed work really lands.'],
  ['calendar', 'Calendar', 'month', 'Drag work to another day. Tap a day to open it.'],
  ['now', 'Today and this week', 'week', 'Who is on which site each day. Drag a card to another day to move it.'],
  ['deadlines', 'Deadlines', 'month', 'Drag a deadline to a new day. Permit dates are locked because the city sets them.'],
  ['late', 'Behind schedule', 'week', 'Only work that is late, pushed, or double-booked.'],
];
const ZOOMS = [['day', 'Day'], ['week', 'Week'], ['month', 'Month']];
const KEY = 'rwt_schedule_view';
const saved = () => { try { const v = localStorage.getItem(KEY); return VIEWS.some((x) => x[0] === v) ? v : 'trade'; } catch { return 'trade'; } };

// projects: [{ id, label, starts_on, ends_on }]. deadlines: from deadlinesFor(). solo: one project's page, so no "By project".
export function TradeBoard({ projects, items: rowsIn, deadlines: duesIn = [], subs, people, reload, solo = false }) {
  const today = todayET();
  const [view, setView] = useState(() => { const v = saved(); return solo && v === 'project' ? 'trade' : v; });
  const [zooms, setZooms] = useState({});
  const [at, setAt] = useState(today);
  const [edit, setEdit] = useState(null);
  const [toast, setToast] = useState(null);     // { text, err, undo, pushed }
  const [moved, setMoved] = useState({});       // changes shown at once, before the database answers: { id: patch }
  const [only, setOnly] = useState({ project: '', trade: '', crew: '' });
  const [filters, setFilters] = useState(false);
  const [everyone, setEveryone] = useState(false);
  useEffect(() => { setMoved({}); }, [rowsIn]);
  const items = useMemo(() => rowsIn.map((i) => (moved[i.id] ? { ...i, ...moved[i.id] } : i)), [rowsIn, moved]);
  const dues = duesIn.map((x) => (moved[x.id] ? { ...x, ...moved[x.id] } : x));
  const [, , usual, help] = VIEWS.find((v) => v[0] === view);
  const zoom = zooms[view] || usual;
  const real = useMemo(() => realDates(items, today), [items, today]);
  const booked = useMemo(() => doubleBooked(items), [items]);

  const crew = [...people.map((p) => ({ key: 'emp:' + p.id, id: p.id, name: p.name, about: p.job_title, emp: p })), ...subs.filter((s) => s.active !== false).map((s) => ({ key: 'sub:' + s.id, id: s.id, name: s.name, about: s.trades || 'Sub', sub: s }))];
  const nameOf = (key) => (key.startsWith('sub:') ? subs.find((s) => 'sub:' + s.id === key)?.name : people.find((p) => 'emp:' + p.id === key)?.name) || '';
  const proj = (id) => projects.find((p) => p.id === id)?.label || '';
  const warn = (i) => real[i.id]?.late > 0 || real[i.id]?.slip > 0 || !!booked[i.id];
  const trades = [...TRADES.map((t) => t[0]), ...new Set(items.map((i) => i.trade).filter((t) => !TRADES.some((x) => x[0] === t)))];

  const show = items.filter((i) => (!only.project || i.request_id === only.project) && (!only.trade || i.trade === only.trade) && (!only.crew || crewKeys(i).includes(only.crew)));
  const showDue = dues.filter((x) => (!only.project || x.request_id === only.project) && (!only.trade || x.trade === only.trade));
  const notStarted = (i) => i.status === 'planned' && i.starts_on < today && !real[i.id].late && !(real[i.id].slip > 0);
  const behind = (i) => i.status !== 'done' && (warn(i) || notStarted(i));
  const trouble = items.filter(behind);
  const on = Object.values(only).filter(Boolean).length;

  // ---- saving ----
  // list: [{ item, patch }]. Saves each, shows what happened with an Undo, and says so when work after it now has to move.
  const change = async (list, text, { join, before = [], joinedBefore = [], push = true } = {}) => {
    const undo = [...list.map(({ item, patch }) => ({ table: 'trade_schedule', key: 'id', row: item.id, patch: Object.fromEntries(Object.keys(patch).map((k) => [k, item[k] ?? null])) })), ...before];
    const patches = Object.fromEntries(list.map(({ item, patch }) => [item.id, patch]));
    setToast(null);
    setMoved((m) => ({ ...m, ...Object.fromEntries(list.map(({ item, patch }) => [item.id, { ...m[item.id], ...patch }])) }));
    try {
      for (const { item, patch } of list) await q(sb.from('trade_schedule').update(patch).eq('id', item.id));
      const joined = [...joinedBefore, ...(join ? await joinCrew(...join) : [])];
      for (const id of new Set(list.map(({ item, patch }) => patch.request_id || item.request_id))) await note(id, 'Crew schedule changed', text);
      const next = items.map((i) => (patches[i.id] ? { ...i, ...patches[i.id] } : i)), then = realDates(next, today);
      const pushed = push ? next.filter((i) => then[i.id].slip > 0 && !(real[i.id]?.slip >= then[i.id].slip)) : [];
      setToast({ text, undo, joined, pushed: pushed.map((i) => ({ item: i, patch: toReal(i, then) })) });
    } catch (e) { setMoved({}); setToast({ err: e.message }); }
    reload();
  };
  const toReal = (i, r = real) => ({ starts_on: r[i.id].starts, ends_on: addDays(r[i.id].starts, daysBetween(i.starts_on, i.ends_on)) });
  const undoLast = async () => {
    const { undo, joined = [] } = toast;
    setToast(null);
    try {
      for (const u of undo) await q(sb.from(u.table).update(u.patch).eq(u.key, u.row));
      if (joined.length) await q(sb.from('project_crew').delete().in('id', joined));
      setToast({ text: 'Put back the way it was.' });
    } catch (e) { setToast({ err: e.message }); }
    reload();
  };
  const moveDue = async (x, day) => {
    if (x.span && ((x.field === 'ends_on' && x.span[0] && day < x.span[0]) || (x.field === 'starts_on' && x.span[1] && day > x.span[1]))) return setToast({ err: 'A project has to finish on or after the day it starts.' });
    setToast(null);
    setMoved((m) => ({ ...m, [x.id]: { on: day } }));
    try {
      await q(sb.from(x.table).update({ [x.field]: day, ...x.also }).eq(x.key, x.row));
      const text = `${x.what} is now ${nice(day)}`;
      await note(x.request_id, `${x.kind} date changed`, text);
      setToast({ text: text + '.', undo: [{ table: x.table, key: x.key, row: x.row, patch: { [x.field]: x.on, ...x.was } }] });
    } catch (e) { setToast({ err: e.message }); }
    reload();
    return null;
  };

  // ---- dragging ----
  // What letting go here would do: { item, patch } to change work, { add } to open the form filled in, or null.
  const plan = (p, over, from) => {
    if (!over) return null;
    if (p.kind === 'due') return over.day && over.day !== p.item.on ? { due: over.day } : null;
    if (p.kind === 'resize') { const end = over.day && (over.day < p.item.starts_on ? p.item.starts_on : over.day); return end && end !== p.item.ends_on ? { item: p.item, patch: { ends_on: end } } : null; }
    if (p.kind === 'crew') {
      const onto = items.find((i) => i.id === (over.block || (['timeline', 'late'].includes(view) ? over.row : null)));
      if (onto) return crewKeys(onto).includes(p.crew.key) ? null : { item: onto, patch: handTo(onto, p.crew.key, null, nameOf), onto: true };
      if (!over.day) return null;
      return { add: { starts_on: over.day, ends_on: addDays(over.day, 4), trade: view === 'trade' ? over.row : guessTrade(p.crew.about), ...(view === 'project' ? { request_id: over.row } : only.project ? { request_id: only.project } : {}), ...(p.crew.sub ? { sub_id: p.crew.id } : { employee_ids: [p.crew.id] }) } };
    }
    const i = p.item, n = over.day && from?.day ? daysBetween(from.day, over.day) : 0, patch = n ? { starts_on: addDays(i.starts_on, n), ends_on: addDays(i.ends_on, n) } : {};
    if (over.row && from?.row && over.row !== from.row) {
      if (view === 'project') Object.assign(patch, { request_id: over.row, after_id: null });
      if (view === 'crew' && !over.row.startsWith('txt:')) Object.assign(patch, handTo(i, over.row, from.row, nameOf));
    }
    return Object.keys(patch).length ? { item: i, patch } : null;
  };
  const { drag, start, chip } = useDrag((p, over, from) => {
    const x = plan(p, over, from);
    if (!x) return;
    if (x.due) { moveDue(p.item, x.due); return; }
    if (x.add) { setToast(null); setEdit(x.add); return; }
    const { item: i, patch } = x, now = { ...i, ...patch }, crewChange = 'employee_ids' in patch;
    const dates = 'starts_on' in patch || 'ends_on' in patch ? `, ${range(now.starts_on, now.ends_on)}` : '';
    const text = p.kind === 'resize' ? `${i.trade} now finishes ${nice(now.ends_on)}` : patch.request_id ? `${i.trade} moved to ${proj(patch.request_id)}${dates}` : crewChange ? `${i.trade}: ${now.who || 'nobody picked yet'}${dates}` : `${i.trade} moved to ${range(now.starts_on, now.ends_on)}`;
    const list = [{ item: i, patch }, ...(patch.request_id ? items.filter((o) => o.after_id === i.id).map((o) => ({ item: o, patch: { after_id: null } })) : [])];
    change(list, text, crewChange || patch.request_id ? { join: [now.request_id, i.trade, subs.find((s) => s.id === now.sub_id), people.filter((e) => (now.employee_ids || []).includes(e.id))] } : {});
  });
  const would = drag && plan(drag.payload, drag.over, drag.from);
  const after = would?.item ? { ...would.item, ...would.patch } : would?.add || null;
  const dragging = drag?.payload.item?.id;
  const dropOn = would?.onto ? 'block:' + would.item.id : would ? drag.over.row : null;
  const ghost = after && !would.onto && drag.over.row ? { ...after, row: would.add || (view === 'project' || view === 'crew') ? drag.over.row : drag.from.row } : null;
  const lit = (d) => !!drag && !!would && !would.onto && (would.due ? would.due === d : after && onDay(after, d));
  const saying = !drag ? '' : would?.due ? nice(would.due) : would?.onto ? `Add to ${would.item.trade}${solo ? '' : ` at ${proj(would.item.request_id)}`}` : would?.add ? `Start ${nice(would.add.starts_on)}`
    : would ? [would.patch.request_id && proj(would.patch.request_id), 'employee_ids' in would.patch && (after.who || 'Nobody'), range(after.starts_on, after.ends_on)].filter(Boolean).join(' · ') : 'Drop on the schedule';

  // ---- what each view shows ----
  const pick = (i) => { setToast(null); setEdit(i); };
  const add = projects.length ? (x) => pick({ ...(only.project ? { request_id: only.project } : {}), ...x }) : null;
  const go = (v) => { setView(v); try { localStorage.setItem(KEY, v); } catch { /* ignore */ } };
  const label = (i) => ({ trade: [solo ? i.task || i.trade : proj(i.request_id), i.who], project: [i.trade, i.who], crew: solo ? [i.trade, i.task] : [proj(i.request_id), i.trade], timeline: [i.who || 'Nobody picked yet'], late: [i.who || 'Nobody picked yet'] }[view] || (solo ? [i.trade, i.who] : [i.trade, proj(i.request_id), i.who])).filter(Boolean).join(' · ');
  const line = (i, more) => ({ key: i.id, label: i.trade, color: tradeColor(i.trade), sub: more, items: [i] });
  const byStart = (a, b) => a.starts_on.localeCompare(b.starts_on) || a.trade.localeCompare(b.trade);
  const rows = () => {
    if (view === 'trade') return trades.map((t) => ({ key: t, label: t, color: tradeColor(t), items: show.filter((i) => i.trade === t) })).filter((r) => r.items.length || (only.trade ? r.key === only.trade : !on && CORE_TRADES.includes(r.key)));
    if (view === 'project') return projects.filter((p) => !only.project || p.id === only.project).map((p) => ({ key: p.id, label: p.label, href: `#/project/${p.id}?tab=schedule`, sub: p.starts_on || p.ends_on ? `${nice(p.starts_on) || '?'} to ${nice(p.ends_on) || '?'}` : 'No dates set', span: p.starts_on && p.ends_on ? [p.starts_on, p.ends_on] : null, items: show.filter((i) => i.request_id === p.id) }));
    if (view === 'crew') {
      const has = (k) => show.filter((i) => crewKeys(i).includes(k));
      const list = crew.filter((c) => !only.crew || c.key === only.crew).map((c) => ({ key: c.key, label: c.name, sub: c.about, items: has(c.key), free: true }));
      const gone = [...new Set(show.flatMap(crewKeys))].filter((k) => k !== 'none' && !crew.some((c) => c.key === k)).map((k) => ({ key: k, label: k.startsWith('txt:') ? k.slice(4) : nameOf(k) || 'Someone removed', sub: 'Not on your list now', items: has(k) }));
      const none = has('none');
      return [...(none.length ? [{ key: 'none', label: 'Nobody picked yet', sub: 'Drag onto a name', items: none }] : []), ...list.filter((r) => r.items.length), ...gone, ...(everyone || drag ? list.filter((r) => !r.items.length && (everyone || r.key === drag?.from?.row)) : [])];
    }
    const wait = (i) => [i.task, i.after_id && items.some((o) => o.id === i.after_id) ? `after ${items.find((o) => o.id === i.after_id).trade}` : ''].filter(Boolean).join(' · ') || i.who;
    if (view === 'late') return show.filter(behind).sort(byStart).map((i) => line(i, solo ? i.who : proj(i.request_id)));
    return projects.flatMap((p) => { const mine = show.filter((i) => i.request_id === p.id).sort(byStart); return mine.length ? [...(solo ? [] : [{ key: 'h' + p.id, head: true, label: p.label, href: `#/project/${p.id}?tab=schedule` }]), ...mine.map((i) => line(i, wait(i)))] : []; });
  };
  const free = view === 'crew' && !only.crew ? crew.filter((c) => !show.some((i) => crewKeys(i).includes(c.key))).length : 0;
  const isLine = ['trade', 'project', 'crew', 'timeline', 'late'].includes(view);
  const scale = scaleFor(zoom, at);
  const card = (i, text) => <Block key={i.id} i={i} text={text || label(i)} warn={warn(i)} start={start} onPick={pick} dragging={dragging} dropOn={dropOn} />;
  const dueCard = (x) => <Due key={x.id} x={x} name={solo ? '' : proj(x.request_id)} today={today} start={start} dragging={dragging} />;
  const span = isLine ? [scale.from, addDays(scale.from, scale.days - 1)] : zoom === 'day' ? [at, at] : zoom === 'week' ? (view === 'now' ? [at, addDays(at, 6)] : [monday(at), addDays(monday(at), 6)]) : view === 'now' ? [at, addDays(at, 27)] : null;
  const move = (dir) => setAt(isLine ? (zoom === 'month' ? addMonths(at, dir) : addDays(at, dir * (zoom === 'day' ? 7 : 14))) : zoom === 'month' ? (view === 'now' ? addDays(at, dir * 28) : addMonths(at, dir)) : addDays(at, dir * (zoom === 'day' ? 1 : 7)));
  const openDay = (d) => { setAt(d); setZooms({ ...zooms, [view]: 'day' }); };
  const reasons = (i) => {
    const r = real[i.id], o = booked[i.id]?.[0];
    return [r.late > 0 && `${plural(r.late, 'day')} past its finish date and not marked done`, r.slip > 0 && `Gets pushed ${plural(r.slip, 'day')} to ${nice(r.starts)}, waiting on ${r.after?.trade}`,
      o && `${i.who || 'Crew'} booked twice: also at ${proj(o.request_id) || 'another project'} ${range(o.starts_on, o.ends_on)}`, notStarted(i) && `Should have started ${nice(i.starts_on)}`].filter(Boolean).join('. ');
  };
  const pushed = show.filter((i) => real[i.id].slip > 0);
  const dated = showDue.filter((x) => x.on), undated = showDue.filter((x) => !x.on), overdue = dated.filter((x) => x.on < today).sort((a, b) => a.on.localeCompare(b.on));

  return (<div className="board">
    {edit && <Popup onClose={() => setEdit(null)}><TradeForm key={edit.id || 'new'} item={edit} projects={projects} items={items} subs={subs} people={people} onCancel={() => setEdit(null)} onDone={() => { setEdit(null); reload(); }} /></Popup>}
    <div className="tabs viewtabs" role="group" aria-label="Ways to see the schedule">
      {VIEWS.filter(([k]) => !solo || k !== 'project').map(([k, l]) => <button key={k} type="button" className={'btn sm' + (view === k ? '' : ' alt')} aria-pressed={view === k} onClick={() => go(k)}>{l}{k === 'late' && trouble.length ? <em>{trouble.length}</em> : null}</button>)}</div>
    <div className="spread tl-tools">
      <div className="btns" style={{ margin: 0 }}>
        <div className="tabs" role="group" aria-label="Zoom">{ZOOMS.map(([k, l]) => <button key={k} type="button" className={'btn sm' + (zoom === k ? '' : ' alt')} aria-pressed={zoom === k} onClick={() => setZooms({ ...zooms, [view]: k })}>{l}</button>)}</div>
        <button type="button" className="btn sm alt" aria-label="Earlier" onClick={() => move(-1)}>‹</button>
        <button type="button" className="btn sm alt" onClick={() => setAt(today)}>Today</button>
        <button type="button" className="btn sm alt" aria-label="Later" onClick={() => move(1)}>›</button>
        <b className="tl-range">{span ? range(...span) : new Date(at + 'T12:00:00').toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}</b>
      </div>
      <div className="btns" style={{ margin: 0 }}>
        <button type="button" className="btn sm alt" aria-expanded={filters} onClick={() => setFilters(!filters)}>Filter{on ? ` (${on})` : ''}</button>
        <button type="button" className="btn sm" disabled={!add} onClick={() => add({})}>+ Add crew</button></div>
    </div>
    {filters && <div className="tl-filters">
      {!solo && <select aria-label="Only this project" value={only.project} onChange={(e) => setOnly({ ...only, project: e.target.value })}><option value="">All projects</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</select>}
      <select aria-label="Only this trade" value={only.trade} onChange={(e) => setOnly({ ...only, trade: e.target.value })}><option value="">All trades</option>{trades.map((t) => <option key={t}>{t}</option>)}</select>
      {view !== 'deadlines' && <select aria-label="Only this person or sub" value={only.crew} onChange={(e) => setOnly({ ...only, crew: e.target.value })}><option value="">Everyone</option>{crew.map((c) => <option key={c.key} value={c.key}>{c.name}</option>)}</select>}
      {on > 0 && <button type="button" className="btn sm alt" onClick={() => setOnly({ project: '', trade: '', crew: '' })}>Show all</button>}</div>}
    {view !== 'late' && trouble.length > 0 && <div className="cwarn tl-trouble" role="status">⚠ {plural(trouble.length, 'crew booking')} late, pushed or double-booked. <button type="button" className="link" onClick={() => go('late')}>See what's behind</button></div>}

    {view === 'deadlines' ? (undated.length > 0 || overdue.length > 0) && <div className="tray">
      {overdue.length > 0 && <div><b>Past due</b><div className="traylist">{overdue.map((x) => dueCard(x))}</div></div>}
      {undated.length > 0 && <div><b>Needs a date</b><div className="traylist">{undated.map((x) => dueCard(x))}</div></div>}</div>
      : crew.length > 0 && projects.length > 0 && <div className="tray" aria-label="Crew"><b>Drag a name onto the schedule</b><div className="traylist">{crew.map((c) => (
        <button key={c.key} type="button" className={'traychip' + (drag?.payload.crew?.key === c.key ? ' lifted' : '')} onPointerDown={(e) => start(e, { kind: 'crew', crew: c })} onClick={() => add({ trade: guessTrade(c.about), ...(c.sub ? { sub_id: c.id } : { employee_ids: [c.id] }) })}>{c.name}<small>{c.sub ? 'Sub' : 'Crew'}</small></button>))}</div></div>}

    <p className="small muted tl-help">{help} <span className="touchonly">On a phone, press and hold first.</span></p>

    {view === 'late' && (!show.some(behind) ? <div className="card soft"><b>Nothing is behind.</b> Late, pushed and double-booked work shows up here.</div> : <div className="card">
      {pushed.length > 1 && <div className="btns" style={{ marginTop: 0 }}><button type="button" className="btn sm" onClick={() => change(pushed.map((i) => ({ item: i, patch: toReal(i) })), `Moved ${pushed.length} bookings to their new dates`, { push: false })}>Move all {pushed.length} pushed bookings</button></div>}
      <ul className="reclist" style={{ marginTop: 0 }}>{show.filter(behind).sort(byStart).map((i) => (
        <li key={i.id} className={real[i.id].late > 0 ? 'tone-bad' : 'tone-wait'}><div className="rec-main"><strong>{i.trade}{solo ? '' : ` at ${proj(i.request_id)}`}</strong><div className="small">{reasons(i)}.</div></div>
          <div className="rec-side">{real[i.id].slip > 0 && <button type="button" className="btn sm" onClick={() => change([{ item: i, patch: toReal(i) }], `${i.trade} moved to ${nice(real[i.id].starts)}`)}>Move to {nice(real[i.id].starts)}</button>}
            {real[i.id].late > 0 && <button type="button" className="btn sm" onClick={() => change([{ item: i, patch: { status: 'done' } }], `${i.trade} marked done`)}>Mark done</button>}
            {notStarted(i) && <button type="button" className="btn sm" onClick={() => change([{ item: i, patch: { status: 'working' } }], `${i.trade} marked as started`)}>Mark started</button>}
            <button type="button" className="btn sm alt" onClick={() => pick(i)}>Change</button></div></li>))}</ul></div>)}

    {isLine && (view !== 'late' || show.some(behind)) && <Timeline rows={rows()} scale={scale} today={today} real={real} booked={booked} labelOf={label} onPick={pick} start={start} dragging={dragging} ghost={ghost} dropOn={dropOn} showReal={['timeline', 'late'].includes(view)}
      onAdd={add && ['trade', 'project', 'crew'].includes(view) ? (k) => add(view === 'trade' ? { trade: k } : view === 'project' ? { request_id: k } : k.startsWith('sub:') ? { sub_id: k.slice(4) } : k.startsWith('emp:') ? { employee_ids: [k.slice(4)] } : {}) : null} />}
    {view === 'timeline' && !show.length && <p className="muted">No work booked yet.</p>}
    {free > 0 && <button type="button" className="link" onClick={() => setEveryone(!everyone)}>{everyone ? 'Hide' : 'Show'} the {free} with nothing booked</button>}

    {view === 'calendar' && <Calendar zoom={zoom} at={at} today={today} lit={lit} onDay={openDay} onAdd={add && ((d) => add({ starts_on: d, ends_on: addDays(d, 4) }))} of={(d) => show.filter((i) => onDay(i, d)).sort(byStart).map((i) => card(i))} />}
    {view === 'deadlines' && <Calendar zoom={zoom} at={at} today={today} lit={lit} onDay={openDay} of={(d) => dated.filter((x) => x.on === d).map((x) => dueCard(x))} />}
    {view === 'now' && <div className="daylist">{daysFrom(at, { day: 1, week: 7, month: 28 }[zoom]).map((d) => {
      const here = show.filter((i) => onDay(i, d) && i.status !== 'done');
      return (
        <section key={d} data-day={d} className={'dayrow' + (lit(d) ? ' lit' : '') + (d === today ? ' now' : '')} aria-label={`${weekday(d, 'long')}, ${nice(d)}`}>
          <h3>{d === today ? 'Today' : weekday(d, 'long')}<small>{nice(d)}</small></h3>
          <div>{!here.length ? <span className="muted small">Nobody booked</span> : projects.filter((p) => here.some((i) => i.request_id === p.id)).map((p) => (
            <div key={p.id} className="daysite">{!solo && <a href={`#/project/${p.id}`}><b>{p.label}</b></a>}<div>{here.filter((i) => i.request_id === p.id).sort(byStart).map((i) => card(i, `${i.trade} · ${i.who || 'nobody picked yet'}`))}</div></div>))}</div>
        </section>);
    })}</div>}

    {drag && <div ref={chip} className="dragchip" aria-hidden="true"><b>{drag.payload.crew?.name || drag.payload.item.trade || drag.payload.item.what}</b>{saying}</div>}
    {toast && <div className={'tl-toast' + (toast.err ? ' bad' : '')} role="status">
      <span>{toast.err ? `That didn't save: ${toast.err}` : toast.text}{toast.pushed?.length ? `. ${plural(toast.pushed.length, 'booking')} after it ${toast.pushed.length === 1 ? 'has' : 'have'} to move too.` : ''}</span>
      {toast.pushed?.length > 0 && <button type="button" onClick={() => change(toast.pushed, `Moved ${toast.pushed.map((x) => `${x.item.trade} to ${nice(x.patch.starts_on)}`).join(', ')}`, { before: toast.undo, joinedBefore: toast.joined, push: false })}>Move them too</button>}
      {toast.undo && <button type="button" onClick={undoLast}>Undo</button>}
      <button type="button" aria-label="Close" onClick={() => setToast(null)}>✕</button></div>}
  </div>);
}
