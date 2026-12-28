// The work order on a phone (#/w/<token>), the same page for an employee, a sub or the owner. Where to be and when,
// how to get in, what to load, the tasks to tick off, photos, and one big button for whatever comes next:
// On my way > Start job > Finish job. Prices never show; a sub sees only their own pay.
// Answers come from the portal function (job_view, job_tick, job_on_way, job_extra, job_update).
import React, { useEffect, useRef, useState } from 'react';
import { sb, portal, fmt$, fmtDate, fmtDateTime, telHref, smsHref, isPreview } from './lib.js';
import { CameraButton, webPhoto } from './platform.jsx';
import { Shell, PreviewBanner, useLoad } from './public.jsx';
import { NavRow } from './nav.jsx';
import { Icon } from './job_ui.jsx';
import { directionsHref, guessEta } from './field.jsx';
import { FarPrompt } from './crew.jsx';
import { feetFrom, tooFar } from './hours_review.js';
import { where } from './payroll.jsx';
import { homeEquipment, partsSearchUrl } from './parts.js';

const ETAS = [10, 15, 20, 30, 45, 60, 90];
const clock = (iso) => new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
const first = (n) => String(n || '').trim().split(' ')[0];
const PAY = { submitted: 'sent in, waiting for the office', approved: 'approved, on its way', paid: 'paid', on_hold: 'on hold, call the office', not_ready: '' };

export function WorkOrderPage({ token }) {
  const [s, reload] = useLoad(() => portal('job_view', { token }), [token]);
  if (s.loading && !s.data) return <Shell title="Work order">Loading…</Shell>;
  if (s.error) return <Shell title="Work order"><div className="err">{s.error}</div></Shell>;
  return <WorkOrder token={token} d={s.data} reload={reload} />;
}

// The employee signed in on this phone, if this job is one of theirs: lets the buttons run their time clock too.
function useMyClock(requestId) {
  const [mine, setMine] = useState(null);
  const load = async () => {
    if (!requestId || isPreview()) return;
    const { data } = await sb.auth.getSession();
    if (!data.session) return;
    const [jobs, clk, limit] = await Promise.all([sb.rpc('my_jobs'), sb.rpc('my_clock'), sb.rpc('my_geofence_feet')]);
    const job = (jobs.data || []).find((x) => x.id === requestId);
    setMine(job && !clk.error ? { job, open: clk.data?.open || null, limit: limit.error || limit.data == null ? null : Number(limit.data) } : null);
  };
  useEffect(() => { load(); }, [requestId]); // eslint-disable-line react-hooks/exhaustive-deps
  return [mine, load];
}

