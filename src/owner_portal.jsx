// Office side of the portals: realtor approvals, the inspections inbox,
// and the AI work-order review that turns into an estimate.
import React, { useEffect, useMemo, useState } from 'react';
import { sb, fmt$, fmtDate, fmtDateTime, round2, telHref } from './lib.js';
import { Page, q } from './owner.jsx';
import { NameFields } from './address.jsx';
import { agreementFor } from './agreements.js';

const openDoc = async (path) => {
  const { data, error } = await sb.storage.from('docs').createSignedUrl(path, 300);
  if (error) return alert(error.message);
  window.open(data.signedUrl, '_blank', 'noopener');
};

// ---------------- Realtor invites ----------------
const portalUrl = () => window.location.origin + window.location.pathname + '#/portal';
const inviteLink = (i) => `${portalUrl()}?invite=realtor&email=${encodeURIComponent(i.email)}${i.name ? '&name=' + encodeURIComponent(i.name) : ''}`;
const inviteText = (i) => `Hi ${String(i.name || '').split(' ')[0] || 'there'}, it's Running With Tools Handyman. Here's your realtor portal link — upload inspection reports and we'll turn them into a repair estimate fast. Sign in with ${i.email} (Google or a password) and you're in: ${inviteLink(i)}`;

function Invites({ onChange }) {
  const [list, setList] = useState([]);
  const [f, setF] = useState({ name: '', email: '', phone: '', brokerage: '' });
  const [made, setMade] = useState(null);
  const [copied, setCopied] = useState(false);
  const [err, setErr] = useState('');
  const load = () => q(sb.from('realtor_invites').select('*').order('created_at', { ascending: false })).then(setList).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, []);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const create = async (e) => {
    e.preventDefault(); setErr('');
    const inv = { email: f.email.trim().toLowerCase(), name: f.name.trim() || null, brokerage: f.brokerage.trim() || null };
    try {
      await q(sb.from('realtor_invites').upsert({ ...inv, used_at: null, used_by: null }));
      // already signed up and waiting? approve them now
      const waiting = await q(sb.from('profiles').select('user_id').eq('email', inv.email).eq('role', 'realtor').eq('status', 'pending'));
      if (waiting.length) { await q(sb.from('profiles').update({ status: 'active' }).eq('user_id', waiting[0].user_id)); onChange(); }
      setMade({ ...inv, phone: f.phone, approvedNow: waiting.length > 0 });
      setF({ name: '', email: '', phone: '', brokerage: '' }); load();
    } catch (x) { setErr(x.message); }
  };
  const copy = async (t) => { try { await navigator.clipboard.writeText(t); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* ignore */ } };
  return (
    <div className="card">
      <h2>Invite a realtor</h2>
      <p className="small muted">They're approved automatically when they sign in with this exact email. The link alone doesn't give access — they still sign in with Google or a password — so a forwarded link is useless to anyone else.</p>
      <form onSubmit={create}>
        <NameFields who="Realtor " value={f.name} onChange={(v) => setF((x) => ({ ...x, name: v }))} />
        <label>Email they'll sign in with</label><input type="email" required value={f.email} onChange={set('email')} />
        <div className="row"><div><label>Mobile (to text the link)</label><input type="tel" value={f.phone} onChange={set('phone')} /></div>
          <div><label>Brokerage</label><input value={f.brokerage} onChange={set('brokerage')} /></div></div>
        {err && <div className="err">{err}</div>}
        <div className="btns"><button className="btn sm">Create invite link</button></div>
      </form>
      {made && (<div className="card soft" style={{ marginTop: 12 }}>
        {made.approvedNow && <div className="ok">{made.email} had already signed up — they're approved now.</div>}
        <div className="linkbox"><input readOnly value={inviteLink(made)} onFocus={(e) => e.target.select()} /><button className="btn sm" onClick={() => copy(inviteLink(made))}>{copied ? 'Copied' : 'Copy'}</button></div>
        <div className="btns">
          {made.phone && <a className="btn sm" href={`sms:${made.phone.replace(/[^\d+]/g, '')}?&body=${encodeURIComponent(inviteText(made))}`}>Text it</a>}
          <a className="btn sm alt" href={`mailto:${made.email}?subject=${encodeURIComponent('Your Running With Tools realtor portal')}&body=${encodeURIComponent(inviteText(made))}`}>Email it</a>
          <button className="btn sm alt" onClick={() => copy(inviteText(made))}>Copy message</button>
        </div>
      </div>)}
      {list.length > 0 && (<table style={{ marginTop: 12 }}><thead><tr><th>Invited</th><th className="hide-sm">Brokerage</th><th>Status</th><th /></tr></thead>
        <tbody>{list.map((i) => <tr key={i.email}><td>{i.name || ''}<div className="small">{i.email}</div></td><td className="hide-sm small">{i.brokerage}</td>
          <td><span className={'badge' + (i.used_at ? ' solid' : '')}>{i.used_at ? `Joined ${fmtDate(i.used_at)}` : 'Not yet'}</span></td>
          <td className="num">{!i.used_at && <><button className="btn sm alt" onClick={() => copy(inviteLink(i))}>Copy link</button> <button className="btn sm alt" onClick={async () => { await sb.from('realtor_invites').delete().eq('email', i.email); load(); }}>Cancel</button></>}</td></tr>)}</tbody></table>)}
    </div>
  );
}

