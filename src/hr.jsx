// HR: employee files (with dashboard access), the employee handbook, and safety trainings.
// Everything here is private to "HR admins" (see supabase/migrations/20261215_hr.sql): giving an
// employee office access does not let them see this tab. Files live in the private "hr" bucket
// and open with links that stop working after 5 minutes.
import React, { useEffect, useMemo, useState } from 'react';
import { sb, fmtDate, telHref } from './lib.js';
import { Page, q } from './owner.jsx';

const today = () => new Date().toISOString().slice(0, 10);
const addMonths = (d, m) => { const x = new Date(d + 'T12:00:00'); x.setMonth(x.getMonth() + Number(m)); return x.toISOString().slice(0, 10); };
const daysUntil = (d) => Math.round((new Date(d + 'T12:00:00') - new Date(today() + 'T12:00:00')) / 86400000);
const fullName = (e) => `${e.preferred_name || e.first_name} ${e.last_name}`.trim();
const blank = (v) => (v === '' || v === undefined ? null : v);

// ---------------- who can see HR ----------------
// 'loading' | 'missing' (database not set up yet) | 'no' | 'yes'
export function useHrAccess() {
  const [state, setState] = useState('loading');
  useEffect(() => {
    let alive = true;
    sb.rpc('is_hr_admin').then(({ data, error }) => {
      if (!alive) return;
      if (error) setState(error.code === 'PGRST202' || /could not find the function/i.test(error.message || '') ? 'missing' : 'no');
      else setState(data ? 'yes' : 'no');
    });
    return () => { alive = false; };
  }, []);
  return state;
}

function HrTabs({ on }) {
  const t = [['/hr', 'Employees'], ['/hr/handbook', 'Handbook'], ['/hr/safety', 'Safety trainings']];
  return (
    <div className="tabs noprint" role="navigation" aria-label="HR sections">
      {t.map(([href, label]) => <a key={href} href={'#' + href} className={'btn sm' + (on === href ? '' : ' alt')} aria-current={on === href ? 'page' : undefined}>{label}</a>)}
    </div>
  );
}

export function HR({ sub, id }) {
  const access = useHrAccess();
  if (access === 'loading') return <Page><h1>HR</h1><p>Loading…</p></Page>;
  if (access === 'missing') return (
    <Page><h1>HR</h1>
      <div className="card soft"><strong>HR isn't switched on yet.</strong>
        <p className="small" style={{ marginBottom: 0 }}>The HR tables and the private file storage need to be added to the database first. The setup file is <code>supabase/migrations/20261215_hr.sql</code> in the app's code: open Supabase, go to SQL Editor, paste it in and press Run.</p></div>
    </Page>);
  if (access === 'no') return (
    <Page><h1>HR</h1><div className="card soft">Employee files are private. Ask the owner for HR access.</div></Page>);
  if (sub === 'handbook') return <Page><HrTabs on="/hr/handbook" /><Handbook /></Page>;
  if (sub === 'safety') return <Page><HrTabs on="/hr/safety" /><Safety /></Page>;
  if (sub === 'employee' && id) return <Page><HrTabs on="/hr" /><EmployeeFile id={id} /></Page>;
  return <Page><HrTabs on="/hr" /><Employees /></Page>;
}

// ---------------- paperwork every employee needs ----------------
// need(e) says whether this kind of paper is required for that employee.
export const DOC_KINDS = [
  { kind: 'w4', label: 'Federal W-4', need: () => true, tip: 'Withholding. Keep at least 4 years.' },
  { kind: 'state_w4', label: 'State withholding (SC W-4 / NC-4)', need: () => true, tip: 'SC W-4 for South Carolina, NC-4 for North Carolina.' },
  { kind: 'i9', label: 'Form I-9 and ID copies', need: () => true, tip: 'Done by day 3. Keep 3 years after hire or 1 year after they leave, whichever is later.' },
  { kind: 'everify', label: 'E-Verify confirmation', need: (e) => e.work_state !== 'NC', tip: 'South Carolina requires E-Verify for every new hire. North Carolina only at 25+ employees.' },
  { kind: 'handbook_ack', label: 'Signed handbook acknowledgment', need: () => true, tip: 'Print the last page of the handbook, have them sign, upload it.' },
  { kind: 'offer_letter', label: 'Offer letter / job description', need: () => false },
  { kind: 'direct_deposit', label: 'Direct deposit form', need: () => false },
  { kind: 'drivers_license', label: "Driver's license copy", need: (e) => !!e.drives_company_vehicle },
  { kind: 'mvr', label: 'Driving record (MVR)', need: () => false, tip: 'Your vehicle insurer may ask for it.' },
  { kind: 'certification', label: 'License / certification', need: () => false, tip: 'EPA RRP, OSHA 10, CPR, trade licenses. Add the expiry date.' },
  { kind: 'background', label: 'Background check + signed consent', need: () => false, tip: 'A background check needs a separate signed disclosure (federal FCRA).' },
  { kind: 'review', label: 'Review / write-up', need: () => false },
  { kind: 'other', label: 'Other', need: () => false },
];
const kindLabel = (k) => DOC_KINDS.find((d) => d.kind === k)?.label || k;
export const missingPapers = (e, docs) => DOC_KINDS.filter((d) => d.need(e) && !docs.some((x) => x.employee_id === e.id && x.kind === d.kind));

// Training status for one record.
export function trainingState(r) {
  if (!r.completed_on) return r.due_on && daysUntil(r.due_on) < 0 ? 'overdue' : 'assigned';
  if (r.expires_on) { const d = daysUntil(r.expires_on); if (d < 0) return 'expired'; if (d <= 30) return 'due soon'; }
  return 'current';
}
const STATE_BADGE = { overdue: 'badge urgent', expired: 'badge urgent', 'due soon': 'badge', assigned: 'badge', current: 'badge solid' };

async function openFile(path) {
  const { data, error } = await sb.storage.from('hr').createSignedUrl(path, 300);
  if (error) return alert(error.message);
  window.open(data.signedUrl, '_blank', 'noopener');
}
async function uploadFile(employeeId, file) {
  const safe = file.name.replace(/[^\w.-]+/g, '_').slice(-80);
  const path = `${employeeId}/${Date.now()}-${safe}`;
  const { error } = await sb.storage.from('hr').upload(path, file, { contentType: file.type || 'application/octet-stream' });
  if (error) throw new Error(error.message);
  return path;
}

// ---------------- Employees list ----------------
const ACCESS_LABEL = { none: 'No sign-in', office: 'Office', office_hr: 'Office + HR' };
const STATUS_LABEL = { active: 'Active', on_leave: 'On leave', terminated: 'Former' };

