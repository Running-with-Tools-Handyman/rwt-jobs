// HR: employee files (with dashboard access), the employee handbook, and safety trainings.
// Everything here is private to "HR admins" (see supabase/migrations/20261215_hr.sql): giving an
// employee office access does not let them see this tab. Files live in the private "hr" bucket
// and open with links that stop working after 5 minutes.
import React, { useEffect, useMemo, useState } from 'react';
import { sb, fmtDate, telHref, smsHref, mailHref, link, appBase, todayET } from './lib.js';
import { GetApp, isPhone, openStored, webPhoto } from './platform.jsx';
import { NavRow } from './nav.jsx';
import { SignBlock, SignedLine } from './signature.jsx';
import { Page, q } from './owner.jsx';
import { Payroll, PayStubs, MyPayStubs } from './payroll.jsx';
import { FieldDay } from './field.jsx';
import { MyVehicles, EmployeeVehicles } from './assets.jsx';
import { videoSummary } from './training_videos.jsx';
import { Lesson, Links, TrainingList, TrainingCertificate, PracticalChecklist, employeeApi, officeCertificate, trainingState, STATE_BADGE } from './my_trainings.jsx';

const today = todayET;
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
  const t = [['/hr', 'Employees'], ['/hr/payroll', 'Payroll'], ['/hr/handbook', 'Handbook'], ['/hr/safety', 'Safety trainings']];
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
  if (sub === 'print') return <Page><PrintFiles id={id} /></Page>;
  if (sub === 'payroll') return <Page><HrTabs on="/hr/payroll" /><Payroll runId={id} /></Page>;
  if (sub === 'paystubs' && id) return <Page><PayStubs runId={id} /></Page>;
  return <Page><HrTabs on="/hr" /><Employees /></Page>;
}

// ---------------- paperwork every employee needs ----------------
// need(e) says whether this kind of paper is required for that employee.
export const DOC_KINDS = [
  { kind: 'w4', label: 'Federal W-4', need: () => true, tip: 'Withholding. Keep at least 4 years.' },
  { kind: 'state_w4', label: 'State withholding (SC W-4 / NC-4)', need: () => true, tip: 'SC W-4 for South Carolina, NC-4 for North Carolina.' },
  { kind: 'i9', label: 'Form I-9 and ID copies', need: () => true, tip: 'Done by day 3. Keep 3 years after hire or 1 year after they leave, whichever is later.' },
  { kind: 'everify', label: 'E-Verify confirmation', need: (e) => e.work_state !== 'NC', tip: 'South Carolina requires E-Verify for every new hire. North Carolina only at 25+ employees.' },
  { kind: 'handbook_ack', label: 'Signed handbook acknowledgment', need: () => true, tip: 'They sign it in the app with their finger or mouse (My trainings & handbook), or print the last page, have them sign, and upload it.' },
  { kind: 'info_cert', label: 'Signed employee info form', need: () => false },
  { kind: 'offer_letter', label: 'Offer letter / job description', need: () => false },
  { kind: 'direct_deposit', label: 'Direct deposit form', need: () => false },
  { kind: 'drivers_license', label: "Driver's license copy", need: (e) => !!e.drives_company_vehicle, alt: ['dl_front'] },
  { kind: 'dl_front', label: "Driver's license (front)", need: () => false },
  { kind: 'dl_back', label: "Driver's license (back)", need: () => false },
  { kind: 'id_front', label: 'Photo ID (front)', need: () => false },
  { kind: 'id_back', label: 'Photo ID (back)', need: () => false },
  { kind: 'mvr', label: 'Driving record (MVR)', need: () => false, tip: 'Your vehicle insurer may ask for it.' },
  { kind: 'certification', label: 'License / certification', need: () => false, tip: 'EPA RRP, OSHA 10, CPR, trade licenses. Add the expiry date.' },
  { kind: 'background', label: 'Background check + signed consent', need: () => false, tip: 'A background check needs a separate signed disclosure (federal FCRA).' },
  { kind: 'review', label: 'Review / write-up', need: () => false },
  { kind: 'prior_employment', label: 'Earlier employment record', need: () => false },
  { kind: 'other', label: 'Other', need: () => false },
];
const kindLabel = (k) => DOC_KINDS.find((d) => d.kind === k)?.label || k;
export const missingPapers = (e, docs) => DOC_KINDS.filter((d) => d.need(e) && !docs.some((x) => x.employee_id === e.id && [d.kind, ...(d.alt || [])].includes(x.kind)));

async function openFile(path) {
  try { await openStored(sb, 'hr', path); } catch (e) { alert(e.message); }
}
async function uploadFile(employeeId, picked) {
  const file = await webPhoto(picked);
  const safe = file.name.replace(/[^\w.-]+/g, '_').slice(-80);
  const path = `${employeeId}/${Date.now()}-${safe}`;
  const { error } = await sb.storage.from('hr').upload(path, file, { contentType: file.type || 'application/octet-stream' });
  if (error) throw new Error(error.message);
  return path;
}

// ---------------- Employees list ----------------
const ACCESS_LABEL = { none: 'No sign-in', office: 'Office', office_hr: 'Office + HR' };
const STATUS_LABEL = { candidate: 'Prospective', active: 'Active', on_leave: 'On leave', terminated: 'Former' };