// ---------------- Realtors & portal users ----------------
export function People() {
  const [rows, setRows] = useState(null);
  const [err, setErr] = useState('');
  const [owners, setOwners] = useState(null);
  const [showRemoved, setShowRemoved] = useState(false);
  const [msg, setMsg] = useState('');
  const load = () => Promise.all([
    q(sb.from('profiles').select('*').order('created_at', { ascending: false })),
    q(sb.from('customers').select('id, name, phone, email, removed_at, created_at, properties(id), requests(id)').order('name')),
  ]).then(([p, c]) => { setRows(p); setOwners(c); }).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, []);
  const removeAccount = async (p) => {
    if (!window.confirm(`Remove ${p.full_name || p.email}'s sign-in? They won't be able to log in any more. Their homes, requests and history stay.`)) return;
    setErr(''); setMsg('');
    const { error } = await sb.rpc('remove_portal_account', { uid: p.user_id });
    if (error) setErr(error.message); else { setMsg(`${p.full_name || p.email}'s sign-in was removed.`); load(); }
  };
  const removeOwner = async (c) => {
    if (!window.confirm(`Delete ${c.name}? Their requests and homes are deleted too. (If they've had paid work, they're hidden instead so your records stay complete.)`)) return;
    setErr(''); setMsg('');
    const { data, error } = await sb.rpc('remove_homeowner', { cid: c.id });
    if (error) return setErr(error.message);
    setMsg(data === 'removed' ? `${c.name} has past paid work, so they're hidden instead of deleted. Their jobs and invoices stay. "Show deleted" brings them back.` : `${c.name} was deleted.`);
    load();
  };
  const restoreOwner = async (c) => { const { error } = await sb.rpc('restore_homeowner', { cid: c.id }); if (error) setErr(error.message); else load(); };
  const del = (p) => <button className="link small" style={{ color: '#b00020' }} onClick={() => removeAccount(p)}>Remove</button>;
  const setStatus = async (p, status) => {
    try {
      await q(sb.from('profiles').update({ status }).eq('user_id', p.user_id));
      await sb.from('activity').insert({ request_id: null, actor: 'owner', event: `Realtor ${status === 'active' ? 'approved' : status}`, detail: p.full_name || p.email });
      load();
    } catch (e) { setErr(e.message); }
  };
  const realtors = (rows || []).filter((p) => p.role === 'realtor');
  const customers = (rows || []).filter((p) => p.role === 'customer');
  const landlords = (rows || []).filter((p) => p.role === 'landlord');
  const pending = realtors.filter((p) => p.status === 'pending');
  const welcome = (p) => `Hi ${String(p.full_name || '').split(' ')[0] || 'there'}, your Running With Tools realtor account is approved. Sign in here: ${window.location.origin + window.location.pathname}#/portal`;
  return (
    <Page>
      <h1>Homeowners, realtors &amp; landlords</h1>
      {err && <div className="err">{err}</div>}
      {msg && <div className="ok">{msg}</div>}
      <Invites onChange={load} />
      {!rows ? <p>Loading…</p> : (<>
        <h2>Waiting for approval ({pending.length})</h2>
        {!pending.length && <p className="muted">No one waiting.</p>}
        {pending.map((p) => (
          <div key={p.user_id} className="card" style={{ borderColor: '#000' }}>
            <strong>{p.full_name || '(no name)'}</strong> · {p.brokerage || 'no brokerage given'}{p.license_no ? ` · License ${p.license_no}` : ''}
            <div className="small">{p.email}{p.phone ? <> · <a href={telHref(p.phone)}>{p.phone}</a></> : null} · signed up {fmtDate(p.created_at)}</div>
            <p className="small muted">Check the license on the SC LLR or NC Real Estate Commission lookup before approving.</p>
            <div className="btns"><button className="btn sm" onClick={() => setStatus(p, 'active')}>Approve</button><button className="btn sm danger" onClick={() => setStatus(p, 'rejected')}>Reject</button> {del(p)}</div>
          </div>))}
        <h2 style={{ marginTop: 24 }}>Realtors</h2>
        <table><thead><tr><th>Name</th><th>Brokerage</th><th className="hide-sm">Contact</th><th>Status</th><th /></tr></thead>
          <tbody>{realtors.filter((p) => p.status !== 'pending').map((p) => (
            <tr key={p.user_id}><td>{p.full_name}</td><td>{p.brokerage}</td><td className="hide-sm small">{p.email}<br />{p.phone}</td>
              <td><span className="badge">{p.status}</span></td>
              <td className="num">{p.status === 'active'
                ? <><a className="btn sm alt" href={`sms:${String(p.phone || '').replace(/[^\d+]/g, '')}?&body=${encodeURIComponent(welcome(p))}`}>Text welcome</a> <button className="btn sm alt" onClick={() => setStatus(p, 'rejected')}>Turn off</button></>
                : <button className="btn sm alt" onClick={() => setStatus(p, 'active')}>Turn on</button>} {del(p)}</td></tr>))}</tbody></table>
        <h2 style={{ marginTop: 24 }}>Landlords &amp; property managers ({landlords.length})</h2>
        {landlords.length ? <table><thead><tr><th>Name</th><th>Company</th><th className="hide-sm">Contact</th><th className="hide-sm">Joined</th><th /></tr></thead>
          <tbody>{landlords.map((p) => <tr key={p.user_id}><td>{p.full_name}</td><td>{p.brokerage}</td><td className="hide-sm small">{p.email}<br />{p.phone}</td><td className="hide-sm small">{fmtDate(p.created_at)}</td><td className="num">{del(p)}</td></tr>)}</tbody></table>
          : <p className="small muted">None yet. Landlords sign up at the portal and choose "Landlord / property manager" (no approval needed).</p>}
        <h2 style={{ marginTop: 24 }}>Homeowner portal sign-ins ({customers.length})</h2>
        {customers.length ? <table><thead><tr><th>Name</th><th>Email</th><th className="hide-sm">Phone</th><th className="hide-sm">Joined</th><th /></tr></thead>
          <tbody>{customers.map((p) => <tr key={p.user_id}><td>{p.full_name}</td><td className="small">{p.email}</td><td className="hide-sm">{p.phone}</td><td className="hide-sm small">{fmtDate(p.created_at)}</td><td className="num">{del(p)}</td></tr>)}</tbody></table>
          : <p className="small muted">No homeowner has made a portal sign-in yet.</p>}
        <h2 style={{ marginTop: 24 }}>All homeowners ({(owners || []).filter((c) => !c.removed_at).length})</h2>
        <p className="small muted" style={{ marginTop: 0 }}>Everyone who's asked for work, with or without a sign-in.</p>
        {owners && (<table><thead><tr><th>Name</th><th className="hide-sm">Contact</th><th>Homes · requests</th><th /></tr></thead>
          <tbody>{owners.filter((c) => showRemoved || !c.removed_at).map((c) => (
            <tr key={c.id} style={{ opacity: c.removed_at ? 0.5 : 1 }}><td>{c.name}</td><td className="hide-sm small">{c.phone}{c.email ? <><br />{c.email}</> : null}</td>
              <td className="small">{(c.properties || []).length} · {(c.requests || []).length}</td>
              <td className="num">{c.removed_at ? <button className="link small" onClick={() => restoreOwner(c)}>Bring back</button>
                : <button className="link small" style={{ color: '#b00020' }} onClick={() => removeOwner(c)}>Delete</button>}</td></tr>))}</tbody></table>)}
        {owners && owners.some((c) => c.removed_at) && <p><button className="link" onClick={() => setShowRemoved((v) => !v)}>{showRemoved ? 'Hide deleted homeowners' : 'Show deleted homeowners'}</button></p>}
      </>)}
    </Page>
  );
}

