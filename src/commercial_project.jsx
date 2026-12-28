// The extra parts of a project page when the project is on the Commercial side: department schedule, plan versions,
// budget by trade, progress billing, sub contracts with lien waivers, permits, RFIs, submittals, safety, punch list, contacts.
// Tables: supabase/migrations/20261228_commercial.sql. project.jsx decides which tab shows.
import React, { useMemo, useState } from 'react';
import { sb, fmt$, fmtDate, telHref, smsHref, mailHref, round2, todayET } from './lib.js';
import { q } from './owner.jsx';
import { CrewOnDay, DayPick, RecordLog, TradeSelect, dates, fileSize, note, num, openFile, uploadTo } from './commercial_parts.jsx';
import { TradeBoard } from './commercial_schedule.jsx';
import { alertsFor, budgetRows, deadlinesFor, lineDone, liveContracts, payApp, retainageHeld, startLines, subPaperwork } from './commercial_calc.js';

// Tabs, in groups so a big project doesn't show twenty buttons at once: [group, label, [tab, ...]].
export const GROUPS = [
  ['overview', 'Overview', ['overview']],
  ['schedule', 'Schedule', ['schedule']],
  ['plans', 'Plans', ['plans']],
  ['photos', 'Photos', ['photos']],
  ['money', 'Money', ['billing', 'budget', 'changes', 'receipts', 'materials']],
  ['subs', 'Subs & waivers', ['subs']],
  ['paper', 'Permits & paperwork', ['permits', 'rfis', 'submittals', 'docs']],
  ['field', 'Daily & safety', ['reports', 'safety', 'equipment']],
  ['closeout', 'Punch & closeout', ['punch']],
  ['contacts', 'Contacts', ['contacts']],
];
export const TAB_LABEL = { billing: 'Progress billing', budget: 'Budget by department', changes: 'Change orders', receipts: 'Receipts', materials: 'Materials', permits: 'Permits & inspections', rfis: 'RFIs', submittals: 'Submittals', docs: 'Other documents', reports: 'Daily reports', safety: 'Safety log', equipment: 'Equipment' };

const LISTS = [['trade_schedule', 'starts_on'], ['trade_budgets', 'created_at'], ['sov_items', 'sort'], ['pay_apps', 'number'], ['sub_contracts', 'created_at'], ['sub_payments', 'paid_on'], ['project_permits', 'created_at'],
  ['city_inspections', 'created_at'], ['rfis', 'number'], ['submittals', 'number'], ['safety_log', 'happened_on'], ['punch_items', 'created_at'], ['closeout_items', 'created_at'], ['project_contacts', 'created_at']];
// Everything only a commercial project has, as { table name: rows }.
export async function loadCommercial(id) {
  const got = await Promise.all([
    ...LISTS.map(([t, by]) => q(sb.from(t).select('*').eq('request_id', id).order(by).limit(2000))),
    q(sb.from('project_documents').select('*').eq('request_id', id).order('created_at', { ascending: false })),
    q(sb.from('subcontractors').select('id, name, company, phone, email, trades, active, insurance_expires, wc_expires, license_expires').order('name')),
  ]);
  return { ...Object.fromEntries(LISTS.map(([t], i) => [t, got[i]])), project_documents: got[LISTS.length], allSubs: got[LISTS.length + 1] };
}

export function CommercialTab({ tab, req, big, x, subs, people, reload }) {
  const p = { req, x, reload };
  if (tab === 'schedule') return <TradeBoard solo projects={[{ id: req.id, label: big.name, starts_on: big.starts_on, ends_on: big.ends_on }]} deadlines={deadlinesFor({ ...req, ...x }, big)} items={x.trade_schedule} subs={x.allSubs} people={people} reload={reload} />;
  if (tab === 'plans') return <Plans {...p} big={big} />;
  if (tab === 'billing') return <Billing {...p} big={big} />;
  if (tab === 'budget') return <Budget {...p} />;
  if (tab === 'subs') return <SubContracts {...p} subs={x.allSubs} />;
  if (tab === 'permits') return <Permits {...p} />;
  if (tab === 'rfis') return <Rfis {...p} />;
  if (tab === 'submittals') return <Submittals {...p} />;
  if (tab === 'safety') return <Safety {...p} />;
  if (tab === 'punch') return <Punch {...p} />;
  if (tab === 'contacts') return <Contacts {...p} />;
  return null;
}

// ---------------- overview extras ----------------
export function WhosHere({ x, onTab }) {
  const today = todayET();
  const [day, setDay] = useState(today);
  return (
    <div className="card" id="whos-here">
      <div className="spread"><h2 style={{ margin: 0 }}>Who's assigned</h2><button type="button" className="btn sm alt" onClick={() => onTab('schedule')}>Move crews</button></div>
      <div style={{ margin: '10px 0' }}><DayPick day={day} setDay={setDay} today={today} /></div>
      <CrewOnDay items={x.trade_schedule} day={day} today={today} />
    </div>);
}

export function Attention({ req, x, onTab }) {
  const list = alertsFor({ ...req, ...x }, x.allSubs, todayET());
  return (
    <div className="card" id="attention">
      <h2>Needs attention{list.length ? ` (${list.length})` : ''}</h2>
      {!list.length ? <p className="muted" style={{ margin: 0 }}>Nothing right now.</p>
        : <ul className="reclist">{list.map((a, i) => <li key={i} className={a.urgent ? 'tone-bad' : 'tone-wait'}><div className="rec-main">{a.what}</div><button type="button" className="btn sm alt" onClick={() => onTab(a.tab)}>{a.btn}</button></li>)}</ul>}
    </div>);
}

