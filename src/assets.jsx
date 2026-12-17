// Assets (#/assets/equipment | vehicles | tools | mileage, and #/assets/item/<id>): the company's
// equipment, vehicles and big tools. For each one: what it is (serial, VIN, plate), what it cost and
// what it is worth now (straight-line depreciation), registration, insurance and inspection dates,
// maintenance reminders and a service log, who has it or which job it is on (check out / check in),
// condition, photos and papers. Mileage: employees log trips in their own vehicle and the office
// approves them; approved trips are paid back on the next pay run.
// Also used elsewhere: MyVehicles (employee page), EmployeeVehicles (HR employee file) and
// ProjectEquipment (project dashboard). Tables: supabase/migrations/20261216_assets.sql.
import React, { useEffect, useMemo, useState } from 'react';
import { sb, fmt$, fmtDate, round2 } from './lib.js';
import { Page, q } from './owner.jsx';

// For one-tap saves and deletes that have no error line of their own: tell the person when the
// save didn't go through (weak signal), instead of looking saved.
async function must(p) {
  const { error } = await p;
  if (error) { window.alert(`That didn't save: ${error.message}. Check your signal and try again.`); throw error; }
}
import {
  KINDS, KIND_ONE, STATUSES, CONDITIONS, SERVICE_KINDS, FILE_KINDS, DEFAULT_LIFE, IRS_RATE_2026, label,
  depreciation, dueItems, reminderDue, checkoutDays, jobAssetCosts, assetTitle, vehicleTitle, isoDay,
} from './assets_calc.js';

const TABS = [['equipment', 'Equipment'], ['vehicles', 'Vehicles'], ['tools', 'Big tools'], ['mileage', 'Mileage']];
const TAB_KIND = { equipment: 'equipment', vehicles: 'vehicle', tools: 'tool' };
const KIND_TAB = { equipment: 'equipment', vehicle: 'vehicles', tool: 'tools' };
const today = () => isoDay(new Date());
const num = (v) => (v === '' || v == null ? null : Number(String(v).replace(/[$,\s]/g, '')));
const missingSetup = (m) => /assets|asset_|mileage_logs|employee_vehicles|my_assets/.test(m || '') && /does not exist|schema cache|Could not find/i.test(m || '');
const money0 = (n) => fmt$(n).replace('.00', '');
const meterUnit = (a) => (a.meter === 'hours' ? 'hrs' : a.meter === 'miles' ? 'mi' : '');
const fmtMeter = (a, v) => (v == null ? '—' : `${Number(v).toLocaleString('en-US')} ${meterUnit(a)}`);
const COND_BADGE = { new: 'badge solid', good: 'badge', fair: 'badge', poor: 'badge urgent', broken: 'badge urgent' };

function SetupNotice() {
  return <div className="card soft"><h2 style={{ marginTop: 0 }}>Assets aren't set up yet</h2><p style={{ marginBottom: 0 }}>The database setup for assets and mileage hasn't been run yet. Once it is, this page fills in.</p></div>;
}

function Field({ id, l, children, wide }) {
  return <div style={wide ? { flex: '2 1 260px' } : undefined}><label htmlFor={id}>{l}</label>{children}</div>;
}

// ---------------- data for the whole tab ----------------
function useAssetData(reloadKey) {
  const [d, setD] = useState({ loading: true });
  const load = async () => {
    try {
      const [assets, reminders, open, people, settings] = await Promise.all([
        q(sb.from('assets').select('*').order('name')),
        q(sb.from('asset_reminders').select('*')),
        q(sb.from('asset_checkouts').select('*, requests(id, number)').is('returned_on', null)),
        sb.rpc('crew_options').then(({ data, error }) => (error ? [] : data || [])),
        sb.from('asset_settings').select('*').then(({ data }) => (data || [])[0] || { mileage_rate: IRS_RATE_2026 }),
      ]);
      setD({ assets, reminders, open, people, settings });
    } catch (e) { setD({ error: e.message }); }
  };
  useEffect(() => { load(); }, [reloadKey]); // eslint-disable-line react-hooks/exhaustive-deps
  return [d, load];
}

export function Assets({ sub, id }) {
  const tab = TABS.some(([k]) => k === sub) ? sub : 'equipment';
  const [d, reload] = useAssetData(sub === 'item' ? id : tab);
  if (d.error) return <Page><h1>Assets</h1>{missingSetup(d.error) ? <SetupNotice /> : <div className="err">{d.error}</div>}</Page>;
  if (d.loading) return <Page><h1>Assets</h1><p>Loading…</p></Page>;
  if (sub === 'item' && id) return <Page><AssetDetail id={id} d={d} reload={reload} /></Page>;
  return (
    <Page>
      <div className="spread"><h1 style={{ margin: 0 }}>Assets</h1></div>
      <div className="tabs" role="tablist" aria-label="Asset types" style={{ marginTop: 12 }}>
        {TABS.map(([k, l]) => {
          const n = TAB_KIND[k] ? d.assets.filter((a) => a.kind === TAB_KIND[k] && !['sold', 'retired'].includes(a.status)).length : null;
          return <a key={k} role="tab" aria-selected={tab === k} className={'btn sm' + (tab === k ? '' : ' alt')} href={`#/assets/${k}`}>{l}{n ? ` (${n})` : ''}</a>;
        })}
      </div>
      {tab === 'mileage' ? <MileageAdmin d={d} reload={reload} /> : <AssetList kind={TAB_KIND[tab]} d={d} reload={reload} />}
    </Page>
  );
}