// ---------------- Inspections inbox ----------------
const ST = { uploaded: 'Uploaded', processing: 'AI reading', ready: 'Ready to price', error: 'AI error', converted: 'Estimate made' };
export function Inspections() {
  const [rows, setRows] = useState(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    q(sb.from('inspections').select('id, status, created_at, ai_summary, ai_items, requested_by, properties(address, town, closing_date, repair_deadline, customers(name))').order('created_at', { ascending: false }).limit(200))
      .then(setRows).catch((e) => setErr(e.message));
  }, []);
  return (
    <Page>
      <h1>Inspections</h1>
      <p className="muted small">Inspection reports uploaded by realtors and homeowners. The AI drafts a work order with labor and materials; you review it and turn it into an estimate.</p>
      {err && <div className="err">{err}</div>}
      {!rows ? <p>Loading…</p> : !rows.length ? <p className="muted">None yet.</p> : (
        <div className="list">{rows.map((r) => {
          const items = r.ai_items?.items || [];
          const lo = items.reduce((a, i) => a + (Number(i.price_low) || 0), 0);
          const hi = items.reduce((a, i) => a + (Number(i.price_high) || 0), 0);
          return (
            <a key={r.id} className="req" href={`#/inspection/${r.id}`}>
              <div className="spread"><strong>{r.properties?.address}{r.properties?.town ? ', ' + r.properties.town : ''}</strong>
                <span className={'badge' + (r.status === 'ready' ? ' solid' : r.status === 'error' ? ' urgent' : '')}>{ST[r.status] || r.status}</span></div>
              <div className="small">Client: {r.properties?.customers?.name}{r.properties?.repair_deadline ? ` · Repairs due ${fmtDate(r.properties.repair_deadline)}` : ''}</div>
              {items.length > 0 && <div className="small">{items.length} items · rough range {fmt$(lo)} – {fmt$(hi)}</div>}
              <div className="small muted">Uploaded {fmtDateTime(r.created_at)}</div>
            </a>);
        })}</div>)}
    </Page>
  );
}

