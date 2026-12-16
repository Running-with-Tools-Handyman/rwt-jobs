// Settings > Logins & access (HR admins only): every email that can sign in or has access,
// what each one can reach, last sign-in, and buttons to change dashboard access or block sign-in.
import React, { useEffect, useMemo, useState } from 'react';
import { sb, fmtDateTime } from './lib.js';

export const LEVEL_LABEL = { none: 'No dashboard', office: 'Office', office_hr: 'Office + HR' };
const PROVIDER = { google: 'Google', email: 'Email', phone: 'Phone' };
const ROLE = { customer: 'Homeowner portal', realtor: 'Realtor portal', landlord: 'Landlord portal' };
const EMP_STATUS = { candidate: 'Prospective', active: 'Active', on_leave: 'On leave', terminated: 'Former' };
const FILTERS = [
  ['all', 'All'], ['office', 'Office'], ['hr', 'HR'], ['employee', 'Employees'], ['portal', 'Portal'], ['blocked', 'Blocked'],
];

export const levelOf = (r) => (r.hr && r.office ? 'office_hr' : r.office ? 'office' : 'none');
// The employee app (own trainings, handbook, pay stubs, time clock) works for any employee file that isn't former.
export const employeeApp = (r) => !!r.employee && r.employee.status !== 'terminated';

function what(r) {
  const out = [];
  if (r.office) out.push(r.hr ? 'Office dashboard + HR' : 'Office dashboard');
  if (employeeApp(r)) out.push('Employee app');
  if (r.portal) out.push((ROLE[r.portal.role] || 'Portal') + (r.portal.status && r.portal.status !== 'active' ? ` (${r.portal.status})` : ''));
  return out;
}

