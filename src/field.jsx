// Field app for employees (their HR page, #/ when they sign in): "My jobs" lists only the projects the office put
// them on (project_crew), with the address, tap-to-navigate and the customer's number. "On my way" saves where they
// are, works out an arrival time, and emails the owner and the customer (rpc on_my_way + notify function). On the day
// a job is scheduled they tap "On my way" before they can clock in to it. "My schedule" shows their visits day by day,
// and each project has a tracker (#/job/<request id>) with progress, visits, crew, materials, approved changes,
// daily reports and photos, never any money. Clock-in is only to a project they're assigned to.
// Clocking in far from the job asks for a reason, clocking out offers an end-of-day report with photos, and the
// page also has last week's hours to confirm and time-off requests (src/crew.jsx).
// SQL: supabase/migrations/20261216_field_app.sql, 20261216_field_app_schedule.sql and 20261219_crew_hours.sql.
import React, { useEffect, useState } from 'react';
import { sb, telHref, smsHref, fmtDate, fmtDateTime, STATUS_LABEL } from './lib.js';
import { isApple } from './platform.jsx';
import { NavRow } from './nav.jsx';
import { crowMiles } from './map.jsx';
import { TimeClock, where } from './payroll.jsx';
import { FarPrompt, MyWeekHours, MyTimeOff } from './crew.jsx';
import { openFile } from './commercial_parts.jsx';
import { feetFrom, tooFar } from './hours_review.js';

const fmtTime = (iso) => (iso ? new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : '');
const ETAS = [10, 15, 20, 30, 45, 60, 90];
const addressOf = (j) => [j.address, j.town, [j.state, j.zip].filter(Boolean).join(' ')].filter(Boolean).join(', ');
// Directions open in Google Maps (the app if it's installed, the website if not). The pin beats the address when the customer dropped one.
export const directionsHref = (j) => `https://www.google.com/maps/dir/?api=1&destination=${j.lat != null && j.lng != null ? `${j.lat},${j.lng}` : encodeURIComponent(addressOf(j))}`;
const appleHref = (j) => `https://maps.apple.com/?daddr=${j.lat != null && j.lng != null ? `${j.lat},${j.lng}` : encodeURIComponent(addressOf(j))}`;

// Straight-line miles, times 1.4 for roads, at about 35 mph, plus a couple of minutes to get going; rounded up to 5.
export function guessEta(from, job) {
  const miles = crowMiles(from, job.lat != null ? { lat: job.lat, lng: job.lng } : null);
  if (miles == null) return 20;
  return Math.min(180, Math.max(5, Math.ceil(((miles * 1.4) / 35 * 60 + 2) / 5) * 5));
}

export function FieldDay() {
  const [clock, setClock] = useState(null);
  const [jobs, setJobs] = useState(null);
  // Feet from the job before a clock-in needs a reason (0 = off); null = the crew-hours setup isn't on the database yet.
  const [limit, setLimit] = useState(null);
  const loadClock = () => sb.rpc('my_clock').then(({ data, error }) => setClock(error ? null : data));
  const loadJobs = () => sb.rpc('my_jobs').then(({ data, error }) => setJobs(error ? null : (data || [])));
  const reload = () => Promise.all([loadClock(), loadJobs()]);
  useEffect(() => { reload(); sb.rpc('my_geofence_feet').then(({ data, error }) => setLimit(error || data == null ? null : Number(data))); }, []);
  return (<>
    <MySchedule />
    {jobs && <MyJobs jobs={jobs} clock={clock} reload={reload} limit={limit} />}
    {clock && <TimeClock data={clock} reload={reload} jobs={jobs} limit={limit} />}
    <MyWeekHours />
    <MyTimeOff />
  </>);
}

function MyJobs({ jobs, clock, reload, limit }) {
  return (
    <div className="card" id="my-jobs">
      <h2 style={{ marginTop: 0 }}>My jobs</h2>
      {!jobs.length ? <p className="small muted" style={{ margin: 0 }}>You're not on any jobs right now. The office adds you from the project page.</p>
        : jobs.map((j) => <JobRow key={j.id} j={j} clock={clock} reload={reload} limit={limit} />)}
    </div>);
}