// ---------------- Review one inspection ----------------
const SEV = { must_fix: 'Must fix', recommended: 'Recommended', cosmetic: 'Cosmetic' };
const PRI = { 1: 'Safety hazard', 2: 'Active damage', 3: 'Code / lender / insurance', 4: 'Preventive', 5: 'Cosmetic' };
const PRI_HINT = { 1: 'Fix before move-in or closing', 2: 'Stop the damage now', 3: 'Likely flagged by a lender, insurer or building official', 4: 'Will get worse or cost more if left', 5: 'Looks only' };
const priOf = (i) => Number(i.priority) || ({ must_fix: 2, recommended: 4, cosmetic: 5 })[i.severity] || 4;
const STATE_CODE = {
  SC: '2021 South Carolina Residential Code (2021 IRC with SC changes) and the NEC as adopted in SC. The 2024 SC codes take over Jan 1, 2027.',
  NC: '2018 North Carolina Residential Code (based on the 2015 IRC) and the NC Electrical Code (2020 NEC). The 2024 NC code is delayed and not yet in force.',
};
function CodeRefs({ refs }) {
  if (!refs?.length) return null;
  return (<ul className="small" style={{ margin: '4px 0 0', paddingLeft: 18 }}>{refs.map((r, k) => (
    <li key={k}><strong>{r.authority}</strong>{r.confidence === 'verify' && <span className="badge" style={{ marginLeft: 6 }}>verify</span>} — {r.requirement}</li>))}</ul>);
}
// Plain-text scope of work for the estimate, highest priority first, with code references.
function scopeText(list, ai) {
  const lines = [`Scope of work from the home inspection report, highest priority first.`];
  if (ai?.scope_summary) lines.push('', ai.scope_summary);
  for (const p of [1, 2, 3, 4, 5]) {
    const g = list.filter((i) => priOf(i) === p);
    if (!g.length) continue;
    lines.push('', `PRIORITY ${p} — ${PRI[p].toUpperCase()}`);
    g.forEach((i) => {
      lines.push(`• ${i.title}${i.location ? ' (' + i.location + ')' : ''}: ${i.scope_of_work || i.description}`);
      (i.code_refs || []).forEach((r) => lines.push(`   Ref: ${r.authority}${r.confidence === 'verify' ? ' (to be confirmed)' : ''} — ${r.requirement}`));
    });
  }
  lines.push('', 'Code references are provided to explain why each repair matters. They are not a legal opinion; the local building official has final say, and permits are pulled where required.');
  return lines.join('\n');
}

