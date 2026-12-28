// The office overview (the Today screen): a light "command center" with the money card, a live street map of
// every open job, what to do now, who is out on a job, small charts, and a tracker for one job at a time.
import React, { useEffect, useMemo, useState } from 'react';
import { sb, fmt$, STATUS_LABEL, FILTERS, jobHref } from './lib.js';
import { JobsMap } from './map.jsx';
import { CountUp } from './motion.jsx';
import { money, speedAndWins, week, STEPS, trackerFor, spotOf, crewNow } from './overview_calc.js';
import { clockWatch, clockLabel, lateLabel, minutesET, DEFAULT_FENCE_FEET, LATE_GRACE_MINUTES } from './clock_watch.js';
import { distanceLabel } from './hours_review.js';
import { bigProjects } from './division.js';

const PATH = {
  alert: 'M12 8v5M12 16.5v.5M10.3 3.9 2.4 17.6A2 2 0 0 0 4.1 20.6h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2',
  calendar: 'M5 6.5A1.5 1.5 0 0 1 6.5 5h11A1.5 1.5 0 0 1 19 6.5v12a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 18.5zM5 10h14M9 3.5V7M15 3.5V7',
  timer: 'M12 21a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM12 9v4l2.5 1.5M9.5 2.5h5',
  target: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 12h.01',
  money: 'M4 20h16M6 16v-4M10 16V8M14 16v-6M18 16V5',
};
const Ico = ({ name, size = 16 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={PATH[name]} /></svg>
);

export const COLORS = { now: '#e5484d', waiting: '#f59e0b', on: '#16a34a', scheduled: '#2747d8', other: '#64748b' };
const OPEN = FILTERS.find((f) => f[0] === 'open')[2];
const shortName = (n) => { const [f, l] = String(n || '').trim().split(/\s+/); return f ? `${f}${l ? ' ' + l[0] + '.' : ''}` : 'Client'; };
const fmtTime = (iso) => (iso ? new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : '');
const where = (r) => `${r.properties?.address || ''}${r.properties?.town ? ', ' + r.properties.town : ''}`;

// ---------- header: greeting, one-line status, live clock ----------
export function OverviewHead({ board, onCount, children, crumb = 'Overview', title = 'Today', booked = 'booked this week' }) {
  const [now, setNow] = useState(new Date());
  const [name, setName] = useState('');
  useEffect(() => { const id = setInterval(() => setNow(new Date()), 30000); return () => clearInterval(id); }, []);
  useEffect(() => {
    sb.auth.getUser().then(({ data }) => setName(String(data?.user?.user_metadata?.full_name || '').trim().split(' ')[0] || '')).catch(() => {});
  }, []);
  const h = now.getHours();
  const hello = h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
  return (
    <div className="ovhead">
      <div>
        <div className="ovcrumb">Office <span>›</span> {crumb} <span className="ovlive"><i />Live {fmtTime(now.toISOString())}</span></div>
        <h1>{title}</h1>
        <p className="ovhello">{hello}{name ? `, ${name}` : ''}. <b>{board.doNow.length}</b> to do now · <b>{onCount}</b> crew on the clock · <b>{board.coming.length}</b> {booked}</p>
      </div>
      {children}
    </div>
  );
}

// ---------- money card (medium) ----------
export function MoneyCard({ rows }) {
  const m = useMemo(() => money(rows), [rows]);
  const max = Math.max(...m.weeks, 1);
  const pts = m.weeks.map((v, i) => `${(i / 7) * 300},${56 - (v / max) * 46}`).join(' ');
  const change = m.lastWeek ? Math.round(((m.collected - m.lastWeek) / m.lastWeek) * 100) : null;
  return (
    <div className="ovcard ovmoney" style={{ gridArea: 'money' }}>
      <div className="ovk"><span>Money owed to you</span>{change != null && <span className="ovchg" title="Money collected this week compared with last week">{change >= 0 ? '↑' : '↓'} {Math.abs(change)}% vs last week</span>}</div>
      <div className="ovbig"><CountUp value={Math.round(m.owed)} format={(n) => fmt$(n).replace('.00', '')} /></div>
      <div className="ovsub">{m.unpaid ? `${m.unpaid} unpaid invoice${m.unpaid > 1 ? 's' : ''}${m.oldestDays != null ? ` · oldest ${m.oldestDays} day${m.oldestDays === 1 ? '' : 's'}` : ''}` : 'Nothing owed right now'}</div>
      <svg className="ovspark" viewBox="0 0 300 60" preserveAspectRatio="none" aria-label="Money collected each week, last 8 weeks">
        <polygon points={`0,60 ${pts} 300,60`} fill="rgba(255,255,255,.18)" />
        <polyline points={pts} fill="none" stroke="#fff" strokeWidth="2.5" strokeLinejoin="round" />
      </svg>
      <div className="ovrow">
        <div><b>{fmt$(m.billed).replace('.00', '')}</b>Billed this week</div>
        <div><b>{fmt$(m.collected).replace('.00', '')}</b>Collected this week</div>
      </div>
    </div>
  );
}

// ---------- two small cards: how fast estimates go out, and how many are won ----------
export function SpeedWin({ rows }) {
  const s = useMemo(() => speedAndWins(rows), [rows]);
  const top = Math.max(...s.recent, 2);
  const deg = s.winPct == null ? 0 : (s.winPct / 100) * 195;
  return (
    <div className="ovtwo" style={{ gridArea: 'two' }}>
      <div className="ovcard ovmini">
        <div className="ovlab"><Ico name="timer" size={14} /> Request → estimate</div>
        <div className="ovnum">{s.avgDays == null ? '—' : s.avgDays.toFixed(1)} <small>days</small></div>
        <div className="ovbars">{s.recent.length ? s.recent.map((d, i) => <i key={i} style={{ height: `${Math.max(8, (d / top) * 100)}%` }} title={`${d.toFixed(1)} days`} />) : <span className="ovft">No estimates sent yet</span>}</div>
        <div className="ovft">Last {s.recent.length || 0} estimates</div>
      </div>
      <div className="ovcard ovmini">
        <div className="ovlab"><Ico name="target" size={14} /> Estimates won</div>
        <svg className="ovring" width="76" height="76" viewBox="0 0 80 80" role="img" aria-label={`${s.winPct ?? 0}% of estimates signed`}>
          <circle cx="40" cy="40" r="31" fill="none" stroke="#e6e9f3" strokeWidth="9" />
          <circle cx="40" cy="40" r="31" fill="none" stroke="#2747d8" strokeWidth="9" strokeLinecap="round" strokeDasharray={`${deg} 195`} transform="rotate(-90 40 40)" />
          <text x="40" y="45" textAnchor="middle" fontSize="17" fontWeight="800" fill="#0d1020">{s.winPct == null ? '—' : s.winPct + '%'}</text>
        </svg>
        <div className="ovft" style={{ textAlign: 'center' }}>{s.signed} of {s.sent} · last 90 days</div>
      </div>
    </div>
  );
}

// ---------- the week ----------
export function WeekCard({ rows }) {
  const days = useMemo(() => week(rows), [rows]);
  const top = Math.max(...days.map((d) => d.count), 1);
  return (
    <div className="ovcard ovweek" style={{ gridArea: 'week' }}>
      <h3>This week</h3><div className="ovft">Jobs and estimate visits booked each day</div>
      <div className="ovdays">{days.map((d) => (
        <div key={d.label} className={d.today ? 'today' : ''}><span className="ovdn">{d.count || ''}</span><i style={{ height: `${d.count ? Math.max(10, (d.count / top) * 100) : 4}%` }} />{d.label}</div>))}</div>
    </div>
  );
}

// ---------- map with the three count chips on top ----------
export function MapCard({ rows, board, crew, tab, setTab, picked, setPicked }) {
  const kind = useMemo(() => {
    const k = {};
    for (const x of board.waiting) k[x.r.id] = 'waiting';
    for (const x of board.doNow) k[x.r.id] = 'now';
    for (const c of crew) if (c.state === 'on' && c.request_id) k[c.request_id] = 'on';
    return k;
  }, [board, crew]);
  const pins = useMemo(() => {
    const out = [];
    for (const r of rows) {
      if (!OPEN.includes(r.status)) continue;
      const s = spotOf(r);
      if (!s) continue;
      const k = kind[r.id] || (['scheduled', 'in_progress'].includes(r.status) ? 'scheduled' : 'other');
      const onSite = crew.find((c) => c.state === 'on' && c.request_id === r.id);
      const full = `#${r.number} ${r.big ? r.big.name : shortName(r.customers?.name)} · ${onSite ? onSite.name + ' on site' : STATUS_LABEL[r.status] || ''}`;
      // full labels only where they matter (to do now, crew on site, the tracked job); the rest show their number
      out.push({ id: r.id, ...s, color: COLORS[k], href: jobHref(r), selected: r.id === picked, title: full,
        label: r.id === picked || k === 'now' || k === 'on' ? full : `#${r.number}` });
    }
    for (const c of crew) if (c.state === 'driving' && c.lat != null && c.lng != null) {
      out.push({ id: 'crew-' + c.id, lat: Number(c.lat), lng: Number(c.lng), color: COLORS.scheduled, label: `${c.name} · ETA ${fmtTime(c.eta)}` });
    }
    return out;
  }, [rows, kind, crew, picked]);
  const placed = pins.filter((p) => !String(p.id).startsWith('crew-')).length;
  const open = rows.filter((r) => OPEN.includes(r.status)).length;
  const chip = (key, icon, cls, label, n, extra) => (
    <button type="button" className={'ovchip' + (tab === key ? ' on' : '')} onClick={() => setTab(key)} aria-pressed={tab === key}>
      <span className={'ovic ' + cls}><Ico name={icon} /></span><span><small>{label}</small><b><CountUp value={n} /></b>{extra && <em>{extra}</em>}</span>
    </button>);
  const nextDays = [...new Set(board.coming.map((c) => new Date(c.t).toLocaleDateString('en-US', { weekday: 'short' })))].slice(0, 2).join(', ');
  return (
    <div className="ovcard ovmapcard" style={{ gridArea: 'map' }}>
      <div className="ovchips">
        {chip('now', 'alert', 'r', 'Do now', board.doNow.length)}
        {chip('waiting', 'clock', '', 'Waiting on others', board.waiting.length)}
        {chip('coming', 'calendar', 'g', 'Next 7 days', board.coming.length, nextDays)}
      </div>
      <JobsMap pins={pins} height="100%" onPick={(p) => { if (!String(p.id).startsWith('crew-')) setPicked(p.id); }} />
      <div className="ovmapfoot">
        <div className="ovmaptitle"><b>Job map · live</b>{placed < open ? `${placed} of ${open} open jobs have a map spot. Tap a pin to track it.` : 'Tap a pin to track that job below.'}</div>
        <div className="ovlegend"><span><i style={{ background: COLORS.now }} />Do now</span><span><i style={{ background: COLORS.waiting }} />Waiting</span><span><i style={{ background: COLORS.on }} />Crew on site</span><span><i style={{ background: COLORS.scheduled }} />Scheduled</span></div>
      </div>
    </div>
  );
}

// ---------- right column: what to do (tabs), crew ----------
// href on an entry opens that part of a project; without one the job itself opens.
export function DoPanel({ board, tab, setTab }) {
  const lists = {
    now: board.doNow.map(({ r, what, btn, href, urgent }) => ({ key: r.id + what, r, what, href, sub: `#${r.number} · ${r.customers?.name || ''}${r.properties?.town ? ' · ' + r.properties.town : ''}`, btn, color: COLORS.now, urgent, emergency: /emergency/i.test(r.urgency || '') })),
    waiting: board.waiting.map(({ r, what, href }) => ({ key: r.id + what, r, what, href, sub: `#${r.number} · ${r.customers?.name || ''} · ${where(r)}`, color: COLORS.waiting })),
    coming: board.coming.map((c, k) => ({ key: k, r: c.r, href: c.href, what: c.when, sub: `${c.label} · #${c.r.number} ${c.r.customers?.name || ''} · ${where(c.r)}`, color: COLORS.scheduled })),
  };
  const empty = { now: "You're all caught up.", waiting: 'Nothing waiting.', coming: 'Nothing scheduled this week.' };
  const list = lists[tab];
  return (
    <div className="ovcard ovdo" style={{ gridArea: 'do' }} id="do">
      <div className="ovhd"><h2>{tab === 'now' ? 'Do now' : tab === 'waiting' ? 'Waiting on others' : 'Next 7 days'}</h2>
        <div className="ovtabs" role="tablist">
          {[['now', 'Do now', board.doNow.length], ['waiting', 'Waiting', board.waiting.length], ['coming', 'Week', board.coming.length]].map(([k, l, n]) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l} {n}</button>))}
        </div></div>
      <div className="ovlist">
        {!list.length && <div className="ovempty">{empty[tab]}</div>}
        {list.map((x) => (
          <a key={x.key} className="ovjob" href={x.href || jobHref(x.r)}>
            <span className="ovst" style={{ background: x.emergency ? COLORS.now : x.urgent === false ? COLORS.waiting : x.color }} />
            <span className="ovtx"><b>{x.what}{x.emergency && <span className="ovem">Emergency</span>}</b><span>{x.sub}</span></span>
            {x.btn && <span className="ovgo">{x.btn} →</span>}
          </a>))}
      </div>
    </div>
  );
}