function WorkOrder({ token, d, reload }) {
  const j = d.job, p = d.property || {}, c = d.customer || {};
  const newPage = Array.isArray(d.tasks);      // the portal function that can tick, message and send "on my way"
  const [tasks, setTasks] = useState(d.tasks || []);
  const [bring, setBring] = useState(d.bring || []);
  const [photos, setPhotos] = useState(d.photos || []);
  const [way, setWay] = useState(d.on_way || null);
  const [mine, reloadMine] = useMyClock(d.request_id);
  const [eta, setEta] = useState(null);        // { minutes, at } while picking the arrival time
  const [far, setFar] = useState(null);        // { feet, at } when starting farther from the job than the limit
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const [said, setSaid] = useState('');
  const queue = useRef(Promise.resolve());     // ticks go one at a time so none overwrites another
  useEffect(() => { setTasks(d.tasks || []); setBring(d.bring || []); setPhotos(d.photos || []); setWay((w) => d.on_way || w); }, [d]);

  const sub = !!d.payout;
  const name = first(d.assigned ? d.assigned.name : d.sub?.name);
  const client = first(c.name) || 'the client';
  const spot = { address: p.address, town: p.town, state: p.state, zip: p.zip, lat: d.location?.lat, lng: d.location?.lng };
  const started = j.status === 'in_progress', done = j.status === 'completed';
  const left = tasks.filter((t) => !t.done_at).length;
  const after = photos.filter((x) => x.phase === 'after').length;
  const wayToday = way && new Date(way.sent_at).toDateString() === new Date().toDateString() ? way : mine?.job.omw || null;
  const know = [...new Set([p.access_notes, d.location?.note, j.instructions].map((x) => String(x || '').trim()).filter(Boolean))]
    .filter((x, i, all) => !all.some((y, k) => k !== i && y.includes(x)));

  const tick = (list, id, on) => {
    const [set, key, value] = list === 'bring' ? [setBring, 'loaded', on] : [setTasks, 'done_at', on ? new Date().toISOString() : null];
    const put = (v) => set((all) => all.map((x) => (x.id === id ? { ...x, [key]: v } : x)));
    setErr(''); put(value);
    queue.current = queue.current.then(() => portal('job_tick', { token, list, id, done: on }))
      .catch((x) => { put(list === 'bring' ? !on : on ? null : new Date().toISOString()); setErr(x.message); });
  };
  const act = async (label, fn) => {
    setErr(''); setSaid(''); setBusy(label);
    try { await fn(); } catch (x) { setErr(x.message); }
    setBusy('');
  };
  const askEta = () => act('Finding you…', async () => {
    const at = isPreview() ? {} : await where();
    setEta({ minutes: guessEta(at.lat != null ? at : null, spot), at });
  });
  const sendWay = () => act('Sending…', async () => {
    if (mine) {
      const { data, error } = await sb.rpc('on_my_way', { p_request: d.request_id, p_eta_minutes: eta.minutes, p_lat: eta.at.lat ?? null, p_lng: eta.at.lng ?? null });
      if (error) throw new Error(error.message);
      setWay(data);
    } else setWay((await portal('job_on_way', { token, eta_minutes: eta.minutes })).on_way);
    setEta(null);
  });
  // Starting the job also clocks a signed-in employee in, unless they already are.
  const start = (reason) => act('Starting…', async () => {
    let late = '';
    if (mine && mine.open?.request_id !== d.request_id) {
      const at = far?.at || await where();
      const feet = feetFrom(at, spot);
      if (!reason && tooFar(feet, mine.limit)) return setFar({ feet, at });
      const { error } = await sb.rpc('clock_in', { p_request: d.request_id, p_lat: at.lat ?? null, p_lng: at.lng ?? null, ...(reason ? { p_far_reason: reason } : {}) });
      late = error ? `The job is started, but you're not clocked in: ${error.message}` : "You're clocked in.";
    }
    await portal('job_update', { token, status: 'in_progress' });
    setFar(null); setSaid(late); reload(); reloadMine();
  });
  const finish = () => act('Finishing…', async () => {
    await queue.current;
    await portal('job_update', { token, status: 'completed', notes });
    reload();
  });
  const need = [left && newPage ? (left === tasks.length && left > 1 ? 'tick off the tasks' : left === 1 ? 'tick the last task' : `tick the last ${left} tasks`) : '', after ? '' : 'add one after photo'].filter(Boolean).join(' and ');

  return (
    <div className="shell light wo">
      <PreviewBanner />
      <NavRow />
      <header className="wohead">
        <div className="wotop"><span className="muted">Work order {d.request_number}{name ? ` for ${name}` : ''}</span>
          {sub && d.payout.amount != null && <span className="wopay">Your pay {fmt$(d.payout.amount).replace(/\.00$/, '')}</span>}</div>
        {done ? <h1>All done</h1> : started && tasks.length ? <h1>{tasks.length - left} of {tasks.length} done</h1> : <h1>{fmtDateTime(j.scheduled_start) || 'No date yet'}</h1>}
        {started && tasks.length > 0 && <div className="pbar" role="progressbar" aria-label="Tasks done" aria-valuenow={tasks.length - left} aria-valuemin={0} aria-valuemax={tasks.length}><span style={{ width: `${((tasks.length - left) / tasks.length) * 100}%` }} /></div>}
        <div className="woaddr">{[p.address, p.town].filter(Boolean).join(', ') || 'No address on file. Call the office.'}</div>
        <div className="wobtns noprint">
          {(p.address || spot.lat != null) && <a className="btn alt" href={directionsHref(spot)} target="_blank" rel="noreferrer"><Icon name="pin" />Directions</a>}
          {c.phone && <a className="btn alt" href={telHref(c.phone)}><Icon name="call" />Call {client}</a>}
        </div>
      </header>

      <main className="wrap">
        {done && <div className="card woend"><strong>{sub ? 'Finished and sent in for your pay.' : 'Finished. Nice work.'}</strong>
          {sub && PAY[d.payout.status] && <div>Your pay{d.payout.amount != null ? ` of ${fmt$(d.payout.amount)}` : ''}: {PAY[d.payout.status]}{d.payout.status === 'paid' && d.payout.paid_at ? ` ${fmtDate(d.payout.paid_at)}${d.payout.method ? ` by ${d.payout.method}` : ''}` : ''}.</div>}
          {mine?.open?.request_id === d.request_id && <a className="btn" href="#/">Clock out on my page</a>}
          {j.completion_notes && <p className="small rqkeep">{j.completion_notes}</p>}</div>}
        {know.length > 0 && !done && <div className="card woknow"><Icon name="key" /><div>{know.map((x) => <p key={x}>{x}</p>)}</div></div>}
        {bring.length > 0 && !started && !done && (
          <section className="card"><h2>Load the truck</h2>
            {bring.map((x) => <Tick key={x.id} on={x.loaded} set={(v) => tick('bring', x.id, v)} title={`${x.item}${Number(x.qty) > 1 ? `, ${x.qty}` : ''}`}>
              {x.model && <>{x.model} <a href={partsSearchUrl('', x.model, x.item)} target="_blank" rel="noreferrer">Find it</a></>}</Tick>)}</section>)}
        {tasks.length > 0 ? (
          <section className="card"><h2>{started ? 'Tick off each task' : done ? 'What was done' : `To do, ${tasks.length} task${tasks.length === 1 ? '' : 's'}`}</h2>
            {started ? tasks.map((t) => <Tick key={t.id} on={!!t.done_at} set={(v) => tick('tasks', t.id, v)} title={titleOf(t)}>{t.detail}</Tick>)
              : <ol className="wotasks">{tasks.map((t) => <li key={t.id}><span>{titleOf(t)}{t.detail && <span className="small muted">{t.detail}</span>}</span></li>)}</ol>}</section>)
          : <section className="card"><h2>To do</h2>{d.scope?.length ? <ul className="wotasks">{d.scope.map((x, i) => <li key={i}>{x.description}</li>)}</ul> : <p className="rqkeep">{d.description || 'Call the office for the details.'}</p>}</section>}
        {(d.media || []).length > 0 && <section className="card"><h2>{client}'s photos</h2><div className="photogrid">{d.media.map((m) => (
          <div key={m.id} className="ph">{String(m.mime).startsWith('video/') ? <video src={m.url} controls preload="metadata" /> : <a href={m.url} target="_blank" rel="noreferrer"><img src={m.url} alt={`From ${client}`} loading="lazy" /></a>}</div>))}</div></section>}
        {(started || photos.length > 0) && <Photos token={token} photos={photos} setPhotos={setPhotos} locked={done} />}
        {!done && newPage && <Extra token={token} open={started} />}
        {started && <section className="card"><label className="rqh" htmlFor="wo-notes">Notes for the office (optional)</label>
          <textarea id="wo-notes" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Materials used, model numbers, anything we should know" /></section>}
        <House p={p} />
        {d.business?.phone && <p className="small muted wooffice">Questions? Call the office: <a href={telHref(d.business.phone)}>{d.business.phone}</a></p>}
      </main>

      {!done && (
        <div className="wobar noprint">
          {err && <div className="err small" role="alert">{err}</div>}
          {said && <div className="small" role="status">{said}</div>}
          {far && <FarPrompt feet={far.feet} busy={!!busy} onGo={(why) => start(why)} onCancel={() => setFar(null)} />}
          {eta ? (<>
            <strong>When will you get there?</strong>
            <div className="chips" role="group" aria-label="Minutes away">{[...new Set([eta.minutes, ...ETAS])].sort((a, b) => a - b).map((m) => (
              <button key={m} type="button" className={`chip${m === eta.minutes ? ' on' : ''}`} aria-pressed={m === eta.minutes} onClick={() => setEta({ ...eta, minutes: m })}>{m} min</button>))}</div>
            <div className="wobtns"><button className="btn alt" onClick={() => setEta(null)}>Cancel</button>
              <button className="btn" disabled={!!busy} onClick={sendWay}>{busy || `Tell ${client}: about ${clock(new Date(Date.now() + eta.minutes * 60000))}`}</button></div>
          </>) : started ? (<>
            {need && <div className="small muted wohint">{need[0].toUpperCase() + need.slice(1)} to finish</div>}
            <button className="btn wobig" disabled={!!busy || !!need} onClick={finish}>{busy || 'Finish job'}</button>
          </>) : !far && (newPage && !wayToday ? (<>
            <button className="btn wobig" disabled={!!busy} onClick={askEta}>{busy || 'On my way'}</button>
            {!mine && <button className="link wohint" disabled={!!busy} onClick={() => start()}>Already there? Start job</button>}
          </>) : (<>
            {wayToday && <div className="small wohint">{client} knows to expect you about {clock(wayToday.eta_at)}. {c.phone && <a href={smsHref(c.phone, `Hi ${client}, this is ${name || 'us'} from ${d.business?.name || 'the office'}. I'm on my way and should be there about ${clock(wayToday.eta_at)}.`)}>Text them too</a>}</div>}
            <button className="btn wobig" disabled={!!busy} onClick={() => start()}>{busy || 'Start job'}</button>
          </>))}
        </div>)}
    </div>);
}

