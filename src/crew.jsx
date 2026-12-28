// Crew hours (ideas borrowed from Workyard, Dec 19 2026). Phone side: the far-from-job prompt at clock-in, the
// end-of-day report with photos at clock-out, confirming last week's hours, and asking for time off. Office side
// (Payroll > Hours): the "Needs a look before payroll" list and time-off requests to approve or deny.
// SQL: supabase/migrations/20261219_crew_hours.sql. Rules and math: src/hours_review.js.
import React, { useEffect, useState } from 'react';
import { sb, fmtDate, todayET } from './lib.js';
import { CameraButton, webPhoto } from './platform.jsx';
import {
  reviewItems, needsAction, distanceLabel, weekdaysBetween, TIME_OFF_KIND, TIME_OFF_STATUS,
} from './hours_review.js';

const missingSetup = (msg) => /does not exist|could not find|schema cache/i.test(msg || '');
const nameOf = (e) => (e ? `${e.preferred_name || e.first_name || ''} ${e.last_name || ''}`.trim() : 'Former employee');
const range = (a, b) => (a === b ? fmtDate(a) : `${fmtDate(a)} to ${fmtDate(b)}`);
const short = (d) => new Date(d + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });

// ---------------- phone: clocking in far from the job ----------------
export function FarPrompt({ feet, busy, onGo, onCancel }) {
  const [why, setWhy] = useState('');
  return (
    <div className="card soft farcheck" role="alert" style={{ margin: '8px 0 0' }}>
      <strong>You're about {distanceLabel(feet)} from this job.</strong>
      <div className="small">If you're at the job, your phone's location may be off. Otherwise the office will see where you clocked in, so tell them why (picking up materials, at the supply house…).</div>
      <label>Why are you clocking in here?</label>
      <input aria-label="Why are you clocking in here" value={why} onChange={(e) => setWhy(e.target.value)} placeholder="Getting lumber at Lowe's for this job" />
      <div className="btns">
        <button className="btn" disabled={busy || !why.trim()} onClick={() => onGo(why.trim())}>{busy ? 'Working…' : 'Clock in anyway'}</button>
        <button className="btn alt" disabled={busy} onClick={onCancel}>Cancel</button>
      </div>
    </div>);
}

// ---------------- phone: wrap up the day at clock-out ----------------
// Clocks out first (that matters most), then uploads photos and files the report. If the report fails, they
// stay clocked out and can send it again.
export function WrapUp({ requestId, jobLabel, note, where, onDone, onCancel }) {
  const [f, setF] = useState({ work: '', issues: '', next: '' });
  const [files, setFiles] = useState([]);
  const [out, setOut] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const finish = async (send) => {
    setBusy(true); setErr('');
    let clockedOut = out;
    try {
      if (!clockedOut) {
        const at = await where();
        const { error } = await sb.rpc('clock_out', { p_lat: at.lat ?? null, p_lng: at.lng ?? null, p_note: note || null });
        if (error) throw error;
        clockedOut = true; setOut(true);
      }
      let sent = false;
      if (send && (f.work.trim() || files.length)) {
        const photos = [];
        for (const [i, picked] of files.entries()) {
          const file = await webPhoto(picked);
          const path = `${requestId}/photo-crew-${Date.now()}-${i}-${file.name.replace(/[^\w.-]+/g, '_').slice(-60)}`;
          const { error } = await sb.storage.from('project').upload(path, file, { contentType: file.type || 'image/jpeg' });
          if (error) throw error;
          photos.push({ path });
        }
        const { error } = await sb.rpc('crew_daily_report', { p_request: requestId, p_work_done: f.work, p_issues: f.issues || null, p_next_steps: f.next || null, p_photos: photos });
        if (error) throw error;
        sent = true;
      }
      setBusy(false);
      onDone(sent ? 'Clocked out. Your report and photos went to the office.' : 'Clocked out.');
    } catch (e) {
      setBusy(false);
      setErr(clockedOut ? `You're clocked out, but the report didn't send: ${e.message} Try again.` : e.message);
      if (clockedOut) onDone(null);
    }
  };
  const canSend = f.work.trim() || files.length;
  return (
    <div className="wrapup" id="wrap-up">
      <h3 style={{ margin: '0 0 4px' }}>Wrap up the day{jobLabel ? ` · ${jobLabel}` : ''}</h3>
      <p className="small muted" style={{ marginTop: 0 }}>A few words and a photo or two help the office keep the customer posted. No need to list your hours: the clock has them.</p>
      {err && <div className="err">{err}</div>}
      <label>What got done today?</label>
      <textarea aria-label="What got done today" rows={3} value={f.work} onChange={(e) => setF({ ...f, work: e.target.value })} placeholder="Hung and taped the drywall in the hall" />
      <label>Any problems?</label>
      <textarea aria-label="Any problems" rows={2} value={f.issues} onChange={(e) => setF({ ...f, issues: e.target.value })} placeholder="Found a soft spot in the subfloor" />
      <label>What's next?</label>
      <input aria-label="What's next" value={f.next} onChange={(e) => setF({ ...f, next: e.target.value })} placeholder="Mud second coat tomorrow" />
      <label className="btn sm alt" style={{ marginTop: 10 }}>
        {files.length ? `${files.length} photo${files.length > 1 ? 's' : ''} picked` : 'Add photos'}
        <input type="file" accept="image/*" multiple hidden aria-label="Add photos" onChange={(e) => setFiles([...e.target.files].slice(0, 12))} />
      </label>{' '}
      <CameraButton onFiles={(more) => setFiles((had) => [...had, ...more].slice(0, 12))} style={{ marginTop: 10 }} />
      <div className="btns">
        <button className="btn big danger" disabled={busy || !canSend} onClick={() => finish(true)}>{busy ? 'Working…' : out ? 'Send the report' : 'Clock out and send report'}</button>
        <button className="btn alt" disabled={busy} onClick={() => (out ? onCancel() : finish(false))}>{out ? 'Skip the report' : 'Clock out, no report'}</button>
        {!out && <button className="btn sm alt" disabled={busy} onClick={onCancel}>Back</button>}
      </div>
    </div>);
}