export function BigSettings({ req, big, reload }) {
  const [f, setF] = useState(null);
  const [err, setErr] = useState('');
  const save = async (e) => {
    e.preventDefault(); setErr('');
    const ret = num(f.retainage_pct);
    if (!f.name.trim()) return setErr('Give the project a name.');
    if (f.starts_on && f.ends_on && f.ends_on < f.starts_on) return setErr('The finish date has to be after the start date.');
    if (ret == null || !(ret >= 0 && ret <= 100)) return setErr('Retainage should be a percent, like 10.');
    const { error } = await sb.from('commercial_projects').update({ name: f.name.trim(), starts_on: f.starts_on || null, ends_on: f.ends_on || null, retainage_pct: ret }).eq('request_id', req.id);
    if (error) return setErr(error.message);
    setF(null); reload();
  };
  const left = big.ends_on ? Math.round((new Date(big.ends_on + 'T12:00:00') - new Date(todayET() + 'T12:00:00')) / 864e5) : null;
  const move = async () => {
    if (!window.confirm('Move this to the handyman side? It leaves the Commercial dashboard and schedule. Its plans, photos and records are kept.')) return;
    const { error } = await sb.from('commercial_projects').delete().eq('request_id', req.id);
    if (error) return setErr(error.message);
    await note(req.id, 'Moved to the handyman side', big.name);
    window.location.hash = '/commercial';
  };
  return (
    <div className="card">
      <div className="spread"><h2 style={{ margin: 0 }}>Project</h2>{!f && <button type="button" className="btn sm alt" onClick={() => setF({ name: big.name, starts_on: big.starts_on || '', ends_on: big.ends_on || '', retainage_pct: Number(big.retainage_pct) })}>Edit</button>}</div>
      {!f ? <p style={{ marginBottom: 0 }}>{big.starts_on || big.ends_on ? <>{big.starts_on ? fmtDate(big.starts_on) : 'No start date'} to {big.ends_on ? fmtDate(big.ends_on) : 'no finish date'}{left != null && req.status !== 'closed' && <span className={left < 0 ? 'err-text' : 'muted'}> · {left < 0 ? `${-left} days over` : `${left} days left`}</span>}</> : <span className="muted">No start or finish date yet.</span>}<br /><span className="small muted">Client holds back {Number(big.retainage_pct)}% retainage</span></p> : (
        <form onSubmit={save}>
          <label htmlFor="bp-name">Project name</label><input id="bp-name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
          <div className="row"><div><label htmlFor="bp-s">Starts</label><input id="bp-s" type="date" value={f.starts_on} onChange={(e) => setF({ ...f, starts_on: e.target.value })} /></div>
            <div><label htmlFor="bp-e">Target finish</label><input id="bp-e" type="date" value={f.ends_on} onChange={(e) => setF({ ...f, ends_on: e.target.value })} /></div>
            <div><label htmlFor="bp-r">Retainage %</label><input id="bp-r" inputMode="decimal" value={f.retainage_pct} onChange={(e) => setF({ ...f, retainage_pct: e.target.value })} /></div></div>
          <div className="btns"><button className="btn sm">Save</button><button type="button" className="btn sm alt" onClick={() => setF(null)}>Cancel</button><button type="button" className="link small" style={{ marginLeft: 'auto' }} onClick={move}>Move to handyman side</button></div>
        </form>)}
      {err && <div className="err">{err}</div>}
    </div>);
}

// ---------------- plans, with versions ----------------
function Plans({ req, x, reload, big }) {
  const [f, setF] = useState({ name: '', issued_on: '', note: '' });
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const [share, setShare] = useState(null);
  const [older, setOlder] = useState({});
  const plans = x.project_documents.filter((d) => d.kind === 'plans');
  const current = plans.filter((d) => d.is_current !== false).sort((a, b) => a.name.localeCompare(b.name));
  const setOf = (d) => d.plan_set || d.id;
  const upload = async (files, old) => {
    if (!files.length) return;
    setErr(''); setBusy(old ? old.id : 'new');
    try {
      for (const file of files) {
        const up = await uploadTo(`${req.id}/doc`, file);
        const row = { request_id: req.id, kind: 'plans', storage_path: up.path, file_name: file.name, mime_type: file.type || null, size_bytes: file.size, is_current: true };
        if (old) {
          // The new one is saved before the old one is marked replaced, so there is never a moment with no current plans.
          await q(sb.from('project_documents').insert({ ...row, name: old.name, plan_set: setOf(old), version: (old.version || 1) + 1, issued_on: todayET() }));
          await q(sb.from('project_documents').update({ is_current: false, plan_set: setOf(old) }).eq('id', old.id));
          await note(req.id, 'New plan version', `${old.name} · version ${(old.version || 1) + 1}`);
        } else {
          const name = (files.length === 1 && f.name.trim()) || file.name.replace(/\.[^.]+$/, '');
          await q(sb.from('project_documents').insert({ ...row, name, version: 1, issued_on: f.issued_on || null, note: f.note.trim() || null }));
          await note(req.id, 'Plans uploaded', name);
        }
      }
      if (!old) setF({ name: '', issued_on: '', note: '' });
    } catch (e) { setErr(e.message); }
    setBusy(''); await reload();
  };
  const del = async (d) => {
    const prev = plans.filter((o) => o.id !== d.id && setOf(o) === setOf(d)).sort((a, b) => b.version - a.version)[0];
    if (!window.confirm(`Delete "${d.name}" version ${d.version || 1}?${d.is_current !== false && prev ? ` Version ${prev.version} becomes the current one again.` : ''}`)) return;
    const { error } = await sb.from('project_documents').delete().eq('id', d.id);
    if (error) return setErr(error.message);
    await sb.storage.from('project').remove([d.storage_path]);
    if (d.is_current !== false && prev) await sb.from('project_documents').update({ is_current: true }).eq('id', prev.id);
    reload();
  };
  const makeLink = async (d) => {
    setErr('');
    const { data, error } = await sb.storage.from('project').createSignedUrl(d.storage_path, 7 * 86400);
    if (error) return setErr(error.message);
    setShare({ d, url: data.signedUrl });
    try { await navigator.clipboard.writeText(data.signedUrl); setShare({ d, url: data.signedUrl, copied: true }); } catch { /* the link is shown to copy by hand */ }
  };
  const what = (d) => [`Version ${d.version || 1}`, d.issued_on ? `dated ${fmtDate(d.issued_on)}` : `added ${fmtDate(d.created_at)}`, fileSize(d.size_bytes)].filter(Boolean).join(' · ');
  return (<>
    <div className="card" id="plans">
      <h2>Architectural plans</h2>
      <div className="row" style={{ alignItems: 'flex-end' }}>
        <div style={{ flex: '2 1 200px' }}><label htmlFor="pl-name">Name of the set (optional)</label><input id="pl-name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Architectural A1 to A12" /></div>
        <div><label htmlFor="pl-date">Date on the plans (optional)</label><input id="pl-date" type="date" value={f.issued_on} onChange={(e) => setF({ ...f, issued_on: e.target.value })} /></div>
        <div style={{ flex: '2 1 180px' }}><label htmlFor="pl-note">Note (optional)</label><input id="pl-note" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder="Permit set" /></div>
      </div>
      <label className={'btn plandrop' + (busy ? ' disabled' : '')} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); if (!busy) upload([...e.dataTransfer.files]); }}>{busy === 'new' ? 'Uploading… big plan sets can take a minute' : '⬆ Upload plans'}
        <input type="file" multiple hidden disabled={!!busy} accept=".pdf,image/*,.dwg,.dxf,.zip" aria-label="Upload plans" onChange={(e) => { upload([...e.target.files]); e.target.value = ''; }} /></label>
      <p className="small muted">PDF, pictures, DWG or DXF. Crew on this project always see the current version on their phone, never an old one.</p>
      {err && <div className="err">{err}</div>}
      {!current.length && <p className="muted">No plans yet.</p>}
      <ul className="reclist">{current.map((d) => {
        const old = plans.filter((o) => o.id !== d.id && setOf(o) === setOf(d)).sort((a, b) => b.version - a.version);
        return (
          <li key={d.id} className="tone-good plan">
            <div className="rec-main"><button type="button" className="link docname" onClick={() => openFile(d.storage_path, setErr)}><strong>{d.name}</strong></button> <span className="badge solid">Current</span>
              <div className="small muted">{what(d)}</div>{d.note && <div className="small">{d.note}</div>}
              {old.length > 0 && <button type="button" className="link small" aria-expanded={!!older[d.id]} onClick={() => setOlder({ ...older, [d.id]: !older[d.id] })}>{older[d.id] ? 'Hide' : 'Show'} {old.length} older version{old.length === 1 ? '' : 's'}</button>}
              {older[d.id] && old.map((o) => <div key={o.id} className="small oldplan">Replaced · {what(o)} · <button type="button" className="link small" onClick={() => openFile(o.storage_path, setErr)}>open</button> · <button type="button" className="link small" onClick={() => del(o)}>delete</button></div>)}
            </div>
            <div className="btns" style={{ margin: 0 }}>
              <label className={'btn sm' + (busy ? ' disabled' : '')} style={{ margin: 0 }}>{busy === d.id ? 'Uploading…' : 'New version'}<input type="file" hidden disabled={!!busy} accept=".pdf,image/*,.dwg,.dxf,.zip" aria-label={`New version of ${d.name}`} onChange={(e) => { upload([...e.target.files].slice(0, 1), d); e.target.value = ''; }} /></label>
              <button type="button" className="btn sm alt" onClick={() => makeLink(d)}>Share</button>
              <button type="button" className="btn sm danger" onClick={() => del(d)}>Delete</button>
            </div>
          </li>);
      })}</ul>
      {share && <div className="card soft"><strong>Link to {share.d.name}</strong><p className="small muted">{share.copied ? 'Copied. ' : ''}Anyone with this link can open this version for 7 days, no login. Good for a sub or the architect.</p>
        <div className="linkbox"><input readOnly value={share.url} aria-label="Link to the plans" onFocus={(e) => e.target.select()} /><button type="button" className="btn sm" onClick={async () => { try { await navigator.clipboard.writeText(share.url); setShare({ ...share, copied: true }); } catch { /* the link is shown to copy by hand */ } }}>{share.copied ? 'Copied' : 'Copy'}</button></div>
        <div className="btns"><a className="btn sm" href={smsHref('', `Plans for ${big.name}, ${share.d.name} (version ${share.d.version || 1}): ${share.url}`)}>Text it</a><a className="btn sm alt" href={mailHref('', `Plans for ${big.name}`, `${share.d.name}, version ${share.d.version || 1}. This link works for 7 days:\n\n${share.url}`)}>Email it</a><button type="button" className="btn sm alt" onClick={() => setShare(null)}>Close</button></div></div>}
    </div>
  </>);
}