function Employees() {
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  const [former, setFormer] = useState(false);
  useEffect(() => {
    Promise.all([
      q(sb.from('employees').select('*').order('last_name')),
      q(sb.from('employee_documents').select('employee_id, kind')),
      q(sb.from('training_records').select('employee_id, due_on, completed_on, expires_on')),
    ]).then(([emps, docs, recs]) => setData({ emps, docs, recs })).catch((e) => setErr(e.message));
  }, []);
  if (err) return <div className="err">{err}</div>;
  if (!data) return <p>Loading…</p>;
  const shown = data.emps.filter((e) => former || e.status !== 'terminated');
  return (<>
    <div className="spread"><h1>Employees</h1><a className="btn sm" href="#/hr/employee/new">+ Add employee</a></div>
    {!shown.length ? <p className="muted">No employee files yet. Add your first one.</p> : (
      <table><thead><tr><th>Name</th><th className="hide-sm">Job</th><th className="hide-sm">Hired</th><th>Paperwork</th><th>Safety</th><th className="hide-sm">Dashboard</th></tr></thead>
        <tbody>{shown.map((e) => {
          const miss = missingPapers(e, data.docs);
          const bad = data.recs.filter((r) => r.employee_id === e.id && ['overdue', 'expired'].includes(trainingState(r))).length;
          return (
            <tr key={e.id} style={{ opacity: e.status === 'terminated' ? 0.55 : 1 }}>
              <td><a href={`#/hr/employee/${e.id}`}><strong>{fullName(e)}</strong></a>{e.status !== 'active' && <div className="small muted">{STATUS_LABEL[e.status]}</div>}{e.phone && <div className="small"><a href={telHref(e.phone)}>{e.phone}</a></div>}</td>
              <td className="hide-sm">{e.job_title}</td>
              <td className="hide-sm">{e.hire_date ? fmtDate(e.hire_date) : <span className="muted">—</span>}</td>
              <td>{miss.length ? <span className="badge urgent" title={miss.map((m) => m.label).join(', ')}>{miss.length} missing</span> : <span className="badge solid">Complete</span>}</td>
              <td>{bad ? <span className="badge urgent">{bad} overdue</span> : <span className="small muted">OK</span>}</td>
              <td className="hide-sm small">{ACCESS_LABEL[e.dashboard_access]}</td>
            </tr>);
        })}</tbody></table>)}
    {data.emps.some((e) => e.status === 'terminated') && <p><button className="link" onClick={() => setFormer((v) => !v)}>{former ? 'Hide former employees' : 'Show former employees'}</button></p>}
    <div className="card soft" style={{ marginTop: 20 }}>
      <strong>Hiring someone? The short list</strong>
      <ol className="small" style={{ margin: '8px 0 0', paddingLeft: 20 }}>
        <li>Offer letter, then W-4 and state withholding form (SC W-4 or NC-4).</li>
        <li>Form I-9 by their third day, then E-Verify (required for every hire in South Carolina).</li>
        <li>Report the new hire to the state within 20 days (SC: Department of Social Services; NC: NC New Hires).</li>
        <li>Make sure your workers' comp policy covers them. SC requires it at 4+ employees, NC at 3+.</li>
        <li>Handbook signed, and the new hire safety orientation done before their first job.</li>
      </ol>
      <p className="small muted" style={{ marginBottom: 0 }}>A general checklist, not legal advice. Check with your accountant or payroll service.</p>
    </div>
  </>);
}

// ---------------- One employee's file ----------------
const BLANK = {
  first_name: '', last_name: '', preferred_name: '', email: '', phone: '', address: '', birth_date: '', ssn_last4: '',
  job_title: '', employment_type: 'full_time', status: 'active', hire_date: '', end_date: '', end_reason: '', work_state: 'SC',
  pay_type: 'hourly', pay_rate: '', pay_schedule: 'weekly', overtime_exempt: false,
  drivers_license_no: '', drivers_license_state: 'SC', drivers_license_expires: '', drives_company_vehicle: false,
  emergency_name: '', emergency_relation: '', emergency_phone: '', emergency_phone2: '',
  everify_case_no: '', everify_done_on: '', new_hire_reported_on: '', handbook_signed_on: '', notes: '', dashboard_access: 'none',
};
const DATE_FIELDS = ['birth_date', 'hire_date', 'end_date', 'drivers_license_expires', 'everify_done_on', 'new_hire_reported_on', 'handbook_signed_on'];