// ---------------- phone: confirm last week's hours ----------------
export function MyWeekHours() {
  const [w, setW] = useState(null);
  const [asking, setAsking] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const load = () => sb.rpc('my_week_hours').then(({ data, error }) => setW(error ? null : data || null));
  useEffect(() => { load(); }, []);
  if (!w) return null;
  const s = w.signoff;
  const total = Number(w.total) || 0;
  if (!s && !total) return null;
  const changed = s && Math.round(Number(s.hours) * 100) !== Math.round(total * 100);
  const sign = async (agree) => {
    if (!agree && !note.trim()) return setErr('Tell the office what looks wrong.');
    setBusy(true); setErr('');
    const { error } = await sb.rpc('sign_my_hours', { p_week: w.week_start, p_agree: agree, p_note: agree ? null : note.trim() });
    setBusy(false);
    if (error) setErr(error.message); else { setAsking(false); setNote(''); load(); }
  };
  const done = s && !changed;
  return (
    <div className="card" id="my-week">
      <h2 style={{ marginTop: 0 }}>Last week's hours</h2>
      <div className="small muted">{short(w.week_start)} to {short(w.week_end)}</div>
      {err && <div className="err">{err}</div>}
      {done && s.agrees && <p style={{ marginBottom: 0 }}>You confirmed <strong>{total} hours</strong> on {fmtDate(s.signed_at)}. Thanks.</p>}
      {done && !s.agrees && <p style={{ marginBottom: 0 }}>You told the office something's wrong: <em>{s.note}</em>. They'll sort it out with you.</p>}
      {!done && (<>
        {changed && <p className="small"><strong>The office changed your hours after you answered.</strong> Look them over again.</p>}
        {(w.days || []).map((d) => (
          <div key={d.date} className="spread trow"><span>{short(d.date)}{(d.jobs || []).length ? <span className="muted"> · {d.jobs.join(', ')}</span> : ''}</span><strong>{Number(d.hours)} hrs</strong></div>))}
        <div className="spread trow"><strong>Total</strong><strong>{total} hrs</strong></div>
        {asking ? (<>
          <label>What looks wrong?</label>
          <textarea aria-label="What looks wrong" rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="I worked until 5 on Tuesday, not 3" />
          <div className="btns"><button className="btn" disabled={busy} onClick={() => sign(false)}>Send to the office</button><button className="btn alt" disabled={busy} onClick={() => setAsking(false)}>Cancel</button></div>
        </>) : (
          <div className="btns">
            <button className="btn" disabled={busy} onClick={() => sign(true)}>These hours are right</button>
            <button className="btn alt" disabled={busy} onClick={() => setAsking(true)}>Something's wrong</button>
          </div>)}
      </>)}
    </div>);
}

