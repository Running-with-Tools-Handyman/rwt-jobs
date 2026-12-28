// Required training videos: the employee watches each official video inside the app, and the test stays
// locked until every one is watched. See supabase/migrations/20261228_training_osha.sql.
//
// Watching is counted in 10-second pieces. A piece counts once the player has actually played at least
// 8 of its seconds in order (jumping ahead does not count). Pieces are reported to the database every few
// seconds; the database will not credit them faster than real time, and a video is done at 90%.
import React, { useEffect, useRef, useState } from 'react';
import { sb } from './lib.js';
import { words } from './training_text.js';

export const PIECE = 10;
const YT_ID = /(?:youtube(?:-nocookie)?\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/;
export const youtubeId = (url) => (String(url || '').match(YT_ID) || [])[1] || null;

// The videos of a training that are required (YouTube links marked as video), in order, with progress.
// In Spanish, that is the official Spanish version of each video; videos that only exist in English are not
// required. A video watched in either language counts as watched (the database uses the same rule).
export function requiredVideos(links, progress, lang = 'en') {
  const byId = Object.fromEntries((progress || []).map((p) => [p.id, p]));
  const seen = new Set();
  return (Array.isArray(links) ? links : []).filter((l) => l.kind === 'video').map((l) => {
    const other = lang === 'es' ? l : l.es;
    const v = lang === 'es' ? l.es : l;
    return { ...v, id: youtubeId(v?.url), otherDone: !!byId[youtubeId(other?.url)]?.done, main: youtubeId(l.url) };
  }).filter((v) => v.id && v.main && !seen.has(v.id) && seen.add(v.id))
    .map((v) => { const p = byId[v.id]; return { pct: 0, pieces: [], ...p, ...v, done: !!p?.done || v.otherDone }; });
}
// Videos with no Spanish version, offered as extras on the Spanish page.
const englishOnly = (links) => (Array.isArray(links) ? links : []).filter((l) => l.kind === 'video' && youtubeId(l.url) && !youtubeId(l.es?.url));

let apiPromise = null;
function loadYouTube() {
  if (window.YT && window.YT.Player) return Promise.resolve(window.YT);
  if (!apiPromise) {
    apiPromise = new Promise((resolve, reject) => {
      const prev = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => { if (prev) prev(); resolve(window.YT); };
      const s = document.createElement('script');
      s.src = 'https://www.youtube.com/iframe_api';
      s.onerror = () => { apiPromise = null; reject(new Error('The video player could not load. Check your internet connection.')); };
      document.head.appendChild(s);
    });
  }
  return apiPromise;
}

// One video, played in the page and tracked.
function Player({ log, video, onProgress, onClose, lang }) {
  const box = useRef(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    let player = null; let timer = null; let alive = true;
    const have = new Set(video.pieces || []);      // pieces the database already has
    const secs = new Map();                         // piece -> seconds actually played in it
    let pending = new Set(); let lastT = null; let duration = video.duration || 0; let sending = false; let lastSent = 0;
    const send = async (force) => {
      if (sending || !duration || (!pending.size && !force)) return;
      if (!force && Date.now() - lastSent < 5000) return;
      sending = true; lastSent = Date.now();
      const pieces = [...pending]; pending = new Set();
      const { data, error } = await log(video.id, Math.round(duration), pieces, false);
      sending = false;
      if (!alive) return;
      if (error) { pieces.forEach((p) => pending.add(p)); setErr(error.message); return; }
      (data.pieces || []).forEach((p) => have.add(p));
      // pieces the database did not credit yet (reported too fast) go back in the queue
      pieces.forEach((p) => { if (!have.has(p)) pending.add(p); });
      onProgress(video.id, data);
    };
    const tick = () => {
      if (!player || typeof player.getPlayerState !== 'function') return;
      const playing = player.getPlayerState() === 1;
      const t = player.getCurrentTime();
      if (!duration) duration = player.getDuration() || 0;
      if (playing && lastT != null && t > lastT && t - lastT < 2.5 && duration) {
        // count each whole second played in order
        for (let s = Math.floor(lastT); s < Math.floor(t); s++) {
          const p = Math.floor(s / PIECE);
          const n = (secs.get(p) || 0) + 1; secs.set(p, n);
          const need = Math.min(PIECE - 2, Math.max(1, Math.floor(duration - p * PIECE) - 1));
          if (n >= need && !have.has(p)) pending.add(p);
        }
      }
      lastT = t;
      if (pending.size) send(false);
    };
    loadYouTube().then((YT) => {
      if (!alive || !box.current) return;
      const first = Math.max(0, [...Array(Math.ceil((video.duration || 0) / PIECE)).keys()].find((p) => !have.has(p)) ?? 0);
      player = new YT.Player(box.current, {
        videoId: video.id, host: 'https://www.youtube-nocookie.com', width: '100%', height: '100%',
        playerVars: { rel: 0, playsinline: 1, modestbranding: 1, hl: lang, start: video.done ? 0 : first * PIECE },
        events: {
          onReady: () => { duration = player.getDuration() || duration; lastT = player.getCurrentTime(); },
          onStateChange: (e) => { if (e.data === 0 || e.data === 2) { tick(); send(true); } },
          onError: async (e) => {
            if (e.data === 101 || e.data === 150 || e.data === 100) {
              setErr('This video will not play inside the app. The office can see that and excuse it.');
              const { data } = await log(video.id, 0, [], true);
              if (alive && data) onProgress(video.id, data);
            } else setErr('The video had a problem playing. Try again.');
          },
        },
      });
      timer = setInterval(tick, 1000);
    }).catch((x) => alive && setErr(x.message));
    return () => { alive = false; clearInterval(timer); send(true); try { player && player.destroy(); } catch { /* already gone */ } };
  }, [video.id]);
  return (<div className="vplayer">
    <div className="vframe"><div ref={box} /></div>
    {err && <div className="err">{err}</div>}
    <div className="btns" style={{ marginTop: 6 }}><button type="button" className="btn sm alt" onClick={onClose}>{words(lang).closeVideo}</button></div>
  </div>);
}

