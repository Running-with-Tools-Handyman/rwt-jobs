// Schedule (#/schedule?week=YYYY-MM-DD): every scheduled job for one week on one screen, by day,
// with who is on it (project crew and the sub). Drag a job to another day to move it (computer), or
// use "Move" on a phone. Moving keeps the time of day and the length of the job; the database then
// emails the customer the new date and sends the sub a new work order, the same as scheduling by hand.
import React, { useEffect, useMemo, useState } from 'react';
import { sb } from './lib.js';
import { Page, q } from './owner.jsx';
import { bigProjects } from './division.js';

const TZ = 'America/New_York';
const todayET = () => new Date().toLocaleDateString('en-CA', { timeZone: TZ });
const DAY = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export const dayKey = (v) => new Date(v).toLocaleDateString('en-CA', { timeZone: TZ });
const addDays = (d, n) => { const x = new Date(d + 'T12:00:00'); x.setDate(x.getDate() + n); return x.toLocaleDateString('en-CA'); };
export const mondayOf = (d) => { const x = new Date(d + 'T12:00:00'); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x.toLocaleDateString('en-CA'); };
const short = (d) => new Date(d + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
const time = (v) => new Date(v).toLocaleTimeString('en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit' });
const daysBetween = (a, b) => Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 86400000);

// Same wall-clock time, n days later (the browser's time zone, which is Eastern for the office).
export function shiftDays(ts, n) {
  if (!ts) return ts;
  const d = new Date(ts); d.setDate(d.getDate() + n); return d.toISOString();
}

// Which of the week's days a job shows on: every day from its start to its end.
export function jobDays(j, days) {
  const s = dayKey(j.scheduled_start), e = j.scheduled_end ? dayKey(j.scheduled_end) : s;
  return days.filter((d) => d >= s && d <= (e < s ? s : e));
}

const weekFromHash = () => {
  const w = new URLSearchParams(window.location.hash.split('?')[1] || '').get('week');
  return mondayOf(/^\d{4}-\d{2}-\d{2}$/.test(w || '') ? w : todayET());
};