// ---------------- progress billing ----------------
function Billing({ req, x, reload, big }) {
  const [view, setView] = useState(null);   // the application being looked at
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const apps = [...x.pay_apps].sort((a, b) => b.number - a.number);
  const draft = apps.find((a) => a.status === 'draft');
  const last = apps.find((a) => a.status !== 'draft');
  const billed = round2(apps.filter((a) => a.status !== 'draft').reduce((t, a) => t + Number(a.due), 0));
  const paid = round2(apps.filter((a) => a.status === 'paid').reduce((t, a) => t + Number(a.paid_amount ?? a.due), 0));
  const held = retainageHeld(apps);
  const start = async (release) => {
    setErr(''); setBusy(true);
    try {
      const lines = startLines(x.sov_items, req.change_orders, last);
      const ret = release ? 0 : Number(big.retainage_pct);
      const { contract, ...t } = payApp(lines, ret, apps);
      const rows = await q(sb.from('pay_apps').insert({ request_id: req.id, number: (apps[0]?.number || 0) + 1, period_to: todayET(), retainage_pct: ret, lines, ...t }).select('id'));
      await reload(); setView((Array.isArray(rows) ? rows[0] : rows)?.id);
    } catch (e) { setErr(e.message); }
    setBusy(false);
  };
  const open = apps.find((a) => a.id === view);
  if (open) return <PayApp key={open.id} app={open} req={req} big={big} earlier={apps.filter((a) => a.number < open.number)} newest={apps[0].id === open.id} reload={reload} onBack={() => setView(null)} />;
  const allDone = last && last.lines.length && last.lines.every((l) => Number(l.pct) >= 100) && held > 0;
  return (<>
    <div className="tiles pdtiles">
      <div className="tile"><span className="tnum">{fmt$(billed).replace('.00', '')}</span><span className="tcap">Billed</span></div>
      <div className="tile"><span className="tnum">{fmt$(paid).replace('.00', '')}</span><span className="tcap">Paid</span></div>
      <div className="tile"><span className="tnum">{fmt$(round2(billed - paid)).replace('.00', '')}</span><span className="tcap">Waiting on client</span></div>
      <div className="tile dark"><span className="tnum">{fmt$(held).replace('.00', '')}</span><span className="tcap">Retainage held back</span></div>
    </div>
    <div className="card">
      <div className="spread"><h2 style={{ margin: 0 }}>Pay applications</h2>
        <div className="btns" style={{ margin: 0 }}>{allDone && !draft && <button type="button" className="btn sm alt" disabled={busy} onClick={() => start(true)}>Bill the retainage</button>}
          {!draft && <button type="button" className="btn sm" disabled={busy || !x.sov_items.length} onClick={() => start(false)}>+ New pay application</button>}</div></div>
      {err && <div className="err">{err}</div>}
      {!apps.length && <p className="muted" style={{ marginBottom: 0 }}>{x.sov_items.length ? 'Start one each billing period. You set how done each line is, and it works out what to bill.' : 'First break the contract into lines below. Then start a pay application each billing period.'}</p>}
      <ul className="reclist">{apps.map((a) => (
        <li key={a.id} className={a.status === 'paid' ? 'tone-good' : a.status === 'sent' ? 'tone-wait' : ''}>
          <div className="rec-main"><button type="button" className="link docname" onClick={() => setView(a.id)}><strong>Application #{a.number}</strong></button> <span className={'badge' + (a.status === 'paid' ? ' solid' : '')}>{a.status}</span>
            <div className="small muted">{dates(['through', a.period_to], ['sent', a.sent_on], ['paid', a.paid_on])} · {fmt$(a.completed)} done to date · {fmt$(a.retainage)} held back</div></div>
          <strong>{fmt$(a.due)}</strong></li>))}</ul>
    </div>
    <Sov req={req} x={x} reload={reload} />
  </>);
}

