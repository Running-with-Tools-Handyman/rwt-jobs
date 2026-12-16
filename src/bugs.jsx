import React, { useEffect, useRef, useState } from 'react';
import { sb } from './lib.js';
import { Page } from './owner.jsx';

// "Report a bug" for office users. A small button sits in the bottom-right corner of every
// office screen. It takes a picture of the screen as it is right now, asks what went wrong,
// and saves both to bug_reports (screenshot in the private "bugs" bucket). The database then
// emails the owner straight away, and Claude picks the report up to look into it and write a
// fix plan that waits for the owner's OK. #/bugs lists every report and its plan.

export const STATUS = {
  new: 'New',
  planned: 'Plan ready',
  approved: 'Fix approved',
  fixing: 'Being fixed',
  fixed: 'Fixed',
  closed: 'Closed',
};

// The last few errors the page hit, sent with a report so Claude can see what broke.
const errors = [];
let watching = false;
function watchErrors() {
  if (watching) return;
  watching = true;
  const keep = (msg) => { errors.push(`${new Date().toISOString()} ${String(msg).slice(0, 500)}`); if (errors.length > 15) errors.shift(); };
  window.addEventListener('error', (e) => keep(e.message || e.error));
  window.addEventListener('unhandledrejection', (e) => keep('Unhandled: ' + (e.reason?.message || e.reason)));
  const orig = console.error;
  console.error = (...a) => { keep(a.map((x) => (x instanceof Error ? x.message : typeof x === 'string' ? x : (() => { try { return JSON.stringify(x); } catch { return String(x); } })())).join(' ')); orig.apply(console, a); };
}

function browserName(ua) {
  const os = /iPhone|iPad/.test(ua) ? 'iPhone/iPad' : /Android/.test(ua) ? 'Android' : /Mac OS X/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : '';
  const b = /Edg\//.test(ua) ? 'Edge' : /CriOS|Chrome\//.test(ua) ? 'Chrome' : /FxiOS|Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'Browser';
  return os ? `${b} on ${os}` : b;
}

async function takeScreenshot() {
  const { domToBlob } = await import('modern-screenshot');
  const w = document.documentElement.clientWidth, h = window.innerHeight;
  // Just what is on screen (not the whole long page), without the bug button itself.
  return domToBlob(document.body, {
    width: w, height: h, scale: Math.min(window.devicePixelRatio || 1, 2), type: 'image/png',
    backgroundColor: '#ffffff',
    filter: (n) => !(n instanceof Element && n.closest?.('.bugui')),
    style: { transform: `translate(${-window.scrollX}px, ${-window.scrollY}px)` },
    timeout: 8000,
  });
}

const BugIcon = () => (
  <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M8 9a4 4 0 0 1 8 0v5a4 4 0 0 1-8 0zM12 9v9M9 5.5 7.5 4M15 5.5 16.5 4M8 11H4.5M19.5 11H16M8 15.5H5M19 15.5h-3M8.5 18.5 6.5 20.5M15.5 18.5l2 2" />
  </svg>
);