function ScopeDoc({ insp, items, business }) {
  const ai = insp.ai_items || {};
  const p = insp.properties;
  const chosen = items.filter((i) => i.include);
  return (
    <div className="card scopedoc">
      <div className="spread"><div><h2 style={{ margin: 0 }}>Scope of work</h2><div className="small">{business} · {p.address}{p.town ? ', ' + p.town : ''} · from inspection of {fmtDate(insp.created_at)}</div></div>
        <button className="btn sm noprint" onClick={() => { document.body.classList.add('print-scope'); window.print(); setTimeout(() => document.body.classList.remove('print-scope'), 500); }}>Print / save PDF</button></div>
      {ai.state && <p className="small"><strong>Code in force:</strong> {STATE_CODE[ai.state]}</p>}
      {ai.scope_summary && <p>{ai.scope_summary}</p>}
      {[1, 2, 3, 4, 5].map((pr) => {
        const g = chosen.filter((i) => priOf(i) === pr);
        if (!g.length) return null;
        return (<div key={pr} style={{ marginTop: 12 }}>
          <h3 style={{ margin: '0 0 4px' }}>Priority {pr} — {PRI[pr]} <span className="small muted" style={{ fontWeight: 400 }}>({PRI_HINT[pr]})</span></h3>
          {g.map((i, k) => (<div key={k} style={{ borderTop: '1px solid #ddd', padding: '6px 0' }}>
            <strong>{i.title}</strong>{i.location ? <span className="small muted"> · {i.location}</span> : null}{i.permit_likely ? <span className="badge" style={{ marginLeft: 6 }}>Permit likely</span> : null}
            <div className="small" style={{ whiteSpace: 'pre-wrap' }}>{i.scope_of_work || i.description}</div>
            <CodeRefs refs={i.code_refs} />
          </div>))}
        </div>);
      })}
      {items.some((i) => !i.include && i.licensed_trade_required) && (<div style={{ marginTop: 12 }}><h3 style={{ margin: '0 0 4px' }}>Refer to a licensed trade</h3>
        <ul className="small">{items.filter((i) => !i.include && i.licensed_trade_required).map((i, k) => <li key={k}>[P{priOf(i)}] {i.title}{i.location ? ' — ' + i.location : ''}</li>)}{(ai.not_covered || []).map((x, k) => <li key={'n' + k}>{x}</li>)}</ul></div>)}
      {(ai.legal_notes || []).length > 0 && (<div style={{ marginTop: 12 }}><h3 style={{ margin: '0 0 4px' }}>Permits, licensing and disclosure</h3>
        <ul className="small">{ai.legal_notes.map((n, k) => <li key={k}>{n.note} <span className="muted">({n.authority})</span></li>)}</ul></div>)}
      <p className="small muted" style={{ marginTop: 12 }}>Code references explain why each repair matters and are not a legal opinion. Items marked “verify” should be confirmed against the current local amendments. The local building official has final say.</p>
    </div>);
}