const CREW_TAG = { on: ['On site', 'on'], driving: ['On the way', 'drv'], off: ['Not clocked in', 'off'] };
export function CrewCard({ crew, ready, rows }) {
  const num = (id) => rows.find((r) => r.id === id);
  const onCount = crew.filter((c) => c.state === 'on').length;
  return (
    <div className="ovcard ovcrew" style={{ gridArea: 'crew' }}>
      <div className="ovhd"><h2>Crew right now</h2><span className="ovft">{ready ? `Clocked in ${onCount} of ${crew.length}` : ''}</span></div>
      {!ready && <div className="ovempty">Loading…</div>}
      {ready && !crew.length && <div className="ovempty">No crew yet. Add people under <a href="#/hr">HR</a>.</div>}
      {crew.slice(0, 6).map((c) => {
        const r = c.request_id && num(c.request_id);
        const line = c.state === 'on' ? `${r ? where(r) || '#' + r.number : 'Clocked in'} · since ${fmtTime(c.since)}`
          : c.state === 'driving' ? `On my way · ETA ${fmtTime(c.eta)}${r ? ' · ' + (r.properties?.address || '#' + r.number) : ''}` : 'Not on the clock';
        const [tag, cls] = CREW_TAG[c.state];
        return (
          <div key={c.id} className="ovperson">
            <span className={'ovav ' + cls}>{c.name.split(' ').map((w) => w[0]).join('').slice(0, 2).toUpperCase()}</span>
            <span className="ovnm"><b>{c.name}</b><span>{line}</span></span>
            <span className={'ovtag ' + cls}>{tag}</span>
          </div>);
      })}
      {crew.length > 6 && <a className="ovmore" href="#/hr">See all {crew.length}</a>}
    </div>
  );
}