// ---------------- one kind: equipment, vehicles or big tools ----------------
function AssetList({ kind, d, reload }) {
  const [adding, setAdding] = useState(false);
  const [term, setTerm] = useState('');
  const [showOld, setShowOld] = useState(false);
  const info = KINDS.find((k) => k[0] === kind);
  const all = d.assets.filter((a) => a.kind === kind);
  const live = all.filter((a) => !['sold', 'retired'].includes(a.status));
  const t = term.trim().toLowerCase();
  const list = (showOld ? all : live).filter((a) => !t || [a.name, a.asset_tag, a.make, a.model, a.serial_no, a.vin, a.plate, a.category].some((x) => String(x || '').toLowerCase().includes(t)));
  const openOf = (a) => d.open.find((c) => c.asset_id === a.id);
  const person = (eid) => d.people.find((p) => p.id === eid)?.name;
  const book = round2(live.reduce((s, a) => s + (depreciation(a)?.book || 0), 0));
  const cost = round2(live.reduce((s, a) => s + Number(a.purchase_cost || 0), 0));
  const out = live.filter(openOf).length;
  const due = live.flatMap((a) => dueItems(a, d.reminders).map((x) => ({ ...x, a })));
  return (<>
    <p className="small muted" style={{ marginTop: 0 }}>{info[2]}</p>
    <div className="tiles">
      <div className="tile"><span className="tnum">{live.length}</span><span className="tcap">{info[1]} in use</span></div>
      <div className="tile"><span className="tnum">{money0(book)}</span><span className="tcap">Book value{cost ? ` · paid ${money0(cost)}` : ''}</span></div>
      <div className="tile"><span className="tnum">{out}</span><span className="tcap">Checked out now</span></div>
      <div className={'tile' + (due.some((x) => x.state === 'overdue') ? ' dark' : '')}><span className="tnum">{due.length}</span><span className="tcap">Due or expiring</span></div>
    </div>
    {due.length > 0 && <div className="card" data-testid="due-list">
      <h2 style={{ marginTop: 0 }}>Coming due</h2>
      {due.map((x, i) => (
        <div key={i} className="spread small" style={{ padding: '4px 0', borderBottom: '1px solid var(--line)' }}>
          <span><a href={`#/assets/item/${x.a.id}`}><strong>{x.a.name}</strong></a> · {x.what}</span>
          <span><DueText x={x} a={x.a} /></span>
        </div>))}
    </div>}
    <div className="spread" style={{ margin: '14px 0 8px' }}>
      <input value={term} onChange={(e) => setTerm(e.target.value)} placeholder={`Search ${info[1].toLowerCase()}…`} aria-label={`Search ${info[1].toLowerCase()}`} style={{ flex: '1 1 220px', maxWidth: 360 }} />
      <div className="btns" style={{ margin: 0 }}>
        {all.length > live.length && <button className="btn sm alt" onClick={() => setShowOld(!showOld)}>{showOld ? 'Hide sold and retired' : `Show sold and retired (${all.length - live.length})`}</button>}
        {!adding && <button className="btn sm" onClick={() => setAdding(true)}>Add {KIND_ONE[kind]}</button>}
      </div>
    </div>
    {adding && <AssetForm kind={kind} people={d.people} onCancel={() => setAdding(false)} onSaved={(row) => { setAdding(false); window.location.hash = `#/assets/item/${row.id}`; }} />}
    {!list.length ? <div className="card soft"><p style={{ margin: 0 }}>{all.length ? 'Nothing matches.' : `No ${info[1].toLowerCase()} yet. Add the first one with the button above.`}</p></div> : (
      <div className="card" style={{ padding: 0, overflowX: 'auto' }}>
        <table className="items stack assets">
          <thead><tr><th>Name</th><th>{kind === 'vehicle' ? 'Plate / VIN' : 'Tag / serial'}</th><th>Status</th><th>Who has it</th><th>{kind === 'tool' ? 'Bought' : kind === 'vehicle' ? 'Odometer' : 'Meter'}</th><th className="num">Book value</th></tr></thead>
          <tbody>{list.map((a) => {
            const c = openOf(a);
            const dep = depreciation(a);
            const dues = dueItems(a, d.reminders);
            return (
              <tr key={a.id}>
                <td data-l="Description"><a href={`#/assets/item/${a.id}`}><strong>{a.name}</strong></a>
                  <div className="small muted">{[assetTitle(a), a.category].filter(Boolean).join(' · ')}</div>
                  {dues.length > 0 && <div className="small"><span className={dues.some((x) => x.state === 'overdue') ? 'badge urgent' : 'badge'}>{dues.length} due</span></div>}</td>
                <td data-l={kind === 'vehicle' ? 'Plate / VIN' : 'Tag / serial'}>{kind === 'vehicle' ? (a.plate || '—') : (a.asset_tag || '—')}<div className="small muted">{kind === 'vehicle' ? a.vin : a.serial_no}</div></td>
                <td data-l="Status">{label(STATUSES, a.status)}<div className="small"><span className={COND_BADGE[a.condition]}>{label(CONDITIONS, a.condition)}</span></div></td>
                <td data-l="Who has it">{c ? <>{c.who || 'Checked out'}{c.requests ? <div className="small"><a href={`#/project/${c.requests.id}?tab=equipment`}>Job #{c.requests.number}</a></div> : null}</>
                  : a.assigned_employee_id ? <>{person(a.assigned_employee_id) || 'Assigned'}<div className="small muted">keeps it</div></> : <span className="muted">{a.home_location || 'In the shop'}</span>}</td>
                <td data-l={kind === 'tool' ? 'Bought' : 'Meter'}>{kind === 'tool' ? (a.purchased_on ? fmtDate(a.purchased_on) : '—') : fmtMeter(a, a.meter_reading)}</td>
                <td data-l="Amount" className="num">{dep ? fmt$(dep.book) : '—'}</td>
              </tr>);
          })}</tbody>
        </table>
      </div>)}
  </>);
}

function DueText({ x, a }) {
  const bits = [];
  if (x.day) bits.push(x.left < 0 ? `${-x.left} day${x.left === -1 ? '' : 's'} late (${fmtDate(x.day)})` : x.left === 0 ? 'today' : `in ${x.left} day${x.left === 1 ? '' : 's'} (${fmtDate(x.day)})`);
  if (x.meter != null) bits.push(x.meterLeft == null ? `at ${fmtMeter(a, x.meter)}` : x.meterLeft < 0 ? `${fmtMeter(a, -x.meterLeft)} over` : `in ${fmtMeter(a, x.meterLeft)}`);
  return <span className={x.state === 'overdue' ? 'badge urgent' : 'badge'}>{x.state === 'overdue' ? 'Overdue' : 'Soon'}: {bits.join(' or ')}</span>;
}

// ---------------- add / edit ----------------
const FORM_KEYS = ['name', 'asset_tag', 'category', 'make', 'model', 'year', 'serial_no', 'vin', 'plate', 'plate_state', 'fuel_type', 'status', 'condition', 'home_location',
  'assigned_employee_id', 'purchased_on', 'purchase_cost', 'vendor', 'financed', 'loan_note', 'useful_life_years', 'salvage_value', 'day_rate', 'meter', 'meter_reading',
  'registration_expires', 'insurance_company', 'insurance_policy', 'insurance_expires', 'inspection_expires', 'warranty_expires', 'sold_on', 'sold_amount', 'notes'];
const NUMS = ['year', 'purchase_cost', 'useful_life_years', 'salvage_value', 'day_rate', 'meter_reading', 'sold_amount'];

function AssetForm({ kind, row, people, onCancel, onSaved }) {
  const blank = { kind, status: 'in_service', condition: 'new', meter: kind === 'vehicle' ? 'miles' : 'none', useful_life_years: DEFAULT_LIFE[kind], financed: false };
  const [f, setF] = useState(() => Object.fromEntries(FORM_KEYS.map((k) => [k, (row || blank)[k] ?? (k === 'financed' ? false : '')])));
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const inp = (k, l, props = {}) => <Field id={`af-${k}`} l={l}><input id={`af-${k}`} value={f[k] ?? ''} onChange={set(k)} {...props} /></Field>;
  const date = (k, l) => inp(k, l, { type: 'date' });
  const isVeh = kind === 'vehicle';
  const save = async () => {
    if (!f.name.trim()) return setErr('Give it a name, like "2019 F-250" or "Kubota SVL65".');
    setBusy(true); setErr('');
    const rec = { kind };
    for (const k of FORM_KEYS) rec[k] = NUMS.includes(k) ? num(f[k]) : k === 'financed' ? !!f[k] : (typeof f[k] === 'string' ? f[k].trim() || null : f[k] || null);
    rec.name = f.name.trim();
    if (rec.meter_reading != null && (!row || Number(row.meter_reading) !== rec.meter_reading)) rec.meter_read_on = today();
    rec.updated_at = new Date().toISOString();
    const { data, error } = row
      ? await sb.from('assets').update(rec).eq('id', row.id).select().single()
      : await sb.from('assets').insert(rec).select().single();
    setBusy(false);
    if (error) return setErr(error.message);
    onSaved(data || { ...rec, id: row?.id });
  };
  return (
    <div className="card soft" data-testid="asset-form">
      <h2 style={{ marginTop: 0 }}>{row ? `Edit ${row.name}` : `Add ${KIND_ONE[kind]}`}</h2>
      <h3>What it is</h3>
      <div className="row">
        <Field id="af-name" l="Name" wide><input id="af-name" value={f.name} onChange={set('name')} placeholder={isVeh ? '2019 F-250 (white)' : kind === 'tool' ? 'DeWalt table saw' : 'Kubota SVL65 skid steer'} /></Field>
        {inp('category', 'Type', { placeholder: isVeh ? 'truck, van, trailer' : kind === 'tool' ? 'saw, nailer, laser' : 'lift, mower, generator' })}
        {inp('asset_tag', 'Your tag #', { placeholder: 'RWT-012' })}
      </div>
      <div className="row">
        {inp('year', 'Year', { inputMode: 'numeric' })}{inp('make', 'Make')}{inp('model', 'Model')}
        {isVeh ? inp('vin', 'VIN') : inp('serial_no', 'Serial number')}
      </div>
      {isVeh && <div className="row">{inp('plate', 'Plate')}{inp('plate_state', 'Plate state', { placeholder: 'SC' })}{inp('fuel_type', 'Fuel', { placeholder: 'gas, diesel' })}{inp('serial_no', 'Other serial (optional)')}</div>}
      <div className="row">
        <Field id="af-status" l="Status"><select id="af-status" value={f.status} onChange={set('status')}>{STATUSES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
        <Field id="af-condition" l="Condition"><select id="af-condition" value={f.condition} onChange={set('condition')}>{CONDITIONS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
        {inp('home_location', 'Kept at', { placeholder: 'Shop, trailer 2' })}
        <Field id="af-assigned" l="Kept by (optional)"><select id="af-assigned" value={f.assigned_employee_id || ''} onChange={set('assigned_employee_id')}><option value="">Nobody in particular</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
      </div>
      <div className="row">
        <Field id="af-meter" l="Tracks"><select id="af-meter" value={f.meter} onChange={set('meter')}><option value="none">No meter</option><option value="miles">Miles (odometer)</option><option value="hours">Engine hours</option></select></Field>
        {f.meter !== 'none' && inp('meter_reading', f.meter === 'hours' ? 'Hours now' : 'Odometer now', { inputMode: 'decimal' })}
      </div>
      <h3>Money</h3>
      <div className="row">
        {date('purchased_on', 'Bought on')}{inp('purchase_cost', 'Cost', { inputMode: 'decimal', placeholder: '$' })}{inp('vendor', 'Bought from')}
      </div>
      <div className="row">
        {inp('useful_life_years', 'Useful life (years)', { inputMode: 'decimal' })}{inp('salvage_value', 'Worth at the end', { inputMode: 'decimal', placeholder: '$' })}
        {inp('day_rate', 'Cost per day on a job', { inputMode: 'decimal', placeholder: '$ for job costing' })}
      </div>
      <div className="row">
        <div style={{ flex: '0 0 auto' }}><label className="check"><input type="checkbox" checked={!!f.financed} onChange={set('financed')} /> Financed or leased</label></div>
        {f.financed && inp('loan_note', 'Loan / lease note', { placeholder: 'Ally, $612/mo, paid off 2028' })}
      </div>
      <h3>Papers and dates</h3>
      <div className="row">
        {isVeh && date('registration_expires', 'Registration expires')}
        {inp('insurance_company', 'Insurance company')}{inp('insurance_policy', 'Policy #')}{date('insurance_expires', 'Insurance expires')}
      </div>
      <div className="row">{date('inspection_expires', isVeh ? 'Inspection due' : 'Inspection / certification due')}{date('warranty_expires', 'Warranty ends')}</div>
      {['sold', 'retired'].includes(f.status) && <div className="row">{date('sold_on', f.status === 'sold' ? 'Sold on' : 'Retired on')}{f.status === 'sold' && inp('sold_amount', 'Sold for', { inputMode: 'decimal', placeholder: '$' })}</div>}
      <Field id="af-notes" l="Notes"><textarea id="af-notes" rows="2" value={f.notes || ''} onChange={set('notes')} /></Field>
      {err && <div className="err">{err}</div>}
      <div className="btns"><button className="btn" disabled={busy} onClick={save}>{busy ? 'Saving…' : row ? 'Save changes' : `Add ${KIND_ONE[kind]}`}</button><button className="btn alt" onClick={onCancel}>Cancel</button></div>
    </div>
  );
}

// ---------------- one asset ----------------
function AssetDetail({ id, d, reload }) {
  const a = d.assets.find((x) => x.id === id);
  const [more, setMore] = useState(null);
  const [editing, setEditing] = useState(false);
  const loadMore = async () => {
    try {
      const [checkouts, service, files, trips, jobs] = await Promise.all([
        q(sb.from('asset_checkouts').select('*, requests(id, number)').eq('asset_id', id).order('out_on', { ascending: false })),
        q(sb.from('asset_service').select('*').eq('asset_id', id).order('done_on', { ascending: false })),
        q(sb.from('asset_files').select('*').eq('asset_id', id).order('created_at', { ascending: false })),
        a?.kind === 'vehicle' ? q(sb.from('mileage_logs').select('*, requests(id, number)').eq('asset_id', id).order('trip_date', { ascending: false }).limit(50)) : [],
        q(sb.from('requests').select('id, number, status, customers(name), properties(address)').in('status', ['approved', 'scheduled', 'in_progress']).order('number', { ascending: false }).limit(100)),
      ]);
      setMore({ checkouts, service, files, trips, jobs });
    } catch (e) { setMore({ error: e.message }); }
  };
  useEffect(() => { loadMore(); }, [id, a?.kind]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!a) return <><h1>Asset</h1><p className="muted">This asset isn't here any more. <a href="#/assets">Back to assets</a></p></>;
  const reloadAll = () => { reload(); loadMore(); };
  const dep = depreciation(a);
  const reminders = d.reminders.filter((r) => r.asset_id === a.id);
  const dues = dueItems(a, reminders);
  const tab = KIND_TAB[a.kind];
  const spent = more?.service ? round2(more.service.reduce((s, x) => s + Number(x.cost || 0), 0)) : null;
  return (<>
    <div className="spread">
      <div>
        <div className="small muted"><a href={`#/assets/${tab}`}>{label(KINDS, a.kind)}</a>{a.asset_tag ? ` · ${a.asset_tag}` : ''}</div>
        <h1 style={{ margin: '2px 0 4px' }}>{a.name}</h1>
        <div className="small">{[assetTitle(a), a.category, a.kind === 'vehicle' && a.plate ? `Plate ${a.plate}${a.plate_state ? ' ' + a.plate_state : ''}` : null].filter(Boolean).join(' · ')}</div>
      </div>
      <div className="btns" style={{ marginTop: 0 }}>
        <span className="badge solid">{label(STATUSES, a.status)}</span><span className={COND_BADGE[a.condition]}>{label(CONDITIONS, a.condition)}</span>
        {!editing && <button className="btn sm alt" onClick={() => setEditing(true)}>Edit</button>}
      </div>
    </div>
    {editing && <AssetForm kind={a.kind} row={a} people={d.people} onCancel={() => setEditing(false)} onSaved={() => { setEditing(false); reloadAll(); }} />}
    <div className="tiles">
      <div className="tile"><span className="tnum">{dep ? money0(dep.book) : '—'}</span><span className="tcap">Book value now</span></div>
      <div className="tile"><span className="tnum">{a.purchase_cost != null ? money0(a.purchase_cost) : '—'}</span><span className="tcap">Paid{a.purchased_on ? ` · ${fmtDate(a.purchased_on)}` : ''}</span></div>
      <div className="tile"><span className="tnum">{spent == null ? '…' : money0(spent)}</span><span className="tcap">Spent on upkeep</span></div>
      <div className={'tile' + (dues.some((x) => x.state === 'overdue') ? ' dark' : '')}><span className="tnum">{dues.length}</span><span className="tcap">Due or expiring</span></div>
    </div>
    {more?.error && <div className="err">{more.error}</div>}
    <div className="pdgrid">
      <div>
        <CheckoutCard a={a} d={d} more={more} reload={reloadAll} />
        <RemindersCard a={a} reminders={reminders} reload={reloadAll} />
        <ServiceCard a={a} reminders={reminders} more={more} reload={reloadAll} />
      </div>
      <div>
        <DetailsCard a={a} dep={dep} dues={dues} people={d.people} />
        <FilesCard a={a} more={more} reload={reloadAll} />
        {a.kind === 'vehicle' && <VehicleTrips a={a} more={more} />}
      </div>
    </div>
  </>);
}

function DetailsCard({ a, dep, dues, people }) {
  const R = ({ k, v }) => (v == null || v === '' ? null : <tr><td>{k}</td><td className="num">{v}</td></tr>);
  const keeper = people.find((p) => p.id === a.assigned_employee_id)?.name;
  return (
    <div className="card">
      <h2 style={{ marginTop: 0 }}>Details and value</h2>
      {dues.length > 0 && <div style={{ marginBottom: 10 }}>{dues.map((x, i) => <div key={i} className="small" style={{ marginBottom: 4 }}><strong>{x.what}</strong> <DueText x={x} a={a} /></div>)}</div>}
      <table className="items fin"><tbody>
        <R k="Serial number" v={a.serial_no} /><R k="VIN" v={a.vin} /><R k="Plate" v={a.plate ? `${a.plate}${a.plate_state ? ' (' + a.plate_state + ')' : ''}` : null} />
        <R k="Fuel" v={a.fuel_type} /><R k={a.meter === 'hours' ? 'Engine hours' : 'Odometer'} v={a.meter !== 'none' ? `${fmtMeter(a, a.meter_reading)}${a.meter_read_on ? ' · ' + fmtDate(a.meter_read_on) : ''}` : null} />
        <R k="Kept at" v={a.home_location} /><R k="Kept by" v={keeper} />
        <R k="Bought from" v={a.vendor} /><R k="Financed" v={a.financed ? (a.loan_note || 'Yes') : null} />
        <R k="Registration expires" v={a.registration_expires && fmtDate(a.registration_expires)} />
        <R k="Insurance" v={[a.insurance_company, a.insurance_policy].filter(Boolean).join(' #') || null} />
        <R k="Insurance expires" v={a.insurance_expires && fmtDate(a.insurance_expires)} />
        <R k="Inspection due" v={a.inspection_expires && fmtDate(a.inspection_expires)} />
        <R k="Warranty ends" v={a.warranty_expires && fmtDate(a.warranty_expires)} />
        <R k="Cost per day on a job" v={a.day_rate != null ? fmt$(a.day_rate) : null} />
        {dep && <tr className="gap"><td colSpan="2" /></tr>}
        <R k="Depreciation per year" v={dep && a.useful_life_years ? `${fmt$(dep.perYear)} (${fmt$(dep.perMonth)}/mo)` : null} />
        <R k="Depreciated so far" v={dep ? fmt$(dep.accumulated) : null} />
        <R k="Book value" v={dep ? fmt$(dep.book) : null} />
        <R k="Fully written off" v={dep?.fullyDepreciatedOn ? fmtDate(dep.fullyDepreciatedOn) : null} />
        <R k={a.status === 'sold' ? 'Sold' : 'Retired'} v={a.sold_on ? `${fmtDate(a.sold_on)}${a.sold_amount != null ? ' for ' + fmt$(a.sold_amount) : ''}` : null} />
      </tbody></table>
      {a.notes && <p className="small" style={{ whiteSpace: 'pre-wrap' }}>{a.notes}</p>}
      <p className="small muted" style={{ marginBottom: 0 }}>Book value uses straight-line depreciation over the useful life, for running the business. Your accountant's tax depreciation (Section 179, bonus) is figured separately.</p>
    </div>
  );
}

// ---------------- who has it ----------------
function CheckoutCard({ a, d, more, reload }) {
  const open = d.open.find((c) => c.asset_id === a.id);
  const [f, setF] = useState(null);
  const [back, setBack] = useState(null);
  const [err, setErr] = useState('');
  const start = () => setF({ employee_id: '', request_id: '', out_on: today(), due_back: '', out_condition: a.condition, out_meter: a.meter_reading ?? '', note: '' });
  const checkOut = async () => {
    if (!f.employee_id && !f.request_id) return setErr('Pick who is taking it, or the job it is going to.');
    setErr('');
    const who = d.people.find((p) => p.id === f.employee_id)?.name || null;
    const { error } = await sb.from('asset_checkouts').insert({ asset_id: a.id, employee_id: f.employee_id || null, who, request_id: f.request_id || null, out_on: f.out_on, due_back: f.due_back || null,
      out_condition: f.out_condition || null, out_meter: num(f.out_meter), note: f.note.trim() || null });
    if (error) return setErr(/one_open/.test(error.message) ? 'It is already checked out. Check it in first.' : error.message);
    setF(null); reload();
  };
  const checkIn = async () => {
    setErr('');
    const meter = num(back.return_meter);
    const { error } = await sb.from('asset_checkouts').update({ returned_on: back.returned_on, return_condition: back.return_condition, return_meter: meter, note: [open.note, back.note.trim()].filter(Boolean).join(' · ') || null }).eq('id', open.id);
    if (error) return setErr(error.message);
    const patch = { condition: back.return_condition, updated_at: new Date().toISOString() };
    if (meter != null && (a.meter_reading == null || meter > Number(a.meter_reading))) Object.assign(patch, { meter_reading: meter, meter_read_on: back.returned_on });
    const { error: e2 } = await sb.from('assets').update(patch).eq('id', a.id);
    if (e2) return setErr(e2.message);
    setBack(null); reload();
  };
  const history = (more?.checkouts || []).filter((c) => c.returned_on);
  const jobs = more?.jobs || [];
  return (
    <div className="card" data-testid="checkout-card">
      <h2 style={{ marginTop: 0 }}>Who has it</h2>
      {open ? (
        <div className="card soft" style={{ margin: 0 }}>
          <strong>{open.who || 'Checked out'}</strong>{open.requests ? <> · <a href={`#/project/${open.requests.id}?tab=equipment`}>Job #{open.requests.number}</a></> : null}
          <div className="small">Out since {fmtDate(open.out_on)} ({checkoutDays(open)} day{checkoutDays(open) === 1 ? '' : 's'}){open.due_back ? ` · due back ${fmtDate(open.due_back)}` : ''}{open.out_condition ? ` · went out ${open.out_condition}` : ''}</div>
          {open.note && <div className="small muted">{open.note}</div>}
          {!back ? <div className="btns"><button className="btn sm" onClick={() => setBack({ returned_on: today(), return_condition: a.condition, return_meter: '', note: '' })}>Check it back in</button></div> : (<>
            <div className="row" style={{ marginTop: 10 }}>
              <Field id="ci-date" l="Back on"><input id="ci-date" type="date" value={back.returned_on} onChange={(e) => setBack({ ...back, returned_on: e.target.value })} /></Field>
              <Field id="ci-cond" l="Condition now"><select id="ci-cond" value={back.return_condition} onChange={(e) => setBack({ ...back, return_condition: e.target.value })}>{CONDITIONS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
              {a.meter !== 'none' && <Field id="ci-meter" l={a.meter === 'hours' ? 'Hours now' : 'Odometer now'}><input id="ci-meter" inputMode="decimal" value={back.return_meter} onChange={(e) => setBack({ ...back, return_meter: e.target.value })} /></Field>}
            </div>
            <Field id="ci-note" l="Anything wrong with it?"><input id="ci-note" value={back.note} onChange={(e) => setBack({ ...back, note: e.target.value })} placeholder="Blade dull, left tire low…" /></Field>
            <div className="btns"><button className="btn sm" onClick={checkIn}>Check in</button><button className="btn sm alt" onClick={() => setBack(null)}>Cancel</button></div>
          </>)}
        </div>
      ) : !f ? (<>
        <p className="small muted" style={{ marginTop: 0 }}>{a.home_location ? `In ${a.home_location}.` : 'Not checked out.'}</p>
        <div className="btns" style={{ marginTop: 0 }}><button className="btn sm" onClick={start}>Check out</button></div>
      </>) : (<>
        <div className="row">
          <Field id="co-who" l="Who is taking it"><select id="co-who" value={f.employee_id} onChange={(e) => setF({ ...f, employee_id: e.target.value })}><option value="">Pick a person</option>{d.people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
          <Field id="co-job" l="For which job (optional)"><select id="co-job" value={f.request_id} onChange={(e) => setF({ ...f, request_id: e.target.value })}><option value="">No job</option>{jobs.map((j) => <option key={j.id} value={j.id}>#{j.number} {j.customers?.name || ''}{j.properties?.address ? ` · ${j.properties.address}` : ''}</option>)}</select></Field>
        </div>
        <div className="row">
          <Field id="co-out" l="Out on"><input id="co-out" type="date" value={f.out_on} onChange={(e) => setF({ ...f, out_on: e.target.value })} /></Field>
          <Field id="co-due" l="Due back"><input id="co-due" type="date" value={f.due_back} onChange={(e) => setF({ ...f, due_back: e.target.value })} /></Field>
          <Field id="co-cond" l="Condition going out"><select id="co-cond" value={f.out_condition} onChange={(e) => setF({ ...f, out_condition: e.target.value })}>{CONDITIONS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
          {a.meter !== 'none' && <Field id="co-meter" l={a.meter === 'hours' ? 'Hours' : 'Odometer'}><input id="co-meter" inputMode="decimal" value={f.out_meter} onChange={(e) => setF({ ...f, out_meter: e.target.value })} /></Field>}
        </div>
        <Field id="co-note" l="Note"><input id="co-note" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
        <div className="btns"><button className="btn sm" onClick={checkOut}>Check out</button><button className="btn sm alt" onClick={() => setF(null)}>Cancel</button></div>
      </>)}
      {err && <div className="err">{err}</div>}
      {history.length > 0 && (<>
        <h3>History</h3>
        {history.slice(0, 12).map((c) => (
          <div key={c.id} className="small" style={{ padding: '4px 0', borderBottom: '1px solid var(--line)' }}>
            <strong>{c.who || '—'}</strong>{c.requests ? <> · <a href={`#/project/${c.requests.id}?tab=equipment`}>Job #{c.requests.number}</a></> : null} · {fmtDate(c.out_on)} to {fmtDate(c.returned_on)} ({checkoutDays(c)} d)
            {c.return_condition && c.out_condition && c.return_condition !== c.out_condition ? <span className="badge urgent" style={{ marginLeft: 6 }}>{c.out_condition} → {c.return_condition}</span> : null}
            {c.note ? <div className="muted">{c.note}</div> : null}
          </div>))}
      </>)}
    </div>
  );
}

// ---------------- reminders ----------------
function RemindersCard({ a, reminders, reload }) {
  const [f, setF] = useState(null);
  const [err, setErr] = useState('');
  const presets = a.kind === 'vehicle' ? [['Oil change', 6, 5000], ['Tire rotation', 6, 7500], ['State inspection', 12, null]]
    : a.meter === 'hours' ? [['Oil and filter', 12, 250], ['Grease fittings', 1, 10], ['Annual inspection', 12, null]]
      : [['Clean and inspect', 3, null], ['Blade / bit replacement', 6, null], ['Calibration', 12, null]];
  const add = async () => {
    if (!f.title.trim() || (!num(f.every_months) && !num(f.every_meter))) return setErr('Give it a name and how often (months, or miles/hours).');
    setErr('');
    const { error } = await sb.from('asset_reminders').insert({ asset_id: a.id, title: f.title.trim(), every_months: num(f.every_months), every_meter: a.meter === 'none' ? null : num(f.every_meter),
      last_done_on: f.last_done_on || null, last_done_meter: num(f.last_done_meter) });
    if (error) return setErr(error.message);
    setF(null); reload();
  };
  const del = async (r) => { if (!window.confirm('Delete this reminder?')) return; await must(sb.from('asset_reminders').delete().eq('id', r.id)); reload(); };
  return (
    <div className="card">
      <h2 style={{ marginTop: 0 }}>Maintenance reminders</h2>
      {!reminders.length && !f && <p className="small muted" style={{ marginTop: 0 }}>No reminders yet.</p>}
      {reminders.map((r) => { const due = reminderDue(r, a); return (
        <div key={r.id} className="spread small" style={{ padding: '4px 0', borderBottom: '1px solid var(--line)' }}>
          <span><strong>{r.title}</strong> · every {[r.every_months ? `${r.every_months} mo` : null, r.every_meter ? fmtMeter(a, r.every_meter) : null].filter(Boolean).join(' or ')}
            <div className="muted">{r.last_done_on ? `Last done ${fmtDate(r.last_done_on)}${r.last_done_meter != null ? ' at ' + fmtMeter(a, r.last_done_meter) : ''}` : 'Not logged yet'} · next {[due.dueOn && fmtDate(due.dueOn), due.dueMeter != null && fmtMeter(a, due.dueMeter)].filter(Boolean).join(' or ') || '—'}</div></span>
          <button className="link small" onClick={() => del(r)}>remove</button>
        </div>); })}
      {!f ? <div className="btns"><button className="btn sm alt" onClick={() => setF({ title: '', every_months: '', every_meter: '', last_done_on: '', last_done_meter: '' })}>Add a reminder</button></div> : (
        <div className="card soft" style={{ marginTop: 10 }}>
          <div className="btns" style={{ marginTop: 0 }}>{presets.map(([t, m, mt]) => <button key={t} className="btn sm alt" onClick={() => setF({ ...f, title: t, every_months: m || '', every_meter: a.meter !== 'none' && mt ? mt : '' })}>{t}</button>)}</div>
          <div className="row">
            <Field id="rm-title" l="What" wide><input id="rm-title" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
            <Field id="rm-months" l="Every (months)"><input id="rm-months" inputMode="numeric" value={f.every_months} onChange={(e) => setF({ ...f, every_months: e.target.value })} /></Field>
            {a.meter !== 'none' && <Field id="rm-meter" l={`Or every (${meterUnit(a)})`}><input id="rm-meter" inputMode="decimal" value={f.every_meter} onChange={(e) => setF({ ...f, every_meter: e.target.value })} /></Field>}
          </div>
          <div className="row">
            <Field id="rm-last" l="Last done (if you know)"><input id="rm-last" type="date" value={f.last_done_on} onChange={(e) => setF({ ...f, last_done_on: e.target.value })} /></Field>
            {a.meter !== 'none' && <Field id="rm-lastm" l={`At (${meterUnit(a)})`}><input id="rm-lastm" inputMode="decimal" value={f.last_done_meter} onChange={(e) => setF({ ...f, last_done_meter: e.target.value })} /></Field>}
          </div>
          {err && <div className="err">{err}</div>}
          <div className="btns"><button className="btn sm" onClick={add}>Save reminder</button><button className="btn sm alt" onClick={() => setF(null)}>Cancel</button></div>
        </div>)}
    </div>
  );
}

// ---------------- service and repair log ----------------
function ServiceCard({ a, reminders, more, reload }) {
  const [f, setF] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const add = async () => {
    if (!f.description.trim()) return setErr('Say what was done.');
    setBusy(true); setErr('');
    try {
      let receipt_path = null;
      if (f.file) {
        receipt_path = `${a.id}/service-${Date.now()}-${f.file.name.replace(/[^\w.-]+/g, '_')}`;
        const { error } = await sb.storage.from('assets').upload(receipt_path, f.file, { contentType: f.file.type || 'image/jpeg' });
        if (error) throw new Error(error.message);
      }
      await q(sb.from('asset_service').insert({ asset_id: a.id, reminder_id: f.reminder_id || null, done_on: f.done_on, kind: f.kind, description: f.description.trim(), cost: num(f.cost) || 0,
        vendor: f.vendor.trim() || null, meter: num(f.meter), receipt_path }));
      setF(null); reload();
    } catch (e) { setErr(e.message); }
    setBusy(false);
  };
  const view = async (path) => { const { data } = await sb.storage.from('assets').createSignedUrl(path, 300); if (data?.signedUrl) window.open(data.signedUrl, '_blank', 'noopener'); };
  const del = async (s) => { if (!window.confirm('Delete this service entry?')) return; await must(sb.from('asset_service').delete().eq('id', s.id)); if (s.receipt_path) await sb.storage.from('assets').remove([s.receipt_path]); reload(); };
  const list = more?.service || [];
  return (
    <div className="card" data-testid="service-card">
      <div className="spread"><h2 style={{ margin: 0 }}>Service and repairs</h2>
        {!f && <button className="btn sm" onClick={() => setF({ done_on: today(), kind: 'maintenance', description: '', cost: '', vendor: '', meter: '', reminder_id: '', file: null })}>Log service</button>}</div>
      {f && (
        <div className="card soft" style={{ marginTop: 10 }}>
          <div className="row">
            <Field id="sv-date" l="Date"><input id="sv-date" type="date" value={f.done_on} onChange={(e) => setF({ ...f, done_on: e.target.value })} /></Field>
            <Field id="sv-kind" l="Type"><select id="sv-kind" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}>{SERVICE_KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
            {reminders.length > 0 && <Field id="sv-rem" l="Ticks off reminder"><select id="sv-rem" value={f.reminder_id} onChange={(e) => { const r = reminders.find((x) => x.id === e.target.value); setF({ ...f, reminder_id: e.target.value, description: f.description || r?.title || '' }); }}><option value="">None</option>{reminders.map((r) => <option key={r.id} value={r.id}>{r.title}</option>)}</select></Field>}
          </div>
          <Field id="sv-desc" l="What was done"><input id="sv-desc" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} placeholder="Oil and filter, new front tires…" /></Field>
          <div className="row">
            <Field id="sv-cost" l="Cost"><input id="sv-cost" inputMode="decimal" value={f.cost} onChange={(e) => setF({ ...f, cost: e.target.value })} placeholder="$" /></Field>
            <Field id="sv-vendor" l="Shop / vendor"><input id="sv-vendor" value={f.vendor} onChange={(e) => setF({ ...f, vendor: e.target.value })} /></Field>
            {a.meter !== 'none' && <Field id="sv-meter" l={a.meter === 'hours' ? 'Hours' : 'Odometer'}><input id="sv-meter" inputMode="decimal" value={f.meter} onChange={(e) => setF({ ...f, meter: e.target.value })} /></Field>}
            <Field id="sv-file" l="Receipt photo"><input id="sv-file" type="file" accept="image/*,application/pdf" onChange={(e) => setF({ ...f, file: e.target.files[0] || null })} /></Field>
          </div>
          {err && <div className="err">{err}</div>}
          <div className="btns"><button className="btn sm" disabled={busy} onClick={add}>{busy ? 'Saving…' : 'Save'}</button><button className="btn sm alt" onClick={() => setF(null)}>Cancel</button></div>
        </div>)}
      {!more ? <p className="small muted">Loading…</p> : !list.length ? <p className="small muted">Nothing logged yet.</p> : (
        <table className="items stack" style={{ marginTop: 10 }}>
          <thead><tr><th>Date</th><th>What</th><th>Meter</th><th className="num">Cost</th><th /></tr></thead>
          <tbody>{list.map((s) => (
            <tr key={s.id}>
              <td data-l="Date">{fmtDate(s.done_on)}</td>
              <td data-l="Description">{s.description}<div className="small muted">{label(SERVICE_KINDS, s.kind)}{s.vendor ? ` · ${s.vendor}` : ''}</div></td>
              <td data-l="Meter">{s.meter != null ? fmtMeter(a, s.meter) : '—'}</td>
              <td data-l="Amount" className="num">{fmt$(s.cost)}</td>
              <td data-l="" className="num">{s.receipt_path && <button className="link small" onClick={() => view(s.receipt_path)}>receipt</button>} <button className="link small" onClick={() => del(s)}>delete</button></td>
            </tr>))}</tbody>
        </table>)}
    </div>
  );
}

// ---------------- photos and papers ----------------
function FilesCard({ a, more, reload }) {
  const [kind, setKind] = useState('photo');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [urls, setUrls] = useState({});
  const files = more?.files || [];
  useEffect(() => {
    let alive = true;
    const paths = files.filter((x) => x.kind === 'photo').map((x) => x.storage_path);
    if (!paths.length) return undefined;
    Promise.all(paths.map((p) => sb.storage.from('assets').createSignedUrl(p, 3600).then(({ data }) => [p, data?.signedUrl])))
      .then((pairs) => alive && setUrls(Object.fromEntries(pairs.filter(([, u]) => u))));
    return () => { alive = false; };
  }, [files.map((x) => x.id).join()]); // eslint-disable-line react-hooks/exhaustive-deps
  const upload = async (list) => {
    setBusy(true); setErr('');
    try {
      for (const file of list) {
        const path = `${a.id}/${kind}-${Date.now()}-${file.name.replace(/[^\w.-]+/g, '_')}`;
        const { error } = await sb.storage.from('assets').upload(path, file, { contentType: file.type || 'application/octet-stream' });
        if (error) throw new Error(error.message);
        await q(sb.from('asset_files').insert({ asset_id: a.id, kind, storage_path: path, name: file.name }));
        if (kind === 'photo' && !a.photo_path) await must(sb.from('assets').update({ photo_path: path }).eq('id', a.id));
      }
      reload();
    } catch (e) { setErr(e.message); }
    setBusy(false);
  };
  const open = async (x) => { const { data } = await sb.storage.from('assets').createSignedUrl(x.storage_path, 300); if (data?.signedUrl) window.open(data.signedUrl, '_blank', 'noopener'); };
  const del = async (x) => { if (!window.confirm('Delete this file?')) return; await must(sb.from('asset_files').delete().eq('id', x.id)); await sb.storage.from('assets').remove([x.storage_path]); reload(); };
  const photos = files.filter((x) => x.kind === 'photo');
  const papers = files.filter((x) => x.kind !== 'photo');
  return (
    <div className="card">
      <h2 style={{ marginTop: 0 }}>Photos and papers</h2>
      {photos.length > 0 && <div className="photogrid">{photos.map((x) => (
        <figure key={x.id} style={{ margin: 0 }}>{urls[x.storage_path] ? <img src={urls[x.storage_path]} alt={x.name || a.name} style={{ width: '100%', aspectRatio: '4/3', objectFit: 'cover' }} /> : <div className="muted small">…</div>}
          <figcaption className="small"><button className="link small" onClick={() => del(x)}>delete</button></figcaption></figure>))}</div>}
      {papers.map((x) => (
        <div key={x.id} className="spread small" style={{ padding: '4px 0', borderBottom: '1px solid var(--line)' }}>
          <span><strong>{label(FILE_KINDS, x.kind)}</strong> · <button className="link small" onClick={() => open(x)}>{x.name || 'open'}</button></span>
          <button className="link small" onClick={() => del(x)}>delete</button>
        </div>))}
      {!files.length && <p className="small muted" style={{ marginTop: 0 }}>Add photos, the title, registration, insurance card, manual or warranty.</p>}
      <div className="row" style={{ marginTop: 10 }}>
        <Field id="fl-kind" l="What is it"><select id="fl-kind" value={kind} onChange={(e) => setKind(e.target.value)}>{FILE_KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
        <Field id="fl-file" l={busy ? 'Uploading…' : 'Add files'}><input id="fl-file" type="file" multiple accept={kind === 'photo' ? 'image/*' : 'image/*,application/pdf'} disabled={busy} onChange={(e) => { const l = [...e.target.files]; e.target.value = ''; if (l.length) upload(l); }} /></Field>
      </div>
      {err && <div className="err">{err}</div>}
    </div>
  );
}

function VehicleTrips({ a, more }) {
  const trips = more?.trips || [];
  const miles = round2(trips.reduce((t, m) => t + Number(m.miles || 0), 0));
  return (
    <div className="card">
      <h2 style={{ marginTop: 0 }}>Trips logged</h2>
      {!trips.length ? <p className="small muted" style={{ margin: 0 }}>Trips employees log in this vehicle show here and move the odometer forward.</p> : (<>
        <p className="small muted" style={{ marginTop: 0 }}>{miles.toLocaleString('en-US')} miles over the last {trips.length} trips.</p>
        {trips.slice(0, 15).map((m) => (
          <div key={m.id} className="small" style={{ padding: '3px 0', borderBottom: '1px solid var(--line)' }}>
            {fmtDate(m.trip_date)} · <strong>{m.who || '—'}</strong> · {Number(m.miles)} mi{m.requests ? <> · <a href={`#/project/${m.requests.id}?tab=equipment`}>Job #{m.requests.number}</a></> : null}{m.purpose ? ` · ${m.purpose}` : ''}
          </div>))}
      </>)}
    </div>
  );
}

// ---------------- mileage (office) ----------------
function MileageAdmin({ d, reload }) {
  const [logs, setLogs] = useState(null);
  const [vehicles, setVehicles] = useState([]);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [rate, setRate] = useState(String(d.settings.mileage_rate ?? IRS_RATE_2026));
  const [note, setNote] = useState(d.settings.mileage_rate_note || '');
  const [who, setWho] = useState('');
  const [month, setMonth] = useState(today().slice(0, 7));
  const [logging, setLogging] = useState(false);
  const load = async () => {
    try {
      const [l, v] = await Promise.all([
        q(sb.from('mileage_logs').select('*, requests(id, number), employee_vehicles(year, make, model, plate), assets(name)').order('trip_date', { ascending: false }).limit(1000)),
        q(sb.from('employee_vehicles').select('*').order('created_at')),
      ]);
      setLogs(l); setVehicles(v);
    } catch (e) { setErr(e.message); }
  };
  useEffect(() => { load(); }, []);
  const saveRate = async () => {
    const r = num(rate);
    if (r == null || r <= 0 || r > 5) return setErr('Type the rate in dollars per mile, like 0.725.');
    setErr('');
    const { error } = await sb.from('asset_settings').update({ mileage_rate: r, mileage_rate_note: note.trim() || null, updated_at: new Date().toISOString() }).eq('id', 1);
    if (error) return setErr(error.message);
    setMsg('Rate saved. New trips use it; trips already logged keep the rate they were logged at.'); reload();
  };
  const decide = async (m, status) => {
    const note2 = status === 'rejected' ? window.prompt('Why? (they will see this)') : null;
    if (status === 'rejected' && note2 === null) return;
    const { error } = await sb.from('mileage_logs').update({ status, decided_at: new Date().toISOString(), decided_note: note2 || null }).eq('id', m.id);
    if (error) setErr(error.message); else load();
  };
  const approveAll = async (rows) => {
    const { error } = await sb.from('mileage_logs').update({ status: 'approved', decided_at: new Date().toISOString() }).in('id', rows.map((m) => m.id));
    if (error) setErr(error.message); else { setMsg(`${rows.length} trip${rows.length === 1 ? '' : 's'} approved. They'll be added to the next pay run.`); load(); }
  };
  const all = logs || [];
  const waiting = all.filter((m) => m.status === 'submitted');
  const shown = all.filter((m) => (!who || m.employee_id === who) && (!month || m.trip_date.startsWith(month)));
  const sum = (rows, k) => round2(rows.reduce((t, m) => t + Number(m[k] || 0), 0));
  const unpaid = all.filter((m) => m.status === 'approved' && !m.pay_stub_id && Number(m.amount) > 0);
  const people = d.people;
  const nameOf = (eid) => people.find((p) => p.id === eid)?.name || '—';
  const months = [...new Set([today().slice(0, 7), ...all.map((m) => m.trip_date.slice(0, 7))])].sort().reverse();
  return (<>
    <div className="tiles">
      <div className="tile"><span className="tnum">${Number(d.settings.mileage_rate ?? IRS_RATE_2026).toFixed(3).replace(/0$/, '')}</span><span className="tcap">Per mile</span></div>
      <div className={'tile' + (waiting.length ? ' dark' : '')}><span className="tnum">{waiting.length}</span><span className="tcap">Waiting for approval</span></div>
      <div className="tile"><span className="tnum">{money0(sum(unpaid, 'amount'))}</span><span className="tcap">Approved, not paid back yet</span></div>
      <div className="tile"><span className="tnum">{sum(all.filter((m) => m.trip_date.startsWith(today().slice(0, 4)) && m.status !== 'rejected'), 'miles').toLocaleString('en-US')}</span><span className="tcap">Miles this year</span></div>
    </div>
    {err && <div className="err">{err}</div>}
    {msg && <div className="ok">{msg}</div>}
    {waiting.length > 0 && <div className="card" data-testid="mileage-waiting">
      <div className="spread"><h2 style={{ margin: 0 }}>Waiting for approval</h2><button className="btn sm" onClick={() => approveAll(waiting)}>Approve all {waiting.length}</button></div>
      <TripTable rows={waiting} nameOf={nameOf} onDecide={decide} />
    </div>}
    <div className="card">
      <div className="spread"><h2 style={{ margin: 0 }}>All trips</h2>{!logging && <button className="btn sm alt" onClick={() => setLogging(true)}>Log a trip for someone</button>}</div>
      {logging && <TripForm people={people} vehicles={vehicles} office onDone={() => { setLogging(false); load(); }} onCancel={() => setLogging(false)} rate={d.settings.mileage_rate} />}
      <div className="row" style={{ marginTop: 10 }}>
        <Field id="ml-who" l="Employee"><select id="ml-who" value={who} onChange={(e) => setWho(e.target.value)}><option value="">Everyone</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
        <Field id="ml-month" l="Month"><select id="ml-month" value={month} onChange={(e) => setMonth(e.target.value)}><option value="">All</option>{months.map((m) => <option key={m} value={m}>{new Date(m + '-15T12:00').toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}</option>)}</select></Field>
      </div>
      {logs == null ? <p>Loading…</p> : !shown.length ? <p className="small muted">No trips for that pick.</p> : (<>
        <p className="small"><strong>{sum(shown.filter((m) => m.status !== 'rejected'), 'miles').toLocaleString('en-US')} miles</strong> · {fmt$(sum(shown.filter((m) => m.status === 'approved'), 'amount'))} approved</p>
        <TripTable rows={shown} nameOf={nameOf} onDecide={decide} />
      </>)}
    </div>
    <div className="card">
      <h2 style={{ marginTop: 0 }}>Mileage rate</h2>
      <p className="small muted" style={{ marginTop: 0 }}>What you pay back per mile when someone drives their own vehicle for work. The IRS business rate for 2026 is 72.5 cents a mile (IRS notice 2026-10). Paying at or under the IRS rate keeps it tax-free for the employee.</p>
      <div className="row">
        <Field id="ml-rate" l="Dollars per mile"><input id="ml-rate" inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} /></Field>
        <Field id="ml-note" l="Note" wide><input id="ml-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="IRS 2026 business rate" /></Field>
      </div>
      <div className="btns"><button className="btn sm" onClick={saveRate}>Save rate</button></div>
    </div>
    <div className="card">
      <h2 style={{ marginTop: 0 }}>Employees' own vehicles</h2>
      {!vehicles.length ? <p className="small muted" style={{ margin: 0 }}>Employees add their vehicle from their own page. You can also add one from their file under HR.</p> : vehicles.map((v) => (
        <div key={v.id} className="spread small" style={{ padding: '4px 0', borderBottom: '1px solid var(--line)' }}>
          <span><strong>{nameOf(v.employee_id)}</strong> · {vehicleTitle(v) || 'Vehicle'}{v.active ? '' : ' (not used any more)'}</span>
          <span className={v.insurance_expires && v.insurance_expires < today() ? 'badge urgent' : 'muted'}>{v.insurance_company ? `${v.insurance_company}${v.insurance_expires ? ' · ins. to ' + fmtDate(v.insurance_expires) : ''}` : 'No insurance on file'}</span>
        </div>))}
    </div>
  </>);
}

function TripTable({ rows, nameOf, onDecide, mine }) {
  return (
    <table className="items stack" style={{ marginTop: 10 }}>
      <thead><tr><th>Date</th><th>Trip</th>{!mine && <th>Who</th>}<th>Miles</th><th>Status</th><th className="num">Amount</th></tr></thead>
      <tbody>{rows.map((m) => (
        <tr key={m.id}>
          <td data-l="Date">{fmtDate(m.trip_date)}</td>
          <td data-l="Description">{[m.from_place, m.to_place].filter(Boolean).join(' → ') || m.purpose || 'Trip'}{m.round_trip ? ' (round trip)' : ''}
            <div className="small muted">{[m.requests ? `Job #${m.requests.number}` : null, m.from_place || m.to_place ? m.purpose : null, m.assets ? `Company: ${m.assets.name}` : m.employee_vehicles ? vehicleTitle(m.employee_vehicles) : null].filter(Boolean).join(' · ')}</div></td>
          {!mine && <td data-l="Who">{m.who || nameOf(m.employee_id)}</td>}
          <td data-l="Miles">{Number(m.miles)}</td>
          <td data-l="Status">{m.status === 'submitted' ? (onDecide ? <span className="btns" style={{ margin: 0 }}><button className="btn sm" onClick={() => onDecide(m, 'approved')}>Approve</button><button className="btn sm alt" onClick={() => onDecide(m, 'rejected')}>Turn down</button></span> : <span className="badge">Waiting</span>)
            : m.status === 'rejected' ? <><span className="badge urgent">Turned down</span>{m.decided_note ? <div className="small muted">{m.decided_note}</div> : null}</>
              : <span className="badge solid">{m.pay_stub_id ? 'On a pay run' : m.asset_id ? 'Logged' : 'Approved'}</span>}</td>
          <td data-l="Amount" className="num">{m.asset_id ? '—' : fmt$(m.amount)}</td>
        </tr>))}</tbody>
    </table>
  );
}

// The trip form, for an employee (their vehicles, their jobs) or the office (anyone).
function TripForm({ people = [], vehicles = [], companyVehicles = [], jobs = [], employeeId, office, rate, onDone, onCancel }) {
  const mineV = (eid) => vehicles.filter((v) => v.employee_id === eid && v.active !== false);
  const [f, setF] = useState(() => {
    const eid = employeeId || '';
    const v = mineV(eid)[0];
    return { employee_id: eid, car: v ? 'v:' + v.id : companyVehicles[0] ? 'a:' + companyVehicles[0].id : '', trip_date: today(), from_place: '', to_place: '', request_id: '', purpose: '', how: 'miles', miles: '', odometer_start: '', odometer_end: '', round_trip: false };
  });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const cars = [...mineV(f.employee_id).map((v) => ['v:' + v.id, vehicleTitle(v) || 'My vehicle']), ...companyVehicles.map((a) => ['a:' + a.id, `Company: ${a.name}`])];
  const miles = f.how === 'odometer' ? (num(f.odometer_end) - num(f.odometer_start)) : (num(f.miles) || 0) * (f.round_trip ? 2 : 1);
  const company = f.car.startsWith('a:');
  const save = async () => {
    if (!f.employee_id) return setErr('Pick who drove.');
    if (!(miles > 0)) return setErr(f.how === 'odometer' ? 'The ending odometer has to be more than the starting one.' : 'Type how many miles.');
    if (!f.request_id && !f.purpose.trim()) return setErr('Pick the job, or say what the trip was for.');
    setBusy(true); setErr('');
    const row = { employee_id: f.employee_id, vehicle_id: f.car.startsWith('v:') ? f.car.slice(2) : null, asset_id: company ? f.car.slice(2) : null, request_id: f.request_id || null,
      trip_date: f.trip_date, from_place: f.from_place.trim() || null, to_place: f.to_place.trim() || null, purpose: f.purpose.trim() || null, round_trip: f.how === 'miles' && f.round_trip,
      odometer_start: f.how === 'odometer' ? num(f.odometer_start) : null, odometer_end: f.how === 'odometer' ? num(f.odometer_end) : null, miles: round2(miles) };
    if (office) row.who = people.find((p) => p.id === f.employee_id)?.name || null;
    const { error } = await sb.from('mileage_logs').insert(row);
    setBusy(false);
    if (error) return setErr(error.message);
    onDone();
  };
  return (
    <div className="card soft" style={{ marginTop: 10 }} data-testid="trip-form">
      <div className="row">
        {office && <Field id="tp-who" l="Who drove"><select id="tp-who" value={f.employee_id} onChange={(e) => { const v = mineV(e.target.value)[0]; setF({ ...f, employee_id: e.target.value, car: v ? 'v:' + v.id : '' }); }}><option value="">Pick a person</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>}
        <Field id="tp-date" l="Date"><input id="tp-date" type="date" value={f.trip_date} max={today()} onChange={set('trip_date')} /></Field>
        <Field id="tp-car" l="Vehicle"><select id="tp-car" value={f.car} onChange={set('car')}>{!cars.length && <option value="">No vehicle on file</option>}{cars.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
      </div>
      <div className="row">
        <Field id="tp-from" l="From"><input id="tp-from" value={f.from_place} onChange={set('from_place')} placeholder="Shop, home, Lowe's" /></Field>
        <Field id="tp-to" l="To"><input id="tp-to" value={f.to_place} onChange={set('to_place')} placeholder="Job address" /></Field>
        {jobs.length > 0 && <Field id="tp-job" l="Job"><select id="tp-job" value={f.request_id} onChange={set('request_id')}><option value="">No job</option>{jobs.map((j) => <option key={j.id} value={j.id}>#{j.number} {j.customer || ''}{j.address ? ` · ${j.address}` : ''}</option>)}</select></Field>}
      </div>
      <Field id="tp-purpose" l="What for"><input id="tp-purpose" value={f.purpose} onChange={set('purpose')} placeholder="Supply run, estimate visit…" /></Field>
      <div className="btns" role="radiogroup" aria-label="How to count the miles">
        <button type="button" role="radio" aria-checked={f.how === 'miles'} className={'btn sm' + (f.how === 'miles' ? '' : ' alt')} onClick={() => setF({ ...f, how: 'miles' })}>Type the miles</button>
        <button type="button" role="radio" aria-checked={f.how === 'odometer'} className={'btn sm' + (f.how === 'odometer' ? '' : ' alt')} onClick={() => setF({ ...f, how: 'odometer' })}>Odometer start and end</button>
      </div>
      {f.how === 'miles' ? (
        <div className="row">
          <Field id="tp-miles" l="Miles"><input id="tp-miles" inputMode="decimal" value={f.miles} onChange={set('miles')} /></Field>
          <div style={{ flex: '0 0 auto' }}><label className="check"><input type="checkbox" checked={f.round_trip} onChange={set('round_trip')} /> Round trip (double it)</label></div>
        </div>) : (
        <div className="row">
          <Field id="tp-ostart" l="Odometer at start"><input id="tp-ostart" inputMode="decimal" value={f.odometer_start} onChange={set('odometer_start')} /></Field>
          <Field id="tp-oend" l="Odometer at end"><input id="tp-oend" inputMode="decimal" value={f.odometer_end} onChange={set('odometer_end')} /></Field>
        </div>)}
      <p className="small" style={{ marginBottom: 0 }} data-testid="trip-total">{miles > 0 ? <><strong>{round2(miles)} miles</strong>{company ? ' · company vehicle, nothing to pay back' : ` × $${Number(rate ?? IRS_RATE_2026)} = ${fmt$(miles * Number(rate ?? IRS_RATE_2026))} to pay back once approved`}</> : ' '}</p>
      {err && <div className="err">{err}</div>}
      <div className="btns"><button className="btn sm" disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save trip'}</button>{onCancel && <button className="btn sm alt" onClick={onCancel}>Cancel</button>}</div>
    </div>
  );
}

// ---------------- vehicles (shared by the employee page and the HR file) ----------------
function VehicleForm({ employeeId, row, onDone, onCancel }) {
  const KEYS = ['year', 'make', 'model', 'color', 'plate', 'plate_state', 'insurance_company', 'insurance_policy', 'insurance_expires'];
  const [f, setF] = useState(() => Object.fromEntries(KEYS.map((k) => [k, row?.[k] ?? ''])));
  const [err, setErr] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const inp = (k, l, p = {}) => <Field id={`vf-${k}`} l={l}><input id={`vf-${k}`} value={f[k]} onChange={set(k)} {...p} /></Field>;
  const save = async () => {
    if (!f.make.trim() && !f.model.trim()) return setErr('Type at least the make and model.');
    const rec = Object.fromEntries(KEYS.map((k) => [k, k === 'year' ? num(f[k]) : String(f[k]).trim() || null]));
    const { error } = row ? await sb.from('employee_vehicles').update(rec).eq('id', row.id) : await sb.from('employee_vehicles').insert({ ...rec, employee_id: employeeId });
    if (error) return setErr(error.message);
    onDone();
  };
  return (
    <div className="card soft" style={{ marginTop: 10 }} data-testid="vehicle-form">
      <div className="row">{inp('year', 'Year', { inputMode: 'numeric' })}{inp('make', 'Make', { placeholder: 'Ford' })}{inp('model', 'Model', { placeholder: 'F-150' })}{inp('color', 'Color')}</div>
      <div className="row">{inp('plate', 'Plate')}{inp('plate_state', 'State', { placeholder: 'SC' })}</div>
      <div className="row">{inp('insurance_company', 'Insurance company')}{inp('insurance_policy', 'Policy #')}{inp('insurance_expires', 'Insurance good until', { type: 'date' })}</div>
      {err && <div className="err">{err}</div>}
      <div className="btns"><button className="btn sm" onClick={save}>{row ? 'Save vehicle' : 'Add vehicle'}</button><button className="btn sm alt" onClick={onCancel}>Cancel</button></div>
    </div>
  );
}

function VehicleList({ vehicles, employeeId, reload }) {
  const [editing, setEditing] = useState(null); // 'new' | vehicle id
  const retire = async (v) => { await must(sb.from('employee_vehicles').update({ active: !v.active }).eq('id', v.id)); reload(); };
  return (<>
    {vehicles.map((v) => editing === v.id ? <VehicleForm key={v.id} employeeId={employeeId} row={v} onDone={() => { setEditing(null); reload(); }} onCancel={() => setEditing(null)} /> : (
      <div key={v.id} className="spread small" style={{ padding: '4px 0', borderBottom: '1px solid var(--line)' }}>
        <span><strong>{vehicleTitle(v) || 'Vehicle'}</strong>{v.active ? '' : ' (not used any more)'}<div className="muted">{v.insurance_company ? `${v.insurance_company}${v.insurance_policy ? ' #' + v.insurance_policy : ''}${v.insurance_expires ? ' · good until ' + fmtDate(v.insurance_expires) : ''}` : 'No insurance on file'}</div></span>
        <span><button className="link small" onClick={() => setEditing(v.id)}>edit</button> <button className="link small" onClick={() => retire(v)}>{v.active ? 'stop using' : 'use again'}</button></span>
      </div>))}
    {editing === 'new' ? <VehicleForm employeeId={employeeId} onDone={() => { setEditing(null); reload(); }} onCancel={() => setEditing(null)} />
      : <div className="btns"><button className="btn sm alt" onClick={() => setEditing('new')}>{vehicles.length ? 'Add another vehicle' : 'Add my vehicle'}</button></div>}
  </>);
}

// On the employee's own page: their vehicle(s), the company gear they have, and their mileage.
export function MyVehicles() {
  const [d, setD] = useState(null);
  const [logging, setLogging] = useState(false);
  const load = async () => {
    try {
      const { data: eid, error: e1 } = await sb.rpc('my_employee_id');
      if (e1 || !eid) return setD({ none: true });
      const [vehicles, trips, gear, jobs, settings] = await Promise.all([
        q(sb.from('employee_vehicles').select('*').eq('employee_id', eid).order('created_at')),
        q(sb.from('mileage_logs').select('*, requests(id, number), employee_vehicles(year, make, model, plate), assets(name)').eq('employee_id', eid).order('trip_date', { ascending: false }).limit(60)),
        sb.rpc('my_assets').then(({ data, error }) => (error ? [] : data || [])),
        sb.rpc('my_jobs').then(({ data, error }) => (error ? [] : data || [])),
        sb.from('asset_settings').select('mileage_rate').then(({ data }) => (data || [])[0] || {}),
      ]);
      setD({ eid, vehicles, trips, gear, jobs, rate: settings.mileage_rate ?? IRS_RATE_2026 });
    } catch (e) { setD(missingSetup(e.message) ? { none: true } : { error: e.message }); }
  };
  useEffect(() => { load(); }, []);
  if (!d || d.none) return null;
  if (d.error) return <div className="err">{d.error}</div>;
  const month = today().slice(0, 7);
  const thisMonth = d.trips.filter((m) => m.trip_date.startsWith(month) && m.status !== 'rejected');
  const owed = round2(d.trips.filter((m) => ['submitted', 'approved'].includes(m.status) && !m.pay_stub_id).reduce((t, m) => t + Number(m.amount || 0), 0));
  const companyVehicles = d.gear.filter((g) => g.kind === 'vehicle');
  const jobs = (Array.isArray(d.jobs) ? d.jobs : []).map((j) => ({ id: j.id, number: j.number, customer: j.customer, address: j.address }));
  const del = async (m) => {
    if (m.pay_stub_id) return window.alert('This trip was already paid on a pay stub, so it can\'t be deleted. Ask the office to fix it.');
    if (!window.confirm(`Delete the ${m.miles ?? ''} mile trip on ${fmtDate(m.trip_date)}?`)) return;
    await must(sb.from('mileage_logs').delete().eq('id', m.id)); load();
  };
  return (<>
    {d.gear.length > 0 && <div className="card" id="my-gear">
      <h2 style={{ marginTop: 0 }}>Company gear I have</h2>
      {d.gear.map((g) => <div key={g.id} className="small" style={{ padding: '3px 0' }}><strong>{g.name}</strong>{g.plate ? ` · ${g.plate}` : g.asset_tag ? ` · ${g.asset_tag}` : ''}{g.job_number ? ` · job #${g.job_number}` : ''}{g.due_back ? ` · back by ${fmtDate(g.due_back)}` : g.assigned ? ' · yours to keep' : ''}</div>)}
    </div>}
    <div className="card" id="my-mileage">
      <div className="spread"><h2 style={{ margin: 0 }}>My vehicle and mileage</h2>{!logging && (d.vehicles.some((v) => v.active) || companyVehicles.length) ? <button className="btn sm" onClick={() => setLogging(true)}>Log a trip</button> : null}</div>
      <p className="small muted">Driving your own vehicle for work (supply runs, between jobs) gets paid back at ${Number(d.rate)} a mile once the office approves it, on your next paycheck. Your normal drive from home to the first job and back doesn't count.</p>
      <VehicleList vehicles={d.vehicles} employeeId={d.eid} reload={load} />
      {logging && <TripForm vehicles={d.vehicles} companyVehicles={companyVehicles} jobs={jobs} employeeId={d.eid} rate={d.rate} onDone={() => { setLogging(false); load(); }} onCancel={() => setLogging(false)} />}
      {d.trips.length > 0 && (<>
        <p className="small" style={{ marginBottom: 0 }}><strong>{round2(thisMonth.reduce((t, m) => t + Number(m.miles), 0))} miles this month</strong> · {fmt$(owed)} waiting to be paid back</p>
        <TripTable rows={d.trips.slice(0, 20)} mine />
        {d.trips.some((m) => m.status === 'submitted') && <p className="small muted">You can delete a trip until the office approves it: {d.trips.filter((m) => m.status === 'submitted').slice(0, 5).map((m) => <button key={m.id} className="link small" onClick={() => del(m)} style={{ marginRight: 8 }}>delete {fmtDate(m.trip_date)} ({Number(m.miles)} mi)</button>)}</p>}
      </>)}
    </div>
  </>);
}

// In an employee's HR file: their vehicles and recent mileage, for the office.
export function EmployeeVehicles({ employeeId }) {
  const [d, setD] = useState(null);
  const load = async () => {
    try {
      const [vehicles, trips] = await Promise.all([
        q(sb.from('employee_vehicles').select('*').eq('employee_id', employeeId).order('created_at')),
        q(sb.from('mileage_logs').select('*, requests(id, number), employee_vehicles(year, make, model, plate), assets(name)').eq('employee_id', employeeId).order('trip_date', { ascending: false }).limit(20)),
      ]);
      setD({ vehicles, trips });
    } catch (e) { setD(missingSetup(e.message) ? null : { error: e.message }); }
  };
  useEffect(() => { load(); }, [employeeId]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!d) return null;
  if (d.error) return <div className="err">{d.error}</div>;
  const ytd = round2(d.trips.filter((m) => m.trip_date.startsWith(today().slice(0, 4)) && m.status === 'approved').reduce((t, m) => t + Number(m.amount || 0), 0));
  return (
    <div className="card">
      <div className="spread"><h2 style={{ margin: 0 }}>Vehicles and mileage</h2><a className="btn sm alt" href="#/assets/mileage">All mileage</a></div>
      <VehicleList vehicles={d.vehicles} employeeId={employeeId} reload={load} />
      {d.trips.length > 0 && <><p className="small" style={{ marginBottom: 0 }}>{fmt$(ytd)} approved this year (last {d.trips.length} trips below).</p><TripTable rows={d.trips} mine /></>}
    </div>
  );
}

// ---------------- project dashboard: equipment, vehicles and mileage on one job ----------------
export function useJobAssets(requestId) {
  const [d, setD] = useState({ checkouts: [], mileage: [], ready: false });
  const load = async () => {
    const [c, m] = await Promise.all([
      sb.from('asset_checkouts').select('*, assets(id, name, kind, day_rate, asset_tag, plate)').eq('request_id', requestId).order('out_on', { ascending: false }),
      sb.from('mileage_logs').select('*').eq('request_id', requestId).order('trip_date', { ascending: false }),
    ]);
    setD({ checkouts: c.error ? [] : c.data || [], mileage: m.error ? [] : m.data || [], ready: true, missing: !!(c.error && missingSetup(c.error.message)) });
  };
  useEffect(() => { load(); }, [requestId]); // eslint-disable-line react-hooks/exhaustive-deps
  return [d, load];
}

export function ProjectEquipment({ req, ja, reload, people = [] }) {
  const [assets, setAssets] = useState(null);
  const [f, setF] = useState(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    if (!f || assets) return;
    Promise.all([
      sb.from('assets').select('id, name, kind, day_rate, asset_tag, plate, status').not('status', 'in', '(sold,retired,lost)').order('name'),
      sb.from('asset_checkouts').select('asset_id, who, request_id').is('returned_on', null),
    ]).then(([a, o]) => setAssets((a.data || []).map((x) => ({ ...x, out: (o.data || []).find((c) => c.asset_id === x.id) }))));
  }, [f]); // eslint-disable-line react-hooks/exhaustive-deps
  if (ja.missing) return <div className="card soft"><h2 style={{ marginTop: 0 }}>Equipment</h2><p style={{ margin: 0 }}>The database setup for assets hasn't been run yet. Once it is, equipment and vehicles can be put on this job.</p></div>;
  const costs = jobAssetCosts(ja.checkouts, ja.mileage);
  const crew = (req.project_crew || []).filter((m) => m.employee_id);
  const assign = async () => {
    const a = (assets || []).find((x) => x.id === f.asset_id);
    if (!a) return setErr('Pick the equipment or vehicle.');
    setErr('');
    if (a.out?.request_id === req.id) return setErr(`${a.name} is already on this job.`);
    if (a.out) {
      if (!window.confirm(`${a.name} is checked out${a.out.who ? ' to ' + a.out.who : ''}. Check it in there and move it to this job?`)) return;
      const { error: e1 } = await sb.from('asset_checkouts').update({ returned_on: f.out_on }).eq('asset_id', a.id).is('returned_on', null);
      if (e1) return setErr(e1.message);
    }
    const emp = crew.find((m) => m.employee_id === f.employee_id) || people.find((p) => p.id === f.employee_id);
    const { error } = await sb.from('asset_checkouts').insert({ asset_id: a.id, request_id: req.id, employee_id: f.employee_id || null, who: emp?.name || null, out_on: f.out_on, due_back: f.due_back || null });
    if (error) return setErr(error.message);
    await sb.from('activity').insert({ request_id: req.id, actor: 'owner', event: 'Equipment assigned', detail: a.name });
    setF(null); setAssets(null); reload();
  };
  const back = async (c) => { await must(sb.from('asset_checkouts').update({ returned_on: today() }).eq('id', c.id)); reload(); };
  const open = ja.checkouts.filter((c) => !c.returned_on);
  const done = ja.checkouts.filter((c) => c.returned_on);
  const kinds = ['vehicle', 'equipment', 'tool'];
  return (
    <div className="pdgrid">
      <div>
        <div className="card" data-testid="job-equipment">
          <div className="spread"><h2 style={{ margin: 0 }}>Equipment and vehicles on this job</h2>{!f && <button className="btn sm" onClick={() => setF({ asset_id: '', employee_id: '', out_on: today(), due_back: '' })}>Assign equipment</button>}</div>
          {f && (
            <div className="card soft" style={{ marginTop: 10 }}>
              {!assets ? <p className="small">Loading…</p> : !assets.length ? <p className="small" style={{ margin: 0 }}>No equipment or vehicles yet. <a href="#/assets/equipment">Add them under Assets</a>.</p> : (<>
                <div className="row">
                  <Field id="pe-asset" l="What" wide><select id="pe-asset" value={f.asset_id} onChange={(e) => setF({ ...f, asset_id: e.target.value })}><option value="">Pick one</option>
                    {kinds.map((k) => { const l = assets.filter((a) => a.kind === k); return l.length ? <optgroup key={k} label={label(KINDS, k)}>{l.map((a) => <option key={a.id} value={a.id}>{a.name}{a.asset_tag ? ` (${a.asset_tag})` : ''}{a.out ? (a.out.request_id === req.id ? ' · already here' : ` · out${a.out.who ? ' with ' + a.out.who : ''}`) : ''}</option>)}</optgroup> : null; })}</select></Field>
                  <Field id="pe-who" l="Who is responsible"><select id="pe-who" value={f.employee_id} onChange={(e) => setF({ ...f, employee_id: e.target.value })}><option value="">Nobody in particular</option>{(crew.length ? crew.map((m) => ({ id: m.employee_id, name: m.name })) : people).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
                </div>
                <div className="row">
                  <Field id="pe-out" l="From"><input id="pe-out" type="date" value={f.out_on} onChange={(e) => setF({ ...f, out_on: e.target.value })} /></Field>
                  <Field id="pe-due" l="Until (planned)"><input id="pe-due" type="date" value={f.due_back} onChange={(e) => setF({ ...f, due_back: e.target.value })} /></Field>
                </div>
              </>)}
              {err && <div className="err">{err}</div>}
              <div className="btns"><button className="btn sm" disabled={!assets?.length} onClick={assign}>Assign to this job</button><button className="btn sm alt" onClick={() => setF(null)}>Cancel</button></div>
            </div>)}
          {!ja.checkouts.length && !f && <p className="small muted">Nothing assigned yet. Assign the truck, trailer, lift or tools going to this job, so everyone knows where they are and the job carries their cost.</p>}
          {[...open, ...done].map((c) => (
            <div key={c.id} className="spread small" style={{ padding: '5px 0', borderBottom: '1px solid var(--line)' }}>
              <span><a href={`#/assets/item/${c.asset_id}`}><strong>{c.assets?.name || 'Asset'}</strong></a> · {(KIND_ONE[c.assets?.kind] || '').replace(/^./, (x) => x.toUpperCase())}{c.who ? ` · ${c.who}` : ''}
                <div className="muted">{fmtDate(c.out_on)}{c.returned_on ? ` to ${fmtDate(c.returned_on)}` : c.due_back ? ` · planned until ${fmtDate(c.due_back)}` : ' · still here'} · {checkoutDays(c)} day{checkoutDays(c) === 1 ? '' : 's'}{c.assets?.day_rate ? ` × ${fmt$(c.assets.day_rate)} = ${fmt$(checkoutDays(c) * Number(c.assets.day_rate))}` : ''}</div></span>
              {!c.returned_on && <button className="btn sm alt" onClick={() => back(c)}>Back from job</button>}
            </div>))}
        </div>
      </div>
      <div>
        <div className="card">
          <h2 style={{ marginTop: 0 }}>Equipment and mileage costs</h2>
          <table className="items fin"><tbody>
            <tr><td>Equipment and vehicles<div className="small muted">{costs.days} asset-day{costs.days === 1 ? '' : 's'} at each one's cost per day</div></td><td className="num">{fmt$(costs.equipment)}</td></tr>
            <tr><td>Mileage paid back<div className="small muted">{costs.miles} miles logged for this job</div></td><td className="num">{fmt$(costs.mileage)}</td></tr>
            <tr><td><strong>Total</strong></td><td className="num"><strong>{fmt$(costs.total)}</strong></td></tr>
          </tbody></table>
          <p className="small muted" style={{ marginBottom: 0 }}>This is part of the job's expected profit on the Overview. Set a "cost per day on a job" on each asset under Assets so its days count.</p>
        </div>
        {ja.mileage.length > 0 && <div className="card">
          <h2 style={{ marginTop: 0 }}>Trips for this job</h2>
          {ja.mileage.map((m) => <div key={m.id} className="small" style={{ padding: '3px 0', borderBottom: '1px solid var(--line)' }}>{fmtDate(m.trip_date)} · <strong>{m.who || '—'}</strong> · {Number(m.miles)} mi{m.asset_id ? ' (company vehicle)' : ` · ${fmt$(m.amount)}`}{m.status !== 'approved' ? ` · ${m.status === 'submitted' ? 'waiting' : 'turned down'}` : ''}</div>)}
        </div>}
      </div>
    </div>
  );
}