const titleOf = (t) => `${t.title}${Number(t.qty) > 1 && t.unit && !['hr', 'day', 'job'].includes(t.unit) ? ` (${Number(t.qty)} ${t.unit})` : ''}`;

const Tick = ({ on, set, title, children }) => (
  <label className="wotick"><input type="checkbox" checked={on} onChange={(e) => set(e.target.checked)} /><span>{title}{children && <span className="small muted">{children}</span>}</span></label>);

function Photos({ token, photos, setPhotos, locked }) {
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const upload = async (phase, files) => {
    setErr('');
    const list = [...(files || [])];
    for (let i = 0; i < list.length; i++) {
      const f = await webPhoto(list[i]), mime = f.type || 'image/jpeg';
      setBusy(`Uploading ${i + 1} of ${list.length}…`);
      try {
        const u = await portal('job_photo_url', { token, phase, mime });
        const { error } = await sb.storage.from('docs').uploadToSignedUrl(u.path, u.upload_token, f, { contentType: mime });
        if (error) throw new Error(error.message);
        setPhotos((await portal('job_photo_saved', { token, path: u.path, filename: f.name, mime, size: f.size })).photos);
      } catch (x) { setErr(`That photo didn't go through: ${x.message}`); break; }
    }
    setBusy('');
  };
  const remove = async (id) => {
    if (!window.confirm('Remove this photo?')) return;
    try { setPhotos((await portal('job_photo_delete', { token, id })).photos); } catch (x) { setErr(x.message); }
  };
  return (
    <section className="card"><h2>Photos</h2>
      {!locked && <div className="wophotos noprint">{[['before', 'before'], ['after', 'after']].map(([phase, word]) => {
        const n = photos.filter((x) => x.phase === phase).length;
        return <label key={phase} className={n ? 'has' : ''}><Icon name="camera" /><strong>{n ? `${word[0].toUpperCase() + word.slice(1)}, ${n} added` : `Add ${word}`}</strong>
          <input type="file" className="sr" accept="image/*" multiple aria-label={`Add ${word} photos`} disabled={!!busy} onChange={(e) => { upload(phase, e.target.files); e.target.value = ''; }} /></label>;
      })}
        {[['before', 'before'], ['after', 'after']].map(([phase, word]) => <CameraButton key={'cam-' + phase} className="cam" label={`Take ${word} photo`} disabled={!!busy} onFiles={(files) => upload(phase, files)} />)}</div>}
      {busy && <p className="small" role="status">{busy}</p>}
      {err && <div className="err small" role="alert">{err}</div>}
      {photos.length > 0 && <div className="photogrid">{photos.map((x) => (
        <div key={x.id} className="ph">{x.url ? <a href={x.url} target="_blank" rel="noreferrer"><img src={x.url} alt={`${x.phase === 'before' ? 'Before' : 'After'} photo`} loading="lazy" /></a> : <span className="small">photo</span>}
          <span className="wophase">{x.phase === 'before' ? 'Before' : 'After'}</span>
          {!locked && <button className="phx" onClick={() => remove(x.id)} aria-label={`Remove ${x.phase} photo`}>✕</button>}</div>))}</div>}
    </section>);
}