// The contract, broken into the lines that get billed.
function Sov({ req, x, reload }) {
  const [f, setF] = useState({ description: '', amount: '' });
  const [err, setErr] = useState('');
  const rows = x.sov_items;
  const total = round2(rows.reduce((t, r) => t + Number(r.amount), 0));
  const contract = req.contract_amount == null ? null : Number(req.contract_amount);
  const add = async (e) => {
    e.preventDefault(); setErr('');
    const amount = num(f.amount);
    if (!f.description.trim()) return setErr('Describe the line, like "Rough plumbing".');
    if (amount == null || !(amount >= 0)) return setErr('Type the amount, like 24000.');
    const { error } = await sb.from('sov_items').insert({ request_id: req.id, description: f.description.trim(), amount, sort: Math.max(0, ...rows.map((r) => r.sort)) + 1 });
    if (error) return setErr(error.message);
    setF({ description: '', amount: '' }); reload();
  };
  const change = async (r, patch) => { const { error } = await sb.from('sov_items').update(patch).eq('id', r.id); if (error) setErr(error.message); reload(); };
  const del = async (r) => { if (!window.confirm(`Delete "${r.description}"? Bills already made keep it.`)) return; const { error } = await sb.from('sov_items').delete().eq('id', r.id); if (error) setErr(error.message); reload(); };
  const gap = contract == null ? 0 : round2(contract - total);
  return (
    <div className="card" id="sov">
      <h2>Contract broken into lines</h2>
      <p className="small muted">Also called a schedule of values. Approved change orders are added to each bill for you.</p>
      {rows.length > 0 && <table className="items"><thead><tr><th>Line</th><th className="num">Amount</th><th /></tr></thead><tbody>
        {rows.map((r) => <tr key={r.id}><td>{r.description}</td><td className="num"><input className="numin" inputMode="decimal" aria-label={`Amount for ${r.description}`} defaultValue={Number(r.amount)} onBlur={(e) => { const v = num(e.target.value); if (v == null || !(v >= 0)) { e.target.value = Number(r.amount); return; } if (v !== Number(r.amount)) change(r, { amount: v }); }} /></td><td className="num"><button type="button" className="link small" onClick={() => del(r)}>delete</button></td></tr>)}
        <tr><td><strong>Total</strong></td><td className="num"><strong>{fmt$(total)}</strong></td><td /></tr></tbody></table>}
      {rows.length > 0 && contract == null && <div className="cwarn">Type the contract amount on the Overview tab so this can be checked against it.</div>}
      {rows.length > 0 && gap !== 0 && <div className="cwarn">⚠ These lines add up to {fmt$(Math.abs(gap))} {gap > 0 ? 'less' : 'more'} than the {fmt$(contract)} contract.</div>}
      <form className="row" style={{ alignItems: 'flex-end' }} onSubmit={add}><div style={{ flex: '3 1 220px' }}><label htmlFor="sov-d">New line</label><input id="sov-d" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} placeholder="Rough plumbing" /></div>
        <div><label htmlFor="sov-a">Amount</label><input id="sov-a" inputMode="decimal" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} placeholder="$24,000" /></div><button className="btn sm" style={{ flex: '0 0 auto' }}>Add line</button></form>
      {err && <div className="err">{err}</div>}
    </div>);
}

function PayApp({ app, req, big, earlier, newest, reload, onBack }) {
  const editable = app.status === 'draft';
  const [lines, setLines] = useState(app.lines);
  const [ret, setRet] = useState(Number(app.retainage_pct));
  const [period, setPeriod] = useState(app.period_to);
  const [pay, setPay] = useState(null);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const t = editable ? payApp(lines, ret, earlier) : { contract: round2(app.lines.reduce((a, l) => a + Number(l.amount), 0)), completed: Number(app.completed), retainage: Number(app.retainage), previous: Number(app.previous), due: Number(app.due) };
  const before = Object.fromEntries((earlier.filter((a) => a.status !== 'draft')[0]?.lines || []).map((l) => [l.id, l]));
  const save = async (extra = {}) => {
    setErr(''); setMsg('');
    if (!period) return setErr('Pick the date this bill runs through.');
    const { contract, ...totals } = t;
    const { error } = await sb.from('pay_apps').update({ ...(editable ? { lines, retainage_pct: Number(ret) || 0, period_to: period, ...totals } : {}), ...extra }).eq('id', app.id);
    if (error) { setErr(error.message); return false; }
    await reload(); setMsg('Saved.'); return true;
  };
  const send = async () => {
    if (t.due <= 0) return setErr('There is nothing to bill yet. Raise the percent done on at least one line.');
    if (!window.confirm(`Mark application #${app.number} as sent for ${fmt$(t.due)}? Its numbers lock. This doesn't email anyone; print it or save it as a PDF to send.`)) return;
    if (await save({ status: 'sent', sent_on: todayET() })) await note(req.id, `Pay application #${app.number} sent`, fmt$(t.due));
  };
  const markPaid = async () => {
    const amount = num(pay.amount);
    if (amount == null || !(amount > 0)) return setErr('Type the amount that came in.');
    if (!pay.on) return setErr('Pick the day it was paid.');
    if (await save({ status: 'paid', paid_on: pay.on, paid_amount: amount, paid_how: pay.how || null })) { await note(req.id, `Pay application #${app.number} paid`, fmt$(amount)); setPay(null); }
  };
  const reopen = async () => {
    if (!window.confirm(app.status === 'paid' ? 'Take the payment off this application?' : 'Unlock this application so you can change it?')) return;
    await save(app.status === 'paid' ? { status: 'sent', paid_on: null, paid_amount: null, paid_how: null } : { status: 'draft', sent_on: null });
  };
  const del = async () => { if (!window.confirm(`Delete draft #${app.number}?`)) return; const { error } = await sb.from('pay_apps').delete().eq('id', app.id); if (error) return setErr(error.message); onBack(); reload(); };
  return (
    <div className="card paysheet">
      <div className="spread noprint"><button type="button" className="link" onClick={onBack}>← All pay applications</button>
        <div className="btns" style={{ margin: 0 }}><button type="button" className="btn sm alt" onClick={() => window.print()}>Print or save PDF</button>
          {editable && <><button type="button" className="btn sm alt" onClick={() => save()}>Save draft</button><button type="button" className="btn sm" onClick={send}>Mark sent</button></>}
          {app.status === 'sent' && <button type="button" className="btn sm" onClick={() => setPay({ amount: t.due, on: todayET(), how: 'Check' })}>Record payment</button>}</div></div>
      {pay && <div className="card soft noprint"><div className="row"><div><label htmlFor="pa-amt">Amount paid</label><input id="pa-amt" inputMode="decimal" value={pay.amount} onChange={(e) => setPay({ ...pay, amount: e.target.value })} /></div><div><label htmlFor="pa-on">Paid on</label><input id="pa-on" type="date" value={pay.on} onChange={(e) => setPay({ ...pay, on: e.target.value })} /></div><div><label htmlFor="pa-how">How</label><select id="pa-how" value={pay.how} onChange={(e) => setPay({ ...pay, how: e.target.value })}>{['Check', 'ACH', 'Wire', 'Card', 'Other'].map((h) => <option key={h}>{h}</option>)}</select></div></div>
        <div className="btns"><button type="button" className="btn sm" onClick={markPaid}>Save payment</button><button type="button" className="btn sm alt" onClick={() => setPay(null)}>Cancel</button></div></div>}
      {err && <div className="err noprint">{err}</div>}{msg && <div className="ok noprint">{msg}</div>}
      <div className="spread" style={{ alignItems: 'flex-start' }}><div><h2 style={{ margin: '10px 0 2px' }}>Application for payment #{app.number}</h2><div><strong>{big.name}</strong></div><div className="small">{[req.properties?.address, req.properties?.town, req.properties?.state].filter(Boolean).join(', ')}</div><div className="small">To: {req.business_name || req.customers?.name}</div></div>
        <div className="small" style={{ textAlign: 'right' }}><strong>Running With Tools</strong><br />Project #{req.number}<br />{editable ? <label className="noprint">Work through <input type="date" value={period} onChange={(e) => setPeriod(e.target.value)} style={{ width: 'auto' }} /></label> : `Work through ${fmtDate(app.period_to)}`}{app.status === 'paid' && <><br /><span className="badge solid">Paid {fmtDate(app.paid_on)} {fmt$(app.paid_amount)}</span></>}</div></div>
      <div className="finwrap"><table className="items payt"><thead><tr><th>Line</th><th className="num">Contract</th><th className="num">Billed before</th><th className="num">This period</th><th className="num">% done</th><th className="num">Done to date</th><th className="num">Left</th></tr></thead>
        <tbody>{(editable ? lines : app.lines).map((l, i) => { const done = lineDone(l), was = before[l.id] ? lineDone(before[l.id]) : 0; return (
          <tr key={l.id}><td>{l.description}</td><td className="num">{fmt$(l.amount)}</td><td className="num">{fmt$(was)}</td><td className="num">{fmt$(round2(done - was))}</td>
            <td className="num">{editable ? <input className="pctin" inputMode="decimal" aria-label={`Percent done: ${l.description}`} value={l.pct} onChange={(e) => { const v = e.target.value.replace(/[^\d.]/g, ''); setLines(lines.map((y, k) => (k === i ? { ...y, pct: v === '' ? '' : Math.min(100, Number(v)) } : y))); }} /> : `${Number(l.pct)}%`}</td>
            <td className="num">{fmt$(done)}</td><td className="num">{fmt$(round2(Number(l.amount) - done))}</td></tr>); })}</tbody></table></div>
      <table className="items fin paysum"><tbody>
        <tr><td>Contract total, with approved change orders</td><td className="num">{fmt$(t.contract)}</td></tr>
        <tr><td>Work done to date</td><td className="num">{fmt$(t.completed)}</td></tr>
        <tr><td>Retainage held back {editable ? <input className="pctin noprint" inputMode="decimal" aria-label="Retainage percent" value={ret} onChange={(e) => { const v = e.target.value.replace(/[^\d.]/g, ''); setRet(v === '' ? '' : Math.min(100, Number(v))); }} /> : Number(app.retainage_pct)}%</td><td className="num">−{fmt$(t.retainage)}</td></tr>
        <tr><td>Billed on earlier applications</td><td className="num">−{fmt$(t.previous)}</td></tr>
        <tr><td><strong>Due now</strong></td><td className="num"><strong data-testid="due">{fmt$(t.due)}</strong></td></tr>
        <tr><td>Balance to finish, including retainage</td><td className="num">{fmt$(round2(t.contract - t.completed + t.retainage))}</td></tr></tbody></table>
      <p className="noprint">{editable ? <button type="button" className="link small" onClick={del}>Delete this draft</button> : (app.status === 'paid' || newest) && <button type="button" className="link small" onClick={reopen}>{app.status === 'paid' ? 'Undo the payment' : 'Unlock to change it'}</button>}</p>
    </div>);
}