// ---------------- phone: time off ----------------
const blankAsk = () => { const d = todayET(); return { starts: d, ends: d, kind: 'vacation', hours: 8, note: '', touched: false }; };

export function MyTimeOff() {
  const [list, setList] = useState(undefined);
  const [f, setF] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const load = () => sb.rpc('my_time_off').then(({ data, error }) => setList(error ? null : data || []));
  useEffect(() => { load(); }, []);
  if (list === undefined || list === null) return null;
  const today = todayET();
  const setDates = (patch) => {
    const n = { ...f, ...patch };
    if (n.ends < n.starts) n.ends = n.starts;
    if (!n.touched) n.hours = weekdaysBetween(n.starts, n.ends) * 8;
    setF(n);
  };
  const send = async () => {
    setBusy(true); setErr(''); setMsg('');
    const { error } = await sb.rpc('request_time_off', { p_starts: f.starts, p_ends: f.ends, p_kind: f.kind, p_hours: f.kind === 'unpaid' ? 0 : Number(f.hours) || 0, p_note: f.note || null });
    setBusy(false);
    if (error) setErr(error.message); else { setF(null); setMsg('Sent. The office will approve or deny it here.'); load(); }
  };
  const cancel = async (t) => {
    setBusy(true); setErr(''); setMsg('');
    const { error } = await sb.rpc('cancel_time_off', { p_id: t.id });
    setBusy(false);
    if (error) setErr(error.message); else load();
  };
  return (
    <div className="card" id="my-time-off">
      <div className="spread"><h2 style={{ margin: 0 }}>Time off</h2>{!f && <button className="btn sm" onClick={() => { setF(blankAsk()); setMsg(''); }}>Ask for time off</button>}</div>
      {err && <div className="err">{err}</div>}
      {msg && <div className="ok">{msg}</div>}
      {f && (
        <div className="card soft" style={{ marginTop: 10 }}>
          <div className="grid2">
            <div><label>First day off</label><input type="date" aria-label="First day off" value={f.starts} onChange={(e) => setDates({ starts: e.target.value })} /></div>
            <div><label>Last day off</label><input type="date" aria-label="Last day off" value={f.ends} min={f.starts} onChange={(e) => setDates({ ends: e.target.value })} /></div>
            <div><label>Kind</label><select aria-label="Kind of time off" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}>
              {Object.entries(TIME_OFF_KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
            {f.kind !== 'unpaid' && <div><label>Paid hours</label><input type="number" inputMode="decimal" min="0" max="400" step="0.5" aria-label="Paid hours" value={f.hours} onChange={(e) => setF({ ...f, hours: e.target.value, touched: true })} /></div>}
          </div>
          <label>Note (optional)</label>
          <input aria-label="Time off note" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder="Family trip" />
          <div className="btns"><button className="btn" disabled={busy} onClick={send}>{busy ? 'Sending…' : 'Send request'}</button><button className="btn alt" onClick={() => setF(null)}>Cancel</button></div>
        </div>)}
      {!list.length && !f ? <p className="small muted" style={{ margin: '8px 0 0' }}>No time-off requests yet.</p> : list.map((t) => (
        <div key={t.id} className="trow">
          <div className="spread"><strong>{range(t.starts, t.ends)}</strong><span className={t.status === 'approved' ? 'badge solid' : t.status === 'denied' ? 'badge urgent' : 'badge'}>{TIME_OFF_STATUS[t.status] || t.status}</span></div>
          <div className="small">{TIME_OFF_KIND[t.kind] || t.kind}{t.kind !== 'unpaid' && Number(t.hours) ? ` · ${Number(t.hours)} paid hours` : ''}{t.note ? ` · ${t.note}` : ''}</div>
          {t.decided_note && <div className="small muted">Office: {t.decided_note}</div>}
          {(t.status === 'pending' || (t.status === 'approved' && t.starts > today)) && <button className="link small" disabled={busy} onClick={() => cancel(t)}>Cancel this request</button>}
        </div>))}
    </div>);
}

// ---------------- office: the review list ----------------
// Loads what reviewItems needs for one period. Returns null if the crew-hours setup hasn't been run.
export async function loadReview(per) {
  const from = new Date(per.start + 'T00:00:00').toISOString(), to = new Date(per.end + 'T23:59:59').toISOString();
  const [p, e, s, t] = await Promise.all([
    sb.from('time_punches').select('id, employee_id, request_id, clock_in, clock_out, in_lat, in_lng, in_feet, out_feet, far_reason, reviewed_at')
      .or(`clock_out.is.null,and(clock_in.gte.${from},clock_in.lte.${to})`),
    sb.from('time_entries').select('employee_id, work_date, hours').gte('work_date', per.start).lte('work_date', per.end),
    sb.from('hours_signoffs').select('*').gte('week_start', new Date(new Date(per.start + 'T12:00:00').getTime() - 7 * 86400000).toISOString().slice(0, 10)).lte('week_start', per.end),
    sb.from('time_off_requests').select('*').eq('status', 'pending').lte('starts', per.end).gte('ends', per.start),
  ]);
  const bad = [p, e, s, t].find((x) => x.error);
  if (bad) { if (missingSetup(bad.error.message)) return null; throw new Error(bad.error.message); }
  return { punches: p.data || [], entries: e.data || [], signoffs: s.data || [], timeOff: t.data || [] };
}

export function HoursReview({ emps, per, settings, onFix, refresh = 0, onChanged }) {
  const [d, setD] = useState(undefined);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const load = () => loadReview(per).then(setD).catch((e) => setErr(e.message));
  useEffect(() => { setD(undefined); load(); }, [per.start, per.end, refresh]);
  if (d === null) return null;             // not set up yet
  const people = emps.filter((e) => ['active', 'on_leave'].includes(e.status) && e.pay_type !== 'salary').map((e) => ({ id: e.id, name: nameOf(e) }));
  const who = (id) => nameOf(emps.find((e) => e.id === id));
  const items = d ? reviewItems({ ...d, people, per, limit: settings.geofence_feet ?? 500, weekStarts: settings.workweek_starts ?? 1, today: todayET() }) : [];
  const count = needsAction(items);
  const act = async (p) => { setBusy(true); setErr(''); const { error } = await p; setBusy(false); if (error) setErr(error.message); else { await load(); onChanged && onChanged(); } };
  const ok = (punch) => act(sb.from('time_punches').update({ reviewed_at: new Date().toISOString() }).eq('id', punch.id));
  const okAll = () => act(sb.from('time_punches').update({ reviewed_at: new Date().toISOString() }).in('id', items.filter((i) => i.action === 'review').map((i) => i.punch.id)));
  const sorted = (i) => {
    const total = Math.round(d.entries.filter((t) => t.employee_id === i.employee_id && t.work_date >= i.week && t.work_date <= new Date(new Date(i.week + 'T12:00:00').getTime() + 6 * 86400000).toISOString().slice(0, 10)).reduce((s, t) => s + Number(t.hours || 0), 0) * 100) / 100;
    const s = d.signoffs.find((x) => x.employee_id === i.employee_id && x.week_start === i.week);
    return act(sb.from('hours_signoffs').update({ agrees: true, hours: total, note: `${s?.note || ''} (sorted out by the office)`.trim() }).eq('id', s.id));
  };
  return (
    <div className="card" id="hours-review">
      <div className="spread"><h2 style={{ margin: 0 }}>Needs a look before payroll{d && count ? ` (${count})` : ''}</h2>
        {items.filter((i) => i.action === 'review').length > 1 && <button className="btn sm alt" disabled={busy} onClick={okAll}>All shifts look right</button>}</div>
      {err && <div className="err">{err}</div>}
      {!d ? <p className="small muted">Checking…</p> : !items.length ? <p className="small muted" style={{ margin: '6px 0 0' }}>Nothing to check for these dates. Long shifts, clock-ins away from the job, and anyone who questions their hours show up here.</p> : (<>
        <p className="small muted" style={{ margin: '6px 0 0' }}>Clear the shifts and questions, then start the pay run. Overtime and sign-off notes are just so you know.</p>
        {items.map((i) => (
          <div key={i.key} className={`trow review-${i.action}`}>
            <div className="spread"><span><strong>{who(i.employee_id)}</strong> {i.punch ? <span className="small muted">· {short(i.punch.clock_in.slice(0, 10))}</span> : null} {i.text}</span>
              {i.action !== 'info' && <span className="badge urgent">Check</span>}</div>
            {i.detail && <div className="small">{i.detail}</div>}
            {i.action === 'review' && (
              <div className="btns" style={{ marginTop: 4 }}>
                <button className="btn sm" disabled={busy} onClick={() => ok(i.punch)}>Looks right</button>
                <button className="btn sm alt" disabled={busy} onClick={() => onFix(i.punch)}>Fix the times</button>
              </div>)}
            {i.action === 'talk' && <div className="btns" style={{ marginTop: 4 }}><button className="btn sm alt" disabled={busy} onClick={() => sorted(i)}>We sorted it out</button></div>}
          </div>))}
      </>)}
    </div>);
}

// How many things to clear for a pay period (0 if the setup hasn't been run).
export async function reviewCount(per, emps, settings) {
  const d = await loadReview(per).catch(() => null);
  if (!d) return 0;
  const people = emps.filter((e) => ['active', 'on_leave'].includes(e.status)).map((e) => ({ id: e.id }));
  return needsAction(reviewItems({ ...d, people, per, limit: settings.geofence_feet ?? 500, weekStarts: settings.workweek_starts ?? 1, today: todayET() }));
}

// ---------------- office: time-off requests ----------------
export function TimeOffDesk({ emps, onChanged }) {
  const [list, setList] = useState(undefined);
  const [notes, setNotes] = useState({});
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const since = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
  const load = () => sb.from('time_off_requests').select('*').in('status', ['pending', 'approved']).gte('ends', since).order('starts')
    .then(({ data, error }) => { if (error) setList(missingSetup(error.message) ? null : []); else setList(data || []); });
  useEffect(() => { load(); }, []);
  if (!list) return null;
  const who = (id) => nameOf(emps.find((e) => e.id === id));
  const decide = async (t, status) => {
    setBusy(true); setErr('');
    const { error } = await sb.from('time_off_requests').update({ status, decided_at: new Date().toISOString(), decided_note: (notes[t.id] || '').trim() || null }).eq('id', t.id);
    setBusy(false);
    if (error) setErr(error.message); else { await load(); onChanged && onChanged(); }
  };
  const pending = list.filter((t) => t.status === 'pending'), approved = list.filter((t) => t.status === 'approved');
  return (
    <div className="card" id="time-off-desk">
      <h2 style={{ marginTop: 0 }}>Time-off requests{pending.length ? ` (${pending.length} waiting)` : ''}</h2>
      {err && <div className="err">{err}</div>}
      {!pending.length && <p className="small muted" style={{ margin: 0 }}>No requests waiting. Workers ask for time off from their page.</p>}
      {pending.map((t) => (
        <div key={t.id} className="trow">
          <div><strong>{who(t.employee_id)}</strong> · {range(t.starts, t.ends)} · {TIME_OFF_KIND[t.kind] || t.kind}{t.kind !== 'unpaid' ? ` · ${Number(t.hours)} paid hrs` : ''}</div>
          {t.note && <div className="small">"{t.note}"</div>}
          <input aria-label={`Note to ${who(t.employee_id)}`} placeholder="Note to them (optional)" value={notes[t.id] || ''} onChange={(e) => setNotes({ ...notes, [t.id]: e.target.value })} />
          <div className="btns" style={{ marginTop: 4 }}>
            <button className="btn sm" disabled={busy} onClick={() => decide(t, 'approved')}>Approve</button>
            <button className="btn sm alt" disabled={busy} onClick={() => decide(t, 'denied')}>Deny</button>
          </div>
        </div>))}
      {approved.length > 0 && (<>
        <h3>Approved</h3>
        {approved.map((t) => <div key={t.id} className="small trow"><strong>{who(t.employee_id)}</strong> · {range(t.starts, t.ends)} · {TIME_OFF_KIND[t.kind] || t.kind}{t.kind !== 'unpaid' ? ` · ${Number(t.hours)} paid hrs (goes on their pay stub as PTO)` : ''}</div>)}
      </>)}
    </div>);
}