function JobRow({ j, clock, reload, limit }) {
  const [step, setStep] = useState(null);   // null | { eta, at } while picking the arrival time
  const [far, setFar] = useState(null);     // { feet, at } when clocking in farther from the job than the limit
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const here = clock?.open?.request_id === j.id;
  const clockedElsewhere = clock?.open && !here;
  const first = String(j.customer || '').split(' ')[0];
  const start = async () => {
    setBusy(true); setErr('');
    const at = await where();
    setBusy(false);
    setStep({ eta: guessEta(at.lat != null ? at : null, j), at, guessed: at.lat != null && j.lat != null });
  };
  const send = async () => {
    setBusy(true); setErr('');
    const { error } = await sb.rpc('on_my_way', { p_request: j.id, p_eta_minutes: step.eta, p_lat: step.at.lat ?? null, p_lng: step.at.lng ?? null });
    setBusy(false);
    if (error) setErr(error.message); else { setStep(null); reload(); }
  };
  const clockIn = async (reason) => {
    setBusy(true); setErr('');
    const at = far?.at || await where();
    const feet = feetFrom(at, j);
    if (!reason && tooFar(feet, limit)) { setBusy(false); return setFar({ feet, at }); }
    const { error } = await sb.rpc('clock_in', { p_request: j.id, p_lat: at.lat ?? null, p_lng: at.lng ?? null, ...(reason ? { p_far_reason: reason } : {}) });
    setBusy(false);
    if (error) setErr(error.message); else { setFar(null); reload(); }
  };
  const custText = j.omw ? `Hi${first ? ' ' + first : ''}, this is Running With Tools Handyman. I'm on my way to ${j.address || 'you'} and should be there about ${fmtTime(j.omw.eta_at)}.` : '';
  return (
    <div className="trow fieldjob">
      <div className="spread">
        <strong>#{j.number}{(j.work || []).length ? ` · ${j.work.join(', ')}` : ''}</strong>
        {j.today ? <span className="badge solid">Today</span> : j.status === 'approved' ? <span className="badge">Needs a date</span> : null}
      </div>
      {j.starts && <div className="small">{fmtDateTime(j.starts)}{j.ends ? ` to ${fmtTime(j.ends)}` : ''}{j.role ? ` · you: ${j.role}` : ''}</div>}
      <div className="fieldaddr">{addressOf(j) || 'No address on file. Call the office.'}</div>
      <div className="btns" style={{ marginTop: 6 }}>
        {addressOf(j) || j.lat != null ? <a className="btn sm" href={directionsHref(j)} target="_blank" rel="noreferrer">Directions</a> : null}
        {isApple && (addressOf(j) || j.lat != null) ? <a className="btn sm alt" href={appleHref(j)} target="_blank" rel="noreferrer">Apple Maps</a> : null}
        {j.phone && <a className="btn sm alt" href={telHref(j.phone)}>Call {first || 'customer'}</a>}
        {j.work_order && <a className="btn sm" href={`#/w/${j.work_order}`}>Open work order</a>}
        <a className="btn sm alt" href={`#/job/${j.id}`}>Project tracker</a>
      </div>
      {(j.pin_note || j.access_notes || j.instructions || j.description) && (
        <div className="small" style={{ marginTop: 6 }}>
          {j.pin_note && <div><strong>Parking / pin:</strong> {j.pin_note}</div>}
          {j.access_notes && <div><strong>Getting in:</strong> {j.access_notes}</div>}
          {j.instructions && <div><strong>Office notes:</strong> {j.instructions}</div>}
          {j.description && <div className="muted">{j.description}</div>}
        </div>)}
      {err && <div className="err">{err}</div>}
      {here ? <p className="small" style={{ margin: '8px 0 0' }}><strong>You're clocked in here.</strong></p>
        : j.omw ? (
          <div className="card soft omw" style={{ margin: '8px 0 0' }}>
            <strong>On the way · arriving about {fmtTime(j.omw.eta_at)}</strong>
            <div className="small muted">Sent {fmtTime(j.omw.sent_at)}. The office and {first || 'the customer'} get an email (if there is one on file).</div>
            <div className="btns">
              {!clockedElsewhere && !far && <button className="btn" disabled={busy} onClick={() => clockIn()}>{busy ? 'Working…' : "I'm here: clock in"}</button>}
              {j.phone && <a className="btn alt" href={smsHref(j.phone, custText)}>Text {first || 'customer'} too</a>}
              <button className="btn sm alt" disabled={busy} onClick={start}>New arrival time</button>
            </div>
            {far && <FarPrompt feet={far.feet} busy={busy} onGo={(why) => clockIn(why)} onCancel={() => setFar(null)} />}
            {clockedElsewhere && <p className="small muted" style={{ margin: 0 }}>Clock out of your other job below before you clock in here.</p>}
          </div>)
          : !step && (
            <div className="btns">
              <button className="btn big" disabled={busy} onClick={start}>{busy ? 'Finding you…' : 'On my way'}</button>
            </div>)}
      {step && (
        <div className="card soft omw" style={{ margin: '8px 0 0' }}>
          <strong>When will you get there?</strong>
          <div className="small muted">{step.guessed ? `About ${step.eta} minutes from where you are.` : 'Pick about how long it will take.'} {first || 'The customer'} and the office get an email with the time.</div>
          <div className="chips" role="group" aria-label="Minutes away">
            {[...new Set([step.eta, ...ETAS])].sort((a, b) => a - b).map((m) => (
              <button key={m} type="button" className={`chip${m === step.eta ? ' on' : ''}`} aria-pressed={m === step.eta} onClick={() => setStep({ ...step, eta: m })}>{m} min</button>))}
          </div>
          <div className="small">Arriving about <strong>{fmtTime(new Date(Date.now() + step.eta * 60000).toISOString())}</strong></div>
          <div className="btns">
            <button className="btn big" disabled={busy} onClick={send}>{busy ? 'Sending…' : 'Send: on my way'}</button>
            <button className="btn alt" onClick={() => setStep(null)}>Cancel</button>
          </div>
        </div>)}
    </div>);
}