// ---------------- budget by department ----------------
function Budget({ req, x, reload }) {
  const [f, setF] = useState({ trade: '', amount: '' });
  const [err, setErr] = useState('');
  const rows = useMemo(() => budgetRows({ budgets: x.trade_budgets, contracts: x.sub_contracts, payments: x.sub_payments, receipts: req.project_receipts, crew: req.project_crew, reports: req.daily_reports }), [req, x]);
  const tot = (k) => round2(rows.reduce((a, r) => a + r[k], 0));
  const save = async (trade, raw) => {
    setErr('');
    const amount = num(raw);
    if (!trade) return setErr('Pick the department.');
    if (amount == null || !(amount >= 0)) return setErr('Type the budget, like 40000.');
    const { error } = await sb.from('trade_budgets').upsert({ request_id: req.id, trade, amount }, { onConflict: 'request_id,trade' });
    if (error) return setErr(error.message);
    setF({ trade: '', amount: '' }); reload();
  };
  const tag = async (table, id, trade) => { const { error } = await sb.from(table).update({ trade: trade || null }).eq('id', id); if (error) setErr(error.message); reload(); };
  const loose = req.project_receipts.filter((r) => !r.trade), looseCrew = req.project_crew.filter((m) => !m.trade && !liveContracts(x.sub_contracts).some((c) => c.sub_id && c.sub_id === m.sub_id));
  const cell = (n) => (n ? fmt$(n).replace('.00', '') : '—');
  return (<>
    <div className="card" id="budget">
      <h2>Budget vs. actual by department</h2>
      {rows.length > 0 && <div className="finwrap"><table className="items budgett"><thead><tr><th>Department</th><th className="num">Budget</th><th className="num">Sub contracts</th><th className="num">Spent so far</th><th className="num">Expected cost</th><th className="num">Under / over</th></tr></thead>
        <tbody>{rows.map((r) => (
          <tr key={r.trade || '-'} data-trade={r.trade || 'none'}><td>{r.trade || <em>Not sorted yet</em>}</td>
            <td className="num">{r.trade ? <input className="numin" inputMode="decimal" aria-label={`Budget for ${r.trade}`} defaultValue={r.budget || ''} placeholder="Set" onBlur={(e) => { if (e.target.value !== '' && num(e.target.value) !== r.budget) save(r.trade, e.target.value); }} /> : '—'}</td>
            <td className="num">{cell(r.contracts)}</td><td className="num" title={`Subs paid ${fmt$(r.paid)}, receipts ${fmt$(r.receipts)}, labor ${fmt$(r.labor)}`}>{cell(r.spent)}</td><td className="num">{cell(r.expected)}</td>
            <td className="num">{!r.budget ? '—' : r.left < 0 ? <strong className="err-text">{fmt$(-r.left).replace('.00', '')} over</strong> : <span className="under">{fmt$(r.left).replace('.00', '')} under</span>}</td></tr>))}
          <tr><td><strong>Total</strong></td>{['budget', 'contracts', 'spent', 'expected'].map((k) => <td key={k} className="num"><strong>{cell(tot(k))}</strong></td>)}<td className="num"><strong>{tot('left') < 0 ? `${fmt$(-tot('left')).replace('.00', '')} over` : `${fmt$(tot('left')).replace('.00', '')} under`}</strong></td></tr></tbody></table></div>}
      <div className="row" style={{ alignItems: 'flex-end' }}><div><label htmlFor="bg-t">Department</label><TradeSelect id="bg-t" value={f.trade} onChange={(t) => setF({ ...f, trade: t })} /></div><div><label htmlFor="bg-a">Budget</label><input id="bg-a" inputMode="decimal" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} placeholder="$40,000" /></div><button type="button" className="btn sm" style={{ flex: '0 0 auto' }} onClick={() => save(f.trade, f.amount)}>Set budget</button></div>
      {err && <div className="err">{err}</div>}
      <p className="small muted" style={{ marginBottom: 0 }}>Spent is what subs have been paid, plus receipts and daily report hours. Expected counts each sub's whole contract.</p>
    </div>
    {(loose.length > 0 || looseCrew.length > 0) && <div className="card"><h2>Sort these costs</h2><p className="small muted">Pick a department so each one lands on the right line above.</p>
      <ul className="reclist">{looseCrew.map((m) => <li key={m.id}><div className="rec-main"><strong>{m.name}</strong><div className="small muted">Crew{m.role ? ` · ${m.role}` : ''}</div></div><div className="rec-side"><label className="sr" htmlFor={'t' + m.id}>Department for {m.name}</label><TradeSelect id={'t' + m.id} value="" onChange={(t) => tag('project_crew', m.id, t)} /></div></li>)}
        {loose.map((r) => <li key={r.id}><div className="rec-main"><strong>{r.vendor} · {fmt$(r.amount)}</strong><div className="small muted">{fmtDate(r.purchased_on)} · {r.category}</div></div><div className="rec-side"><label className="sr" htmlFor={'t' + r.id}>Department for {r.vendor}</label><TradeSelect id={'t' + r.id} value="" onChange={(t) => tag('project_receipts', r.id, t)} /></div></li>)}</ul></div>}
  </>);
}