function Employees() {
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  const [former, setFormer] = useState(false);
  const [invite, setInvite] = useState(null);
  const load = () => Promise.all([
    q(sb.from('employees').select('*').order('last_name')),
    q(sb.from('employee_documents').select('employee_id, kind')),
    q(sb.from('training_records').select('employee_id, due_on, completed_on, expires_on')),
  ]).then(([emps, docs, recs]) => setData({ emps, docs, recs })).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, []);
  if (err) return <div className="err">{err}</div>;
  if (!data) return <p>Loading…</p>;
  const shown = data.emps.filter((e) => former || e.status !== 'terminated');
  const formerList = data.emps.filter((e) => e.status === 'terminated');
  const hire = async (e) => {
    if (!window.confirm(`Hire ${fullName(e)} as of today?`)) return;
    try { await q(sb.from('employees').update({ status: 'active', hire_date: e.hire_date || today() }).eq('id', e.id)); load(); } catch (x) { setErr(x.message); }
  };
  return (<>
    <div className="spread"><h1>Employees</h1><span className="btns" style={{ margin: 0 }}><a className="btn sm alt" href="#/hr/payroll">Payroll</a><a className="btn sm alt" href="#/hr/print">Print all files</a><button className="btn sm" onClick={() => setInvite({ first_name: '', last_name: '', phone: '', email: '', status: 'candidate' })}>Send an onboarding link</button><a className="btn sm alt" href="#/hr/employee/new">+ Add employee myself</a></span></div>
    {invite && <InviteNew f={invite} setF={setInvite} onMade={load} />}
    {!shown.length ? <p className="muted">No employee files yet. Add your first one.</p> : (
      <table><thead><tr><th>Name</th><th className="hide-sm">Job</th><th className="hide-sm">Hired</th><th>Paperwork</th><th>Safety</th><th className="hide-sm">Dashboard</th></tr></thead>
        <tbody>{shown.map((e) => {
          const miss = missingPapers(e, data.docs);
          const bad = data.recs.filter((r) => r.employee_id === e.id && ['overdue', 'expired'].includes(trainingState(r))).length;
          return (
            <tr key={e.id} style={{ opacity: e.status === 'terminated' ? 0.55 : 1 }}>
              <td><a href={`#/hr/employee/${e.id}`}><strong>{fullName(e)}</strong></a>{e.status !== 'active' && <div className="small muted">{STATUS_LABEL[e.status]}</div>}{e.status === 'candidate' && <button className="btn sm" style={{ marginTop: 4 }} onClick={() => hire(e)}>Hire</button>}{e.phone && <div className="small"><a href={telHref(e.phone)}>{e.phone}</a></div>}</td>
              <td className="hide-sm">{e.job_title}</td>
              <td className="hide-sm">{e.hire_date ? fmtDate(e.hire_date) : <span className="muted">—</span>}</td>
              <td>{miss.length ? <span className="badge urgent" title={miss.map((m) => m.label).join(', ')}>{miss.length} missing</span> : <span className="badge solid">Complete</span>}</td>
              <td>{bad ? <span className="badge urgent">{bad} overdue</span> : <span className="small muted">OK</span>}</td>
              <td className="hide-sm small">{ACCESS_LABEL[e.dashboard_access]}</td>
            </tr>);
        })}</tbody></table>)}
    {formerList.length > 0 && (
      <div className="spread" style={{ marginTop: 12 }}>
        <select aria-label="Previous employees" value="" style={{ width: 'auto', minWidth: 240 }} onChange={(ev) => { if (ev.target.value) window.location.hash = `#/hr/employee/${ev.target.value}`; }}>
          <option value="">Previous employees ({formerList.length})…</option>
          {formerList.map((e) => <option key={e.id} value={e.id}>{fullName(e)}{e.end_date ? ` (left ${fmtDate(e.end_date)})` : ''}</option>)}
        </select>
        <button className="link" onClick={() => setFormer((v) => !v)}>{former ? 'Hide former employees in the list' : 'Show former employees in the list'}</button>
      </div>)}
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

// Hire a prospective employee, or rehire a former one. A rehire first files a record of the earlier
// employment (dates, job, pay, why they left) in their papers, then starts the new hire date.
function HireCard({ f, id, onDone }) {
  const rehire = f.status === 'terminated';
  const [date, setDate] = useState(today());
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const go = async () => {
    if (!date) return setErr('Pick the start date.');
    setBusy(true); setErr('');
    try {
      if (rehire) {
        const pay = f.pay_rate ? `${f.pay_type === 'salary' ? '$' + f.pay_rate + ' a year' : '$' + f.pay_rate + ' an hour'}` : '';
        const notes = [f.job_title && `Job: ${f.job_title}`, `Type: ${String(f.employment_type || '').replace('_', ' ')}`, pay && `Pay: ${pay}`,
          f.end_reason && `Reason they left: ${f.end_reason}`, `Rehired ${fmtDate(date)}`].filter(Boolean).join('. ');
        await q(sb.from('employee_documents').insert({ employee_id: id, kind: 'prior_employment',
          title: `Earlier employment: ${f.hire_date ? fmtDate(f.hire_date) : 'start not recorded'} to ${f.end_date ? fmtDate(f.end_date) : 'end not recorded'}`,
          signed_on: blank(f.end_date), notes }));
      }
      await q(sb.from('employees').update({ status: 'active', hire_date: date, end_date: null, end_reason: null }).eq('id', id));
      await onDone(rehire ? `${fullName(f)} is active again. Their earlier employment is saved under Papers.` : `${fullName(f)} is now an employee.`);
    } catch (x) { setErr(x.message); }
    setBusy(false);
  };
  return (
    <div className="card soft">
      <strong>{rehire ? `Rehire ${fullName(f)}` : `Hire ${fullName(f)}`}</strong>
      {rehire && <p className="small" style={{ margin: '6px 0' }}>Worked here {f.hire_date ? fmtDate(f.hire_date) : '(start not recorded)'} to {f.end_date ? fmtDate(f.end_date) : '(end not recorded)'}{f.end_reason ? `. Left: ${f.end_reason}` : ''}. That stays on file as a record under Papers.</p>}
      {err && <div className="err">{err}</div>}
      <div className="row" style={{ alignItems: 'end' }}>
        <div><label>{rehire ? 'New start date' : 'Start date'}</label><input type="date" aria-label="Start date" value={date} onChange={(e) => setDate(e.target.value)} /></div>
        <div><button className="btn" disabled={busy} onClick={go}>{busy ? 'Working…' : rehire ? 'Make active employee again' : 'Hire as employee'}</button></div>
      </div>
      <p className="small muted" style={{ margin: '6px 0 0' }}>{rehire
        ? 'For a rehire: get a new W-4 and state form, and report them as a new hire to the state again. If they left less than 3 years ago, you can update their old I-9 (Supplement B) instead of a new one; otherwise do a new I-9. Turn their dashboard sign-in back on below if they need it.'
        : 'Next: W-4 and state form, I-9 by day 3, E-Verify (SC), and report the new hire to the state within 20 days.'}</p>
    </div>);
}

function EmployeeFile({ id }) {
  const isNew = id === 'new';
  const [f, setF] = useState(isNew ? { ...BLANK } : null);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [showPay, setShowPay] = useState(false);
  const [hireMsg, setHireMsg] = useState('');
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
    {hireMsg && <div className="ok">{hireMsg}</div>}
    {!isNew && ['candidate', 'terminated'].includes(f.status) && <HireCard f={f} id={id} onDone={async (t) => { await load(); setHireMsg(t); }} />}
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
        <div><label>Status</label><select value={f.status} onChange={set('status')}><option value="candidate">Prospective (not hired yet)</option><option value="active">Active</option><option value="on_leave">On leave</option><option value="terminated">Former employee</option></select></div>
        <div><label>Hire date</label><input type="date" value={f.hire_date} onChange={set('hire_date')} /></div>
        {f.status === 'terminated' && <div><label>Last day</label><input type="date" value={f.end_date} onChange={set('end_date')} /></div>}
      </div>
      {f.status === 'terminated' && <><label>Reason they left</label><input value={f.end_reason} onChange={set('end_reason')} /></>}

      <h2>Pay {!showPay && !isNew && <button type="button" className="link small" onClick={() => setShowPay(true)}>Show</button>}</h2>
      {(showPay || isNew) ? (<>
        <div className="row">
          <div><label>Paid</label><select value={f.pay_type} onChange={set('pay_type')}><option value="hourly">Hourly</option><option value="salary">Salary</option></select></div>
          <div><label>{f.pay_type === 'hourly' ? 'Rate per hour $' : 'Yearly salary $'}</label><input type="number" inputMode="decimal" step="0.01" min="0" value={f.pay_rate} onChange={set('pay_rate')} /></div>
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
        {!isNew && <a className="btn sm alt" href={`#/hr/print/${id}`}>Print file</a>}
        {!isNew && <button type="button" className="link" style={{ marginLeft: 'auto', color: '#b00020' }} onClick={remove}>Delete file</button>}</div>
    </form>
    {!isNew && <>
      <InviteCard emp={f} id={id} />
      <AccessCard emp={f} id={id} reload={load} />
      <Papers emp={{ ...f, id }} />
      <EmployeeTrainings emp={{ ...f, id }} />
      <EmployeeVehicles employeeId={id} />
    </>}
  </>);
}

// ---------------- Onboarding links (owner side) ----------------
const joinLink = (token) => link('/join/' + token);
const inviteText = (first, url) => `Hi ${first || 'there'}, it's Running With Tools Handyman. Please fill out your employee info here and upload a photo of the front and back of your driver's license and ID. You'll make a login with your personal email: ${url}`;

// Copy text even where the clipboard API is missing or blocked (older browsers, some PCs).
async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* fall back below */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select(); const ok = document.execCommand('copy'); ta.remove(); return ok;
  } catch { return false; }
}
const gmailHref = (to, subject, body) => `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(to || '')}&su=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;

function ShareInvite({ emp, token }) {
  const [done, setDone] = useState('');
  const url = joinLink(token);
  const msg = inviteText(emp.preferred_name || emp.first_name, url);
  const subject = 'Your Running With Tools employee info';
  const phone = isPhone;
  const copy = async (what, text) => setDone((await copyText(text)) ? what : 'fail');
  const share = async () => { try { await navigator.share({ title: subject, text: msg }); } catch { /* closed the share sheet */ } };
  return (<>
    <div className="linkbox small" style={{ wordBreak: 'break-all', userSelect: 'all' }}>{url}</div>
    <div className="btns">
      <button type="button" className="btn sm" onClick={() => copy('message', msg)}>{done === 'message' ? 'Message copied ✓' : 'Copy message'}</button>
      <button type="button" className="btn sm alt" onClick={() => copy('link', url)}>{done === 'link' ? 'Link copied ✓' : 'Copy link'}</button>
      {phone && emp.phone && <a className="btn sm alt" href={smsHref(emp.phone, msg)}>Text it</a>}
      {phone && <a className="btn sm alt" href={mailHref(emp.email || '', subject, msg)}>Email it</a>}
      {!phone && <a className="btn sm alt" href={gmailHref(emp.email, subject, msg)} target="_blank" rel="noopener">Email with Gmail</a>}
      {!phone && <a className="btn sm alt" href={mailHref(emp.email || '', subject, msg)}>Email app</a>}
      {typeof navigator !== 'undefined' && navigator.share && <button type="button" className="btn sm alt" onClick={share}>Share…</button>}
    </div>
    {done === 'fail' && <div className="err">Couldn't copy here. Select the link above and copy it by hand.</div>}
    {(done === 'message' || done === 'link') && <p className="small" style={{ margin: '4px 0 0' }}>Now paste it into a text or email to {emp.preferred_name || emp.first_name}.</p>}
    {!phone && <p className="small muted" style={{ margin: '4px 0 0' }}>On a computer: copy the message and paste it into a text from your phone, or email it.</p>}
  </>);
}

function InviteNew({ f, setF, onMade }) {
  const [err, setErr] = useState('');
  const [made, setMade] = useState(null);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const create = async (ev) => {
    ev.preventDefault(); setErr('');
    try {
      const emp = await q(sb.from('employees').insert({ first_name: f.first_name.trim(), last_name: f.last_name.trim(), phone: blank(f.phone.trim()), email: blank(f.email.trim().toLowerCase()), status: f.status }).select('*').single());
      const inv = await q(sb.from('employee_invites').insert({ employee_id: emp.id }).select('token').single());
      setMade({ emp, token: inv.token });
      onMade?.();
    } catch (x) { setErr(/employees_email_key/.test(x.message) ? 'Another employee file already uses that email.' : x.message); }
  };
  if (made) return (
    <div className="card">
      <h2 style={{ marginTop: 0 }}>Link ready for {made.emp.first_name}</h2>
      <p className="small" style={{ marginTop: 0 }}>They open it, make a login with their personal email, fill in their info, and upload their license and ID. It works once and expires in 14 days.</p>
      <ShareInvite emp={made.emp} token={made.token} />
      <div className="btns"><button type="button" className="btn sm alt" onClick={() => { window.location.hash = `/hr/employee/${made.emp.id}`; }}>Open their file</button><button type="button" className="btn sm alt" onClick={() => setF(null)}>Close</button></div>
    </div>);
  return (
    <form className="card" onSubmit={create}>
      <h2 style={{ marginTop: 0 }}>Send an onboarding link</h2>
      <div className="row">
        <div><label>First name</label><input required value={f.first_name} onChange={set('first_name')} /></div>
        <div><label>Last name</label><input required value={f.last_name} onChange={set('last_name')} /></div>
      </div>
      <div className="row">
        <div><label>Mobile (to text the link)</label><input type="tel" value={f.phone} onChange={set('phone')} /></div>
        <div><label>Email (optional)</label><input type="email" value={f.email} onChange={set('email')} placeholder="leave blank: they pick their own" /></div>
      </div>
      <label>This person is</label>
      <div className="tabs" role="radiogroup">
        {[['candidate', 'Prospective (not hired yet)'], ['active', 'A current employee']].map(([k, l]) => (
          <button key={k} type="button" role="radio" aria-checked={f.status === k} className={'btn sm' + (f.status === k ? '' : ' alt')} onClick={() => setF({ ...f, status: k })}>{l}</button>))}
      </div>
      {err && <div className="err">{err}</div>}
      <div className="btns"><button className="btn sm">Make the link</button><button type="button" className="btn sm alt" onClick={() => setF(null)}>Cancel</button></div>
      <p className="small muted" style={{ marginBottom: 0 }}>If you fill in an email, they must sign in with that one. ID photos are for your file. For the I-9 you still have to look at their original documents (in person, or with E-Verify's remote option), and copy IDs for every new hire the same way, not just some.</p>
    </form>);
}

function InviteCard({ emp, id }) {
  const [list, setList] = useState(null);
  const [err, setErr] = useState('');
  const load = async () => setList(await q(sb.from('employee_invites').select('*').eq('employee_id', id).order('created_at', { ascending: false })));
  useEffect(() => { load().catch((x) => setErr(x.message)); }, [id]);
  const make = async () => { try { await q(sb.from('employee_invites').insert({ employee_id: id })); load(); } catch (x) { setErr(x.message); } };
  if (!list) return null;
  const cur = list.find((i) => !i.used_at && new Date(i.expires_at) > new Date());
  const used = list.find((i) => i.used_at);
  return (
    <div className="card" id="onboarding">
      <div className="spread"><h2 style={{ margin: 0 }}>Onboarding link</h2>{!cur && <button className="btn sm" onClick={make}>{list.length ? 'Make a new link' : 'Make a link'}</button>}</div>
      {err && <div className="err">{err}</div>}
      {emp.onboarded_at && <p className="small" style={{ marginBottom: 0 }}><span className="badge solid">Filled out</span> They last updated their info on {fmtDate(emp.onboarded_at)}.</p>}
      {used && <p className="small muted">Login tied to {used.used_by_email} on {fmtDate(used.used_at)}.</p>}
      {cur ? (<><p className="small" style={{ marginBottom: 4 }}>Works until {fmtDate(cur.expires_at)}, once.</p><ShareInvite emp={emp} token={cur.token} /></>)
        : !used && <p className="small muted">Send them a link to fill in their own info, make a login, and upload their license and ID.</p>}
    </div>
  );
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
        {needed.map((d) => { const has = docs.some((x) => [d.kind, ...(d.alt || [])].includes(x.kind)); return (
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
              <td><strong>{kindLabel(d.kind)}</strong>{d.title && d.title !== kindLabel(d.kind) && <div className="small muted">{d.title}</div>}{d.notes && <div className="small muted">{d.notes}</div>}{d.signature_png && <SignedLine png={d.signature_png} name={d.signer_name} date={d.signed_on} />}</td>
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
    const [list, recs, qs] = await Promise.all([
      q(sb.from('safety_trainings').select('*').eq('active', true).order('sort')),
      q(sb.from('training_records').select('*').eq('employee_id', emp.id).order('assigned_on', { ascending: false })),
      q(sb.from('training_questions').select('training_id')),
    ]);
    setData({ list: list.map((t) => ({ ...t, has_test: qs.some((x) => x.training_id === t.id) })), recs: recs.map((r) => ({ ...r, lang: emp.training_lang })) });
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
  const [cert, setCert] = useState(null);
  const [done, setDone] = useState(null);
  const [err, setErr] = useState('');
  const [views, setViews] = useState([]);
  const ids = recs.map((r) => r.id).join(',');
  const loadViews = () => { if (recs.length) sb.from('training_video_views').select('*').in('record_id', recs.map((r) => r.id)).then(({ data }) => setViews(data || [])); };
  useEffect(loadViews, [ids]);
  const excuse = async (w) => {
    if (!window.confirm('Excuse this video? Use this only when it will not play in the app. Show it to them another way.')) return;
    const { error } = await sb.from('training_video_views').update({ excused_by: 'HR admin ' + today() }).eq('id', w.id);
    if (error) setErr(error.message); else loadViews();
  };
  const tById = useMemo(() => Object.fromEntries(trainings.map((t) => [t.id, t])), [trainings]);
  const save = async (ev) => {
    ev.preventDefault(); setErr('');
    try {
      const t = tById[done.training_id];
      const file_path = done.file ? await uploadFile(done.employee_id, done.file) : done.file_path || null;
      const handsOn = t?.hands_on && !done.signoff_png_old;
      const lines = handsOn && Array.isArray(t.practical) ? t.practical : [];
      if (lines.some((_, i) => !done.checks[i])) throw new Error('Check off every hands-on item. If they have not shown you one yet, sign off after they do.');
      if (handsOn && (!done.signoff_name.trim() || !done.sig)) throw new Error('The supervisor prints their name and signs to sign off.');
      await q(sb.from('training_records').update({
        completed_on: done.completed_on, trainer: blank(done.trainer) || blank(done.signoff_name), notes: blank(done.notes), file_path,
        ...(done.sig ? { signoff_name: done.signoff_name.trim(), signoff_png: done.sig } : {}),
        ...(lines.length ? { practical_done: lines } : {}),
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
    <div className="slide"><table className="traintable"><thead><tr>{emps && <th>Employee</th>}<th>Training</th><th>Status</th><th className="hide-sm">Done</th><th className="hide-sm">Next due</th><th></th></tr></thead>
      <tbody>{recs.map((r) => { const s = trainingState(r); const e = emps && emps.find((x) => x.id === r.employee_id); return (
        <tr key={r.id}>
          {emps && <td>{e ? <a href={`#/hr/employee/${e.id}`}>{fullName(e)}</a> : ''}</td>}
          <td>{tById[r.training_id]?.title || 'Training'}{r.trainer && <div className="small muted">by {r.trainer}</div>}{r.signoff_png && <SignedLine png={r.signoff_png} name={r.signoff_name} date={r.completed_on} />}</td>
          <td><span className={STATE_BADGE[s]}>{s}</span>
            {(() => { const v = videoSummary(tById[r.training_id]?.links, views.filter((w) => w.record_id === r.id), r.lang); return v && !r.completed_on && (<div className="small muted">videos {v.done} of {v.total}
              {v.stuck.map((w) => <div key={w.id}>A video won't play for them. <button className="link" onClick={() => excuse(w)}>Excuse it</button></div>)}</div>); })()}
            {r.best_score != null && <div className="small muted">test {r.best_score}%{r.test_passed_on && !r.completed_on && tById[r.training_id]?.hands_on ? ', needs hands-on sign-off' : ''}</div>}</td>
          <td className="hide-sm">{r.completed_on ? fmtDate(r.completed_on) : ''}</td>
          <td className="hide-sm">{r.completed_on ? (r.expires_on ? fmtDate(r.expires_on) : 'once') : (r.due_on ? fmtDate(r.due_on) : '')}</td>
          <td className="num">
            {r.file_path && <><button className="btn sm alt" onClick={() => openFile(r.file_path)}>Sign-in sheet</button>{' '}</>}
            {r.completed_on && <><button className="link" onClick={() => setCert(r.id)}>Record</button>{' · '}</>}
            <button className="link" onClick={() => setDone({ ...r, checks: [], completed_on_old: r.completed_on, completed_on: r.completed_on || today(), trainer: r.trainer || '', notes: r.notes || '', file: null, signoff_name: r.signoff_name || '', sig: '', signoff_png_old: r.signoff_png || '' })}>{r.completed_on ? 'Edit' : (tById[r.training_id]?.hands_on ? 'Sign off' : 'Mark done')}</button>{' · '}
            <button className="link" style={{ color: '#b00020' }} onClick={() => remove(r)}>Remove</button></td>
        </tr>); })}</tbody></table></div>
    {done && (
      <form className="card soft" onSubmit={save} style={{ marginTop: 12 }}>
        <strong>{tById[done.training_id]?.title}</strong>
        <NoTestYet record={done} training={tById[done.training_id]} />
        <div className="row">
          <div><label>Completed on</label><input type="date" required value={done.completed_on} onChange={(e) => setDone({ ...done, completed_on: e.target.value })} /></div>
          <div><label>Taught by</label><input value={done.trainer} onChange={(e) => setDone({ ...done, trainer: e.target.value })} placeholder="You, a course, Red Cross…" /></div>
        </div>
        <label>Sign-in sheet or certificate (optional)</label><input type="file" accept="image/*,application/pdf" onChange={(e) => setDone({ ...done, file: e.target.files[0] || null })} />
        <label>Notes</label><input value={done.notes} onChange={(e) => setDone({ ...done, notes: e.target.value })} />
        {done.signoff_png_old
          ? <><label>Signed off by</label><SignedLine png={done.signoff_png_old} name={done.signoff_name} date={done.completed_on} /></>
          : <><p className="small" style={{ marginBottom: 0 }}><strong>Supervisor sign-off</strong>{tById[done.training_id]?.hands_on ? ': I watched them do it safely.' : ' (optional)'}</p>
            {tById[done.training_id]?.hands_on && <PracticalChecklist lines={tById[done.training_id].practical} value={done.checks} onChange={(checks) => setDone((d) => ({ ...d, checks }))} />}
            <SignBlock name={done.signoff_name} setName={(v) => setDone((d) => ({ ...d, signoff_name: v }))} setSig={(v) => setDone((d) => ({ ...d, sig: v }))} nameLabel="Supervisor, print name" /></>}
        <div className="btns"><button className="btn sm">Save</button><button type="button" className="btn sm alt" onClick={() => setDone(null)}>Cancel</button></div>
      </form>)}
    {cert && <TrainingCertificate load={officeCertificate(cert, false)} onClose={() => setCert(null)} />}
  </>);
}