// ---------------- my schedule: visits on their projects, a week at a time ----------------
const dayKey = (d) => d.toLocaleDateString('en-CA');
const sameDayLabel = (d, i) => (i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }));

export function MySchedule() {
  const [list, setList] = useState(null);
  const [day, setDay] = useState(0);
  useEffect(() => { sb.rpc('my_schedule', { p_days: 7 }).then(({ data, error }) => setList(error ? null : data || [])); }, []);
  if (!list) return null;
  const days = [...Array(7)].map((_, i) => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + i); return d; });
  // A visit shows on every day it spans (multi-day jobs).
  const on = (d) => list.filter((v) => dayKey(new Date(v.starts)) <= dayKey(d) && dayKey(new Date(v.ends || v.starts)) >= dayKey(d));
  const shown = on(days[day]);
  return (
    <div className="card" id="my-schedule">
      <h2 style={{ marginTop: 0 }}>My schedule</h2>
      <div className="chips daychips" role="tablist" aria-label="Day">
        {days.map((d, i) => { const n = on(d).length; return (
          <button key={i} type="button" role="tab" aria-selected={day === i} className={`chip${day === i ? ' on' : ''}`} onClick={() => setDay(i)}>
            {sameDayLabel(d, i)}{n ? ` (${n})` : ''}</button>); })}
      </div>
      {!shown.length ? <p className="small muted" style={{ margin: '10px 0 0' }}>Nothing scheduled {day === 0 ? 'today' : 'that day'}.</p>
        : shown.map((v) => (
          <div key={v.job_id + day} className="trow schedrow">
            <div className="spread"><strong>{fmtTime(v.starts)}{v.ends ? `–${fmtTime(v.ends)}` : ''}</strong>
              {v.status === 'in_progress' ? <span className="badge">In progress</span> : null}</div>
            <div>#{v.number}{(v.work || []).length ? ` · ${v.work.join(', ')}` : ''}{v.customer ? ` · ${v.customer}` : ''}</div>
            <div className="small">{addressOf(v)}</div>
            {v.instructions && <div className="small muted">{v.instructions}</div>}
            <div className="btns" style={{ marginTop: 6 }}>
              {(addressOf(v) || v.lat != null) && <a className="btn sm" href={directionsHref(v)} target="_blank" rel="noreferrer">Directions</a>}
              {v.work_order && <a className="btn sm" href={`#/w/${v.work_order}`}>Open work order</a>}
              <a className="btn sm alt" href={`#/job/${v.request_id}`}>Project tracker</a>
            </div>
          </div>))}
    </div>);
}