// ---------------- sub contracts, payments, waivers ----------------
const CONTRACT_STATUS = [['draft', 'Draft'], ['sent', 'Sent to sub', 'wait'], ['signed', 'Signed', 'good'], ['finished', 'Finished', 'good'], ['cancelled', 'Cancelled']];
function SubContracts({ req, x, subs, reload }) {
  const today = todayET();
  const used = subs.filter((s) => liveContracts(x.sub_contracts).some((c) => c.sub_id === s.id) || x.trade_schedule.some((t) => t.sub_id === s.id));
  return (<>
    {used.length > 0 && <div className="card" id="sub-insurance"><h2>Sub insurance and licenses</h2>
      <ul className="reclist">{used.map((s) => { const w = subPaperwork(s, today); return (
        <li key={s.id} className={w.some((y) => y.bad) ? 'tone-bad' : w.length ? 'tone-wait' : 'tone-good'}><div className="rec-main"><strong>{s.name}</strong><div className="small">{w.length ? w.map((y) => y.text).join(' · ') : `Insurance good through ${fmtDate(s.insurance_expires)}`}</div></div>
          <div className="btns" style={{ margin: 0 }}>{w.length > 0 && s.phone && <a className="btn sm" href={smsHref(s.phone, `Hi ${s.name.split(' ')[0]}, it's Running With Tools. We need an up-to-date insurance certificate from you (${w.map((y) => y.text).join(', ')}). Can you send it over?`)}>Text them</a>}<a className="btn sm alt" href="#/subs">Update dates</a></div></li>); })}</ul></div>}
    <RecordLog req={req} table="sub_contracts" rows={x.sub_contracts} reload={reload} subs={subs} title="Sub contracts" one="Contract" deleteNote="Its payments and waivers go with it."
      empty="No sub contracts yet. Add one for each sub, with the agreed amount and the signed copy." filesLabel="Signed contract (optional)" defaults={{ retainage_pct: 10 }}
      fields={[{ k: 'sub_id', label: 'Sub', type: 'sub', need: true }, { k: 'trade', label: 'Department', type: 'trade', need: true }, { k: 'amount', label: 'Contract amount', type: 'money', need: true, ph: '$38,000' }, { k: 'retainage_pct', label: 'You hold back (%)', type: 'pct', ph: '10', keep: true }, { k: 'signed_on', label: 'Signed on', type: 'date' }, { k: 'scope', label: 'What they are doing', type: 'area', ph: 'All rough and finish plumbing per plans P1 to P4' }]}
      status={{ k: 'status', options: CONTRACT_STATUS, stamp: (v, r) => (v === 'signed' && !r.signed_on ? { signed_on: today } : {}) }}
      base={(row) => ({ sub_name: subs.find((s) => s.id === row.sub_id)?.name || 'Sub' })}
      head={(r) => `${r.sub_name} · ${r.trade}`} line={(r) => [`${fmt$(r.amount)}`, `${Number(r.retainage_pct ?? 10)}% held back`, r.signed_on && `signed ${fmtDate(r.signed_on)}`].filter(Boolean).join(' · ')}
      more={(c) => <SubPayments c={c} pays={x.sub_payments.filter((p) => p.contract_id === c.id)} req={req} reload={reload} />} />
  </>);
}