// The list of required videos for one assigned training, with a player. onChange(progressList) keeps the
// parent's copy current so the test unlocks as soon as the last video is done.
// log(videoId, duration, pieces, unplayable) reports progress; the default is the signed-in employee's.
export const employeeLog = (recordId) => (v, d, p, u) => sb.rpc('log_training_video', { p_record: recordId, p_video: v, p_duration: d, p_pieces: p, p_unplayable: u });
export const subLog = (token, recordId) => (v, d, p, u) => sb.rpc('sub_log_training_video', { p_token: token, p_record: recordId, p_video: v, p_duration: d, p_pieces: p, p_unplayable: u });
export function RequiredVideos({ recordId, links, progress, onChange, log, lang = 'en' }) {
  const w = words(lang);
  const [list, setList] = useState(() => requiredVideos(links, progress, lang));
  const [playing, setPlaying] = useState(null);
  useEffect(() => { setList(requiredVideos(links, progress, lang)); }, [links, progress, lang]);
  const cur = useRef(list); cur.current = list;
  const update = (id, d) => {
    const next = cur.current.map((v) => (v.id === id ? { ...v, pct: d.pct ?? v.pct, done: v.done || !!d.done, pieces: d.pieces || v.pieces, unplayable: !!d.unplayable } : v));
    cur.current = next; setList(next);
    if (onChange) onChange(next);
  };
  const extra = lang === 'es' ? englishOnly(links) : [];
  const extras = extra.length > 0 && (<div className="small"><p className="muted" style={{ margin: '8px 0 2px' }}>{w.moreVideos}</p>
    <ul className="linklist">{extra.map((l, i) => <li key={i}><a href={l.url} target="_blank" rel="noopener noreferrer" lang="en">{l.title}</a></li>)}</ul></div>);
  if (!list.length) return extras || null;
  const left = list.filter((v) => !v.done).length;
  return (<div className="videos">
    <strong>{w.reqVideos}</strong>
    <p className="small muted" style={{ margin: '2px 0 8px' }}>{left ? w.watchAll(list.length, left) : w.allWatched}</p>
    <ol className="vlist">{list.map((v) => (
      <li key={v.id} className={v.done ? 'done' : ''}>
        <div className="spread">
          <span>{v.title}</span>
          <span className="small">{v.done ? <span className="badge solid">{v.excused ? w.excused : w.watched}</span>
            : <button type="button" className="btn sm" onClick={() => setPlaying(playing === v.id ? null : v.id)}>{playing === v.id ? w.hide : (v.pct ? w.keep(v.pct) : w.watch)}</button>}</span>
        </div>
        {!v.done && v.pct > 0 && <div className="vbar" aria-label={`${v.pct}%`}><span style={{ width: `${v.pct}%` }} /></div>}
        {v.unplayable && !v.done && <div className="small muted">{w.wontPlay}</div>}
        {playing === v.id && <Player lang={lang} log={log || employeeLog(recordId)} video={v} onProgress={update} onClose={() => setPlaying(null)} />}
      </li>))}</ol>
    {extras}
  </div>);
}

// Office view: "videos 2 of 3" for a training record, in the worker's language.
export function videoSummary(links, views, lang = 'en') {
  const progress = (views || []).map((w) => ({ id: w.video_id, done: !!(w.completed_at || w.excused_by) }));
  const list = requiredVideos(links, progress, lang);
  if (!list.length) return null;
  const open = new Set(list.filter((v) => !v.done).map((v) => v.id));
  return { done: list.length - open.size, total: list.length, stuck: (views || []).filter((w) => open.has(w.video_id) && w.unplayable) };
}