// A warning on the sign-off form when the person has not passed the written test.
export function NoTestYet({ record, training }) {
  if (record.completed_on_old || record.test_passed_on || !training?.has_test) return null;
  return <div className="card soft small" style={{ margin: '8px 0' }}><strong>They haven't passed the written test yet.</strong> You can still sign this off, for example if they took a class somewhere else. Write that in the notes and add the certificate.</div>;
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
// Tabs on the training list: "Everyone", "Lifts and equipment", then one tab per trade, named by the
// first word of the training's title (Electrical, Plumbing, Welding, Painting, Drywall, Flooring, Framing…).
const tabOf = (t) => ((t.category || 'core') === 'trade' ? (t.title.split(/[\s:,]/)[0] || 'Other') : (t.category || 'core'));
const TAB_LABEL = { core: 'Everyone', commercial: 'Commercial', equipment: 'Lifts and equipment' };
export const CATEGORY = { core: 'Construction safety (everyone)', commercial: 'Commercial jobsites', equipment: 'Lifts and equipment', trade: 'Trade trainings' };

// A Spanish version of a video goes on the end of its line: … | Spanish title | https://…
const linksToText = (links) => (Array.isArray(links) ? links : []).map((l) => `${l.kind === 'video' ? 'video' : 'read'} | ${l.title} | ${l.url}${l.es ? ` | ${l.es.title} | ${l.es.url}` : ''}`).join('\n');
const isUrl = (x) => /^https:\/\//.test(x || '');
const textToLinks = (t) => String(t || '').split('\n').map((x) => x.split('|').map((y) => y.trim())).filter((x) => x.length >= 3 && isUrl(x[2]))
  .map(([kind, title, url, esTitle, esUrl]) => ({ kind: kind === 'video' ? 'video' : 'read', title, url, ...(isUrl(esUrl) ? { es: { title: esTitle || title, url: esUrl } } : {}) }));
const textToLines = (t) => String(t || '').split('\n').map((x) => x.trim()).filter(Boolean);

// Assign many trainings to many employees at once. Skips anyone who already has a current or open record.
function BulkAssign({ list, emps, newest, subs = [], subNewest = [], onDone, onClose }) {
  const [pickT, setPickT] = useState(() => new Set());
  const [pickE, setPickE] = useState(() => new Set(emps.map((e) => e.id)));
  const [pickS, setPickS] = useState(() => new Set());
  const [due, setDue] = useState(addMonths(today(), 1));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const flip = (set, setter, id) => { const n = new Set(set); n.has(id) ? n.delete(id) : n.add(id); setter(n); setMsg(''); };
  const setMany = (set, setter, ids, on) => { const n = new Set(set); ids.forEach((id) => (on ? n.add(id) : n.delete(id))); setter(n); setMsg(''); };
  const rows = [];
  for (const t of list) if (pickT.has(t.id)) for (const e of emps) if (pickE.has(e.id)
    && !newest.some((r) => r.employee_id === e.id && r.training_id === t.id && trainingState(r) !== 'expired')) rows.push({ employee_id: e.id, training_id: t.id, due_on: due || null });
  const subRows = [];
  for (const t of list) if (pickT.has(t.id)) for (const s of subs) if (pickS.has(s.id)
    && !subNewest.some((r) => r.sub_id === s.id && r.training_id === t.id && trainingState(r) !== 'expired')) subRows.push({ sub_id: s.id, training_id: t.id, due_on: due || null });
  const people = pickE.size + pickS.size;
  const pairs = pickT.size * people;
  const total = rows.length + subRows.length;
  const go = async () => {
    if (!total) return;
    setBusy(true); setErr('');
    try {
      if (rows.length) await q(sb.from('training_records').insert(rows));
      if (subRows.length) await q(sb.from('sub_training_records').insert(subRows));
      setMsg(`Assigned ${total} training${total === 1 ? '' : 's'}.${subRows.length ? ' Subs take them from their job board link.' : ''}`); setPickT(new Set()); onDone();
    } catch (x) { setErr(x.message); }
    setBusy(false);
  };
  const allS = subs.length > 0 && subs.every((x) => pickS.has(x.id));
  const allT = list.length > 0 && list.every((t) => pickT.has(t.id));
  const allE = emps.length > 0 && emps.every((e) => pickE.has(e.id));
  return (
    <div className="card" id="bulk-assign">
      <div className="spread"><h2 style={{ margin: 0 }}>Assign trainings</h2><button className="link" onClick={onClose}>Close</button></div>
      <div className="row" style={{ alignItems: 'flex-start' }}>
        <div>
          <div className="spread"><strong>1. Trainings</strong><label className="check"><input type="checkbox" checked={allT} onChange={(e) => setMany(pickT, setPickT, list.map((t) => t.id), e.target.checked)} />All trainings</label></div>
          {Object.entries(CATEGORY).map(([k, label]) => { const g = list.filter((t) => (t.category || 'core') === k); if (!g.length) return null; const all = g.every((t) => pickT.has(t.id)); return (
            <div key={k} className="pickgroup">
              <label className="check"><input type="checkbox" checked={all} onChange={(e) => setMany(pickT, setPickT, g.map((t) => t.id), e.target.checked)} /><strong>{label}</strong></label>
              {g.map((t) => <label key={t.id} className="check sub"><input type="checkbox" checked={pickT.has(t.id)} onChange={() => flip(pickT, setPickT, t.id)} />{t.title}</label>)}
            </div>); })}
        </div>
        <div>
          <div className="spread"><strong>2. Employees</strong><label className="check"><input type="checkbox" checked={allE} onChange={(e) => setMany(pickE, setPickE, emps.map((x) => x.id), e.target.checked)} />All employees</label></div>
          {!emps.length && <p className="small muted">No employees yet.</p>}
          {emps.map((e) => <label key={e.id} className="check sub"><input type="checkbox" checked={pickE.has(e.id)} onChange={() => flip(pickE, setPickE, e.id)} />{fullName(e)}{e.status === 'candidate' ? ' (prospective)' : ''}</label>)}
          {subs.length > 0 && (<div className="pickgroup" style={{ marginTop: 12 }}>
            <div className="spread"><strong>Subcontractors</strong><label className="check"><input type="checkbox" checked={allS} onChange={(e) => setMany(pickS, setPickS, subs.map((x) => x.id), e.target.checked)} />All subs</label></div>
            {subs.map((x) => <label key={x.id} className="check sub"><input type="checkbox" checked={pickS.has(x.id)} onChange={() => flip(pickS, setPickS, x.id)} />{x.name}{x.company ? ` (${x.company})` : ''}</label>)}
          </div>)}
          <label style={{ marginTop: 12 }}>3. Due by</label><input type="date" value={due} onChange={(e) => setDue(e.target.value)} />
        </div>
      </div>
      {err && <div className="err">{err}</div>}
      {msg && <div className="ok">{msg}</div>}
      <div className="btns">
        <button className="btn" disabled={busy || !total} onClick={go}>{busy ? 'Assigning…' : `Assign ${pickT.size} training${pickT.size === 1 ? '' : 's'} to ${pickE.size} employee${pickE.size === 1 ? '' : 's'}${pickS.size ? ` and ${pickS.size} sub${pickS.size === 1 ? '' : 's'}` : ''}`}</button>
      </div>
      {pairs > total && <p className="small muted" style={{ marginBottom: 0 }}>{pairs - total} already assigned or up to date, so they're skipped.</p>}
    </div>);
}

function Safety() {
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  const [edit, setEdit] = useState(null);
  const [open, setOpen] = useState(null);
  const [view, setView] = useState('attention');
  const [bulk, setBulk] = useState(false);
  const [tab, setTab] = useState('core');
  const load = async () => {
    const [list0, recs, emps, qs, attempts] = await Promise.all([
      q(sb.from('safety_trainings').select('*').order('sort')),
      q(sb.from('training_records').select('*').order('assigned_on', { ascending: false })),
      q(sb.from('employees').select('id, first_name, last_name, preferred_name, status, training_lang').neq('status', 'terminated').order('last_name')),
      q(sb.from('training_questions').select('id, training_id')),
      q(sb.from('training_attempts').select('*').order('taken_at', { ascending: false }).limit(300)),
    ]);
    // Subs are optional here: before the sub trainings setup is run, these come back empty.
    const [subs, subRecs] = await Promise.all([
      sb.from('subcontractors').select('id, name, company').eq('active', true).is('removed_at', null).order('name').then((r) => r.data || []),
      sb.from('sub_training_records').select('*').order('assigned_on', { ascending: false }).then((r) => r.data || []),
    ]);
    const asks = await sb.from('training_asks').select('*').order('asked_at', { ascending: false }).then((r) => r.data || []);
    const list = list0.map((t) => ({ ...t, has_test: qs.some((x) => x.training_id === t.id) }));
    setData({ list, recs, emps, qs, attempts, subs, subRecs, asks });
  };
  useEffect(() => { load().catch((x) => setErr(x.message)); }, []);
  if (!data) return <p>{err || 'Loading…'}</p>;
  const activeIds = new Set(data.emps.map((e) => e.id));
  const recs = data.recs.filter((r) => activeIds.has(r.employee_id)).map((r) => ({ ...r, lang: data.emps.find((e) => e.id === r.employee_id).training_lang }));
  // only the newest record per employee + training counts toward status
  const newest = recs.filter((r, i) => recs.findIndex((x) => x.employee_id === r.employee_id && x.training_id === r.training_id) === i);
  const attention = newest.filter((r) => trainingState(r) !== 'current');
  const nQ = (t) => data.qs.filter((x) => x.training_id === t.id).length;
  const save = async (ev) => {
    ev.preventDefault(); setErr('');
    const row = {
      title: edit.title, description: blank(edit.description), category: edit.category || 'core', osha_ref: blank(edit.osha_ref), lesson: blank(edit.lesson),
      title_es: blank(edit.title_es), description_es: blank(edit.description_es), lesson_es: blank(edit.lesson_es),
      practical: textToLines(edit.practicalText ?? (edit.practical || []).join('\n')),
      links: textToLinks(edit.linksText ?? linksToText(edit.links)), pass_pct: Number(edit.pass_pct) || 80, hands_on: !!edit.hands_on,
      renew_months: edit.renew_months === '' || edit.renew_months == null ? null : Number(edit.renew_months),
      required_for_all: !!edit.required_for_all, active: edit.active !== false, sort: Number(edit.sort) || 0, updated_at: new Date().toISOString(),
    };
    const was = data.list.find((t) => t.id === edit.id);
    if (was?.lesson_es && row.lesson_es === was.lesson_es && row.lesson !== was.lesson
      && !window.confirm('You changed the English lesson but not the Spanish one. Save anyway?')) return;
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
    <div className="spread"><h1>Safety trainings</h1><span className="btns" style={{ margin: 0 }}><button className="btn sm" onClick={() => setBulk((v) => !v)}>Assign trainings</button><button className="btn sm alt" onClick={() => setEdit({ title: '', description: '', category: 'core', osha_ref: '', lesson: '', linksText: '', pass_pct: 80, hands_on: false, renew_months: 12, required_for_all: false, active: true, sort: (data.list.at(-1)?.sort || 0) + 1 })}>+ Add training</button></span></div>
    {err && <div className="err">{err}</div>}
    {bulk && <BulkAssign list={data.list.filter((t) => t.active)} emps={data.emps} newest={newest} subs={data.subs}
      subNewest={data.subRecs.filter((r, i) => data.subRecs.findIndex((x) => x.sub_id === r.sub_id && x.training_id === r.training_id) === i)}
      onDone={() => load()} onClose={() => setBulk(false)} />}
    <div className="tabs">
      <button className={'btn sm' + (view === 'attention' ? '' : ' alt')} onClick={() => setView('attention')}>Needs attention ({attention.length})</button>
      <button className={'btn sm' + (view === 'all' ? '' : ' alt')} onClick={() => setView('all')}>All records ({newest.length})</button>
      <button className={'btn sm' + (view === 'scores' ? '' : ' alt')} onClick={() => setView('scores')}>Test scores ({data.attempts.length})</button>
      <button className={'btn sm' + (view === 'list' ? '' : ' alt')} onClick={() => setView('list')}>Training list ({data.list.filter((t) => t.active).length})</button>
      <button className={'btn sm' + (view === 'asks' ? '' : ' alt')} onClick={() => setView('asks')}>Questions ({data.asks.filter((a) => !a.answer).length})</button>
    </div>
    {edit && (
      <form className="card" onSubmit={save}>
        <label>Training</label><input required value={edit.title} onChange={(e) => setEdit({ ...edit, title: e.target.value })} />
        <div className="row">
          <div><label>Group</label><select value={edit.category || 'core'} onChange={(e) => setEdit({ ...edit, category: e.target.value })}>{Object.entries(CATEGORY).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
          <div><label>OSHA rule</label><input value={edit.osha_ref || ''} onChange={(e) => setEdit({ ...edit, osha_ref: e.target.value })} placeholder="29 CFR 1926…" /></div>
        </div>
        <label>What it's for</label><input value={edit.description || ''} onChange={(e) => setEdit({ ...edit, description: e.target.value })} />
        <label>Lesson (start a line with "## " for a heading, "- " for a bullet)</label><textarea style={{ minHeight: 220 }} value={edit.lesson || ''} onChange={(e) => setEdit({ ...edit, lesson: e.target.value })} />
        <label>Videos and reading, one per line: video | Title | https://…  or  read | Title | https://…  (add | Spanish title | https://… for a Spanish version)</label>
        <textarea style={{ minHeight: 100, fontSize: '.85rem' }} value={edit.linksText ?? linksToText(edit.links)} onChange={(e) => setEdit({ ...edit, linksText: e.target.value })} />
        <p className="small muted" style={{ marginTop: 4 }}>Every YouTube "video" line is required: employees watch it in the app and the test stays locked until they do. In Spanish, only videos with a Spanish version are required. Other video links are shown but not required.</p>
        <div className="row">
          <div><label>Repeat every (months)</label><input type="number" inputMode="decimal" min="0" value={edit.renew_months ?? ''} onChange={(e) => setEdit({ ...edit, renew_months: e.target.value })} placeholder="blank = once" /></div>
          <div><label>Passing score %</label><input type="number" inputMode="decimal" min="1" max="100" value={edit.pass_pct ?? 80} onChange={(e) => setEdit({ ...edit, pass_pct: e.target.value })} /></div>
        </div>
        <label className="check"><input type="checkbox" checked={!!edit.hands_on} onChange={(e) => setEdit({ ...edit, hands_on: e.target.checked })} />Needs a hands-on sign-off from a supervisor after the test</label>
        {edit.hands_on && <><label>Hands-on checklist, one per line (the supervisor checks each one off)</label><textarea value={edit.practicalText ?? (edit.practical || []).join('\n')} onChange={(e) => setEdit({ ...edit, practicalText: e.target.value })} /></>}
        <details className="esedit"><summary>Spanish version</summary>
          <label>Training, in Spanish</label><input lang="es" value={edit.title_es || ''} onChange={(e) => setEdit({ ...edit, title_es: e.target.value })} />
          <label>What it's for, in Spanish</label><input lang="es" value={edit.description_es || ''} onChange={(e) => setEdit({ ...edit, description_es: e.target.value })} />
          <label>Lesson, in Spanish</label><textarea lang="es" style={{ minHeight: 220 }} value={edit.lesson_es || ''} onChange={(e) => setEdit({ ...edit, lesson_es: e.target.value })} />
        </details>
        <label className="check"><input type="checkbox" checked={!!edit.required_for_all} onChange={(e) => setEdit({ ...edit, required_for_all: e.target.checked })} />Required for every employee</label>
        <label className="check"><input type="checkbox" checked={edit.active !== false} onChange={(e) => setEdit({ ...edit, active: e.target.checked })} />In use</label>
        <div className="btns"><button className="btn sm">Save training</button><button type="button" className="btn sm alt" onClick={() => setEdit(null)}>Cancel</button></div>
      </form>)}
    {view === 'list' ? (<>
      <div className="card soft"><strong>How these work.</strong> Lessons and tests are written from OSHA's rules, in English and Spanish, and link only to official OSHA, EPA and NIOSH pages and videos. Each worker reads the lesson, watches the videos, can ask a question, then takes the test. OSHA doesn't approve or certify courses like these, and says online lessons alone aren't enough where a worker needs hands-on practice: trainings marked "hands-on" stay open until a trainer watches the work, checks off each item and signs. Look them over and change anything that doesn't match how you work.</div>
      {(() => {
        const tabs = [...new Set(['core', 'commercial', 'equipment', ...data.list.map(tabOf)])].filter((k) => data.list.some((t) => tabOf(t) === k));
        const cur = tabs.includes(tab) ? tab : tabs[0];
        const list = data.list.filter((t) => tabOf(t) === cur);
        return (<section>
          <div className="tabs" role="tablist" aria-label="Training groups">
            {tabs.map((k) => { const n = data.list.filter((t) => tabOf(t) === k && t.active).length; return (
              <button key={k} type="button" role="tab" aria-selected={k === cur} className={'btn sm' + (k === cur ? '' : ' alt')} onClick={() => { setTab(k); setOpen(null); }}>{TAB_LABEL[k] || k} ({n})</button>); })}
          </div>
          {list.map((t) => (
          <div key={t.id} className="card" style={{ opacity: t.active ? 1 : 0.5 }}>
            <div className="spread"><button type="button" className="link" style={{ fontWeight: 700, textAlign: 'left' }} onClick={() => setOpen(open === t.id ? null : t.id)} aria-expanded={open === t.id}>{t.title}</button>
              <span className="small"><button className="link" onClick={() => assignAll(t)}>Assign to everyone</button> · <button className="link" onClick={() => setEdit({ ...t, linksText: undefined, practicalText: undefined })}>Edit</button></span></div>
            {t.description && <div className="small">{t.description}</div>}
            <div className="small muted" style={{ marginTop: 4 }}>{t.osha_ref}</div>
            <div className="small" style={{ marginTop: 6 }}>{t.renew_months ? `Every ${t.renew_months} months` : 'Once'} · {t.required_for_all ? 'Everyone' : 'Only those who need it'} · {nQ(t)} test questions{t.hands_on ? ' · hands-on sign-off' : ''} · {count(t)} of {data.emps.length} current</div>
            {open === t.id && <div style={{ marginTop: 12 }}><Lesson text={t.lesson} /><Links links={t.links} />
              {t.hands_on && t.practical?.length > 0 && <div className="small"><strong>Hands-on checklist</strong><ul>{t.practical.map((x, i) => <li key={i}>{x}</li>)}</ul></div>}
              {t.lesson_es && <details className="esedit" lang="es"><summary>Español: {t.title_es}</summary><Lesson text={t.lesson_es} /></details>}
              <Questions training={t} onChange={load} /></div>}
          </div>))}</section>);
      })()}
    </>) : view === 'scores' ? (
      data.attempts.length ? (
        <div className="slide"><table><thead><tr><th>Employee</th><th>Training</th><th>Score</th><th className="hide-sm">Taken</th></tr></thead>
          <tbody>{data.attempts.map((a) => (
            <tr key={a.id}><td>{eName(a.employee_id)}</td><td>{tTitle(a.training_id)}</td>
              <td><span className={a.passed ? 'badge solid' : 'badge urgent'}>{a.score}% {a.passed ? 'pass' : 'fail'}</span> <span className="small muted">{a.correct}/{a.total}{a.lang === 'es' ? ' · in Spanish' : ''}</span></td>
              <td className="hide-sm">{fmtDate(a.taken_at)}</td></tr>))}</tbody></table></div>
      ) : <p className="muted">No tests taken yet. Employees take them from their own sign-in.</p>
    ) : view === 'asks' ? (
      <TrainerQuestions asks={data.asks} subs={data.subs} eName={eName} tTitle={tTitle} onSaved={load} />
    ) : (view === 'attention' ? attention : newest).length ? (
      <TrainingTable recs={view === 'attention' ? attention : newest} trainings={data.list} emps={data.emps} reload={load} />
    ) : <p className="muted">{view === 'attention' ? 'Everyone is up to date.' : 'No trainings assigned yet. Open an employee file and press "Assign the required", or use "Assign to everyone" on the training list.'}</p>}
  </>);
}

// Questions workers asked from a lesson. The answer shows up in that lesson, on their page.
function TrainerQuestions({ asks, subs, eName, tTitle, onSaved }) {
  const [text, setText] = useState({});
  const [err, setErr] = useState('');
  const [name, setName] = useState('');
  if (!asks.length) return <p className="muted">No questions yet. Workers can ask one from any lesson. OSHA expects someone qualified to be there to answer, so check here while people are training.</p>;
  const sorted = [...asks].sort((a, b) => !!a.answer - !!b.answer);
  const send = async (a) => {
    setErr('');
    const { error } = await sb.from('training_asks').update({ answer: text[a.id].trim(), answered_by: blank(name.trim()), answered_at: new Date().toISOString() }).eq('id', a.id);
    if (error) setErr(error.message); else { setText((m) => ({ ...m, [a.id]: undefined })); onSaved(); }
  };
  return (<div id="training-asks">
    {err && <div className="err">{err}</div>}
    <label>Your name (shown with the answer)</label><input aria-label="Your name" value={name} onChange={(e) => setName(e.target.value)} style={{ maxWidth: 320 }} />
    {sorted.map((a) => (
      <div key={a.id} className="card">
        <div className="small muted">{a.employee_id ? eName(a.employee_id) : (subs.find((x) => x.id === a.sub_id)?.name || 'Sub') + ' (sub)'} · {tTitle(a.training_id)} · {fmtDate(a.asked_at)}{a.lang === 'es' ? ' · training in Spanish' : ''}</div>
        <p style={{ margin: '4px 0' }}><strong>{a.question}</strong></p>
        {a.answer ? <p className="small" style={{ margin: 0 }}>{a.answered_by ? a.answered_by + ': ' : ''}{a.answer}</p> : (<>
          <textarea aria-label="Your answer" placeholder={a.lang === 'es' ? 'Answer in Spanish if you can' : 'Your answer'} value={text[a.id] || ''} onChange={(e) => setText({ ...text, [a.id]: e.target.value })} />
          <div className="btns"><button className="btn sm" disabled={!text[a.id]?.trim()} onClick={() => send(a)}>Send answer</button></div></>)}
      </div>))}
  </div>);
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
    const es = textToLines(edit.choicesEsText);
    if (!!es.length !== !!edit.question_es?.trim()) return setErr('For Spanish, fill in both the question and the answers, or leave both blank.');
    if (es.length && es.length !== choices.length) return setErr(`The Spanish needs the same ${choices.length} answers in the same order.`);
    const was = list.find((x) => x.id === edit.id);
    if (was && es.length && es.join() === (was.choices_es || []).join() && (choices.join() !== was.choices.join() || edit.question !== was.question)
      && !window.confirm('You changed the English but not the Spanish answers. Do they still match, in the same order?')) return;
    const row = { question_es: blank(edit.question_es?.trim()), choices_es: es.length ? es : null, explain_es: blank(edit.explain_es), training_id: training.id, question: edit.question, choices, answer, explain: blank(edit.explain), sort: Number(edit.sort) || 0 };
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
          <button className="link" onClick={() => setEdit({ ...x, choicesText: x.choices.join('\n'), choicesEsText: (x.choices_es || []).join('\n'), answer: x.answer + 1 })}>Edit</button> · <button className="link" style={{ color: '#b00020' }} onClick={() => remove(x)}>Delete</button>
        </li>))}</ol>
      {edit && (
        <form className="card soft" onSubmit={save}>
          <label>Question</label><input required value={edit.question} onChange={(e) => setEdit({ ...edit, question: e.target.value })} />
          <label>Answers, one per line</label><textarea value={edit.choicesText} onChange={(e) => setEdit({ ...edit, choicesText: e.target.value })} />
          <div className="row"><div><label>Right answer is line number</label><input type="number" inputMode="decimal" min="1" value={edit.answer} onChange={(e) => setEdit({ ...edit, answer: e.target.value })} /></div></div>
          <label>Why (shown after they answer)</label><input value={edit.explain || ''} onChange={(e) => setEdit({ ...edit, explain: e.target.value })} />
          <details className="esedit" lang="es"><summary>Spanish version</summary>
            <label>Question, in Spanish</label><input value={edit.question_es || ''} onChange={(e) => setEdit({ ...edit, question_es: e.target.value })} />
            <label>Answers in Spanish, same order</label><textarea value={edit.choicesEsText || ''} onChange={(e) => setEdit({ ...edit, choicesEsText: e.target.value })} />
            <label>Why, in Spanish</label><input value={edit.explain_es || ''} onChange={(e) => setEdit({ ...edit, explain_es: e.target.value })} />
          </details>
          <div className="btns"><button className="btn sm">Save question</button><button type="button" className="btn sm alt" onClick={() => setEdit(null)}>Cancel</button></div>
        </form>)}
    </div>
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
  const me = data.employee;
  const changed = String(data.handbook_updated || '').slice(0, 10);
  const signedCurrent = me.handbook_signed_on && (!changed || me.handbook_signed_on >= changed);
  const [sigName, setSigName] = useState(`${me.first_name || ''} ${me.last_name || ''}`.trim());
  const [sig, setSig] = useState('');
  const sign = async () => {
    if (!sigName.trim() || !sig) return setErr('Print your name and sign in the box.');
    setBusy(true); setErr('');
    const { error } = await sb.rpc('sign_my_paper', { p_kind: 'handbook_ack', p_name: sigName, p_sig: sig });
    setBusy(false);
    if (error) setErr(error.message); else reload();
  };
  return (<>
    <h1>Hi {me.preferred_name || me.first_name}</h1>
    {err && <div className="err">{err}</div>}
    <FieldDay />
    <MyPayStubs />
    <MyVehicles />
    {!office && <GetApp />}
    <TrainingList id="my-trainings" heading trainings={data.trainings} lang={data.lang} api={employeeApi} reload={reload} />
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
          <SignBlock name={sigName} setName={setSigName} setSig={setSig} />
          {err && <div className="err">{err}</div>}
          <div className="btns"><button className="btn" disabled={busy || !sig || !sigName.trim()} onClick={sign}>{busy ? 'Signing…' : 'Sign the handbook'}</button></div>
        </div>)}
    </div>
    <p className="small"><a href="#/myinfo">Update my contact info, emergency contact, or license and ID photos</a></p>
    {!office && <p className="small muted">Need the jobs dashboard? Ask the owner to turn on office access for you.</p>}
  </>);
}