export function BugButton() {
  const [open, setOpen] = useState(false);
  const [shot, setShot] = useState(null);       // { blob, url } or { failed: true }
  const [busy, setBusy] = useState(false);
  const [text, setText] = useState('');
  const [err, setErr] = useState('');
  const [done, setDone] = useState(null);       // the saved report number
  const page = useRef(null);
  const box = useRef(null);

  useEffect(() => { watchErrors(); }, []);
  useEffect(() => { if (open && !busy) box.current?.focus(); }, [open, busy]);
  useEffect(() => {
    if (!open) return undefined;
    const esc = (e) => { if (e.key === 'Escape') close(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  });

  const start = async () => {
    page.current = { url: window.location.href, title: document.title, at: new Date().toISOString() };
    setErr(''); setText(''); setDone(null); setShot(null); setBusy(true); setOpen(true);
    try {
      const blob = await takeScreenshot();
      setShot({ blob, url: URL.createObjectURL(blob) });
    } catch { setShot({ failed: true }); }
    setBusy(false);
  };

  const close = () => {
    if (shot?.url) URL.revokeObjectURL(shot.url);
    setOpen(false); setShot(null); setDone(null); setErr('');
  };

  const send = async (e) => {
    e.preventDefault();
    if (!text.trim()) { setErr('Say what went wrong, even a few words.'); return; }
    setBusy(true); setErr('');
    try {
      const { data: { session } } = await sb.auth.getSession();
      const id = crypto.randomUUID();
      let screenshot_path = null;
      if (shot?.blob) {
        const path = `${id}.png`;
        const up = await sb.storage.from('bugs').upload(path, shot.blob, { contentType: 'image/png' });
        if (!up.error) screenshot_path = path;
      }
      const ua = navigator.userAgent;
      const row = {
        id, description: text.trim(), page_url: page.current.url, page_title: page.current.title,
        screenshot_path, reporter_email: session?.user?.email || null,
        browser: browserName(ua), user_agent: ua,
        viewport: `${window.innerWidth}x${window.innerHeight} @${window.devicePixelRatio || 1}x`,
        errors: errors.slice(),
        seen_at: page.current.at,
      };
      const { data, error } = await sb.from('bug_reports').insert(row).select('number').single();
      if (error) throw new Error(/bug_reports/.test(error.message) ? 'Bug reports are not set up on the database yet.' : error.message);
      setDone(data?.number ?? '');
    } catch (x) {
      setErr(x.message || 'Could not send. Try again.');
    }
    setBusy(false);
  };

  return (
    <div className="bugui noprint">
      {!open && (
        <button type="button" className="bugbtn" onClick={start} aria-label="Report a bug" title="Report a bug">
          <BugIcon /><span>Report a bug</span>
        </button>
      )}
      {open && (
        <div className="bugback" onClick={(e) => { if (e.target === e.currentTarget && !busy) close(); }}>
          <form className="bugsheet" role="dialog" aria-modal="true" aria-labelledby="bug-title" onSubmit={send}>
            <div className="bughead">
              <h2 id="bug-title">{done !== null ? 'Thanks, bug sent' : 'Report a bug'}</h2>
              <button type="button" className="bugx" onClick={close} aria-label="Close">×</button>
            </div>
            {done !== null ? (<>
              <p>Bug{done ? ` #${done}` : ''} is saved and emailed to the office. Claude will look into it and write up a plan to fix it, and nothing changes until you approve it.</p>
              <div className="btns"><a className="btn alt" href="#/bugs" onClick={close}>See all bugs</a><button type="button" className="btn" onClick={close}>Done</button></div>
            </>) : (<>
              <div className="bugshot">
                {shot?.url ? <img src={shot.url} alt="Screenshot of this page" />
                  : shot?.failed ? <p className="muted">Couldn't take a screenshot of this page. You can still send the report.</p>
                  : <p className="muted">Taking a screenshot…</p>}
              </div>
              <label htmlFor="bug-text">What went wrong?</label>
              <textarea id="bug-text" ref={box} value={text} onChange={(e) => setText(e.target.value)}
                placeholder="What did you do, what happened, and what did you expect to happen?" rows={4} />
              <p className="bugmeta">Sent with it: this page's address, who you are, the time, and your browser.</p>
              {err && <p className="err" role="alert">{err}</p>}
              <div className="btns">
                <button type="submit" className="btn" disabled={busy}>{busy && shot ? 'Sending…' : 'Send bug report'}</button>
                <button type="button" className="btn alt" onClick={close} disabled={busy && !!shot}>Cancel</button>
              </div>
            </>)}
          </form>
        </div>
      )}
    </div>
  );
}

const when = (d) => new Date(d).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const shortPage = (u) => { try { const x = new URL(u); return (x.hash || '#/').slice(1) || '/'; } catch { return u; } };

// #/bugs: every report, newest first, with Claude's fix plan and the owner's yes/no.
export function Bugs({ id }) {
  const [rows, setRows] = useState(null);
  const [err, setErr] = useState('');
  const [shots, setShots] = useState({});
  const [filter, setFilter] = useState('open');

  const load = async () => {
    const { data, error } = await sb.from('bug_reports').select('*').order('created_at', { ascending: false }).limit(200);
    if (error) { setErr(/bug_reports/.test(error.message) ? 'Bug reports are not set up on the database yet.' : error.message); setRows([]); return; }
    setRows(data || []);
    const paths = (data || []).map((r) => r.screenshot_path).filter(Boolean);
    if (paths.length) {
      const { data: signed } = await sb.storage.from('bugs').createSignedUrls(paths, 3600);
      const m = {};
      (signed || []).forEach((s) => { if (s.signedUrl) m[s.path] = s.signedUrl; });
      setShots(m);
    }
  };
  useEffect(() => { load(); }, []);

  const setStatus = async (r, status) => {
    const patch = { status };
    if (status === 'approved') patch.approved_at = new Date().toISOString();
    const { error } = await sb.from('bug_reports').update(patch).eq('id', r.id);
    if (error) { setErr(error.message); return; }
    load();
  };

  const open = (r) => !['fixed', 'closed'].includes(r.status);
  const shown = (rows || []).filter((r) => (id ? String(r.number) === String(id) : filter === 'all' || open(r)));

  return (
    <Page>
      <h1>Bug reports</h1>
      <p className="muted">Sent with the Report a bug button. Claude looks into each one and writes a fix plan. Nothing gets changed until you approve the plan, here or in Claude.</p>
      {!id && (
        <div className="btns">
          <button type="button" className={'btn sm' + (filter === 'open' ? '' : ' alt')} aria-pressed={filter === 'open'} onClick={() => setFilter('open')}>Open</button>
          <button type="button" className={'btn sm' + (filter === 'all' ? '' : ' alt')} aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>All</button>
        </div>
      )}
      {id && <p><a href="#/bugs">← All bug reports</a></p>}
      {err && <div className="card soft err">{err}</div>}
      {rows === null ? <p>Loading…</p> : !shown.length ? <div className="card soft">{id ? 'That bug report was not found.' : 'No open bug reports.'}</div> : shown.map((r) => (
        <div className="card bugcard" key={r.id}>
          <div className="bugcardtop">
            <strong>Bug #{r.number}</strong>
            <span className={'bugstatus s-' + r.status}>{STATUS[r.status] || r.status}</span>
            <span className="muted">{when(r.created_at)}</span>
          </div>
          <p className="bugdesc">{r.description}</p>
          <p className="bugmeta">
            Page: <a href={r.page_url}>{shortPage(r.page_url)}</a> · {r.reporter_email || 'unknown'} · {r.browser || ''}{r.viewport ? ` · ${r.viewport}` : ''}
          </p>
          {r.screenshot_path && shots[r.screenshot_path] && (
            <a href={shots[r.screenshot_path]} target="_blank" rel="noopener noreferrer" className="bugthumb"><img src={shots[r.screenshot_path]} alt={`Screenshot for bug #${r.number}`} /></a>
          )}
          {r.claude_plan ? (
            <div className="bugplan"><h3>Claude's fix plan</h3><div className="pre">{r.claude_plan}</div>{r.fix_pr && <p>Fix: <a href={r.fix_pr} target="_blank" rel="noopener noreferrer">{r.fix_pr}</a></p>}</div>
          ) : open(r) ? <p className="muted">Waiting for Claude to look into it.</p> : null}
          {open(r) && (
            <div className="btns">
              {r.status === 'planned' && <button type="button" className="btn sm" onClick={() => setStatus(r, 'approved')}>Approve the fix</button>}
              <button type="button" className="btn sm alt" onClick={() => setStatus(r, 'closed')}>Close, not a bug</button>
            </div>
          )}
        </div>
      ))}
    </Page>
  );
}
