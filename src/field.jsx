// Field app for employees (their HR page, #/ when they sign in): "My jobs" lists only the projects the office put
// them on (project_crew), with the address, tap-to-navigate and the customer's number. "On my way" saves where they
// are, works out an arrival time, and emails the owner and the customer (rpc on_my_way + notify function). On the day
// a job is scheduled they tap "On my way" before they can clock in to it. SQL: supabase/migrations/20261216_field_app.sql.
import React, { useEffect, useState } from 'react';
import { sb, telHref, smsHref, fmtDateTime } from './lib.js';
import { crowMiles } from './map.jsx';
import { TimeClock, where } from './payroll.jsx';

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
  const loadClock = () => sb.rpc('my_clock').then(({ data, error }) => setClock(error ? null : data));
  const loadJobs = () => sb.rpc('my_jobs').then(({ data, error }) => setJobs(error ? null : (data || [])));
  const reload = () => Promise.all([loadClock(), loadJobs()]);
  useEffect(() => { reload(); }, []);
  return (<>
    {jobs && <MyJobs jobs={jobs} clock={clock} reload={reload} />}
    {clock && <TimeClock data={clock} reload={reload} jobs={jobs} />}
  </>);
}

function MyJobs({ jobs, clock, reload }) {
  return (
    <div className="card" id="my-jobs">
      <h2 style={{ marginTop: 0 }}>My jobs</h2>
      {!jobs.length ? <p className="small muted" style={{ margin: 0 }}>You're not on any jobs right now. The office adds you from the project page.</p>
        : jobs.map((j) => <JobRow key={j.id} j={j} clock={clock} reload={reload} />)}
    </div>);
}

function JobRow({ j, clock, reload }) {
  const [step, setStep] = useState(null);   // null | { eta, at } while picking the arrival time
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
  const clockIn = async () => {
    setBusy(true); setErr('');
    const at = await where();
    const { error } = await sb.rpc('clock_in', { p_request: j.id, p_lat: at.lat ?? null, p_lng: at.lng ?? null });
    setBusy(false);
    if (error) setErr(error.message); else reload();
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
        {addressOf(j) || j.lat != null ? <a className="btn sm alt" href={appleHref(j)} target="_blank" rel="noreferrer">Apple Maps</a> : null}
        {j.phone && <a className="btn sm alt" href={telHref(j.phone)}>Call {first || 'customer'}</a>}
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
              {!clockedElsewhere && <button className="btn" disabled={busy} onClick={clockIn}>{busy ? 'Working…' : "I'm here: clock in"}</button>}
              {j.phone && <a className="btn alt" href={smsHref(j.phone, custText)}>Text {first || 'customer'} too</a>}
              <button className="btn sm alt" disabled={busy} onClick={start}>New arrival time</button>
            </div>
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