// ---------------- Onboarding (employee side) ----------------
// #/join/<token>: a private link from the office. #/myinfo: an employee updating their own info later.
const UPLOADS = [
  ['dl_front', "Driver's license: front", true], ['dl_back', "Driver's license: back", true],
  ['id_front', 'Other photo ID: front (optional)', false], ['id_back', 'Other photo ID: back (optional)', false],
  ['w4', 'Signed W-4 (if the office gave you one)', false], ['state_w4', 'Signed SC W-4 or NC-4 (if given)', false],
  ['direct_deposit', 'Direct deposit form or voided check (optional)', false],
];

function JoinSignIn({ token, first }) {
  const [mode, setMode] = useState('new');
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const back = token ? '/join/' + token : '/myinfo';
  const remember = () => { try { localStorage.removeItem('rwt_return'); localStorage.setItem('rwt_owner_return', back); } catch { /* ignore */ } };
  const go = async (ev) => {
    ev.preventDefault(); setErr(''); setMsg(''); setBusy(true); remember();
    let error;
    if (mode === 'link') {
      ({ error } = await sb.auth.signInWithOtp({ email: email.trim(), options: { emailRedirectTo: appBase() } }));
      if (!error) setMsg('Check your email and tap the sign-in link. Open it on this same phone or computer.');
    } else if (mode === 'new') {
      if (pw.length < 10) { setBusy(false); return setErr('Use at least 10 characters for your password.'); }
      const r = await sb.auth.signUp({ email: email.trim(), password: pw, options: { emailRedirectTo: appBase() } });
      error = r.error;
      if (!error && !r.data.session) setMsg('Almost done: check your email and tap the link to confirm, then come back to this page.');
    } else {
      ({ error } = await sb.auth.signInWithPassword({ email: email.trim(), password: pw }));
    }
    setBusy(false);
    if (error) setErr(/rate limit/i.test(error.message) ? 'Too many emails for now. Try again in a little while, or use Google.' : error.message === 'Invalid login credentials' ? 'Wrong email or password.' : error.message);
  };
  return (
    <div className="narrow glasscard">
      <h1>{first ? `Welcome, ${first}` : 'Employee sign in'}</h1>
      <p>Make a login with your <strong>personal email</strong>. You'll use it to fill in your info now, and later to see your safety trainings and the employee handbook.</p>
      <button className="btn" style={{ width: '100%', margin: '8px 0 14px' }} onClick={async () => {
        setErr(''); remember();
        const { error } = await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: appBase() } });
        if (error) setErr(error.message);
      }}>Continue with Google</button>
      <p className="small muted" style={{ textAlign: 'center' }}>or use any email</p>
      <div className="tabs">
        {[['new', 'Create a password'], ['password', 'I have a password'], ['link', 'Email me a link']].map(([k, l]) => (
          <button key={k} type="button" className={'btn sm' + (mode === k ? '' : ' alt')} onClick={() => { setMode(k); setErr(''); }}>{l}</button>))}
      </div>
      {msg ? <div className="ok">{msg}</div> : (
        <form onSubmit={go}>
          <label>Your email</label><input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" />
          {mode !== 'link' && (<><label>{mode === 'password' ? 'Password' : 'Choose a password (10+ characters)'}</label>
            <input type="password" required value={pw} onChange={(e) => setPw(e.target.value)} autoComplete={mode === 'password' ? 'current-password' : 'new-password'} /></>)}
          {err && <div className="err">{err}</div>}
          <div className="btns"><button className="btn" disabled={busy}>{mode === 'link' ? 'Email me a link' : mode === 'password' ? 'Sign in' : 'Create my login'}</button></div>
        </form>)}
    </div>
  );
}