export function AccessList() {
  const [hr, setHr] = useState(null);
  const [rows, setRows] = useState(null);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState('');
  const [find, setFind] = useState('');
  const [show, setShow] = useState('all');
  const [add, setAdd] = useState({ email: '', level: 'office' });

  const load = () => sb.rpc('access_list').then(({ data, error }) => {
    if (error) setErr(/access_list/.test(error.message) ? 'The logins list needs a database update first.' : error.message);
    else setRows(data || []);
  });
  useEffect(() => {
    sb.rpc('is_hr_admin').then(({ data, error }) => { const ok = !error && !!data; setHr(ok); if (ok) load(); });
  }, []);

  const list = useMemo(() => {
    const t = find.trim().toLowerCase();
    return (rows || []).filter((r) => {
      if (t && !(r.email.includes(t) || (r.employee?.name || '').toLowerCase().includes(t) || (r.portal?.name || '').toLowerCase().includes(t))) return false;
      if (show === 'office') return r.office;
      if (show === 'hr') return r.hr;
      if (show === 'employee') return !!r.employee;
      if (show === 'portal') return !!r.portal;
      if (show === 'blocked') return r.blocked;
      return true;
    });
  }, [rows, find, show]);

  if (!hr) return null;

  const setLevel = async (r, level) => {
    if (level === levelOf(r)) return;
    if (level === 'office_hr' && !window.confirm(`Give ${r.email} HR access? They will see every employee's file, pay and papers.`)) return;
    if (level === 'none' && !window.confirm(`Take away ${r.email}'s office dashboard?`)) return;
    setBusy(r.email); setErr(''); setMsg('');
    const { error } = await sb.rpc('access_set', { p_email: r.email, p_level: level });
    setBusy('');
    if (error) return setErr(error.message);
    setMsg(`${r.email}: ${LEVEL_LABEL[level]}.`);
    load();
  };
  const block = async (r, on) => {
    if (on && !window.confirm(`Block ${r.email} from signing in? They are signed out everywhere and lose office and HR access. Nothing is deleted, and you can unblock them later.`)) return;
    setBusy(r.email); setErr(''); setMsg('');
    const { error } = await sb.rpc('access_block', { p_email: r.email, p_block: on });
    setBusy('');
    if (error) return setErr(error.message);
    setMsg(on ? `${r.email} can't sign in any more.` : `${r.email} can sign in again. Give back dashboard access with the buttons if they need it.`);
    load();
  };
  const give = async (e) => {
    e.preventDefault();
    const email = add.email.trim().toLowerCase();
    if (!email) return;
    if (add.level === 'office_hr' && !window.confirm(`Give ${email} HR access? They will see every employee's file, pay and papers.`)) return;
    setBusy(email); setErr(''); setMsg('');
    const { error } = await sb.rpc('access_set', { p_email: email, p_level: add.level });
    setBusy('');
    if (error) return setErr(error.message);
    setMsg(`${email} has ${LEVEL_LABEL[add.level]} access. They sign in here with Google or an emailed link.`);
    setAdd({ email: '', level: 'office' });
    load();
  };

  return (
    <div className="card" id="logins">
      <h2 style={{ marginTop: 0 }}>Logins &amp; access</h2>
      <p className="small muted" style={{ marginTop: 0 }}>
        Every email that can sign in or has access, and what it can reach. Only HR admins see this.
        <strong> Office</strong> is the whole office dashboard. <strong>Office + HR</strong> adds the HR tab (employee files and pay).
        The <strong>employee app</strong> (own trainings, handbook, pay stubs, time clock) comes with an active employee file.
        Subcontractors don't log in; they use their private links on the Subs page.
      </p>
      {err && <div className="err">{err}</div>}
      {msg && <div className="ok">{msg}</div>}
      <div className="row" style={{ alignItems: 'flex-end' }}>
        <div style={{ flex: '2 1 220px' }}><label htmlFor="acc-find">Search</label>
          <input id="acc-find" value={find} onChange={(e) => setFind(e.target.value)} placeholder="Email or name" /></div>
        <div className="tabs" role="tablist" aria-label="Show" style={{ flex: '3 1 320px' }}>
          {FILTERS.map(([k, label]) => (
            <button key={k} type="button" role="tab" aria-selected={show === k} className={'btn sm' + (show === k ? '' : ' alt')} onClick={() => setShow(k)}>{label}</button>))}
        </div>
      </div>
      {!rows ? <p className="muted">Loading…</p> : !list.length ? <p className="muted">No one matches.</p> : (
        <table className="access-table">
          <thead><tr><th>Who</th><th className="hide-sm">Sign-in</th><th>Has access to</th><th>Dashboard</th><th /></tr></thead>
          <tbody>{list.map((r) => {
            const lv = levelOf(r);
            const name = r.employee?.name || r.portal?.name || '';
            return (
              <tr key={r.email} data-email={r.email} className={r.blocked ? 'blocked' : ''}>
                <td>
                  {name && <div><strong>{name}</strong>{r.me && <span className="badge" style={{ marginLeft: 6 }}>You</span>}</div>}
                  <div className="small" style={{ wordBreak: 'break-all' }}>{r.email}{!name && r.me && <span className="badge" style={{ marginLeft: 6 }}>You</span>}</div>
                  {r.employee && <div className="small muted">Employee: {EMP_STATUS[r.employee.status] || r.employee.status}{r.employee.job_title ? `, ${r.employee.job_title}` : ''}</div>}
                  <div className="small muted show-sm">{r.login ? `Last in: ${r.last_sign_in_at ? fmtDateTime(r.last_sign_in_at) : 'never'}` : 'No sign-in yet'}</div>
                </td>
                <td className="hide-sm small">
                  {r.blocked ? <strong style={{ color: '#b00020' }}>Blocked</strong>
                    : r.login ? <>{(r.providers || []).map((p) => PROVIDER[p] || p).join(', ') || 'Email'}<br /><span className="muted">Last in: {r.last_sign_in_at ? fmtDateTime(r.last_sign_in_at) : 'never'}</span></>
                      : <span className="muted">Hasn't signed in yet</span>}
                </td>
                <td className="small">
                  {r.blocked ? <strong style={{ color: '#b00020' }}>Blocked from signing in</strong>
                    : what(r).length ? what(r).map((w) => <div key={w}>{w}</div>) : <span className="muted">Nothing</span>}
                </td>
                <td>
                  <div className="tabs" role="radiogroup" aria-label={`Dashboard access for ${r.email}`}>
                    {Object.entries(LEVEL_LABEL).map(([k, label]) => (
                      <button key={k} type="button" role="radio" aria-checked={lv === k} disabled={busy === r.email || r.blocked || (r.me && k !== 'office_hr')}
                        className={'btn sm' + (lv === k ? '' : ' alt')} onClick={() => setLevel(r, k)}>{label}</button>))}
                  </div>
                </td>
                <td>
                  {r.login && !r.me && (r.blocked
                    ? <button type="button" className="btn sm alt" disabled={busy === r.email} onClick={() => block(r, false)}>Unblock</button>
                    : <button type="button" className="btn sm danger" disabled={busy === r.email} onClick={() => block(r, true)}>Block sign-in</button>)}
                </td>
              </tr>);
          })}</tbody>
        </table>)}
      <form onSubmit={give} style={{ marginTop: 16 }}>
        <h3 style={{ margin: '0 0 4px' }}>Give someone dashboard access</h3>
        <div className="row" style={{ alignItems: 'flex-end' }}>
          <div style={{ flex: '2 1 220px' }}><label htmlFor="acc-email">Their email</label>
            <input id="acc-email" type="email" value={add.email} onChange={(e) => setAdd((a) => ({ ...a, email: e.target.value }))} placeholder="name@gmail.com" /></div>
          <div><label htmlFor="acc-level">Access</label>
            <select id="acc-level" value={add.level} onChange={(e) => setAdd((a) => ({ ...a, level: e.target.value }))}>
              <option value="office">Office</option><option value="office_hr">Office + HR</option>
            </select></div>
          <div><button className="btn sm" disabled={!add.email.trim() || busy === add.email.trim().toLowerCase()}>Give access</button></div>
        </div>
      </form>
    </div>
  );
}