// ---------------- project tracker (#/job/<request id>), employee view, no money ----------------
const MAT_LABEL = { needed: 'Need to get', ordered: 'Ordered', on_site: 'On site', installed: 'Installed' };

export function MyProject({ id }) {
  const [p, setP] = useState(undefined);
  const [urls, setUrls] = useState({});
  const [com, setCom] = useState(null);   // commercial projects only: current plans and the department schedule
  useEffect(() => { sb.rpc('my_commercial_project', { p_request: id }).then(({ data, error }) => setCom(error ? null : data)); }, [id]);
  useEffect(() => {
    sb.rpc('my_project', { p_request: id }).then(async ({ data, error }) => {
      setP(error ? null : data);
      const paths = (data?.photos || []).map((x) => x.path);
      if (paths.length) {
        const { data: signed } = await sb.storage.from('project').createSignedUrls(paths, 3600);
        setUrls(Object.fromEntries((signed || []).filter((x) => x.signedUrl).map((x) => [x.path, x.signedUrl])));
      }
    });
  }, [id]);
  if (p === undefined) return <div className="wrap">Loading…</div>;
  return (<>
    <NavRow top />
    <div className="wrap narrow tracker">
      <p className="small"><a href="#/">← My page</a></p>
      {!p ? <div className="card soft">This project isn't one of yours, or it's finished. Ask the office if you think you should see it.</div> : (<>
        <div className="spread"><h1 style={{ margin: 0 }}>#{p.number}{(p.work || []).length ? ` · ${p.work.join(', ')}` : ''}</h1>
          <span className="badge solid">{STATUS_LABEL[p.status] || p.status}</span></div>
        {p.customer && <div className="muted">{p.customer}</div>}
        <div className="card" id="tracker-progress">
          <div className="spread"><strong>Progress</strong><strong>{p.progress_pct}%</strong></div>
          <div className="pbar big" role="progressbar" aria-valuenow={p.progress_pct} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${p.progress_pct}%` }} /></div>
          {p.description && <p className="small" style={{ marginBottom: 0 }}>{p.description}</p>}
        </div>
        <div className="card fieldjob">
          <div className="fieldaddr" style={{ marginTop: 0 }}>{addressOf(p) || 'No address on file.'}</div>
          <div className="btns" style={{ marginTop: 6 }}>
            {(addressOf(p) || p.lat != null) && <a className="btn sm" href={directionsHref(p)} target="_blank" rel="noreferrer">Directions</a>}
            {p.phone && <a className="btn sm alt" href={telHref(p.phone)}>Call {String(p.customer || '').split(' ')[0] || 'customer'}</a>}
          </div>
          {p.pin_note && <div className="small"><strong>Parking / pin:</strong> {p.pin_note}</div>}
          {p.access_notes && <div className="small"><strong>Getting in:</strong> {p.access_notes}</div>}
        </div>
        {com && <>
          <Section title="Plans" id="tracker-plans" empty="No plans uploaded yet." rows={com.plans} render={(d) => (
            <div className="spread"><span><strong>{d.name}</strong><span className="small muted"> · version {d.version}, {fmtDate(d.issued_on || d.added)}</span></span><button type="button" className="btn sm" onClick={() => openFile(d.path, window.alert)}>Open</button></div>)} />
          <Section title="Who's on site when" id="tracker-trades" empty="No crews on the schedule yet." rows={com.trades} render={(t) => (
            <div><strong>{t.trade}</strong>{t.me ? ' (you)' : ''} · {fmtDate(t.starts_on)} to {fmtDate(t.ends_on)}{t.status === 'done' ? ' · done' : ''}<div className="small muted">{[t.task, t.who].filter(Boolean).join(' · ')}</div></div>)} />
        </>}
        <Section title="Schedule" id="tracker-schedule" empty="No visits on the calendar yet." rows={p.visits} render={(v) => (
          <div><strong>{fmtDateTime(v.starts)}</strong>{v.ends ? ` to ${fmtTime(v.ends)}` : ''}{v.status === 'completed' ? ' · done' : v.status === 'in_progress' ? ' · in progress' : ''}
            {v.instructions && <div className="small muted">{v.instructions}</div>}</div>)} />
        <Section title="Crew" id="tracker-crew" empty="No crew listed." rows={p.crew} render={(c) => (
          <div>{c.name}{c.me ? ' (you)' : ''}{c.role ? <span className="muted"> · {c.role}</span> : ''}{c.kind === 'sub' ? <span className="muted"> · sub</span> : ''}</div>)} />
        <Section title="Materials" id="tracker-materials" empty="No materials listed." rows={p.materials} render={(m) => (
          <div className="spread"><span>{m.item} <span className="muted">· {Number(m.qty)}{m.unit ? ' ' + m.unit : ''}{m.supplier ? ` · ${m.supplier}` : ''}</span>{m.note && <div className="small muted">{m.note}</div>}</span>
            <span className={m.status === 'needed' ? 'badge urgent' : 'badge'}>{MAT_LABEL[m.status] || m.status}</span></div>)} />
        <Section title="Approved changes" id="tracker-changes" empty="No changes to the original work." rows={p.changes} render={(x) => (
          <div><strong>Change #{x.number}: {x.title}</strong>{x.description && <div className="small">{x.description}</div>}</div>)} />
        <Section title="Daily reports" id="tracker-reports" empty="No daily reports yet." rows={p.reports} render={(r) => (
          <div><strong>{fmtDate(r.date)}</strong>{r.progress_pct != null ? <span className="muted"> · {r.progress_pct}% done</span> : ''}{r.weather ? <span className="muted"> · {r.weather}</span> : ''}
            {r.work_done && <div className="small"><strong>Done:</strong> {r.work_done}</div>}
            {r.issues && <div className="small"><strong>Issues:</strong> {r.issues}</div>}
            {r.next_steps && <div className="small"><strong>Next:</strong> {r.next_steps}</div>}
            {r.written_by && <div className="small muted">by {r.written_by}</div>}</div>)} />
        <div className="card" id="tracker-photos">
          <h2 style={{ marginTop: 0 }}>Photos</h2>
          {!p.photos.length ? <p className="small muted" style={{ margin: 0 }}>No photos yet.</p> : (
            <div className="photogrid">{p.photos.map((ph) => (
              <figure key={ph.path} style={{ margin: 0 }}>{urls[ph.path] ? <a href={urls[ph.path]} target="_blank" rel="noreferrer"><img src={urls[ph.path]} alt={ph.caption || 'Project photo'} loading="lazy" /></a> : <div className="small muted">Loading…</div>}
                <figcaption className="small muted">{ph.caption ? ph.caption + ' · ' : ''}{fmtDate(ph.taken_on)}</figcaption></figure>))}</div>)}
        </div>
      </>)}
    </div>
  </>);
}

function Section({ title, id, empty, rows, render }) {
  return (
    <div className="card" id={id}>
      <h2 style={{ marginTop: 0 }}>{title}</h2>
      {!rows.length ? <p className="small muted" style={{ margin: 0 }}>{empty}</p> : rows.map((r, i) => <div key={i} className="trow">{render(r)}</div>)}
    </div>);
}