export function JoinPage({ token }) {
  const [info, setInfo] = useState(token ? null : { ok: true });
  const [session, setSession] = useState(undefined);
  const [claim, setClaim] = useState(token ? 'pending' : 'done');
  const [err, setErr] = useState('');
  useEffect(() => {
    if (token) sb.rpc('invite_info', { p_token: token }).then(({ data, error }) => setInfo(error ? { ok: false, reason: error.message } : data));
    sb.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: sub } = sb.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, [token]);
  useEffect(() => {
    if (!session || !token || claim !== 'pending') return;
    try { localStorage.removeItem('rwt_owner_return'); } catch { /* ignore */ }
    sb.rpc('claim_invite', { p_token: token }).then(({ error }) => { if (error) { setErr(error.message); setClaim('failed'); } else setClaim('done'); });
  }, [session, token, claim]);
  let body;
  if (session === undefined || (token && !info)) body = <p>Loading…</p>;
  else if (!session && token && !info.ok && !info.used) body = <div className="narrow"><h1>Employee info</h1><div className="err">{info.reason}</div></div>;
  else if (!session) body = <JoinSignIn token={token && info.ok ? token : null} first={info?.first_name} />;
  else if (claim === 'pending') body = <p>Linking your login…</p>;
  else if (claim === 'failed') body = (<div className="narrow"><h1>Employee info</h1><div className="err">{err}</div><p className="small">Signed in as {session.user.email}.</p><div className="btns"><button className="btn alt" onClick={() => sb.auth.signOut()}>Sign out and try another email</button></div></div>);
  else body = <MyInfoForm email={session.user.email} />;
  return (<div className="glassy glassy-login"><NavRow top /><div className="wrap">{body}</div></div>);
}

