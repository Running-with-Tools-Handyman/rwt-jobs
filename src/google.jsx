// Settings > Google (#/settings/google): connect the business Google account, pick what goes to
// Calendar, Tasks and Contacts, and see when it last synced. The "google" edge function does the work;
// switches live in google_settings. Also the Time off card on an employee file.
import React, { useEffect, useState } from 'react';
import { sb, fmtDate, fmtDateTime } from './lib.js';
import { q } from './owner.jsx';

const GROUPS = [
  { title: 'Google Calendar', note: 'Each kind goes on its own calendar the app makes (RWT Jobs, RWT Estimate visits, RWT Team), so you can color or hide them in Google Calendar. The app can only touch calendars it made, never your own events.', items: [
    ['cal_jobs', 'Scheduled jobs', 'Time, address, crew and a link to the project dashboard. Updates when a job moves.'],
    ['cal_crew_invites', 'Invite the assigned employees to their jobs', 'Each employee on a project crew gets a Google Calendar invite at the email on their file, so it lands on their phone.', 'cal_jobs'],
    ['cal_visits', 'Estimate visits', 'Confirmed visits with the time window, sub and customer phone.'],
    ['cal_birthdays', 'Employee birthdays', 'All-day, first name and last initial only. No age.'],
    ['cal_anniversaries', 'Work anniversaries', 'All-day, with the number of years (for example "Mike S.: 3 years at RWT").'],
    ['cal_time_off', 'Approved time off', 'From the Time off card on each employee file.'],
  ] },
  { title: 'Google Tasks', note: 'Tasks tick themselves off when the app sees the work is done. They show in the Google Tasks app and in Gmail\'s side panel.', items: [
    ['task_followups', 'Client follow-ups (RWT Follow-ups)', 'New requests nobody has touched in a day, estimates sent 3+ days ago and not signed, invoices past due.'],
    ['task_materials', 'Materials to buy (RWT Materials)', 'One task per project with everything still marked Needed, due the day before the job.'],
    ['task_hr', 'HR to-dos (RWT HR)', 'Driver\'s licenses and papers running out in 45 days, trainings due or running out, onboarding steps for new hires.'],
    ['task_equipment', 'Equipment service and sub insurance (RWT Reminders)', 'Vehicle and equipment service coming due, and subs whose insurance runs out in 30 days.'],
  ] },
  { title: 'Google Contacts', note: 'Shows who\'s calling on your phone. Contacts are kept up to date but never deleted from your phone; turning a switch off just stops updates.', items: [
    ['contacts_customers', 'Customers (label RWT Customers)', 'Name, phone, email and home address.'],
    ['contacts_subs', 'Subs (label RWT Subs)', 'Name, company, phone, email and trades.'],
    ['contacts_employees', 'Employees (label RWT Employees)', 'Puts employees\' personal phone numbers in your contacts.'],
  ] },
];

const BACK_MSG = {
  connected: ['ok', 'Google is connected. The first sync is running; refresh in a minute to see it.'],
  cancelled: ['err', 'Google wasn\'t connected: the consent screen was closed or "Cancel" was pressed.'],
  expired: ['err', 'That took too long. Press Connect Google again.'],
  error: ['err', 'Google didn\'t finish connecting. Press Connect Google again; if it keeps happening, check the return address in Google Cloud (see "Google Cloud setup" below).'],
};