// Who is out on a job: the crew list, open time clock punches and today's "On my way" taps.
// Any of these the database doesn't have yet (or this login can't see) just comes back empty.
export function useCrew() {
  const [state, setState] = useState({ crew: [], ready: false });
  useEffect(() => {
    let live = true;
    const since = new Date(); since.setHours(0, 0, 0, 0);
    const safe = (p) => p.then(({ data, error }) => (error ? [] : data || [])).catch(() => []);
    Promise.all([
      safe(sb.from('employees').select('id, first_name, last_name, preferred_name, status').neq('status', 'terminated')),
      safe(sb.from('time_punches').select('id, employee_id, request_id, clock_in, clock_out').is('clock_out', null)),
      safe(sb.from('on_my_way').select('id, employee_id, request_id, sent_at, eta_at, lat, lng, arrived_at').not('employee_id', 'is', null).gte('sent_at', since.toISOString())),
    ]).then(([emps, punches, omw]) => { if (live) setState({ crew: crewNow(emps, punches, omw), ready: true }); });
    return () => { live = false; };
  }, []);
  return state;
}

// ---------- tracker along the bottom ----------
export function Tracker({ rows, board, picked, setPicked }) {
  const open = rows.filter((r) => OPEN.includes(r.status));
  const r = rows.find((x) => x.id === picked) || open[0];
  if (!r) return (<div className="ovcard ovtrack" style={{ gridArea: 'track' }}><div className="ovhd"><h2>Job tracker</h2></div><div className="ovempty">No open jobs to track.</div></div>);
  const tr = trackerFor(r);
  const todo = board.doNow.find((x) => x.r.id === r.id) || board.waiting.find((x) => x.r.id === r.id);
  const pct = tr.step <= 0 ? 0 : (tr.step / (STEPS.length - 1)) * 100;
  return (
    <div className="ovcard ovtrack" style={{ gridArea: 'track' }}>
      <div className="ovtrackmain">
        <div className="ovhd"><h2>Job tracker</h2><span className="ovft">#{r.number} · {r.customers?.name} · {(r.work_types || []).join(', ')}</span>
          <select aria-label="Job to track" value={r.id} onChange={(e) => setPicked(e.target.value)}>
            {open.map((x) => <option key={x.id} value={x.id}>#{x.number} {x.customers?.name || ''}</option>)}
            {!open.includes(r) && <option value={r.id}>#{r.number} {r.customers?.name || ''}</option>}
          </select></div>
        <ol className="ovsteps" style={{ '--pct': pct + '%' }}>
          {STEPS.map((s, i) => (
            <li key={s} className={i < tr.step ? 'done' : i === tr.step ? 'now' : ''} aria-current={i === tr.step ? 'step' : undefined}>
              <i />{s}<span>{tr.at[i] ? new Date(tr.at[i].length === 10 ? tr.at[i] + 'T12:00:00' : tr.at[i]).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : i === tr.step ? 'Now' : '—'}</span>
            </li>))}
        </ol>
      </div>
      <div className="ovnext">
        <span className="ovnexti"><Ico name="calendar" size={20} /></span>
        <span className="ovtx"><b>{todo ? todo.what : STATUS_LABEL[r.status]}</b><span>{where(r)}</span></span>
        <a className="ovgo" href={jobHref(r)}>{todo?.btn || 'Open'} →</a>
      </div>
    </div>
  );
}

// ---------- late and off-site clock-ins today (bottom of the screen) ----------
// Loads on its own and again every 2 minutes, so a screen left open through the day stays right.
export function ClockWatch() {
  const [d, setD] = useState(null);
  useEffect(() => {
    let live = true;
    const load = async () => {
      const day = 864e5, from = new Date(Date.now() - day).toISOString(), to = new Date(Date.now() + day).toISOString();
      const place = 'requests(id, number, status, customers(name), properties(address, town, lat, lng, pin_lat, pin_lng))';
      const optional = (p) => p.then(({ data, error }) => (error ? [] : data || []));   // tables or columns a database may not have yet
      try {
        const [emps, punches, jobs, settings, timeOff, big] = await Promise.all([
          sb.from('employees').select('id, first_name, last_name, preferred_name, status').neq('status', 'terminated'),
          sb.from('time_punches').select(`*, ${place}`).or(`clock_out.is.null,clock_in.gte.${from}`),
          sb.from('jobs').select(`id, request_id, status, employee_id, sub_id, scheduled_start, scheduled_end, ${place}`).neq('status', 'cancelled')
            .lt('scheduled_start', to).or(`scheduled_end.gte.${from},and(scheduled_end.is.null,scheduled_start.gte.${from})`),
          optional(sb.from('payroll_settings').select('*').eq('id', 1)),
          optional(sb.from('time_off_requests').select('employee_id, starts, ends, status').eq('status', 'approved').gte('ends', from.slice(0, 10))),
          bigProjects(),
        ]);
        const bad = emps.error || punches.error || jobs.error;
        if (bad) throw bad;
        const limit = settings[0]?.geofence_feet ?? DEFAULT_FENCE_FEET;
        if (live) setD({ staff: (emps.data || []).length, limit, big, ...clockWatch({ employees: emps.data || [], punches: punches.data || [], jobs: jobs.data || [], timeOff, limit }) });
      } catch { if (live) setD((old) => old || { failed: true }); }
    };
    load();
    const id = setInterval(load, 120000);
    return () => { live = false; clearInterval(id); };
  }, []);
  const name = (e) => `${e.preferred_name || e.first_name || ''} ${e.last_name || ''}`.trim() || 'Crew member';
  const items = d?.items || [];
  return (
    <section className="ovcard ovwatch" aria-label="Late or off-site clock-ins today">
      <div className="ovhd"><h2>Late or off-site clock-ins today{items.length ? ` (${items.length})` : ''}</h2><a className="ovft" href="#/hr/payroll">Time clock</a></div>
      {!d ? <div className="ovempty">Loading…</div>
        : d.failed ? <div className="ovempty">Couldn't load today's clock-ins. Refresh the page to try again.</div>
          : !d.staff ? <div className="ovempty">No crew yet. Add people under <a href="#/hr">HR</a>.</div>
            : !items.length ? <div className="ovempty">Nobody has clocked in late or away from the job today.</div>
              : <div className="ovwlist">{items.map((i) => (
                <a key={i.key} className="ovwrow" href={jobHref({ ...i.request, big: d.big[i.request.id] })}>
                  <span className={'ovav ' + (i.missing ? '' : 'warn')}>{name(i.employee).split(' ').map((w) => w[0]).join('').slice(0, 2).toUpperCase()}</span>
                  <span className="ovwtx"><b>{name(i.employee)}</b>
                    <span>{i.missing ? `Due ${clockLabel(i.due)}, not clocked in yet` : `Clocked in ${clockLabel(minutesET(i.clock_in))}${i.late ? `, due ${clockLabel(i.due)}` : ''}`}</span>
                    <span>#{i.request.number} {d.big[i.request.id]?.name || i.request.customers?.name || ''}{where(i.request) ? ` · ${where(i.request)}` : ''}</span>
                    {i.reason && <span>Their reason: {i.reason}</span>}</span>
                  <span className="ovwtags">
                    {i.late > 0 && <span className={'ovtag ' + (i.missing ? 'bad' : 'warn')}>{lateLabel(i.late)} late</span>}
                    {i.feet != null && <span className="ovtag bad">{distanceLabel(i.feet)} from job</span>}</span>
                </a>))}</div>}
      {d && !d.failed && d.staff > 0 && <p className="ovft ovwnote">
        Late means more than {LATE_GRACE_MINUTES} minutes after the scheduled time. {d.limit ? `Off-site means more than ${distanceLabel(d.limit)} from the job.` : 'The off-site check is turned off in Payroll settings.'}
        {d.unchecked > 0 && ` ${d.unchecked} clock-in${d.unchecked > 1 ? 's' : ''} couldn't be checked for distance, because the phone didn't share its location or the job has no map spot.`}</p>}
    </section>
  );
}