export function Schedule() {
  const [week, setWeek] = useState(weekFromHash);
  const [d, setD] = useState({ loading: true });
  const [who, setWho] = useState('');
  const [drag, setDrag] = useState(null);
  const [move, setMove] = useState(null);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(week, i)), [week]);
  const today = todayET();

  const load = async () => {
    try {
      // jobs that start before the week ends and end (or start) after it begins
      const from = new Date(addDays(week, -1) + 'T00:00:00').toISOString(), to = new Date(addDays(week, 8) + 'T00:00:00').toISOString();
      const [big, jobs, ready] = await Promise.all([
        bigProjects(),   // large commercial projects are on their own schedule (#/commercial/schedule)
        q(sb.from('jobs').select('id, request_id, status, scheduled_start, scheduled_end, sub_id, subcontractors(name), requests(number, work_types, customers(name), properties(address, town), project_crew(name, employee_id, sub_id))')
          .not('scheduled_start', 'is', null).neq('status', 'cancelled').lt('scheduled_start', to)
          .or(`scheduled_end.gte.${from},and(scheduled_end.is.null,scheduled_start.gte.${from})`).order('scheduled_start').limit(500)),
        q(sb.from('requests').select('id, number, work_types, customers(name), properties(town), jobs(id, status, scheduled_start)').eq('status', 'approved').order('created_at').limit(100)),
      ]);
      // Approved time off this week (empty if the crew-hours setup hasn't been run).
      const { data: off } = await sb.from('time_off_requests').select('id, starts, ends, kind, employees(first_name, preferred_name, last_name)')
        .eq('status', 'approved').lte('starts', addDays(week, 6)).gte('ends', week);
      setD({ jobs: jobs.filter((j) => !big[j.request_id]), off: off || [], ready: ready.filter((r) => !big[r.id] && !(r.jobs || []).some((j) => j.scheduled_start && j.status !== 'cancelled')) });
    } catch (e) { setD({ error: e.message }); }
  };
  useEffect(() => { setD((x) => ({ ...x, loading: true })); load(); window.history.replaceState(null, '', `#/schedule?week=${week}`); }, [week]);

  const people = (j) => {
    const crew = (j.requests?.project_crew || []).map((c) => c.name).filter(Boolean);
    if (j.subcontractors?.name && !crew.includes(j.subcontractors.name)) crew.push(j.subcontractors.name);
    return crew;
  };
  const everyone = useMemo(() => [...new Set((d.jobs || []).flatMap(people))].sort(), [d.jobs]);
  const shown = (d.jobs || []).filter((j) => !who || (who === '-' ? !people(j).length : people(j).includes(who)));

  const doMove = async (j, toDay) => {
    const from = dayKey(j.scheduled_start), n = daysBetween(from, toDay);
    if (!n) return;
    if (j.status !== 'scheduled') return setErr(`Job #${j.requests?.number} is ${j.status.replace('_', ' ')}, so it can't be moved here. Open the project to change it.`);
    const label = new Date(toDay + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
    if (!window.confirm(`Move job #${j.requests?.number} to ${label}? The customer${j.sub_id ? ' and the sub' : ''} will get an email with the new date.`)) return;
    setErr(''); setMsg('');
    try {
      await q(sb.from('jobs').update({ scheduled_start: shiftDays(j.scheduled_start, n), scheduled_end: shiftDays(j.scheduled_end, n) }).eq('id', j.id));
      await sb.from('activity').insert({ request_id: j.request_id, actor: 'owner', event: 'Job moved on the schedule', detail: `${short(from)} → ${short(toDay)}` });
      setMsg(`Job #${j.requests?.number} moved to ${label}.`); setMove(null); load();
    } catch (e) { setErr(e.message); }
  };

  return (
    <Page>
      <div className="spread"><h1 style={{ margin: 0 }}>Schedule</h1>
        <span className="btns" style={{ margin: 0 }}>
          <button className="btn sm alt" aria-label="Previous week" onClick={() => setWeek(addDays(week, -7))}>‹ Prev</button>
          <button className="btn sm alt" onClick={() => setWeek(mondayOf(today))}>This week</button>
          <button className="btn sm alt" aria-label="Next week" onClick={() => setWeek(addDays(week, 7))}>Next ›</button>
        </span></div>
      <p className="small muted">Week of {short(days[0])} to {short(days[6])}. Drag a job to another day to move it, or tap Move on a phone. Moving a job emails the customer (and the sub) the new date.</p>
      {everyone.length > 0 && <div style={{ maxWidth: 280 }}><label>Show</label><select aria-label="Show jobs for" value={who} onChange={(e) => setWho(e.target.value)}>
        <option value="">Everyone</option>{everyone.map((p) => <option key={p} value={p}>{p}</option>)}<option value="-">Nobody assigned yet</option></select></div>}
      {err && <div className="err">{err}</div>}
      {msg && <div className="ok">{msg}</div>}
      {d.error ? <div className="err">{d.error}</div> : d.loading && !d.jobs ? <p>Loading…</p> : (<>
        <div className="sched" role="table" aria-label="Week schedule">
          {days.map((day, i) => {
            const list = shown.filter((j) => jobDays(j, days).includes(day));
            return (
              <div key={day} role="rowgroup" className={`sched-day${day === today ? ' today' : ''}${drag ? ' droppable' : ''}`}
                onDragOver={(e) => { if (drag) e.preventDefault(); }}
                onDrop={(e) => { e.preventDefault(); const j = drag; setDrag(null); if (j) doMove(j, day); }}>
                <div className="sched-head" role="columnheader"><strong>{DAY[i]}</strong> <span className="small muted">{short(day)}</span></div>
                {(d.off || []).filter((t) => t.starts <= day && t.ends >= day).map((t) => (
                  <div key={t.id} className="sched-off">Off: {t.employees ? `${t.employees.preferred_name || t.employees.first_name} ${t.employees.last_name || ''}`.trim() : 'someone'} ({t.kind})</div>))}
                {!list.length && <div className="small muted sched-empty">Nothing</div>}
                {list.map((j) => {
                  const crew = people(j), first = dayKey(j.scheduled_start) === day;
                  return (
                    <div key={j.id} role="row" className={`sched-job s-${j.status}`} draggable={j.status === 'scheduled'}
                      onDragStart={() => setDrag(j)} onDragEnd={() => setDrag(null)}>
                      <a href={`#/project/${j.request_id}`}><strong>#{j.requests?.number}</strong> {j.requests?.customers?.name || ''}</a>
                      <div className="small">{first ? time(j.scheduled_start) : 'continues'}{j.requests?.properties?.town ? ` · ${j.requests.properties.town}` : ''}</div>
                      {(j.requests?.work_types || []).length > 0 && <div className="small muted">{j.requests.work_types.join(', ')}</div>}
                      <div className="small">{crew.length ? crew.join(', ') : <em className="muted">Nobody assigned</em>}</div>
                      {j.status !== 'scheduled' && <div className="small muted">{j.status.replace('_', ' ')}</div>}
                      {j.status === 'scheduled' && first && (move?.id === j.id
                        ? <div><input type="date" aria-label={`New day for job ${j.requests?.number}`} value={move.day} onChange={(e) => setMove({ ...move, day: e.target.value })} /> <button className="btn sm" disabled={!move.day || move.day === day} onClick={() => doMove(j, move.day)}>Move it</button> <button className="link small" onClick={() => setMove(null)}>cancel</button></div>
                        : <button className="link small" onClick={() => setMove({ id: j.id, day })}>Move</button>)}
                    </div>);
                })}
              </div>);
          })}
        </div>
        <h2>Ready to schedule</h2>
        {!(d.ready || []).length ? <p className="small muted">No signed jobs are waiting for a date.</p>
          : <div className="card">{d.ready.map((r) => <div key={r.id} className="trow spread"><a href={`#/project/${r.id}`}><strong>#{r.number}</strong> {r.customers?.name || ''}{r.properties?.town ? ` · ${r.properties.town}` : ''}</a><span className="small muted">{(r.work_types || []).join(', ')}</span></div>)}</div>}
      </>)}
    </Page>);
}