export function GoogleSettings() {
  const [s, setS] = useState(null);
  const [err, setErr] = useState('');
  const backMsg = () => { const m = new URLSearchParams((location.hash.split('?')[1]) || '').get('google'); return m && BACK_MSG[m] ? BACK_MSG[m] : null; };
  const [msg, setMsg] = useState(backMsg);
  const [busy, setBusy] = useState('');
  const [missing, setMissing] = useState(false);
  const load = async () => {
    const { data, error } = await sb.from('google_settings').select('*').eq('id', 1).maybeSingle();
    if (error) { if (/google_settings/.test(error.message) || error.code === '42P01' || error.code === 'PGRST205') setMissing(true); else setErr(error.message); return; }
    setS(data || null);
    if (!data) setMissing(true);
  };
  useEffect(() => {
    load();
    const onHash = () => { const m = backMsg(); if (m) { setMsg(m); load(); } };   // Google sends the browser back here
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const call = async (action) => {
    const { data, error } = await sb.functions.invoke('google', { body: { action } });
    if (error) {
      let detail = error.message;
      try { const b = await error.context?.json?.(); if (b?.error) detail = b.error; } catch { /* keep the first message */ }
      throw new Error(detail);
    }
    if (data?.error) throw new Error(data.error);
    return data;
  };
  const connect = async () => {
    setBusy('connect'); setErr('');
    try { const d = await call('start'); location.href = d.url; } catch (x) { setErr(x.message); setBusy(''); }
  };
  const syncNow = async () => {
    setBusy('sync'); setErr(''); setMsg(null);
    try { const d = await call('sync'); setMsg([d.ok ? 'ok' : 'err', d.note]); await load(); } catch (x) { setErr(x.message); await load(); }
    setBusy('');
  };
  const disconnect = async () => {
    if (!window.confirm('Disconnect Google? The app stops updating your calendars, tasks and contacts. What\'s already in Google stays there until you delete it.')) return;
    setBusy('disconnect'); setErr('');
    try { await call('disconnect'); setMsg(['ok', 'Google is disconnected.']); await load(); } catch (x) { setErr(x.message); }
    setBusy('');
  };
  const flip = async (k, v) => {
    setS((x) => ({ ...x, [k]: v }));
    const { error } = await sb.from('google_settings').update({ [k]: v }).eq('id', 1);
    if (error) { setErr(error.message); setS((x) => ({ ...x, [k]: !v })); }
    else setMsg(['ok', s.connected_at ? 'Saved. It shows in Google on the next sync (hourly), or press Sync now.' : 'Saved.']);
  };

  if (missing) return (
    <div className="card soft"><strong>Google isn't switched on yet.</strong>
      <p className="small" style={{ marginBottom: 0 }}>The Google tables need to be added to the database first. The setup file is <code>supabase/migrations/20261216_google.sql</code>: open Supabase, go to SQL Editor, paste it in and press Run.</p></div>);
  if (!s) return <div className="card">{err ? <div className="err">{err}</div> : 'Loading…'}</div>;
  const connected = !!s.connected_at;

  return (<>
    <div className="card google-connect">
      <div className="spread">
        <div>
          <h2 style={{ margin: 0 }}>Google account</h2>
          {connected
            ? <p style={{ margin: '6px 0 0' }}><span className="badge solid">Connected</span> {s.google_email || 'Google account'} <span className="small muted">since {fmtDate(s.connected_at)}</span></p>
            : <p className="small muted" style={{ margin: '6px 0 0' }}>Connect the business Gmail (rwthandy@gmail.com) once. Google asks you to approve Calendar, Tasks and Contacts.</p>}
        </div>
        <div className="btns" style={{ margin: 0 }}>
          {connected ? (<>
            <button className="btn sm" disabled={!!busy} onClick={syncNow}>{busy === 'sync' ? 'Syncing…' : 'Sync now'}</button>
            <button className="btn sm alt" disabled={!!busy} onClick={connect}>Reconnect</button>
            <button className="btn sm alt" disabled={!!busy} onClick={disconnect}>Disconnect</button>
          </>) : <button className="btn" disabled={!!busy} onClick={connect}>{busy === 'connect' ? 'Opening Google…' : 'Connect Google'}</button>}
        </div>
      </div>
      {connected && <p className="small muted" style={{ marginBottom: 0 }}>Syncs every hour. {s.last_sync_at ? `Last sync ${fmtDateTime(s.last_sync_at)}: ${s.last_sync_note || ''}` : 'Not synced yet.'}</p>}
      {s.last_error && <div className="err small" style={{ marginTop: 8 }}>Last problem: {s.last_error}</div>}
      {msg && <div className={msg[0]} style={{ marginTop: 8 }}>{msg[1]}</div>}
      {err && <div className="err" style={{ marginTop: 8 }}>{err}</div>}
    </div>

    {GROUPS.map((g) => (
      <div className="card" key={g.title}>
        <h2 style={{ marginTop: 0 }}>{g.title}</h2>
        <p className="small muted" style={{ marginTop: 0 }}>{g.note}</p>
        {g.items.map(([k, label, tip, parent]) => (
          <div key={k} className={'google-opt' + (parent ? ' sub' : '')}>
            <label className="check"><input type="checkbox" checked={!!s[k]} disabled={parent && !s[parent]} onChange={(e) => flip(k, e.target.checked)} /> {label}</label>
            <div className="small muted">{tip}</div>
          </div>
        ))}
      </div>
    ))}

    <div className="card soft">
      <h2 style={{ marginTop: 0 }}>Sign in with Google</h2>
      <p className="small" style={{ marginBottom: 0 }}>Already on: the office, employee and portal sign-in screens have a "Continue with Google" button. A Google account only gets into the office if its email has office access under <a href="#/settings">General &gt; Logins &amp; access</a>.</p>
    </div>

    <details className="card soft">
      <summary><strong>Google Cloud setup</strong> (one time, about 15 minutes)</summary>
      <ol className="small">
        <li>Go to <a href="https://console.cloud.google.com" target="_blank" rel="noopener">console.cloud.google.com</a> signed in as rwthandy@gmail.com and open the project that already runs "Continue with Google" (or make one called RWT Jobs).</li>
        <li>APIs &amp; Services &gt; Library: turn on <strong>Google Calendar API</strong>, <strong>Google Tasks API</strong> and <strong>People API</strong>.</li>
        <li>Google Auth Platform &gt; Audience: make sure Publishing status says <strong>In production</strong>. In Testing, Google cuts the connection every 7 days.</li>
        <li>Data Access &gt; Add or remove scopes: add <code>calendar.app.created</code>, <code>tasks</code> and <code>contacts</code>, then Save.</li>
        <li>Clients: open the Web client and add this Authorized redirect URI: <code>https://egjkkbgirefvpqealihs.supabase.co/functions/v1/google</code>. Save.</li>
        <li>Copy that client's ID and secret into Supabase &gt; Edge Functions &gt; Secrets as <code>GOOGLE_CLIENT_ID</code> and <code>GOOGLE_CLIENT_SECRET</code>.</li>
        <li>Come back here and press Connect Google. On "Google hasn't verified this app", press Advanced, then Go to RWT Jobs. That screen shows because the app is your own and unreviewed; it's safe for you.</li>
      </ol>
    </details>
  </>);
}

// ---------------- Time off (employee file, HR admins) ----------------
const KINDS = [['vacation', 'Vacation'], ['sick', 'Sick'], ['personal', 'Personal'], ['unpaid', 'Unpaid'], ['holiday', 'Holiday'], ['other', 'Other']];
const STATUS = { requested: 'Requested', approved: 'Approved', denied: 'Denied' };
const days = (a, b) => Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 864e5) + 1;

export function TimeOffCard({ employeeId }) {
  const [rows, setRows] = useState(null);
  const [err, setErr] = useState('');
  const [add, setAdd] = useState(null);
  const load = async () => {
    const { data, error } = await sb.from('time_off').select('*').eq('employee_id', employeeId).order('start_date', { ascending: false });
    if (error) { setErr(/time_off/.test(error.message) || error.code === 'PGRST205' ? 'Time off needs the Google setup file run on the database first (supabase/migrations/20261216_google.sql).' : error.message); setRows([]); return; }
    setRows(data || []);
  };
  useEffect(() => { load(); }, [employeeId]);
  const save = async (e) => {
    e.preventDefault(); setErr('');
    if (add.end_date < add.start_date) { setErr('The last day is before the first day.'); return; }
    try { await q(sb.from('time_off').insert({ employee_id: employeeId, ...add, note: add.note || null })); setAdd(null); load(); } catch (x) { setErr(x.message); }
  };
  const setStatus = async (r, status) => { try { await q(sb.from('time_off').update({ status }).eq('id', r.id)); load(); } catch (x) { setErr(x.message); } };
  const remove = async (r) => { if (!window.confirm('Delete this time off?')) return; try { await q(sb.from('time_off').delete().eq('id', r.id)); load(); } catch (x) { setErr(x.message); } };
  const year = String(new Date().getFullYear());
  const usedThisYear = (rows || []).filter((r) => r.status === 'approved' && r.start_date.startsWith(year)).reduce((t, r) => t + days(r.start_date, r.end_date), 0);

  return (
    <div className="card">
      <div className="spread"><h2 style={{ margin: 0 }}>Time off</h2>
        {!add && <button className="btn sm" onClick={() => { const t = new Date().toISOString().slice(0, 10); setAdd({ start_date: t, end_date: t, kind: 'vacation', status: 'approved', note: '' }); }}>+ Add time off</button>}</div>
      {rows && rows.length > 0 && <p className="small muted">{usedThisYear} day{usedThisYear === 1 ? '' : 's'} approved in {year}. Approved time off goes on the RWT Team calendar when Google is connected.</p>}
      {add && (
        <form onSubmit={save} className="card soft" style={{ marginTop: 10 }}>
          <div className="row">
            <div><label htmlFor="to-start">First day off</label><input id="to-start" type="date" required value={add.start_date} onChange={(e) => setAdd((x) => ({ ...x, start_date: e.target.value, end_date: x.end_date < e.target.value ? e.target.value : x.end_date }))} /></div>
            <div><label htmlFor="to-end">Last day off</label><input id="to-end" type="date" required value={add.end_date} onChange={(e) => setAdd((x) => ({ ...x, end_date: e.target.value }))} /></div>
            <div><label htmlFor="to-kind">Kind</label><select id="to-kind" value={add.kind} onChange={(e) => setAdd((x) => ({ ...x, kind: e.target.value }))}>{KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
            <div><label htmlFor="to-status">Status</label><select id="to-status" value={add.status} onChange={(e) => setAdd((x) => ({ ...x, status: e.target.value }))}>{Object.entries(STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
          </div>
          <label htmlFor="to-note">Note</label><input id="to-note" value={add.note} onChange={(e) => setAdd((x) => ({ ...x, note: e.target.value }))} placeholder="optional" />
          <div className="btns"><button className="btn sm">Save time off</button><button type="button" className="btn sm alt" onClick={() => setAdd(null)}>Cancel</button></div>
        </form>)}
      {err && <div className="err">{err}</div>}
      {rows === null ? <p>Loading…</p> : rows.length === 0 ? (!add && <p className="small muted">No time off on file.</p>) : (
        <table className="tbl" style={{ marginTop: 10 }}><tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td>{fmtDate(r.start_date)}{r.end_date !== r.start_date ? ` to ${fmtDate(r.end_date)}` : ''}<div className="small muted">{days(r.start_date, r.end_date)} day{days(r.start_date, r.end_date) === 1 ? '' : 's'} · {KINDS.find(([k]) => k === r.kind)?.[1]}{r.note ? ` · ${r.note}` : ''}</div></td>
              <td><span className={'badge' + (r.status === 'approved' ? ' solid' : r.status === 'denied' ? '' : ' urgent')}>{STATUS[r.status]}</span></td>
              <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                {r.status === 'requested' && <><button className="btn sm" onClick={() => setStatus(r, 'approved')}>Approve</button> <button className="btn sm alt" onClick={() => setStatus(r, 'denied')}>Deny</button> </>}
                <button className="link small" onClick={() => remove(r)}>Delete</button>
              </td>
            </tr>))}
        </tbody></table>)}
    </div>
  );
}