function Extra({ token, open }) {
  const [text, setText] = useState(null);
  const [state, setState] = useState('');
  const [err, setErr] = useState('');
  const send = async () => {
    setErr(''); setState('Sending…');
    try { await portal('job_extra', { token, text }); setText(null); setState('Sent. Wait for the office before you do anything extra.'); } catch (x) { setErr(x.message); setState(''); }
  };
  return (
    <section className="card"><h2>{open ? 'Found something extra?' : 'Something not right?'}</h2>
      <p className="muted">{open ? "Or can't finish a task? Tell the office before you do extra work, so it gets approved and paid." : "Can't make it, or missing something? Tell the office."}</p>
      {text == null ? <button className="btn alt wofull noprint" onClick={() => { setText(''); setState(''); }}>{open ? 'Send it to the office' : 'Message the office'}</button> : (<>
        <textarea aria-label="Message to the office" autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder={open ? 'The pipe behind the wall is rusted through' : "I'm running an hour late"} />
        <div className="wobtns"><button className="btn alt" onClick={() => setText(null)}>Cancel</button><button className="btn" disabled={!text.trim() || state === 'Sending…'} onClick={send}>Send</button></div></>)}
      {state && <p className="small" role="status"><strong>{state}</strong></p>}
      {err && <div className="err small" role="alert">{err}</div>}
    </section>);
}

// What we know about the house, folded away until someone needs the shutoff or the filter size.
function House({ p }) {
  const rows = [['Shutoffs and panel', p.shutoffs], ['Water heater', p.water_heater], ['HVAC and filter', [p.hvac, p.filter_size].filter(Boolean).join(', ')], ['Water and sewer', p.water_sewer],
    ['Home', [p.home_type, p.year_built && `built ${p.year_built}`, Number(p.sqft) && `${Number(p.sqft).toLocaleString()} sq ft`].filter(Boolean).join(', ')], ['Roof age', p.roof_age], ...homeEquipment(p)].filter(([, v]) => v);
  if (!rows.length) return null;
  return <details className="card wohouse"><summary>About the house</summary><dl className="rqfacts">{rows.map(([k, v], i) => <div key={i}><dt>{k}</dt><dd>{v}</dd></div>)}</dl></details>;
}