function EmployeeFile({ id }) {
  const isNew = id === 'new';
  const [f, setF] = useState(isNew ? { ...BLANK } : null);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [showPay, setShowPay] = useState(false);
  const load = async () => {
    const e = await q(sb.from('employees').select('*').eq('id', id).single());
    setF(Object.fromEntries(Object.entries({ ...BLANK, ...e }).map(([k, v]) => [k, v ?? (typeof BLANK[k] === 'boolean' ? false : '')])));
  };
  useEffect(() => { if (!isNew) load().catch((e) => setErr(e.message)); }, [id]);
  if (err && !f) return <div className="err">{err}</div>;
  if (!f) return <p>Loading…</p>;
  const set = (k) => (e) => { setMsg(''); setF((x) => ({ ...x, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })); };
  const save = async (ev) => {
    ev.preventDefault(); setErr(''); setMsg('');
    const row = { ...f };
    delete row.id; delete row.created_at; delete row.updated_at; delete row.dashboard_access;
    for (const k of DATE_FIELDS) row[k] = blank(row[k]);
    for (const k of Object.keys(row)) if (row[k] === '') row[k] = null;
    row.pay_rate = row.pay_rate == null ? null : Number(row.pay_rate);
    if (row.ssn_last4 && !/^\d{4}$/.test(row.ssn_last4)) return setErr('Social Security: only the last 4 digits.');
    if (row.status === 'terminated' && f.dashboard_access !== 'none' && !window.confirm('Marking them as former also turns off their dashboard sign-in. Continue?')) return;
    try {
      if (isNew) { const made = await q(sb.from('employees').insert(row).select('id').single()); window.location.hash = `/hr/employee/${made.id}`; }
      else { await q(sb.from('employees').update(row).eq('id', id)); await load(); setMsg('Saved.'); }
    } catch (x) { setErr(/employees_email_key/.test(x.message) ? 'Another employee file already uses that email.' : x.message); }
  };
  const remove = async () => {
    if (!window.confirm(`Delete ${fullName(f)}'s whole file, papers and training records? Usually it's better to mark them "Former" instead: the I-9 must be kept after someone leaves.`)) return;
    try {
      const docs = await q(sb.from('employee_documents').select('file_path').eq('employee_id', id));
      const recs = await q(sb.from('training_records').select('file_path').eq('employee_id', id));
      const paths = [...docs, ...recs].map((x) => x.file_path).filter(Boolean);
      if (f.dashboard_access !== 'none') { const { error } = await sb.rpc('hr_set_access', { eid: id, level: 'none' }); if (error) throw error; }
      if (paths.length) await sb.storage.from('hr').remove(paths);
      await q(sb.from('employees').delete().eq('id', id));
      window.location.hash = '/hr';
    } catch (x) { setErr(x.message); }
  };

  return (<>
    <div className="spread"><h1>{isNew ? 'New employee' : fullName(f)}</h1>{!isNew && <span className="badge">{STATUS_LABEL[f.status]}</span>}</div>
    {err && <div className="err">{err}</div>}
    <form className="card" onSubmit={save}>
      <h2 style={{ marginTop: 0 }}>Personal</h2>
      <div className="row">
        <div><label>First name</label><input required value={f.first_name} onChange={set('first_name')} /></div>
        <div><label>Last name</label><input required value={f.last_name} onChange={set('last_name')} /></div>
        <div><label>Goes by</label><input value={f.preferred_name} onChange={set('preferred_name')} /></div>
      </div>
      <div className="row">
        <div><label>Mobile</label><input type="tel" value={f.phone} onChange={set('phone')} /></div>
        <div><label>Email (also their sign-in)</label><input type="email" value={f.email} onChange={set('email')} /></div>
      </div>
      <label>Home address</label><input value={f.address} onChange={set('address')} autoComplete="off" />
      <div className="row">
        <div><label>Date of birth</label><input type="date" value={f.birth_date} onChange={set('birth_date')} /></div>
        <div><label>SSN, last 4 only</label><input inputMode="numeric" maxLength={4} pattern="\d{4}" value={f.ssn_last4} onChange={set('ssn_last4')} placeholder="1234" autoComplete="off" /></div>
      </div>
      <p className="small muted" style={{ margin: '4px 0 0' }}>The full Social Security number stays on the W-4 and I-9 below and with your payroll service. It is not typed into the app.</p>

      <h2>Emergency contact</h2>
      <div className="row">
        <div><label>Name</label><input value={f.emergency_name} onChange={set('emergency_name')} /></div>
        <div><label>Relationship</label><input value={f.emergency_relation} onChange={set('emergency_relation')} placeholder="Spouse, parent…" /></div>
      </div>
      <div className="row">
        <div><label>Phone</label><input type="tel" value={f.emergency_phone} onChange={set('emergency_phone')} /></div>
        <div><label>Second phone</label><input type="tel" value={f.emergency_phone2} onChange={set('emergency_phone2')} /></div>
      </div>

      <h2>Job</h2>
      <div className="row">
        <div><label>Job title</label><input value={f.job_title} onChange={set('job_title')} placeholder="Handyman, helper, office…" /></div>
        <div><label>Type</label><select value={f.employment_type} onChange={set('employment_type')}><option value="full_time">Full time</option><option value="part_time">Part time</option><option value="seasonal">Seasonal</option><option value="temporary">Temporary</option></select></div>
        <div><label>Works in</label><select value={f.work_state} onChange={set('work_state')}><option value="SC">South Carolina</option><option value="NC">North Carolina</option><option value="both">Both</option></select></div>
      </div>
      <div className="row">
        <div><label>Status</label><select value={f.status} onChange={set('status')}><option value="active">Active</option><option value="on_leave">On leave</option><option value="terminated">Former employee</option></select></div>
        <div><label>Hire date</label><input type="date" value={f.hire_date} onChange={set('hire_date')} /></div>
        {f.status === 'terminated' && <div><label>Last day</label><input type="date" value={f.end_date} onChange={set('end_date')} /></div>}
      </div>
      {f.status === 'terminated' && <><label>Reason they left</label><input value={f.end_reason} onChange={set('end_reason')} /></>}

      <h2>Pay {!showPay && !isNew && <button type="button" className="link small" onClick={() => setShowPay(true)}>Show</button>}</h2>
      {(showPay || isNew) ? (<>
        <div className="row">
          <div><label>Paid</label><select value={f.pay_type} onChange={set('pay_type')}><option value="hourly">Hourly</option><option value="salary">Salary</option></select></div>
          <div><label>{f.pay_type === 'hourly' ? 'Rate per hour $' : 'Yearly salary $'}</label><input type="number" step="0.01" min="0" value={f.pay_rate} onChange={set('pay_rate')} /></div>
          <div><label>Payday</label><select value={f.pay_schedule} onChange={set('pay_schedule')}><option value="weekly">Weekly</option><option value="biweekly">Every 2 weeks</option><option value="semimonthly">Twice a month</option><option value="monthly">Monthly</option></select></div>
        </div>
        <label className="check"><input type="checkbox" checked={!!f.overtime_exempt} onChange={set('overtime_exempt')} />Exempt from overtime (salaried managers only; field workers almost never qualify)</label>
      </>) : <p className="small muted" style={{ marginTop: 0 }}>Hidden so it isn't on screen in front of others. {f.pay_rate ? `(${f.pay_type === 'hourly' ? 'hourly' : 'salary'})` : ''}</p>}

      <h2>Driving</h2>
      <label className="check"><input type="checkbox" checked={!!f.drives_company_vehicle} onChange={set('drives_company_vehicle')} />Drives for work (company truck or their own)</label>
      <div className="row">
        <div><label>Driver's license #</label><input value={f.drivers_license_no} onChange={set('drivers_license_no')} autoComplete="off" /></div>
        <div style={{ flex: '0 1 90px' }}><label>State</label><input maxLength={2} value={f.drivers_license_state} onChange={set('drivers_license_state')} /></div>
        <div><label>Expires</label><input type="date" value={f.drivers_license_expires} onChange={set('drivers_license_expires')} /></div>
      </div>

      <h2>Hiring steps</h2>
      <div className="row">
        <div><label>E-Verify done on</label><input type="date" value={f.everify_done_on} onChange={set('everify_done_on')} /></div>
        <div><label>E-Verify case #</label><input value={f.everify_case_no} onChange={set('everify_case_no')} /></div>
      </div>
      <div className="row">
        <div><label>Reported as new hire on</label><input type="date" value={f.new_hire_reported_on} onChange={set('new_hire_reported_on')} /></div>
        <div><label>Handbook signed on</label><input type="date" value={f.handbook_signed_on} onChange={set('handbook_signed_on')} /></div>
      </div>
      <label>Notes</label><textarea value={f.notes} onChange={set('notes')} />
      {msg && <div className="ok">{msg}</div>}
      <div className="btns"><button className="btn sm">{isNew ? 'Create employee file' : 'Save'}</button>
        <a className="btn sm alt" href="#/hr">Cancel</a>
        {!isNew && <button type="button" className="link" style={{ marginLeft: 'auto', color: '#b00020' }} onClick={remove}>Delete file</button>}</div>
    </form>
    {!isNew && <>
      <AccessCard emp={f} id={id} reload={load} />
      <Papers emp={{ ...f, id }} />
      <EmployeeTrainings emp={{ ...f, id }} />
    </>}
  </>);
}

function AccessCard({ emp, id, reload }) {
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const change = async (level) => {
    if (level === emp.dashboard_access) return;
    if (level === 'office_hr' && !window.confirm(`Give ${fullName(emp)} HR access? They will see every employee's file, pay and papers.`)) return;
    setBusy(true); setErr('');
    const { error } = await sb.rpc('hr_set_access', { eid: id, level });
    setBusy(false);
    if (error) setErr(error.message); else reload();
  };
  return (
    <div className="card" id="access">
      <h2 style={{ marginTop: 0 }}>Dashboard access</h2>
      <div className="tabs" role="radiogroup" aria-label="Dashboard access">
        {Object.entries(ACCESS_LABEL).map(([k, label]) => (
          <button key={k} type="button" role="radio" aria-checked={emp.dashboard_access === k} disabled={busy || emp.status === 'terminated'}
            className={'btn sm' + (emp.dashboard_access === k ? '' : ' alt')} onClick={() => change(k)}>{label}</button>))}
      </div>
      {err && <div className="err">{err}</div>}
      <p className="small muted" style={{ margin: 0 }}>
        <strong>Office</strong> lets them sign in at this app with {emp.email || 'their email'} (Google or an emailed link) and see jobs, homeowners, subs and settings, the same as you. <strong>Office + HR</strong> also shows this HR tab. Even with <strong>No sign-in</strong> they can still sign in with that email to see their own safety trainings and read and sign the handbook, nothing else. Marking someone as a former employee turns all of it off.
      </p>
    </div>
  );
}

function Papers({ emp }) {
  const [docs, setDocs] = useState(null);
  const [err, setErr] = useState('');
  const [add, setAdd] = useState(null);
  const [busy, setBusy] = useState(false);
  const load = async () => setDocs(await q(sb.from('employee_documents').select('*').eq('employee_id', emp.id).order('created_at', { ascending: false })));
  useEffect(() => { load().catch((e) => setErr(e.message)); }, [emp.id]);
  const save = async (ev) => {
    ev.preventDefault(); setErr('');
    if (!add.file && !add.notes) return setErr('Pick a file (or write a note saying where the paper copy is).');
    setBusy(true);
    try {
      const file_path = add.file ? await uploadFile(emp.id, add.file) : null;
      await q(sb.from('employee_documents').insert({ employee_id: emp.id, kind: add.kind, title: blank(add.title) || add.file?.name || null, file_path, signed_on: blank(add.signed_on), expires_on: blank(add.expires_on), notes: blank(add.notes) }));
      if (add.kind === 'handbook_ack' && !emp.handbook_signed_on) await q(sb.from('employees').update({ handbook_signed_on: add.signed_on || today() }).eq('id', emp.id));
      setAdd(null); await load();
    } catch (x) { setErr(x.message); }
    setBusy(false);
  };
  const remove = async (d) => {
    if (d.kind === 'i9' && !window.confirm('I-9s must be kept 3 years after hire or 1 year after they leave, whichever is later. Delete anyway?')) return;
    if (d.kind !== 'i9' && !window.confirm(`Delete "${d.title || kindLabel(d.kind)}"?`)) return;
    try { if (d.file_path) await sb.storage.from('hr').remove([d.file_path]); await q(sb.from('employee_documents').delete().eq('id', d.id)); load(); } catch (x) { setErr(x.message); }
  };
  if (!docs) return <div className="card"><h2 style={{ marginTop: 0 }}>Papers on file</h2><p>{err || 'Loading…'}</p></div>;
  const needed = DOC_KINDS.filter((d) => d.need(emp));
  return (
    <div className="card" id="papers">
      <div className="spread"><h2 style={{ margin: 0 }}>Papers on file</h2>{!add && <button className="btn sm" onClick={() => setAdd({ kind: 'w4', title: '', signed_on: today(), expires_on: '', notes: '', file: null })}>+ Add a paper</button>}</div>
      {err && <div className="err">{err}</div>}
      <ul className="small" style={{ listStyle: 'none', padding: 0 }}>
        {needed.map((d) => { const has = docs.some((x) => x.kind === d.kind); return (
          <li key={d.kind} style={{ padding: '4px 0' }}><span aria-hidden="true">{has ? '✓' : '○'}</span> <strong>{d.label}</strong>{has ? '' : <span className="badge urgent" style={{ marginLeft: 6 }}>missing</span>}{d.tip && <div className="muted" style={{ marginLeft: 18 }}>{d.tip}</div>}</li>); })}
      </ul>
      {add && (
        <form className="card soft" onSubmit={save}>
          <div className="row">
            <div><label>What is it</label><select value={add.kind} onChange={(e) => setAdd({ ...add, kind: e.target.value })}>{DOC_KINDS.map((d) => <option key={d.kind} value={d.kind}>{d.label}</option>)}</select></div>
            <div><label>Name (optional)</label><input value={add.title} onChange={(e) => setAdd({ ...add, title: e.target.value })} placeholder="e.g. OSHA 10 card" /></div>
          </div>
          <div className="row">
            <div><label>Signed / issued</label><input type="date" value={add.signed_on} onChange={(e) => setAdd({ ...add, signed_on: e.target.value })} /></div>
            <div><label>Expires (if it does)</label><input type="date" value={add.expires_on} onChange={(e) => setAdd({ ...add, expires_on: e.target.value })} /></div>
          </div>
          <label>File (photo or PDF)</label><input type="file" accept="image/*,application/pdf" onChange={(e) => setAdd({ ...add, file: e.target.files[0] || null })} />
          <label>Notes</label><input value={add.notes} onChange={(e) => setAdd({ ...add, notes: e.target.value })} placeholder="e.g. paper copy in the locked file cabinet" />
          <div className="btns"><button className="btn sm" disabled={busy}>{busy ? 'Saving…' : 'Save paper'}</button><button type="button" className="btn sm alt" onClick={() => setAdd(null)}>Cancel</button></div>
        </form>)}
      {docs.length ? (
        <table><thead><tr><th>Paper</th><th className="hide-sm">Signed</th><th>Expires</th><th></th></tr></thead>
          <tbody>{docs.map((d) => (
            <tr key={d.id}>
              <td><strong>{kindLabel(d.kind)}</strong>{d.title && d.title !== kindLabel(d.kind) && <div className="small muted">{d.title}</div>}{d.notes && <div className="small muted">{d.notes}</div>}</td>
              <td className="hide-sm">{d.signed_on ? fmtDate(d.signed_on) : ''}</td>
              <td>{d.expires_on ? <span className={daysUntil(d.expires_on) < 30 ? 'badge urgent' : ''}>{fmtDate(d.expires_on)}</span> : ''}</td>
              <td className="num">{d.file_path && <button className="btn sm alt" onClick={() => openFile(d.file_path)}>Open</button>}{' '}<button className="link" style={{ color: '#b00020' }} onClick={() => remove(d)}>Delete</button></td>
            </tr>))}</tbody></table>) : <p className="small muted">Nothing uploaded yet.</p>}
      <p className="small muted" style={{ marginBottom: 0 }}>Files are private: only HR admins can open them, and each link stops working after 5 minutes. Keep medical papers (doctor's notes, drug tests) in a separate locked folder, not here.</p>
    </div>
  );
}

// ---------------- Trainings for one employee ----------------
function EmployeeTrainings({ emp }) {
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  const [pick, setPick] = useState('');
  const load = async () => {
    const [list, recs] = await Promise.all([
      q(sb.from('safety_trainings').select('*').eq('active', true).order('sort')),
      q(sb.from('training_records').select('*').eq('employee_id', emp.id).order('assigned_on', { ascending: false })),
    ]);
    setData({ list, recs });
  };
  useEffect(() => { load().catch((e) => setErr(e.message)); }, [emp.id]);
  if (!data) return <div className="card"><h2 style={{ marginTop: 0 }}>Safety trainings</h2><p>{err || 'Loading…'}</p></div>;
  const assign = async (ids) => {
    const rows = ids.filter((t) => !data.recs.some((r) => r.training_id === t && !r.completed_on)).map((t) => ({ employee_id: emp.id, training_id: t, due_on: addMonths(today(), 1) }));
    if (!rows.length) return;
    try { await q(sb.from('training_records').insert(rows)); setPick(''); load(); } catch (x) { setErr(x.message); }
  };
  const latest = (tid) => data.recs.find((r) => r.training_id === tid);
  const missingRequired = data.list.filter((t) => t.required_for_all && !latest(t.id)).map((t) => t.id);
  return (
    <div className="card" id="trainings">
      <div className="spread"><h2 style={{ margin: 0 }}>Safety trainings</h2>
        {missingRequired.length > 0 && <button className="btn sm" onClick={() => assign(missingRequired)}>Assign the {missingRequired.length} required</button>}</div>
      {err && <div className="err">{err}</div>}
      {data.recs.length ? <TrainingTable recs={data.recs} trainings={data.list} reload={load} /> : <p className="small muted">None assigned yet.</p>}
      <div className="row">
        <div><label>Assign a training</label><select value={pick} onChange={(e) => setPick(e.target.value)}><option value="">Pick one…</option>{data.list.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}</select></div>
        <div style={{ flex: '0 0 auto' }}><button className="btn sm" disabled={!pick} onClick={() => assign([pick])}>Assign</button></div>
      </div>
    </div>
  );
}

// Shared table of training records, with "mark done" and certificate upload.
function TrainingTable({ recs, trainings, emps, reload }) {
  const [done, setDone] = useState(null);
  const [err, setErr] = useState('');
  const tById = useMemo(() => Object.fromEntries(trainings.map((t) => [t.id, t])), [trainings]);
  const save = async (ev) => {
    ev.preventDefault(); setErr('');
    try {
      const t = tById[done.training_id];
      const file_path = done.file ? await uploadFile(done.employee_id, done.file) : done.file_path || null;
      await q(sb.from('training_records').update({
        completed_on: done.completed_on, trainer: blank(done.trainer), notes: blank(done.notes), file_path,
        expires_on: t?.renew_months ? addMonths(done.completed_on, t.renew_months) : null,
      }).eq('id', done.id));
      setDone(null); reload();
    } catch (x) { setErr(x.message); }
  };
  const remove = async (r) => {
    if (!window.confirm('Remove this training record?')) return;
    try { if (r.file_path) await sb.storage.from('hr').remove([r.file_path]); await q(sb.from('training_records').delete().eq('id', r.id)); reload(); } catch (x) { setErr(x.message); }
  };
  return (<>
    {err && <div className="err">{err}</div>}
    <table><thead><tr>{emps && <th>Employee</th>}<th>Training</th><th>Status</th><th className="hide-sm">Done</th><th className="hide-sm">Next due</th><th></th></tr></thead>
      <tbody>{recs.map((r) => { const s = trainingState(r); const e = emps && emps.find((x) => x.id === r.employee_id); return (
        <tr key={r.id}>
          {emps && <td>{e ? <a href={`#/hr/employee/${e.id}`}>{fullName(e)}</a> : ''}</td>}
          <td>{tById[r.training_id]?.title || 'Training'}{r.trainer && <div className="small muted">by {r.trainer}</div>}</td>
          <td><span className={STATE_BADGE[s]}>{s}</span>
            {r.best_score != null && <div className="small muted">test {r.best_score}%{r.test_passed_on && !r.completed_on && tById[r.training_id]?.hands_on ? ', needs hands-on sign-off' : ''}</div>}</td>
          <td className="hide-sm">{r.completed_on ? fmtDate(r.completed_on) : ''}</td>
          <td className="hide-sm">{r.completed_on ? (r.expires_on ? fmtDate(r.expires_on) : 'once') : (r.due_on ? fmtDate(r.due_on) : '')}</td>
          <td className="num">
            {r.file_path && <><button className="btn sm alt" onClick={() => openFile(r.file_path)}>Sign-in sheet</button>{' '}</>}
            <button className="link" onClick={() => setDone({ ...r, completed_on: r.completed_on || today(), trainer: r.trainer || '', notes: r.notes || '', file: null })}>{r.completed_on ? 'Edit' : (tById[r.training_id]?.hands_on ? 'Sign off' : 'Mark done')}</button>{' · '}
            <button className="link" style={{ color: '#b00020' }} onClick={() => remove(r)}>Remove</button></td>
        </tr>); })}</tbody></table>
    {done && (
      <form className="card soft" onSubmit={save} style={{ marginTop: 12 }}>
        <strong>{tById[done.training_id]?.title}</strong>
        <div className="row">
          <div><label>Completed on</label><input type="date" required value={done.completed_on} onChange={(e) => setDone({ ...done, completed_on: e.target.value })} /></div>
          <div><label>Taught by</label><input value={done.trainer} onChange={(e) => setDone({ ...done, trainer: e.target.value })} placeholder="You, a course, Red Cross…" /></div>
        </div>
        <label>Sign-in sheet or certificate (optional)</label><input type="file" accept="image/*,application/pdf" onChange={(e) => setDone({ ...done, file: e.target.files[0] || null })} />
        <label>Notes</label><input value={done.notes} onChange={(e) => setDone({ ...done, notes: e.target.value })} />
        <div className="btns"><button className="btn sm">Save</button><button type="button" className="btn sm alt" onClick={() => setDone(null)}>Cancel</button></div>
      </form>)}
  </>);
}

// ---------------- Handbook ----------------
function Handbook() {
  const [secs, setSecs] = useState(null);
  const [emps, setEmps] = useState([]);
  const [edit, setEdit] = useState(null);
  const [err, setErr] = useState('');
  const load = async () => {
    const [s, e] = await Promise.all([
      q(sb.from('handbook_sections').select('*').order('sort')),
      q(sb.from('employees').select('id, first_name, last_name, preferred_name, handbook_signed_on, status').neq('status', 'terminated').order('last_name')),
    ]);
    setSecs(s); setEmps(e);
  };
  useEffect(() => { load().catch((x) => setErr(x.message)); }, []);
  if (!secs) return <p>{err || 'Loading…'}</p>;
  const lastChange = secs.reduce((m, s) => (s.updated_at > m ? s.updated_at : m), '');
  const save = async (ev) => {
    ev.preventDefault(); setErr('');
    const row = { title: edit.title, body: edit.body, sort: Number(edit.sort) || 0, updated_at: new Date().toISOString() };
    try { if (edit.id) await q(sb.from('handbook_sections').update(row).eq('id', edit.id)); else await q(sb.from('handbook_sections').insert(row)); setEdit(null); load(); } catch (x) { setErr(x.message); }
  };
  const move = async (i, d) => {
    const a = secs[i]; const b = secs[i + d]; if (!b) return;
    try { await q(sb.from('handbook_sections').update({ sort: b.sort }).eq('id', a.id)); await q(sb.from('handbook_sections').update({ sort: a.sort }).eq('id', b.id)); load(); } catch (x) { setErr(x.message); }
  };
  const remove = async (s) => { if (!window.confirm(`Delete the section "${s.title}"?`)) return; try { await q(sb.from('handbook_sections').delete().eq('id', s.id)); load(); } catch (x) { setErr(x.message); } };
  const starter = secs.some((s) => /STARTER TEMPLATE|\[Owner:/.test(s.body));
  return (<>
    <div className="spread"><h1>Employee handbook</h1>
      <div className="btns noprint" style={{ margin: 0 }}><button className="btn sm alt" onClick={() => window.print()}>Print</button><button className="btn sm" onClick={() => setEdit({ title: '', body: '', sort: (secs.at(-1)?.sort || 0) + 1 })}>+ Add section</button></div></div>
    {err && <div className="err">{err}</div>}
    {starter && <div className="card soft noprint"><strong>Starter template: needs your review.</strong> These sections are a draft to edit, not finished policy. Fill in every <code>[Owner: …]</code> spot and delete the "STARTER TEMPLATE" line once you're happy. It's worth having an employment attorney look it over once.</div>}
    {edit && (
      <form className="card noprint" onSubmit={save}>
        <label>Section title</label><input required value={edit.title} onChange={(e) => setEdit({ ...edit, title: e.target.value })} />
        <label>Text</label><textarea style={{ minHeight: 260 }} value={edit.body} onChange={(e) => setEdit({ ...edit, body: e.target.value })} />
        <div className="btns"><button className="btn sm">Save section</button><button type="button" className="btn sm alt" onClick={() => setEdit(null)}>Cancel</button></div>
      </form>)}
    {secs.map((s, i) => (
      <section key={s.id} className="card">
        <div className="spread"><h2 style={{ margin: 0 }}>{i + 1}. {s.title}</h2>
          <span className="noprint small"><button className="link" onClick={() => move(i, -1)} disabled={!i} aria-label={`Move ${s.title} up`}>↑</button> <button className="link" onClick={() => move(i, 1)} disabled={i === secs.length - 1} aria-label={`Move ${s.title} down`}>↓</button> · <button className="link" onClick={() => setEdit(s)}>Edit</button> · <button className="link" style={{ color: '#b00020' }} onClick={() => remove(s)}>Delete</button></span></div>
        <div style={{ whiteSpace: 'pre-wrap', marginTop: 8 }}>{s.body}</div>
      </section>))}
    <div className="card noprint">
      <h2 style={{ marginTop: 0 }}>Who has signed it</h2>
      {lastChange && <p className="small muted" style={{ marginTop: 0 }}>Last changed {fmtDate(lastChange)}. Anyone who signed before that should sign the new version.</p>}
      {!emps.length ? <p className="small muted">No current employees yet.</p> : (
        <ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>{emps.map((e) => {
          const ok = e.handbook_signed_on && e.handbook_signed_on >= String(lastChange).slice(0, 10);
          return <li key={e.id} style={{ padding: '4px 0' }}><a href={`#/hr/employee/${e.id}`}>{fullName(e)}</a>{' '}{e.handbook_signed_on ? <span className={ok ? 'badge solid' : 'badge urgent'}>{ok ? 'signed ' : 'old version, signed '}{fmtDate(e.handbook_signed_on)}</span> : <span className="badge urgent">not signed</span>}</li>;
        })}</ul>)}
      <p className="small muted" style={{ marginBottom: 0 }}>Employees can sign it themselves: they sign in at the app with the email on their file (the website's Employee Login link) and press "I have read it: sign". Or print the Acknowledgment section, have them sign it on paper, and upload it on their file.</p>
    </div>
  </>);
}

// ---------------- Safety trainings ----------------
export const CATEGORY = { core: 'Construction safety (everyone)', equipment: 'Lifts and equipment', trade: 'Trade trainings' };

// Lesson text: lines starting with "- " become bullet points.
export function Lesson({ text }) {
  if (!text) return null;
  const blocks = []; let list = null;
  for (const line of String(text).split('\n')) {
    if (/^\s*-\s+/.test(line)) { if (!list) { list = []; blocks.push(list); } list.push(line.replace(/^\s*-\s+/, '')); }
    else { list = null; if (line.trim()) blocks.push(line); }
  }
  return <div className="lesson">{blocks.map((b, i) => (Array.isArray(b) ? <ul key={i}>{b.map((li, j) => <li key={j}>{li}</li>)}</ul> : <p key={i}>{b}</p>))}</div>;
}
export function Links({ links }) {
  const list = Array.isArray(links) ? links : [];
  if (!list.length) return null;
  const vids = list.filter((l) => l.kind === 'video'); const rd = list.filter((l) => l.kind !== 'video');
  const Item = ({ l }) => <li><a href={l.url} target="_blank" rel="noopener noreferrer">{l.title}</a></li>;
  return (<div className="small">
    {vids.length > 0 && <><strong>OSHA videos</strong><ul className="linklist">{vids.map((l, i) => <Item key={i} l={l} />)}</ul></>}
    {rd.length > 0 && <><strong>Official reading</strong><ul className="linklist">{rd.map((l, i) => <Item key={i} l={l} />)}</ul></>}
  </div>);
}
const linksToText = (links) => (Array.isArray(links) ? links : []).map((l) => `${l.kind === 'video' ? 'video' : 'read'} | ${l.title} | ${l.url}`).join('\n');
const textToLinks = (t) => String(t || '').split('\n').map((x) => x.split('|').map((y) => y.trim())).filter((x) => x.length >= 3 && /^https:\/\//.test(x[2]))
  .map(([kind, title, url]) => ({ kind: kind === 'video' ? 'video' : 'read', title, url }));

function Safety() {
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  const [edit, setEdit] = useState(null);
  const [open, setOpen] = useState(null);
  const [view, setView] = useState('attention');
  const load = async () => {
    const [list, recs, emps, qs, attempts] = await Promise.all([
      q(sb.from('safety_trainings').select('*').order('sort')),
      q(sb.from('training_records').select('*').order('assigned_on', { ascending: false })),
      q(sb.from('employees').select('id, first_name, last_name, preferred_name, status').neq('status', 'terminated').order('last_name')),
      q(sb.from('training_questions').select('id, training_id')),
      q(sb.from('training_attempts').select('*').order('taken_at', { ascending: false }).limit(300)),
    ]);
    setData({ list, recs, emps, qs, attempts });
  };
  useEffect(() => { load().catch((x) => setErr(x.message)); }, []);
  if (!data) return <p>{err || 'Loading…'}</p>;
  const activeIds = new Set(data.emps.map((e) => e.id));
  const recs = data.recs.filter((r) => activeIds.has(r.employee_id));
  // only the newest record per employee + training counts toward status
  const newest = recs.filter((r, i) => recs.findIndex((x) => x.employee_id === r.employee_id && x.training_id === r.training_id) === i);
  const attention = newest.filter((r) => trainingState(r) !== 'current');
  const nQ = (t) => data.qs.filter((x) => x.training_id === t.id).length;
  const save = async (ev) => {
    ev.preventDefault(); setErr('');
    const row = {
      title: edit.title, description: blank(edit.description), category: edit.category || 'core', osha_ref: blank(edit.osha_ref), lesson: blank(edit.lesson),
      links: textToLinks(edit.linksText ?? linksToText(edit.links)), pass_pct: Number(edit.pass_pct) || 80, hands_on: !!edit.hands_on,
      renew_months: edit.renew_months === '' || edit.renew_months == null ? null : Number(edit.renew_months),
      required_for_all: !!edit.required_for_all, active: edit.active !== false, sort: Number(edit.sort) || 0, updated_at: new Date().toISOString(),
    };
    try { if (edit.id) await q(sb.from('safety_trainings').update(row).eq('id', edit.id)); else await q(sb.from('safety_trainings').insert(row)); setEdit(null); load(); } catch (x) { setErr(x.message); }
  };
  const assignAll = async (t) => {
    const rows = data.emps.filter((e) => !newest.some((r) => r.employee_id === e.id && r.training_id === t.id && trainingState(r) !== 'expired'))
      .map((e) => ({ employee_id: e.id, training_id: t.id, due_on: addMonths(today(), 1) }));
    if (!rows.length) return window.alert('Everyone already has this one.');
    if (!window.confirm(`Assign "${t.title}" to ${rows.length} employee${rows.length === 1 ? '' : 's'}, due in a month?`)) return;
    try { await q(sb.from('training_records').insert(rows)); load(); } catch (x) { setErr(x.message); }
  };
  const count = (t) => newest.filter((r) => r.training_id === t.id && trainingState(r) === 'current').length;
  const tTitle = (id) => data.list.find((t) => t.id === id)?.title || 'Training';
  const eName = (id) => { const e = data.emps.find((x) => x.id === id); return e ? fullName(e) : 'Former employee'; };
  return (<>
    <div className="spread"><h1>Safety trainings</h1><button className="btn sm" onClick={() => setEdit({ title: '', description: '', category: 'core', osha_ref: '', lesson: '', linksText: '', pass_pct: 80, hands_on: false, renew_months: 12, required_for_all: false, active: true, sort: (data.list.at(-1)?.sort || 0) + 1 })}>+ Add training</button></div>
    {err && <div className="err">{err}</div>}
    <div className="tabs">
      <button className={'btn sm' + (view === 'attention' ? '' : ' alt')} onClick={() => setView('attention')}>Needs attention ({attention.length})</button>
      <button className={'btn sm' + (view === 'all' ? '' : ' alt')} onClick={() => setView('all')}>All records ({newest.length})</button>
      <button className={'btn sm' + (view === 'scores' ? '' : ' alt')} onClick={() => setView('scores')}>Test scores ({data.attempts.length})</button>
      <button className={'btn sm' + (view === 'list' ? '' : ' alt')} onClick={() => setView('list')}>Training list ({data.list.filter((t) => t.active).length})</button>
    </div>
    {edit && (
      <form className="card" onSubmit={save}>
        <label>Training</label><input required value={edit.title} onChange={(e) => setEdit({ ...edit, title: e.target.value })} />
        <div className="row">
          <div><label>Group</label><select value={edit.category || 'core'} onChange={(e) => setEdit({ ...edit, category: e.target.value })}>{Object.entries(CATEGORY).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
          <div><label>OSHA rule</label><input value={edit.osha_ref || ''} onChange={(e) => setEdit({ ...edit, osha_ref: e.target.value })} placeholder="29 CFR 1926…" /></div>
        </div>
        <label>What it's for</label><input value={edit.description || ''} onChange={(e) => setEdit({ ...edit, description: e.target.value })} />
        <label>Lesson (start a line with "- " for a bullet)</label><textarea style={{ minHeight: 220 }} value={edit.lesson || ''} onChange={(e) => setEdit({ ...edit, lesson: e.target.value })} />
        <label>Videos and reading, one per line: video | Title | https://…  or  read | Title | https://…</label>
        <textarea style={{ minHeight: 100, fontSize: '.85rem' }} value={edit.linksText ?? linksToText(edit.links)} onChange={(e) => setEdit({ ...edit, linksText: e.target.value })} />
        <div className="row">
          <div><label>Repeat every (months)</label><input type="number" min="0" value={edit.renew_months ?? ''} onChange={(e) => setEdit({ ...edit, renew_months: e.target.value })} placeholder="blank = once" /></div>
          <div><label>Passing score %</label><input type="number" min="1" max="100" value={edit.pass_pct ?? 80} onChange={(e) => setEdit({ ...edit, pass_pct: e.target.value })} /></div>
        </div>
        <label className="check"><input type="checkbox" checked={!!edit.hands_on} onChange={(e) => setEdit({ ...edit, hands_on: e.target.checked })} />Needs a hands-on sign-off from a supervisor after the test</label>
        <label className="check"><input type="checkbox" checked={!!edit.required_for_all} onChange={(e) => setEdit({ ...edit, required_for_all: e.target.checked })} />Required for every employee</label>
        <label className="check"><input type="checkbox" checked={edit.active !== false} onChange={(e) => setEdit({ ...edit, active: e.target.checked })} />In use</label>
        <div className="btns"><button className="btn sm">Save training</button><button type="button" className="btn sm alt" onClick={() => setEdit(null)}>Cancel</button></div>
      </form>)}
    {view === 'list' ? (<>
      <div className="card soft"><strong>Starter content: needs your review.</strong> Lessons and tests are written from OSHA's construction rules (29 CFR 1926) and link only to official OSHA and EPA pages and Department of Labor videos. They don't replace hands-on training by a competent person: trainings marked "hands-on" stay open until you sign them off.</div>
      {Object.entries(CATEGORY).map(([cat, label]) => {
        const list = data.list.filter((t) => (t.category || 'core') === cat);
        if (!list.length) return null;
        return (<section key={cat}><h2>{label}</h2>{list.map((t) => (
          <div key={t.id} className="card" style={{ opacity: t.active ? 1 : 0.5 }}>
            <div className="spread"><button type="button" className="link" style={{ fontWeight: 700, textAlign: 'left' }} onClick={() => setOpen(open === t.id ? null : t.id)} aria-expanded={open === t.id}>{t.title}</button>
              <span className="small"><button className="link" onClick={() => assignAll(t)}>Assign to everyone</button> · <button className="link" onClick={() => setEdit({ ...t, linksText: undefined })}>Edit</button></span></div>
            {t.description && <div className="small">{t.description}</div>}
            <div className="small muted" style={{ marginTop: 4 }}>{t.osha_ref}</div>
            <div className="small" style={{ marginTop: 6 }}>{t.renew_months ? `Every ${t.renew_months} months` : 'Once'} · {t.required_for_all ? 'Everyone' : 'Only those who need it'} · {nQ(t)} test questions{t.hands_on ? ' · hands-on sign-off' : ''} · {count(t)} of {data.emps.length} current</div>
            {open === t.id && <div style={{ marginTop: 12 }}><Lesson text={t.lesson} /><Links links={t.links} /><Questions training={t} onChange={load} /></div>}
          </div>))}</section>);
      })}
    </>) : view === 'scores' ? (
      data.attempts.length ? (
        <table><thead><tr><th>Employee</th><th>Training</th><th>Score</th><th className="hide-sm">Taken</th></tr></thead>
          <tbody>{data.attempts.map((a) => (
            <tr key={a.id}><td>{eName(a.employee_id)}</td><td>{tTitle(a.training_id)}</td>
              <td><span className={a.passed ? 'badge solid' : 'badge urgent'}>{a.score}% {a.passed ? 'pass' : 'fail'}</span> <span className="small muted">{a.correct}/{a.total}</span></td>
              <td className="hide-sm">{fmtDate(a.taken_at)}</td></tr>))}</tbody></table>
      ) : <p className="muted">No tests taken yet. Employees take them from their own sign-in.</p>
    ) : (view === 'attention' ? attention : newest).length ? (
      <TrainingTable recs={view === 'attention' ? attention : newest} trainings={data.list} emps={data.emps} reload={load} />
    ) : <p className="muted">{view === 'attention' ? 'Everyone is up to date.' : 'No trainings assigned yet. Open an employee file and press "Assign the required", or use "Assign to everyone" on the training list.'}</p>}
  </>);
}

// The owner's editor for one training's test questions.
function Questions({ training, onChange }) {
  const [list, setList] = useState(null);
  const [edit, setEdit] = useState(null);
  const [err, setErr] = useState('');
  const load = async () => setList(await q(sb.from('training_questions').select('*').eq('training_id', training.id).order('sort')));
  useEffect(() => { load().catch((x) => setErr(x.message)); }, [training.id]);
  const save = async (ev) => {
    ev.preventDefault(); setErr('');
    const choices = edit.choicesText.split('\n').map((x) => x.trim()).filter(Boolean);
    const answer = Number(edit.answer) - 1;
    if (choices.length < 2) return setErr('Give at least 2 answers, one per line.');
    if (!(answer >= 0 && answer < choices.length)) return setErr(`The right answer number must be 1 to ${choices.length}.`);
    const row = { training_id: training.id, question: edit.question, choices, answer, explain: blank(edit.explain), sort: Number(edit.sort) || 0 };
    try { if (edit.id) await q(sb.from('training_questions').update(row).eq('id', edit.id)); else await q(sb.from('training_questions').insert(row)); setEdit(null); await load(); onChange?.(); } catch (x) { setErr(x.message); }
  };
  const remove = async (x) => { if (!window.confirm('Delete this question?')) return; try { await q(sb.from('training_questions').delete().eq('id', x.id)); await load(); onChange?.(); } catch (e) { setErr(e.message); } };
  if (!list) return <p className="small">{err || 'Loading test…'}</p>;
  return (
    <div style={{ marginTop: 12 }}>
      <div className="spread"><strong>Test ({list.length} questions, pass at {training.pass_pct || 80}%)</strong>
        <button className="link small" onClick={() => setEdit({ question: '', choicesText: '', answer: 1, explain: '', sort: (list.at(-1)?.sort || 0) + 1 })}>+ Add question</button></div>
      {err && <div className="err">{err}</div>}
      <ol className="small">{list.map((x) => (
        <li key={x.id} style={{ marginBottom: 8 }}>{x.question}
          <ul>{x.choices.map((c, i) => <li key={i} style={i === x.answer ? { fontWeight: 700 } : undefined}>{c}{i === x.answer ? ' ✓' : ''}</li>)}</ul>
          {x.explain && <div className="muted">{x.explain}</div>}
          <button className="link" onClick={() => setEdit({ ...x, choicesText: x.choices.join('\n'), answer: x.answer + 1 })}>Edit</button> · <button className="link" style={{ color: '#b00020' }} onClick={() => remove(x)}>Delete</button>
        </li>))}</ol>
      {edit && (
        <form className="card soft" onSubmit={save}>
          <label>Question</label><input required value={edit.question} onChange={(e) => setEdit({ ...edit, question: e.target.value })} />
          <label>Answers, one per line</label><textarea value={edit.choicesText} onChange={(e) => setEdit({ ...edit, choicesText: e.target.value })} />
          <div className="row"><div><label>Right answer is line number</label><input type="number" min="1" value={edit.answer} onChange={(e) => setEdit({ ...edit, answer: e.target.value })} /></div></div>
          <label>Why (shown after they answer)</label><input value={edit.explain || ''} onChange={(e) => setEdit({ ...edit, explain: e.target.value })} />
          <div className="btns"><button className="btn sm">Save question</button><button type="button" className="btn sm alt" onClick={() => setEdit(null)}>Cancel</button></div>
        </form>)}
    </div>
  );
}

// An employee taking a test. The questions come without answers; the database grades it.
function TakeTest({ recordId, onDone, onCancel }) {
  const [test, setTest] = useState(null);
  const [ans, setAns] = useState({});
  const [result, setResult] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { sb.rpc('my_test', { p_record: recordId }).then(({ data, error }) => (error ? setErr(error.message) : setTest(data))); }, [recordId]);
  if (err && !test) return <div className="err">{err}</div>;
  if (!test) return <p>Loading test…</p>;
  const submit = async (ev) => {
    ev.preventDefault();
    if (Object.keys(ans).length < test.questions.length) return setErr('Answer every question first.');
    setBusy(true); setErr('');
    const { data, error } = await sb.rpc('submit_test', { p_record: recordId, p_answers: ans });
    setBusy(false);
    if (error) setErr(error.message); else setResult(data);
  };
  if (result) return (
    <div className="card soft" role="status">
      <h3 style={{ marginTop: 0 }}>{result.passed ? 'Passed' : 'Not passed yet'}: {result.score}% ({result.correct} of {result.total})</h3>
      {result.passed && result.hands_on && <p>Your supervisor still needs to check you hands-on before this training counts as done.</p>}
      {!result.passed && <p>You need {result.pass_pct}% to pass. Review the lesson and try again.</p>}
      {result.missed?.length > 0 && <><strong>Review</strong><ol className="small">{result.missed.map((m, i) => <li key={i}>{m.question}<div><strong>Answer:</strong> {m.right}</div>{m.explain && <div className="muted">{m.explain}</div>}</li>)}</ol></>}
      <div className="btns"><button className="btn sm" onClick={onDone}>Done</button></div>
    </div>);
  return (
    <form className="card soft" onSubmit={submit}>
      <h3 style={{ marginTop: 0 }}>Test: {test.title}</h3>
      <p className="small muted" style={{ marginTop: 0 }}>{test.questions.length} questions. Pass at {test.pass_pct}%. You can retake it.</p>
      {test.questions.map((x, n) => (
        <fieldset key={x.id} style={{ border: 0, padding: 0, margin: '0 0 14px' }}>
          <legend style={{ fontWeight: 700, marginBottom: 6 }}>{n + 1}. {x.question}</legend>
          {x.choices.map((c, i) => (
            <label key={i} className="check" style={{ display: 'flex', gap: 8, alignItems: 'flex-start', padding: '6px 0' }}>
              <input type="radio" name={'q' + x.id} checked={ans[x.id] === i} onChange={() => setAns({ ...ans, [x.id]: i })} />{c}</label>))}
        </fieldset>))}
      {err && <div className="err">{err}</div>}
      <div className="btns"><button className="btn" disabled={busy}>{busy ? 'Grading…' : 'Submit answers'}</button><button type="button" className="btn alt" onClick={onCancel}>Cancel</button></div>
    </form>
  );
}

// ---------------- What an employee sees when they sign in ----------------
// Employees with no office access land here after signing in; office users reach it at #/me.
// It only shows what the my_hr() database function hands back: their own trainings and the handbook.
export function useMyHr(enabled = true) {
  const [state, setState] = useState(enabled ? { loading: true } : { loading: false, data: null });
  const load = async () => {
    const { data, error } = await sb.rpc('my_hr');
    setState({ loading: false, data: error ? null : data || null });
  };
  useEffect(() => { if (enabled) load(); }, [enabled]);
  return [state, load];
}

export function MyHR({ data, reload, office = false }) {
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const [openT, setOpenT] = useState(null);
  const [testing, setTesting] = useState(null);
  const me = data.employee;
  const changed = String(data.handbook_updated || '').slice(0, 10);
  const signedCurrent = me.handbook_signed_on && (!changed || me.handbook_signed_on >= changed);
  const sign = async () => {
    if (!window.confirm('Sign the handbook? This records that you received and read it, with today\'s date.')) return;
    setBusy(true); setErr('');
    const { error } = await sb.rpc('sign_handbook');
    setBusy(false);
    if (error) setErr(error.message); else reload();
  };
  const due = data.trainings.filter((t) => trainingState(t) !== 'current');
  return (<>
    <h1>Hi {me.preferred_name || me.first_name}</h1>
    {err && <div className="err">{err}</div>}
    <div className="card" id="my-trainings">
      <h2 style={{ marginTop: 0 }}>My safety trainings</h2>
      {!data.trainings.length ? <p className="small muted" style={{ margin: 0 }}>Nothing assigned to you yet.</p> : (<>
        {due.length > 0 && <p className="small" style={{ marginTop: 0 }}><strong>{due.length} to do.</strong> Open each one, read the lesson, watch the videos, then take the test.</p>}
        {data.trainings.map((t) => { const s = trainingState(t); const isOpen = openT === t.record_id; return (
          <div key={t.record_id} className="trow">
            <div className="spread">
              <button type="button" className="link" style={{ fontWeight: 700, textAlign: 'left' }} aria-expanded={isOpen} onClick={() => { setOpenT(isOpen ? null : t.record_id); setTesting(null); }}>{t.title}</button>
              <span className={STATE_BADGE[s]}>{s}</span></div>
            <div className="small muted">
              {t.completed_on ? `Done ${fmtDate(t.completed_on)}${t.expires_on ? ` · next due ${fmtDate(t.expires_on)}` : ''}` : (t.due_on ? `Due ${fmtDate(t.due_on)}` : '')}
              {t.best_score != null ? ` · best test score ${t.best_score}%` : ''}
              {t.test_passed_on && t.hands_on && !t.completed_on ? ' · test passed, waiting for hands-on sign-off' : ''}</div>
            {isOpen && (<div style={{ marginTop: 10 }}>
              {t.osha_ref && <div className="small muted">{t.osha_ref}</div>}
              <Lesson text={t.lesson} />
              <Links links={t.links} />
              {testing === t.record_id
                ? <TakeTest recordId={t.record_id} onCancel={() => setTesting(null)} onDone={() => { setTesting(null); reload(); }} />
                : Number(t.questions) > 0
                  ? <div className="btns"><button className="btn sm" onClick={() => setTesting(t.record_id)}>{t.test_passed_on ? 'Retake the test' : 'Take the test'}</button></div>
                  : <p className="small muted">No online test for this one. Your supervisor signs it off.</p>}
            </div>)}
          </div>); })}
      </>)}
    </div>
    <div className="card" id="my-handbook">
      <div className="spread"><h2 style={{ margin: 0 }}>Employee handbook</h2>
        {signedCurrent ? <span className="badge solid">Signed {fmtDate(me.handbook_signed_on)}</span> : <span className="badge urgent">{me.handbook_signed_on ? 'Updated: please sign again' : 'Please read and sign'}</span>}</div>
      <p className="small muted">{changed ? `Last changed ${fmtDate(changed)}.` : ''}</p>
      <div className="btns" style={{ marginTop: 0 }}><button className="btn sm alt" onClick={() => setOpen((v) => !v)}>{open ? 'Hide handbook' : 'Read the handbook'}</button></div>
      {open && data.handbook.map((s, i) => (
        <section key={i} style={{ marginTop: 16 }}><h3 style={{ marginBottom: 4 }}>{i + 1}. {s.title}</h3><div style={{ whiteSpace: 'pre-wrap' }}>{s.body}</div></section>))}
      {!signedCurrent && open && (
        <div className="card soft" style={{ marginTop: 16 }}>
          <p style={{ marginTop: 0 }}>I received the Running With Tools Handyman employee handbook. I understand I should read it, ask questions about anything unclear, and follow it. I understand it is not a contract and my employment is at will.</p>
          <button className="btn" disabled={busy} onClick={sign}>{busy ? 'Signing…' : 'I have read it: sign'}</button>
        </div>)}
    </div>
    {!office && <p className="small muted">Need the jobs dashboard? Ask the owner to turn on office access for you.</p>}
  </>);
}