function MyInfoForm({ email }) {
  const [f, setF] = useState(null);
  const [err, setErr] = useState('');
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState('');
  const [sigName, setSigName] = useState(null);
  const [sig, setSig] = useState('');
  const [padKey, setPadKey] = useState(0);
  const load = async () => {
    const { data, error } = await sb.rpc('my_onboarding');
    if (error) return setErr(error.message);
    if (!data) return setErr(`No employee file is tied to ${email}. Ask the office for your onboarding link.`);
    setF(Object.fromEntries(Object.entries(data).map(([k, v]) => [k, v ?? ''])));
  };
  useEffect(() => { load(); }, []);
  if (err && !f) return <div className="narrow"><div className="err">{err}</div><div className="btns"><button className="btn alt" onClick={() => sb.auth.signOut()}>Sign out</button></div></div>;
  if (!f) return <p>Loading…</p>;
  const set = (k) => (e) => { setSaved(false); setF({ ...f, [k]: e.target.value }); };
  const has = (kind) => (f.uploads || []).some((u) => u.kind === kind);
  const upload = async (kind, file) => {
    if (!file) return;
    setBusy(kind); setErr('');
    try {
      file = await webPhoto(file);
      const ext = (file.name.split('.').pop() || 'jpg').replace(/[^\w]/g, '').slice(0, 5);
      const path = `${f.id}/${Date.now()}-${kind}.${ext}`;
      const { error } = await sb.storage.from('hr').upload(path, file, { contentType: file.type || 'application/octet-stream' });
      if (error) throw new Error(error.message);
      const r = await sb.rpc('add_my_document', { p_kind: kind, p_path: path });
      if (r.error) throw new Error(r.error.message);
      await load();
    } catch (x) { setErr(x.message); }
    setBusy('');
  };
  const save = async (ev) => {
    ev.preventDefault(); setErr('');
    if (f.ssn_last4 && !/^\d{4}$/.test(f.ssn_last4)) return setErr('Social Security: only the last 4 digits.');
    const signer = (sigName ?? `${f.first_name} ${f.last_name}`).trim();
    if (!signer || !sig) return setErr('Print your name and sign at the bottom.');
    const { error } = await sb.rpc('save_my_onboarding', { d: f });
    if (error) return setErr(error.message);
    const r = await sb.rpc('sign_my_paper', { p_kind: 'info_cert', p_name: signer, p_sig: sig });
    if (r.error) return setErr(r.error.message);
    setSig(''); setPadKey((k) => k + 1); setSaved(true); window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const missing = UPLOADS.filter(([k, , req]) => req && !has(k));
  return (
    <form className="narrow" onSubmit={save}>
      <h1>Your employee info</h1>
      {saved && <div className="ok">Saved. Thank you! {missing.length ? 'Please also upload the photos below.' : ''} <a href="#/">See your trainings and the handbook</a>.</div>}
      <p className="small muted">Signed in as {email}. Only the owner can see what you enter here.</p>
      <div className="card">
        <h2 style={{ marginTop: 0 }}>About you</h2>
        <div className="row"><div><label>Legal first name</label><input required value={f.first_name} onChange={set('first_name')} /></div><div><label>Last name</label><input required value={f.last_name} onChange={set('last_name')} /></div></div>
        <label>Goes by (optional)</label><input value={f.preferred_name} onChange={set('preferred_name')} />
        <label>Mobile phone</label><input required type="tel" value={f.phone} onChange={set('phone')} autoComplete="tel" />
        <label>Home address</label><input required value={f.address} onChange={set('address')} autoComplete="street-address" placeholder="Street, city, state, ZIP" />
        <div className="row"><div><label>Date of birth</label><input required type="date" value={f.birth_date} onChange={set('birth_date')} /></div>
          <div><label>Social Security, last 4 only</label><input inputMode="numeric" maxLength={4} pattern="\d{4}" value={f.ssn_last4} onChange={set('ssn_last4')} autoComplete="off" /></div></div>
        <p className="small muted" style={{ margin: '4px 0 0' }}>Don't type your full Social Security number here. It goes on your W-4 and I-9 paperwork.</p>
      </div>
      <div className="card">
        <h2 style={{ marginTop: 0 }}>Emergency contact</h2>
        <div className="row"><div><label>Name</label><input required value={f.emergency_name} onChange={set('emergency_name')} /></div><div><label>Relationship</label><input value={f.emergency_relation} onChange={set('emergency_relation')} /></div></div>
        <div className="row"><div><label>Phone</label><input required type="tel" value={f.emergency_phone} onChange={set('emergency_phone')} /></div><div><label>Second phone</label><input type="tel" value={f.emergency_phone2} onChange={set('emergency_phone2')} /></div></div>
      </div>
      <div className="card">
        <h2 style={{ marginTop: 0 }}>Driver's license</h2>
        <div className="row"><div><label>License number</label><input value={f.drivers_license_no} onChange={set('drivers_license_no')} autoComplete="off" /></div>
          <div style={{ flex: '0 1 90px' }}><label>State</label><input maxLength={2} value={f.drivers_license_state} onChange={set('drivers_license_state')} /></div>
          <div><label>Expires</label><input type="date" value={f.drivers_license_expires} onChange={set('drivers_license_expires')} /></div></div>
      </div>
      <div className="card" id="uploads">
        <h2 style={{ marginTop: 0 }}>Photos and papers</h2>
        <p className="small muted" style={{ marginTop: 0 }}>Take a clear photo with your phone, flat on a table with all four corners showing. Once uploaded, files are private: you can't open them again here, only the owner can.</p>
        {UPLOADS.map(([k, label]) => (
          <div key={k} className="uprow">
            <span>{has(k) ? '✓ ' : ''}{label}</span>
            <label className={'btn sm' + (has(k) ? ' alt' : '')} style={{ cursor: 'pointer' }}>
              {busy === k ? 'Uploading…' : has(k) ? 'Replace' : 'Upload'}
              <input type="file" accept="image/*,application/pdf" style={{ display: 'none' }} aria-label={'Upload ' + label} disabled={!!busy} onChange={(e) => upload(k, e.target.files[0])} />
            </label>
          </div>))}
      </div>
      <div className="card">
        <h2 style={{ marginTop: 0 }}>Sign</h2>
        <p className="small" style={{ marginTop: 0 }}>I certify that the information I entered is true and complete.</p>
        <SignBlock key={padKey} name={sigName ?? `${f.first_name} ${f.last_name}`.trim()} setName={setSigName} setSig={setSig} />
      </div>
      {err && <div className="err">{err}</div>}
      <div className="btns"><button className="btn">Sign and save my info</button><a className="btn alt" href="#/">Done</a></div>
    </form>
  );
}

// ---------------- Print employee files ----------------
// #/hr/print (everyone current) or #/hr/print/<id>. One file per page, with photo IDs and papers that are images.
export function PrintFiles({ id }) {
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  const [former, setFormer] = useState(false);
  useEffect(() => {
    (async () => {
      let eq = sb.from('employees').select('*').order('last_name');
      if (id) eq = eq.eq('id', id);
      const [emps, docs, recs, list, handbook] = await Promise.all([
        q(eq), q(sb.from('employee_documents').select('*').order('created_at')),
        q(sb.from('training_records').select('*').order('assigned_on')), q(sb.from('safety_trainings').select('id, title')),
        q(sb.from('handbook_sections').select('updated_at')),
      ]);
      const imgs = docs.filter((d) => d.file_path && /\.(jpe?g|png|gif|webp|heic)$/i.test(d.file_path)).map((d) => d.file_path);
      let urls = {};
      if (imgs.length) {
        const { data: signed } = await sb.storage.from('hr').createSignedUrls(imgs, 600);
        urls = Object.fromEntries((signed || []).filter((x) => x.signedUrl).map((x) => [x.path, x.signedUrl]));
      }
      setData({ emps, docs, recs, list, urls, hbChanged: handbook.reduce((m, h) => (h.updated_at > m ? h.updated_at : m), '') });
    })().catch((e) => setErr(e.message));
  }, [id]);
  if (err) return <div className="err">{err}</div>;
  if (!data) return <p>Getting files ready to print…</p>;
  const emps = data.emps.filter((e) => id || former || e.status !== 'terminated');
  const title = (tid) => data.list.find((t) => t.id === tid)?.title || 'Training';
  const Row = ({ k, v }) => (v === null || v === undefined || v === '' ? null : <tr><th>{k}</th><td>{v}</td></tr>);
  const d = (x) => (x ? fmtDate(x) : '');
  return (<>
    <div className="noprint">
      <div className="spread"><h1>Print {id ? 'employee file' : 'all employee files'}</h1><button className="btn" onClick={() => window.print()}>Print</button></div>
      {!id && <label className="check"><input type="checkbox" checked={former} onChange={(e) => setFormer(e.target.checked)} />Include former employees</label>}
      <p className="small muted">Each person prints on their own pages, with photos of their IDs and papers. PDFs are listed by name: open and print those from their file. Keep the paper copies locked up: they hold private information.</p>
    </div>
    {emps.map((e) => {
      const docs = data.docs.filter((x) => x.employee_id === e.id);
      const recs = data.recs.filter((x) => x.employee_id === e.id);
      return (
        <article key={e.id} className="printfile">
          <h2>{e.first_name} {e.last_name}{e.preferred_name ? ` ("${e.preferred_name}")` : ''}</h2>
          <p className="small">Running With Tools Handyman · Employee file · printed {fmtDate(new Date().toISOString())} · CONFIDENTIAL</p>
          <table className="pf"><tbody>
            <Row k="Status" v={STATUS_LABEL[e.status]} /><Row k="Job title" v={e.job_title} /><Row k="Type" v={e.employment_type?.replace('_', ' ')} />
            <Row k="Works in" v={e.work_state} /><Row k="Hire date" v={d(e.hire_date)} /><Row k="Last day" v={d(e.end_date)} /><Row k="Reason left" v={e.end_reason} />
            <Row k="Mobile" v={e.phone} /><Row k="Email" v={e.email} /><Row k="Address" v={e.address} /><Row k="Date of birth" v={d(e.birth_date)} />
            <Row k="SSN (last 4)" v={e.ssn_last4 ? 'xxx-xx-' + e.ssn_last4 : ''} />
            <Row k="Pay" v={e.pay_rate ? `${e.pay_type === 'hourly' ? '$' + e.pay_rate + ' / hour' : '$' + e.pay_rate + ' / year'}, paid ${e.pay_schedule}${e.overtime_exempt ? ', overtime-exempt' : ''}` : ''} />
            <Row k="Emergency contact" v={[e.emergency_name, e.emergency_relation && `(${e.emergency_relation})`, e.emergency_phone, e.emergency_phone2].filter(Boolean).join(' ')} />
            <Row k="Driver's license" v={[e.drivers_license_no, e.drivers_license_state, e.drivers_license_expires && 'exp. ' + d(e.drivers_license_expires)].filter(Boolean).join(' · ')} />
            <Row k="Drives for work" v={e.drives_company_vehicle ? 'Yes' : ''} />
            <Row k="E-Verify" v={[d(e.everify_done_on), e.everify_case_no && 'case ' + e.everify_case_no].filter(Boolean).join(' · ')} />
            <Row k="New hire reported" v={d(e.new_hire_reported_on)} />
            <Row k="Handbook signed" v={e.handbook_signed_on ? d(e.handbook_signed_on) + (data.hbChanged && e.handbook_signed_on < data.hbChanged.slice(0, 10) ? ' (older version)' : '') : 'Not signed'} />
            <Row k="Dashboard access" v={ACCESS_LABEL[e.dashboard_access]} /><Row k="Notes" v={e.notes} />
          </tbody></table>
          <h3>Papers on file</h3>
          {docs.length ? <table className="pf"><tbody>{docs.map((x) => <tr key={x.id}><th>{kindLabel(x.kind)}</th><td>{[x.title, x.signed_on && 'signed ' + d(x.signed_on), x.expires_on && 'expires ' + d(x.expires_on), x.notes].filter(Boolean).join(' · ')}{x.signature_png && <SignedLine png={x.signature_png} name={x.signer_name} date={x.signed_on} />}</td></tr>)}</tbody></table> : <p className="small">None.</p>}
          {missingPapers(e, data.docs).length > 0 && <p className="small"><strong>Missing:</strong> {missingPapers(e, data.docs).map((m) => m.label).join(', ')}</p>}
          <h3>Safety trainings</h3>
          {recs.length ? <table className="pf"><tbody>{recs.map((r) => <tr key={r.id}><th>{title(r.training_id)}</th><td>{trainingState(r)}{r.completed_on ? ' · done ' + d(r.completed_on) : ''}{r.expires_on ? ' · next due ' + d(r.expires_on) : ''}{r.best_score != null ? ' · test ' + r.best_score + '%' : ''}{r.trainer ? ' · by ' + r.trainer : ''}{r.signoff_png && <SignedLine png={r.signoff_png} name={r.signoff_name} date={r.completed_on} />}</td></tr>)}</tbody></table> : <p className="small">None assigned.</p>}
          {docs.filter((x) => data.urls[x.file_path]).map((x) => (
            <figure key={x.id} className="pfimg"><img src={data.urls[x.file_path]} alt={kindLabel(x.kind)} /><figcaption className="small">{kindLabel(x.kind)}{x.signed_on ? ' · ' + d(x.signed_on) : ''}</figcaption></figure>))}
        </article>);
    })}
    {!emps.length && <p className="muted">No employee files yet.</p>}
  </>);
}