function SubPayments({ c, pays, req, reload }) {
  const [f, setF] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const paid = round2(pays.reduce((a, p) => a + Number(p.amount), 0));
  const hold = round2((Number(c.amount) * Number(c.retainage_pct)) / 100);
  const amount = num(f?.amount);
  const save = async () => {
    setErr('');
    if (amount == null || !(amount > 0)) return setErr('Type the amount paid.');
    if (!f.paid_on) return setErr('Pick the day it was paid.');
    setBusy(true);
    try {
      const files = await Promise.all((f.files || []).map((x) => uploadTo(`${req.id}/waiver`, x)));
      await q(sb.from('sub_payments').insert({ request_id: req.id, contract_id: c.id, amount, paid_on: f.paid_on, waiver_type: f.waiver_type, waiver_on: files.length || f.have ? todayET() : null, files }));
      await note(req.id, 'Sub paid', `${c.sub_name} · ${fmt$(amount)}`);
      setF(null); await reload();
    } catch (e) { setErr(e.message); }
    setBusy(false);
  };
  const waiver = async (p, list) => {
    setErr('');
    try { const files = [...(p.files || []), ...(await Promise.all(list.map((x) => uploadTo(`${req.id}/waiver`, x))))]; await q(sb.from('sub_payments').update({ waiver_on: todayET(), files }).eq('id', p.id)); await note(req.id, 'Lien waiver in', `${c.sub_name} · ${fmt$(p.amount)}`); await reload(); } catch (e) { setErr(e.message); }
  };
  const del = async (p) => { if (!window.confirm(`Delete the ${fmt$(p.amount)} payment to ${c.sub_name}?`)) return; const { error } = await sb.from('sub_payments').delete().eq('id', p.id); if (error) return setErr(error.message); if ((p.files || []).length) await sb.storage.from('project').remove(p.files.map((y) => y.path)); reload(); };
  return (
    <div className="subpays">
      {c.scope && <div className="small">{c.scope}</div>}
      <div className="small">Paid {fmt$(paid)} · left {fmt$(round2(Number(c.amount) - paid))} · hold back {fmt$(hold)} until the end</div>
      {pays.map((p) => <div key={p.id} className="payrow small"><span>{fmtDate(p.paid_on)} · <strong>{fmt$(p.amount)}</strong></span>
        {p.waiver_on ? <span className="under">✓ {p.waiver_type === 'final' ? 'Final' : 'Partial'} lien waiver in{(p.files || []).map((y) => <button key={y.path} type="button" className="link recfile" onClick={() => openFile(y.path, setErr)}>📎 open</button>)}</span>
          : <><span className="err-text">No lien waiver</span><label className="btn sm alt" style={{ margin: 0 }}>Upload waiver<input type="file" hidden aria-label={`Upload lien waiver for the ${fmt$(p.amount)} payment`} onChange={(e) => waiver(p, [...e.target.files])} /></label><button type="button" className="link small" onClick={() => waiver(p, [])}>have it on paper</button></>}
        <button type="button" className="link small" onClick={() => del(p)}>delete</button></div>)}
      {!f ? !['draft', 'cancelled'].includes(c.status) && <button type="button" className="btn sm alt" style={{ marginTop: 6 }} onClick={() => setF({ amount: '', paid_on: todayET(), waiver_type: 'partial', files: [], have: false })}>Pay this sub</button> : (
        <div className="card soft">
          <div className="row"><div><label htmlFor={'sp-a' + c.id}>Amount</label><input id={'sp-a' + c.id} inputMode="decimal" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></div><div><label htmlFor={'sp-d' + c.id}>Paid on</label><input id={'sp-d' + c.id} type="date" value={f.paid_on} onChange={(e) => setF({ ...f, paid_on: e.target.value })} /></div>
            <div><label htmlFor={'sp-w' + c.id}>Lien waiver</label><select id={'sp-w' + c.id} value={f.waiver_type} onChange={(e) => setF({ ...f, waiver_type: e.target.value })}><option value="partial">Partial (progress payment)</option><option value="final">Final (last payment)</option></select></div></div>
          <label htmlFor={'sp-f' + c.id}>Signed waiver</label><input id={'sp-f' + c.id} type="file" multiple onChange={(e) => setF({ ...f, files: [...e.target.files] })} />
          <label className="check"><input type="checkbox" checked={f.have} onChange={(e) => setF({ ...f, have: e.target.checked })} />I have it on paper</label>
          {!f.files.length && !f.have && <div className="cwarn">⚠ Get the signed lien waiver before you hand over the money. You can still save without it, and it stays on your to-do list.</div>}
          {amount > 0 && f.waiver_type === 'partial' && round2(paid + amount) > round2(Number(c.amount) - hold) && <div className="cwarn">⚠ This goes into the {fmt$(hold)} you're holding back until the end.</div>}
          {amount > 0 && round2(paid + amount) > Number(c.amount) && <div className="cwarn">⚠ This pays more than the contract.</div>}
          <div className="btns"><button type="button" className="btn sm" disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save payment'}</button><button type="button" className="btn sm alt" onClick={() => setF(null)}>Cancel</button></div>
        </div>)}
      {err && <div className="err">{err}</div>}
    </div>);
}

// ---------------- paperwork and field records ----------------
function Permits({ req, x, reload }) {
  return (<>
    <RecordLog req={req} table="project_permits" rows={x.project_permits} reload={reload} title="Permits" one="Permit" empty="No permits listed yet."
      fields={[{ k: 'name', label: 'Permit', need: true, ph: 'Building, electrical, plumbing…' }, { k: 'permit_no', label: 'Permit number' }, { k: 'authority', label: 'Issued by', ph: 'York County' }, { k: 'applied_on', label: 'Applied on', type: 'date' }, { k: 'issued_on', label: 'Issued on', type: 'date' }, { k: 'expires_on', label: 'Expires', type: 'date' }, { k: 'fee', label: 'Fee', type: 'money' }, { k: 'note', label: 'Note', type: 'area' }]}
      status={{ k: 'status', options: [['needed', 'Need to apply', 'wait'], ['applied', 'Applied', 'wait'], ['issued', 'Issued', 'good'], ['closed', 'Closed out', 'good']], stamp: (v, r) => (v === 'applied' && !r.applied_on ? { applied_on: todayET() } : v === 'issued' && !r.issued_on ? { issued_on: todayET() } : {}) }}
      head={(r) => r.name} line={(r) => [r.permit_no && `No. ${r.permit_no}`, r.authority, dates(['applied', r.applied_on], ['issued', r.issued_on], ['expires', r.expires_on]), r.fee && fmt$(r.fee), r.note].filter(Boolean).join(' · ')} />
    <RecordLog req={req} table="city_inspections" rows={x.city_inspections} reload={reload} title="City and county inspections" one="Inspection" empty="No inspections listed yet."
      fields={[{ k: 'name', label: 'Inspection', need: true, ph: 'Rough plumbing' }, { k: 'trade', label: 'Department', type: 'trade' }, { k: 'inspect_on', label: 'Date', type: 'date' }, { k: 'inspector', label: 'Inspector' }, { k: 'note', label: 'Note', type: 'area', ph: 'What they asked to be fixed' }]}
      status={{ k: 'status', options: [['to_schedule', 'Needs a date', 'wait'], ['scheduled', 'Scheduled', 'wait'], ['passed', 'Passed', 'good'], ['failed', 'Failed', 'bad']] }}
      head={(r) => r.name} line={(r) => [r.trade, r.inspect_on && fmtDate(r.inspect_on), r.inspector, r.note].filter(Boolean).join(' · ')} />
  </>);
}
function Rfis({ req, x, reload }) {
  return <RecordLog req={req} table="rfis" rows={x.rfis} reload={reload} numbered title="RFIs" one="RFI" hint="Questions to the architect, engineer or owner, with their answers in one place." empty="No questions yet."
    fields={[{ k: 'subject', label: 'Subject', need: true, wide: true, ph: 'Beam size at grid B4' }, { k: 'question', label: 'Question', type: 'area' }, { k: 'asked_to', label: 'Who you asked', ph: 'Architect' }, { k: 'asked_on', label: 'Asked on', type: 'date', today: true }, { k: 'due_on', label: 'Need an answer by', type: 'date' }, { k: 'answer', label: 'Answer', type: 'area' }, { k: 'answered_on', label: 'Answered on', type: 'date' }]}
    status={{ k: 'status', options: [['open', 'Waiting on answer', 'wait'], ['answered', 'Answered', 'good'], ['closed', 'Closed', 'good']], stamp: (v, r) => (v === 'answered' && !r.answered_on ? { answered_on: todayET() } : {}) }}
    head={(r) => r.subject} line={(r) => [r.asked_to, dates(['asked', r.asked_on], ['needed by', r.due_on], ['answered', r.answered_on])].filter(Boolean).join(' · ')}
    more={(r) => <>{r.question && <div className="small"><b>Q:</b> {r.question}</div>}{r.answer && <div className="small"><b>A:</b> {r.answer}</div>}</>} />;
}
function Submittals({ req, x, reload }) {
  return <RecordLog req={req} table="submittals" rows={x.submittals} reload={reload} numbered title="Submittals" one="Submittal" hint="Materials and products the architect or owner has to approve before you order them." empty="No submittals yet."
    fields={[{ k: 'title', label: 'Material or product', need: true, wide: true, ph: 'Rooftop HVAC unit, Trane 5 ton' }, { k: 'trade', label: 'Department', type: 'trade' }, { k: 'sent_to', label: 'Sent to', ph: 'Architect' }, { k: 'sent_on', label: 'Sent on', type: 'date' }, { k: 'due_on', label: 'Need it back by', type: 'date' }, { k: 'returned_on', label: 'Came back on', type: 'date' }, { k: 'note', label: 'Note', type: 'area' }]}
    status={{ k: 'status', options: [['to_send', 'Not sent yet', 'wait'], ['sent', 'Waiting on approval', 'wait'], ['approved', 'Approved', 'good'], ['approved_noted', 'Approved with notes', 'good'], ['revise', 'Fix and resend', 'bad'], ['rejected', 'Rejected', 'bad']], stamp: (v, r) => (v === 'sent' ? { sent_on: r.sent_on || todayET() } : v !== 'to_send' && !r.returned_on ? { returned_on: todayET() } : {}) }}
    head={(r) => r.title} line={(r) => [r.trade, r.sent_to, dates(['sent', r.sent_on], ['needed by', r.due_on], ['back', r.returned_on]), r.note].filter(Boolean).join(' · ')} />;
}
const SAFETY = [['toolbox', 'Toolbox talk'], ['incident', 'Incident / injury'], ['near_miss', 'Near miss'], ['walk', 'Safety walk']];
function Safety({ req, x, reload }) {
  return <RecordLog req={req} table="safety_log" rows={[...x.safety_log].reverse()} reload={reload} title="Jobsite safety log" one="Entry" empty="Nothing logged yet. Start with this week's toolbox talk." defaults={{ kind: 'toolbox' }}
    hint="A serious injury can have to be reported to OSHA within hours, so don't rely on this log alone."
    fields={[{ k: 'kind', label: 'Type', type: 'select', options: SAFETY, need: true }, { k: 'happened_on', label: 'Date', type: 'date', today: true, need: true }, { k: 'title', label: 'Topic or what happened', need: true, wide: true, ph: 'Ladder safety' }, { k: 'people', label: 'Who was there', type: 'area', ph: 'Names' }, { k: 'details', label: 'Details', type: 'area' }, { k: 'action_taken', label: 'What was done about it', type: 'area' }]} filesLabel="Sign-in sheet or photos (optional)"
    head={(r) => `${SAFETY.find((s) => s[0] === r.kind)?.[1]}: ${r.title}`} line={(r) => [fmtDate(r.happened_on), r.people].filter(Boolean).join(' · ')}
    more={(r) => <>{r.details && <div className="small">{r.details}</div>}{r.action_taken && <div className="small"><b>Done about it:</b> {r.action_taken}</div>}</>} />;
}
const CLOSEOUT = ['Certificate of occupancy', 'Final inspection sign-offs', 'As-built drawings', 'Warranties', 'Operation manuals', 'Final lien waivers', 'Keys and access codes', 'Owner training / walkthrough', 'Extra materials and paint colors'];
function Punch({ req, x, reload }) {
  const left = x.punch_items.filter((p) => p.status !== 'accepted').length;
  return (<>
    <RecordLog req={req} table="punch_items" rows={x.punch_items} reload={reload} title={`Punch list${x.punch_items.length ? ` (${left} left)` : ''}`} one="Item" empty="Nothing on the punch list yet." filesLabel="Photos (optional)"
      fields={[{ k: 'item', label: 'What needs fixing', need: true, wide: true, ph: 'Touch up paint by the front desk' }, { k: 'location', label: 'Where', ph: 'Lobby' }, { k: 'trade', label: 'Department', type: 'trade' }, { k: 'who', label: 'Who is fixing it' }, { k: 'due_on', label: 'Due', type: 'date' }, { k: 'note', label: 'Note', type: 'area' }]}
      status={{ k: 'status', options: [['open', 'Open', 'wait'], ['fixed', 'Fixed, needs a look', 'wait'], ['accepted', 'Accepted', 'good']] }}
      head={(r) => r.item} line={(r) => [r.location, r.trade, r.who, r.due_on && `due ${fmtDate(r.due_on)}`, r.note].filter(Boolean).join(' · ')} />
    <RecordLog req={req} table="closeout_items" rows={x.closeout_items} reload={reload} title="Closeout" one="Document" hint="What the owner gets at the end: warranties, manuals, final sign-offs." empty="Nothing listed yet. Start with the usual list, then add your own."
      presets={{ k: 'title', list: CLOSEOUT, label: 'Add the usual list' }}
      fields={[{ k: 'title', label: 'Document', need: true, wide: true, ph: 'Roof warranty' }, { k: 'expires_on', label: 'Warranty ends', type: 'date' }, { k: 'note', label: 'Note', type: 'area' }]}
      status={{ k: 'status', options: [['needed', 'Need it', 'wait'], ['received', 'Have it', 'wait'], ['given', 'Given to owner', 'good']] }}
      head={(r) => r.title} line={(r) => [r.expires_on && `warranty ends ${fmtDate(r.expires_on)}`, r.note].filter(Boolean).join(' · ')} />
  </>);
}
const ROLES = ['Owner', "Owner's rep", 'Architect', 'Engineer', 'General contractor', 'City / county inspector', 'Property manager', 'Supplier', 'Utility company', 'Other'];
function Contacts({ req, x, reload }) {
  return <RecordLog req={req} table="project_contacts" rows={x.project_contacts} reload={reload} files={false} title="Contacts" one="Contact" empty="No contacts yet. Add the owner, architect, engineer and inspector."
    fields={[{ k: 'role', label: 'Role', type: 'select', options: ROLES, need: true }, { k: 'name', label: 'Name', need: true }, { k: 'company', label: 'Company' }, { k: 'phone', label: 'Phone' }, { k: 'email', label: 'Email' }, { k: 'note', label: 'Note', type: 'area' }]}
    head={(r) => `${r.role}: ${r.name}`} line={(r) => [r.company, r.note].filter(Boolean).join(' · ')}
    more={(r) => (r.phone || r.email) && <div className="btns" style={{ margin: '6px 0 0' }}>{r.phone && <><a className="btn sm" href={telHref(r.phone)}>Call</a><a className="btn sm alt" href={smsHref(r.phone, '')}>Text</a></>}{r.email && <a className="btn sm alt" href={mailHref(r.email, `Project #${req.number}`, '')}>Email</a>}</div>} />;
}