export function InspectionReview({ id }) {
  const [d, setD] = useState(null);
  const [items, setItems] = useState([]);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState('');
  const [open, setOpen] = useState(null);
  const load = async () => {
    try {
      const insp = await q(sb.from('inspections').select('*, properties(id, address, town, customer_id, realtor_user_id, closing_date, repair_deadline, customers(name, phone, email))').eq('id', id).single());
      const ids = [insp.report_document_id, ...(insp.photo_document_ids || [])].filter(Boolean);
      const docs = ids.length ? await q(sb.from('documents').select('id, filename, storage_path, kind').in('id', ids)) : [];
      const s = await q(sb.from('settings').select('*').eq('id', 1).single());
      const by = insp.requested_by ? (await q(sb.from('profiles').select('full_name, email, phone, brokerage, role').eq('user_id', insp.requested_by)))[0] : null;
      setD({ insp, docs, s, by });
      setItems((insp.ai_items?.items || []).map((i) => ({ ...i, priority: priOf(i), include: i.include ?? (priOf(i) <= 4 && !i.licensed_trade_required) }))
        .sort((a, b) => a.priority - b.priority));
    } catch (e) { setErr(e.message); }
  };
  useEffect(() => { load(); }, [id]);
  useEffect(() => {
    if (!d || !['uploaded', 'processing'].includes(d.insp.status)) return undefined;
    const t = setInterval(load, 6000);
    return () => clearInterval(t);
  }, [d?.insp?.status]);

  const s = d?.s;
  const rate = Number(s?.hourly_rate) || 75;
  const mk = 1 + (Number(s?.material_markup_pct) || 0) / 100;
  const priceOf = (i) => {
    const mats = (i.materials || []).reduce((a, m) => a + (Number(m.qty) || 0) * (Number(m.unit_cost) || 0), 0);
    return { labor: round2((Number(i.labor_hours) || 0) * rate), matCost: round2(mats), matPrice: round2(mats * mk) };
  };
  const chosen = items.filter((i) => i.include);
  const totals = useMemo(() => chosen.reduce((a, i) => { const p = priceOf(i); return { labor: a.labor + p.labor, mat: a.mat + p.matPrice, cost: a.cost + p.matCost, hrs: a.hrs + (Number(i.labor_hours) || 0) }; }, { labor: 0, mat: 0, cost: 0, hrs: 0 }), [items, s]);
  const trip = Number(s?.trip_charge) || 0;
  const minC = Number(s?.min_charge) || 0;
  const est = Math.max(totals.labor + totals.mat + trip, chosen.length ? minC : 0);

  const edit = (k, field) => (e) => setItems(items.map((x, j) => (j === k ? { ...x, [field]: e.target.type === 'checkbox' ? e.target.checked : e.target.value } : x)));
  const editMat = (k, mi, field) => (e) => setItems(items.map((x, j) => (j === k ? { ...x, materials: x.materials.map((m, n) => (n === mi ? { ...m, [field]: e.target.value } : m)) } : x)));

  const rerun = async () => {
    setBusy('Re-running…'); setErr('');
    const { error } = await sb.functions.invoke('inspection-ai', { body: { inspection_id: id } });
    if (error) setErr(error.message);
    setBusy(''); load();
  };
  const saveEdits = async () => {
    await q(sb.from('inspections').update({ ai_items: { ...d.insp.ai_items, items: items.map(({ include, ...i }) => ({ ...i, include })) } }).eq('id', id));
  };
  const convert = async () => {
    if (!chosen.length) return setErr('Pick at least one item.');
    setBusy('Creating…'); setErr('');
    try {
      await saveEdits();
      const p = d.insp.properties;
      const trades = [...new Set(chosen.map((i) => i.trade))];
      const ordered = [...chosen].sort((a, b) => priOf(a) - priOf(b));
      const desc = `From home inspection (${fmtDate(d.insp.created_at)}), highest priority first:\n` + ordered.map((i) => `• [P${priOf(i)}] ${i.title}${i.location ? ' — ' + i.location : ''}`).join('\n')
        + (p.repair_deadline ? `\n\nRepair deadline: ${fmtDate(p.repair_deadline)}` : '');
      const req = await q(sb.from('requests').insert({
        customer_id: p.customer_id, property_id: p.id, work_types: trades, description: desc, urgency: p.repair_deadline ? 'Within a week' : 'Within a month',
        source: 'inspection AI', realtor_user_id: p.realtor_user_id, returning_customer: false,
        scope: ordered.map((i, n) => ({ id: `i${n + 1}`, title: `${i.title}${i.location ? ' (' + i.location + ')' : ''}`.slice(0, 200), detail: i.scope_of_work || i.description || '', qty: Number(i.labor_hours) || null, unit: i.labor_hours ? 'hr' : '', priority: priOf(i), code_refs: i.code_refs || [] })),
      }).select('id, number').single());
      const valid = new Date(); valid.setDate(valid.getDate() + Number(s.estimate_valid_days || 30));
      const e = await q(sb.from('estimates').insert({
        request_id: req.id, scope_text: scopeText(ordered, d.insp.ai_items),
        markup_pct: 0, tax_rate_pct: s.tax_rate_pct, deposit_pct: s.default_deposit_pct, agreement_text: agreementFor({ property_kind: 'homeowner', source: 'inspection AI', realtor_user_id: p.realtor_user_id, properties: p }, s), valid_until: valid.toISOString().slice(0, 10),
      }).select('id').single());
      const rows = [];
      ordered.forEach((i) => {
        const pr = priceOf(i);
        if (Number(i.labor_hours) > 0) rows.push({ kind: 'labor', description: `${i.title}${i.location ? ' — ' + i.location : ''}`, qty: Number(i.labor_hours), unit: 'hr', unit_cost: 0, unit_price: rate, taxable: false });
        if (pr.matCost > 0) rows.push({ kind: 'material', description: `Materials: ${i.title}`, qty: 1, unit: 'lot', unit_cost: pr.matCost, unit_price: pr.matPrice, taxable: false });
      });
      if (trip) rows.push({ kind: 'other', description: 'Trip charge', qty: 1, unit: '', unit_cost: 0, unit_price: trip, taxable: false });
      await q(sb.from('estimate_items').insert(rows.map((r, k) => ({ ...r, estimate_id: e.id, sort: k }))));
      await q(sb.from('inspections').update({ status: 'converted', request_id: req.id, estimate_id: e.id }).eq('id', id));
      await sb.from('activity').insert({ request_id: req.id, actor: 'owner', event: 'Estimate drafted from inspection AI', detail: `${chosen.length} items` });
      window.location.hash = `/request/${req.id}`;
    } catch (x) { setErr(x.message); setBusy(''); }
  };

  if (err && !d) return <Page><div className="err">{err}</div></Page>;
  if (!d) return <Page>Loading…</Page>;
  const { insp, docs, by } = d;
  const p = insp.properties;
  return (
    <Page>
      <div className="spread"><h1>{p.address}{p.town ? ', ' + p.town : ''}</h1><span className="badge">{ST[insp.status]}</span></div>
      <div className="card soft small">
        Client: <strong>{p.customers?.name}</strong>{p.customers?.phone ? ` · ${p.customers.phone}` : ''}{p.customers?.email ? ` · ${p.customers.email}` : ''}<br />
        Uploaded by: {by ? `${by.full_name || by.email} (${by.role}${by.brokerage ? ', ' + by.brokerage : ''})${by.phone ? ' · ' + by.phone : ''}` : '—'}<br />
        {p.closing_date && <>Closing {fmtDate(p.closing_date)} · </>}{p.repair_deadline && <>Repair deadline <strong>{fmtDate(p.repair_deadline)}</strong></>}
        {insp.notes && <p style={{ margin: '6px 0 0' }}>Notes: {insp.notes}</p>}
        <div className="btns">{docs.map((x) => <button key={x.id} className="btn sm alt" onClick={() => openDoc(x.storage_path)}>{x.kind === 'inspection' ? '📄 ' : ''}{x.filename}</button>)}</div>
      </div>
      {['uploaded', 'processing'].includes(insp.status) && <div className="card">The AI is reading the report. This usually takes 1–3 minutes; this page refreshes itself.</div>}
      {insp.status === 'error' && <div className="err">AI couldn't finish: {insp.ai_error}</div>}
      {err && <div className="err">{err}</div>}
      {insp.ai_summary && <div className="card"><h2>Summary</h2><p>{insp.ai_summary}</p>
        {insp.ai_items?.state ? <p className="small"><strong>{insp.ai_items.state === 'SC' ? 'South Carolina' : 'North Carolina'} rules applied:</strong> {STATE_CODE[insp.ai_items.state]}</p>
          : insp.ai_items?.items?.length ? <p className="small err">Couldn't tell which state this home is in from the town or ZIP. Code references are marked "verify". Add the ZIP to the home and re-run.</p> : null}
        <p className="small muted">Prices use your price book: {fmt$(rate)}/hr labor, materials +{s.material_markup_pct}%, trip {fmt$(trip)}, minimum {fmt$(minC)}. AI material prices are typical retail guesses — check big-ticket items.</p></div>}

      {items.length > 0 && (<>
        <h2>Work order ({chosen.length} of {items.length} included)</h2>
        <p className="small muted">Sorted highest priority first. Cosmetic and licensed-trade items start unchecked. Click a row to see the scope, code references and to edit.</p>
        <table className="items">
          <thead><tr><th /><th>Item</th><th className="hide-sm">Trade</th><th className="num">Hrs</th><th className="num hide-sm">Materials</th><th className="num">Price</th></tr></thead>
          <tbody>{items.map((i, k) => {
            const pr = priceOf(i);
            const head = k === 0 || priOf(items[k - 1]) !== priOf(i);
            return (<React.Fragment key={k}>
              {head && <tr><td colSpan={6} style={{ background: priOf(i) === 1 ? '#000' : '#eee', color: priOf(i) === 1 ? '#fff' : '#000', fontWeight: 800 }}>Priority {priOf(i)} — {PRI[priOf(i)]} <span style={{ fontWeight: 400 }}>· {PRI_HINT[priOf(i)]}</span></td></tr>}
              <tr style={{ opacity: i.include ? 1 : 0.55 }}>
                <td><input type="checkbox" checked={!!i.include} onChange={edit(k, 'include')} /></td>
                <td><button className="link" style={{ textAlign: 'left' }} onClick={() => setOpen(open === k ? null : k)}>{i.title}</button>
                  <div className="small muted">{i.location}{i.source_page ? ` · p.${i.source_page}` : ''}</div>
                  <div><span className={'badge' + (priOf(i) <= 2 ? ' urgent' : '')}>P{priOf(i)} · {PRI[priOf(i)]}</span>{i.licensed_trade_required && <> <span className="badge solid">Licensed trade</span></>}{i.permit_likely && <> <span className="badge">Permit likely</span></>}{(i.code_refs || []).length > 0 && <> <span className="badge">{i.code_refs.length} code ref{i.code_refs.length > 1 ? 's' : ''}</span></>}</div></td>
                <td className="hide-sm small">{i.trade}</td>
                <td className="num">{Number(i.labor_hours) || 0}</td>
                <td className="num hide-sm">{fmt$(pr.matPrice)}<div className="small muted">cost {fmt$(pr.matCost)}</div></td>
                <td className="num">{fmt$(pr.labor + pr.matPrice)}</td>
              </tr>
              {open === k && <tr><td /><td colSpan={5}>
                <p className="small">{i.description}</p>
                {i.priority_reason && <p className="small"><strong>Why P{priOf(i)}:</strong> {i.priority_reason}</p>}
                {i.scope_of_work && <><label>Scope of work</label><textarea value={i.scope_of_work} onChange={edit(k, 'scope_of_work')} style={{ minHeight: 70 }} /></>}
                {(i.code_refs || []).length > 0 && <><label>Code / law</label><CodeRefs refs={i.code_refs} /></>}
                {i.notes && <p className="small muted">Note: {i.notes}</p>}
                <label>Priority</label>
                <select style={{ width: 'auto' }} value={priOf(i)} onChange={(e) => setItems(items.map((x, j) => (j === k ? { ...x, priority: Number(e.target.value) } : x)).sort((a, b) => priOf(a) - priOf(b)))}>{[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>P{n} · {PRI[n]}</option>)}</select>
                <div className="row"><div><label>Title</label><input value={i.title} onChange={edit(k, 'title')} /></div><div style={{ flex: '0 1 120px' }}><label>Labor hours</label><input type="number" step="0.25" value={i.labor_hours} onChange={edit(k, 'labor_hours')} /></div></div>
                <label>Materials</label>
                {(i.materials || []).map((m, mi) => <div key={mi} className="row" style={{ marginBottom: 4 }}>
                  <input value={m.item} onChange={editMat(k, mi, 'item')} />
                  <input style={{ flex: '0 1 80px' }} type="number" value={m.qty} onChange={editMat(k, mi, 'qty')} />
                  <input style={{ flex: '0 1 100px' }} type="number" step="0.01" value={m.unit_cost} onChange={editMat(k, mi, 'unit_cost')} /></div>)}
                <button className="btn sm alt" onClick={() => setItems(items.map((x, j) => (j === k ? { ...x, materials: [...(x.materials || []), { item: '', qty: 1, unit_cost: 0 }] } : x)))}>+ Material</button>
              </td></tr>}
            </React.Fragment>);
          })}</tbody>
        </table>
        {(insp.ai_items?.not_covered || []).length > 0 && <div className="card soft" style={{ marginTop: 14 }}><h3>Refer out / not covered</h3><ul className="small">{insp.ai_items.not_covered.map((x, k) => <li key={k}>{x}</li>)}</ul></div>}
        <div className="totals" style={{ marginTop: 14 }}>
          <div><span>Labor ({round2(totals.hrs)} hrs)</span><span>{fmt$(totals.labor)}</span></div>
          <div><span>Materials (your cost {fmt$(totals.cost)})</span><span>{fmt$(totals.mat)}</span></div>
          {trip > 0 && <div><span>Trip charge</span><span>{fmt$(trip)}</span></div>}
          <div className="grand"><span>Estimate before tax</span><span>{fmt$(est)}</span></div>
          {est > totals.labor + totals.mat + trip && <div className="small muted">Raised to your minimum job charge — adjust on the estimate.</div>}
        </div>
        <ScopeDoc insp={insp} items={items} business={s?.business_name || 'Running With Tools Handyman'} />
        {insp.status !== 'converted' ? (
          <div className="btns"><button className="btn" disabled={!!busy} onClick={convert}>{busy || 'Create request + estimate draft'}</button>
            <button className="btn alt" disabled={!!busy} onClick={async () => { setBusy('Saving…'); try { await saveEdits(); } catch (x) { setErr(x.message); } setBusy(''); }}>Save edits</button>
            <button className="btn alt" disabled={!!busy} onClick={rerun}>Re-run AI</button></div>
        ) : <div className="btns"><a className="btn" href={`#/request/${insp.request_id}`}>Open the job</a></div>}
        <p className="small muted">The estimate is created as a draft. Review it on the job page, then send it — the client signs; the realtor can see it in their portal.</p>
      </>)}
      {!items.length && ['ready', 'error'].includes(insp.status) && <div className="btns"><button className="btn alt" disabled={!!busy} onClick={rerun}>{busy || 'Run the AI again'}</button></div>}
    </Page>
  );
}
