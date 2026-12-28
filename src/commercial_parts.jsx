// Pieces the Commercial screens share: files, the department picker, people, and RecordLog, the one list-and-form
// used for permits, inspections, RFIs, submittals, safety, punch list, closeout, contacts, sub contracts and bids.
import React, { useEffect, useState } from 'react';
import { sb, fmtDate, todayET } from './lib.js';
import { openStored, webPhoto } from './platform.jsx';
import { q } from './owner.jsx';
import { TRADES, addDays, crewOn, nice, tradeColor } from './commercial_calc.js';

export const num = (v) => (v === '' || v == null ? null : Number(String(v).replace(/[$,\s]/g, '')));
export const note = (request_id, event, detail) => sb.from('activity').insert({ request_id, actor: 'owner', event, detail: detail || null });
export const fileSize = (b) => (!b ? '' : b < 1048576 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1048576).toFixed(1)} MB`);

// Files live in the private "project" bucket. Returns what gets saved on the record.
export async function uploadTo(prefix, picked) {
  const file = await webPhoto(picked);
  const path = `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}-${file.name.replace(/[^\w.-]+/g, '_').slice(-80)}`;
  const { error } = await sb.storage.from('project').upload(path, file, { contentType: file.type || 'application/octet-stream' });
  if (error) throw new Error(/exceeded|too large|413/i.test(error.message) ? `${file.name} is too big to upload (${fileSize(file.size)}). Try a smaller PDF, or split the set into parts.` : error.message);
  return { path, name: file.name, size: file.size };
}
export async function openFile(path, onErr) {
  try { await openStored(sb, 'project', path, 3600); } catch (e) { onErr?.(e.message); }
}

export function TradeSelect({ id, value, onChange, blank = 'Pick a department…' }) {
  const known = !value || TRADES.some((t) => t[0] === value);
  return (
    <select id={id} value={value || ''} onChange={(e) => onChange(e.target.value)}>
      <option value="">{blank}</option>
      {TRADES.map(([t]) => <option key={t}>{t}</option>)}
      {!known && <option>{value}</option>}
    </select>);
}

export function NotSetUp({ what = 'The Commercial side' }) {
  return <div className="card soft"><h2>{what} isn't switched on yet</h2><p style={{ marginBottom: 0 }}>The database setup for commercial projects hasn't been run. Once it is, this page fills in.</p></div>;
}

// Everything the schedule needs to know about people: the sub list and the employee list.
export function usePeople() {
  const [p, setP] = useState({ subs: [], people: [] });
  useEffect(() => {
    let live = true;
    Promise.all([
      sb.from('subcontractors').select('id, name, company, phone, trades, active, insurance_expires, wc_expires, license_expires').order('name').then(({ data, error }) => (error ? [] : data || [])),
      sb.rpc('crew_options').then(({ data, error }) => (error ? [] : data || [])),
    ]).then(([subs, people]) => { if (live) setP({ subs, people }); });
    return () => { live = false; };
  }, []);
  return p;
}

// ---------------- who is assigned on a day ----------------
export function DayPick({ day, setDay, today }) {
  const name = new Date(day + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  const away = { [today]: 'Today', [addDays(today, 1)]: 'Tomorrow', [addDays(today, -1)]: 'Yesterday' }[day];
  return (
    <div className="daypick" role="group" aria-label="Which day">
      <button type="button" className="btn sm alt" aria-label="Day before" onClick={() => setDay(addDays(day, -1))}>‹</button>
      <b aria-live="polite">{away ? `${away}, ` : ''}{name}</b>
      <button type="button" className="btn sm alt" aria-label="Day after" onClick={() => setDay(addDays(day, 1))}>›</button>
      {day !== today && <button type="button" className="link" onClick={() => setDay(today)}>Back to today</button>}
    </div>);
}

// label: say which day it is (used in lists, where the day isn't written right above).
export function CrewOnDay({ items, day, today, label = false }) {
  const crews = crewOn(items, day, today), when = day === today ? 'today' : nice(day);
  return (
    <div className="crewon">
      {label && <b className="crewon-t">Assigned {when}</b>}
      {!crews.length ? <span className="muted">Nobody</span>
        : crews.map((c) => <span key={c.trade} className="crewon-d"><i style={{ background: tradeColor(c.trade) }} /><b>{c.trade}</b> {c.names.join(', ') || <em>nobody picked yet</em>}</span>)}
    </div>);
}

// ---------------- one list-and-form for every kind of record ----------------
// fields: [{ k, label, type: text|area|date|money|pct|select|trade|sub, options, need, ph, wide }]
// status: { k: 'status', options: [[value, label, tone]] } with tone '' | 'good' | 'bad' | 'wait'
export function RecordLog({ req, table, rows, reload, title, one, hint, empty, fields, status, numbered, base, head, line, more, onSaved, subs = [], presets, files = true, prefix, filesLabel = 'Files (optional)', defaults = {}, deleteNote = '', readOnlyAdd = false }) {
  const [f, setF] = useState(null);
  const [picked, setPicked] = useState([]);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const id = (k) => `${table}-${k}`;
  const open = (row) => {
    setErr(''); setPicked([]);
    setF(row ? { ...row } : { ...Object.fromEntries(fields.map((x) => [x.k, x.type === 'date' && x.today ? todayET() : ''])), ...(status ? { [status.k]: status.options[0][0] } : {}), ...defaults });
  };
  const fail = (e) => setErr(e.message || String(e));
  const save = async (e) => {
    e.preventDefault(); setErr('');
    const row = {};
    for (const x of fields) {
      let v = f[x.k];
      if (['money', 'pct'].includes(x.type)) { v = num(v); if (Number.isNaN(v)) return setErr(`${x.label} should be a number.`); if (x.type === 'pct' && v != null && (v < 0 || v > 100)) return setErr(`${x.label} should be between 0 and 100.`); } else if (typeof v === 'string') v = v.trim() || null;
      if (v === '' || v === undefined) v = null;
      if (x.need && (v == null || v === '')) return setErr(`Fill in "${x.label}".`);
      if (v == null && x.type === 'money' && x.zero) v = 0;
      if (v == null && x.keep) continue;    // the database fills in its own default
      row[x.k] = v;
    }
    if (status) { row[status.k] = f[status.k]; const was = rows.find((r) => r.id === f.id); if (status.stamp && was?.[status.k] !== f[status.k]) Object.assign(row, status.stamp(f[status.k], { ...f, ...row })); }
    setBusy(true);
    try {
      if (files) row.files = [...(f.files || []), ...(await Promise.all(picked.map((p) => uploadTo(prefix || `${req.id}/rec`, p))))];
      const extra = base ? base(row) : {};
      if (f.id) await q(sb.from(table).update({ ...row, ...extra }).eq('id', f.id));
      else await q(sb.from(table).insert({ ...(req ? { request_id: req.id } : {}), ...row, ...extra, ...(numbered ? { number: Math.max(0, ...rows.map((r) => r.number || 0)) + 1 } : {}) }));
      if (req && !f.id) await note(req.id, `${one} added`, head({ ...row, ...extra }));
      setF(null); setPicked([]); onSaved?.(); await reload();
    } catch (x) { fail(x); }
    setBusy(false);
  };
  const setStatus = async (r, v) => {
    const { error } = await sb.from(table).update({ [status.k]: v, ...(status.stamp ? status.stamp(v, r) : {}) }).eq('id', r.id);
    if (error) return fail(error);
    if (req) await note(req.id, `${one}: ${status.options.find((o) => o[0] === v)[1].toLowerCase()}`, head(r));
    reload();
  };
  const del = async (r) => {
    if (!window.confirm(`Delete ${one.toLowerCase()} "${head(r)}"?${deleteNote ? ' ' + deleteNote : ''}`)) return;
    const { error } = await sb.from(table).delete().eq('id', r.id);
    if (error) return fail(error);
    const paths = (r.files || []).map((x) => x.path);
    if (paths.length) await sb.storage.from('project').remove(paths);
    reload();
  };
  const addPresets = async () => {
    const have = new Set(rows.map((r) => r[presets.k]));
    const { error } = await sb.from(table).insert(presets.list.filter((t) => !have.has(t)).map((t) => ({ request_id: req.id, [presets.k]: t })));
    if (error) return fail(error);
    reload();
  };
  const input = (x) => {
    const v = f[x.k] ?? '', set = (e) => setF({ ...f, [x.k]: e.target.value });
    if (x.type === 'area') return <textarea id={id(x.k)} value={v} onChange={set} placeholder={x.ph} />;
    if (x.type === 'date') return <input id={id(x.k)} type="date" value={v} onChange={set} />;
    if (x.type === 'trade') return <TradeSelect id={id(x.k)} value={v} onChange={(t) => setF({ ...f, [x.k]: t })} />;
    if (x.type === 'sub') return <select id={id(x.k)} value={v} onChange={set}><option value="">Pick a sub…</option>{subs.filter((s) => s.active !== false || s.id === v).map((s) => <option key={s.id} value={s.id}>{s.name}{s.company ? ` (${s.company})` : ''}</option>)}</select>;
    if (x.type === 'select') return <select id={id(x.k)} value={v} onChange={set}>{!v && <option value="">Pick one…</option>}{x.options.map((o) => (Array.isArray(o) ? <option key={o[0]} value={o[0]}>{o[1]}</option> : <option key={o}>{o}</option>))}</select>;
    return <input id={id(x.k)} inputMode={['money', 'pct'].includes(x.type) ? 'decimal' : undefined} value={v} onChange={set} placeholder={x.ph} />;
  };
  const missingPresets = presets && presets.list.some((t) => !rows.some((r) => r[presets.k] === t));
  return (
    <div className="card" id={'log-' + table}>
      <div className="spread"><h2 style={{ margin: 0 }}>{title}</h2>
        <div className="btns" style={{ margin: 0 }}>{missingPresets && <button type="button" className="btn sm alt" onClick={addPresets}>{presets.label}</button>}
          {!f && !readOnlyAdd && <button type="button" className="btn sm" onClick={() => open(null)}>+ Add {one.replace(/^(?!RFI)./, (c) => c.toLowerCase())}</button>}</div></div>
      {hint && <p className="small muted">{hint}</p>}
      {f && (
        <form className="card soft" onSubmit={save} aria-label={f.id ? `Change ${one}` : `Add ${one}`}>
          <div className="recgrid">{fields.map((x) => <div key={x.k} className={x.type === 'area' || x.wide ? 'wide' : ''}><label htmlFor={id(x.k)}>{x.label}</label>{input(x)}</div>)}
            {status && <div><label htmlFor={id(status.k)}>Status</label><select id={id(status.k)} value={f[status.k]} onChange={(e) => setF({ ...f, [status.k]: e.target.value })}>{status.options.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>}
            {files && <div className="wide"><label htmlFor={id('files')}>{filesLabel}</label><input id={id('files')} type="file" multiple onChange={(e) => setPicked([...e.target.files])} /></div>}</div>
          {err && <div className="err">{err}</div>}
          <div className="btns"><button className="btn sm" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button><button type="button" className="btn sm alt" onClick={() => setF(null)}>Cancel</button></div>
        </form>)}
      {!f && err && <div className="err">{err}</div>}
      {!rows.length && !f && <p className="muted" style={{ marginBottom: 0 }}>{empty}</p>}
      <ul className="reclist">{rows.map((r) => {
        const st = status && status.options.find((o) => o[0] === r[status.k]);
        return (
          <li key={r.id} className={st?.[2] ? 'tone-' + st[2] : ''}>
            <div className="rec-main"><strong>{numbered ? `#${r.number} · ` : ''}{head(r)}</strong>
              {line && <div className="small muted">{line(r)}</div>}
              {more?.(r)}
              {(r.files || []).length > 0 && <div className="small">{r.files.map((x) => <button key={x.path} type="button" className="link recfile" onClick={() => openFile(x.path, setErr)}>📎 {x.name}</button>)}</div>}</div>
            <div className="rec-side">
              {status && <select aria-label={`Status of ${head(r)}`} className="recstatus" value={r[status.k]} onChange={(e) => setStatus(r, e.target.value)}>{status.options.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>}
              <span><button type="button" className="link small" onClick={() => open(r)}>edit</button> · <button type="button" className="link small" onClick={() => del(r)}>delete</button></span>
            </div>
          </li>);
      })}</ul>
    </div>);
}
export const dates = (...pairs) => pairs.filter(([, d]) => d).map(([l, d]) => `${l} ${fmtDate(d)}`).join(' · ');
