// Reports: write a site report from the phone (photos and rough notes) and get a finished PDF,
// every photo as its own file, and one ZIP.
//
//   #/reports        past reports, New report
//   #/report/<id>    one report: the form, Tidy my notes, Make report, downloads
//
// A report is one row of site_reports; its photos live in the private "reports" bucket. The PDF is
// built off the phone by a workflow (tools/reports/, .github/workflows/reports.yml), started through
// the "reports" edge function. Design: docs/superpowers/specs/2026-12-15-reports-tab-design.md
import React, { useEffect, useRef, useState } from 'react';
import { sb, fmtDate, SUPABASE_URL, SUPABASE_KEY } from './lib.js';
import { Page, q } from './owner.jsx';
import { AddressBlock } from './address.jsx';
import {
  LIMITS, MAX_PHOTOS, applyTidy, blankContent, blankEntry, buildBlocker, clearWording, hasNotes, hasWording, newId, normalize,
  numberedPhotos, photoPath, shrinkImage, tidyRequest,
} from './report_content.js';

const BUCKET = 'reports';
const BY_KEY = 'rwt_report_by'; // who prepared the last report, to start the next one with
const DRAFT_KEY = (id) => `rwt_report_draft_${id}`;
const SAVE_AFTER_MS = 1200;
const RETRY_MS = 4000; // a save that did not go through (no signal) is tried again this often
const POLL_MS = 4000; // how often a report that is being built is checked
const SLOW_MS = 5 * 60 * 1000; // a build normally takes a minute or two; after this long, offer to start it again
const LINK_SECONDS = 3600;
const STATE = {
  draft: ['Draft', ''], queued: ['Building', ''], building: ['Building', ''], ready: ['PDF ready', ' solid'], error: ['Needs attention', ' urgent'],
};

// Calls the "reports" edge function as the signed-in owner. Throws with words the owner can read.
async function reportsFn(action, body = {}) {
  const { data } = await sb.auth.getSession();
  let r;
  try {
    r = await fetch(`${SUPABASE_URL}/functions/v1/reports`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: SUPABASE_KEY, Authorization: `Bearer ${data.session?.access_token || ''}` },
      body: JSON.stringify({ action, ...body }),
    });
  } catch { throw new Error("Couldn't reach the server. Check your signal and try again."); }
  let out = {};
  try { out = await r.json(); } catch { /* ignore */ }
  if (!r.ok || out.error) throw new Error(out.error || 'Something went wrong. Please try again.');
  return out;
}

// A link that downloads under the name the owner should see. (A picture just added is still a local
// blob: address; those take the name from the link's download attribute instead.)
const namedLink = (url, name) => (!url || url.startsWith('blob:') ? url : `${url}${url.includes('?') ? '&' : '?'}download=${encodeURIComponent(name)}`);

function canShareFiles() {
  try { return !!navigator.canShare && navigator.canShare({ files: [new File(['x'], 'x.pdf', { type: 'application/pdf' })] }); } catch { return false; }
}

// ---------------- the list ----------------
export function Reports() {
  const [rows, setRows] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    // Only what the list shows: the notes and photo lists stay on the server until a report is opened.
    q(sb.from('site_reports')
      .select('id,status,created_at,job_name:content->job->>name,report_no:content->>report_no,date:content->>date')
      .order('created_at', { ascending: false }))
      .then(setRows).catch((x) => { setErr(x.message); setRows([]); });
  }, []);
  const start = async () => {
    setErr(''); setBusy(true);
    try {
      let by = {};
      try { by = JSON.parse(localStorage.getItem(BY_KEY) || '{}') || {}; } catch { /* ignore */ }
      const number = 'SR-' + String((rows || []).length + 1).padStart(3, '0');
      const row = await q(sb.from('site_reports').insert({ content: blankContent(number, by) }).select('id').single());
      window.location.hash = `/report/${row.id}`;
    } catch (x) { setErr(x.message); setBusy(false); }
  };
  return (
    <Page>
      <div className="spread"><h1>Reports</h1><button className="btn" disabled={busy || rows === null} onClick={start}>New report</button></div>
      {err && <div className="err">{err}</div>}
      {rows === null ? <p className="muted">Loading…</p> : rows.length === 0 ? (
        <div className="card soft">No reports yet. Start one, add photos and a few words about each, and get a PDF to send.</div>
      ) : (
        <div className="list">{rows.map((r) => {
          const [label, cls] = STATE[r.status] || STATE.draft;
          const when = /^\d{4}-\d{2}-\d{2}$/.test(r.date || '') ? fmtDate(r.date) : (r.date || '');
          return (
            <a key={r.id} className="req" href={`#/report/${r.id}`}>
              <div className="spread"><strong>{r.job_name || 'Untitled report'}</strong><span className={'badge' + cls}>{label}</span></div>
              <div className="small muted">{[r.report_no, when].filter(Boolean).join(' · ')}</div>
            </a>
          );
        })}</div>
      )}
    </Page>
  );
}

// ---------------- one note: its photos and what is said about them ----------------
function EntryCard({ entry, index, numbers, urls, coverId, busy, onChange, onRemove, onRemovePhoto, onAddPhotos, onCover }) {
  const [asking, setAsking] = useState(false);
  const [opened, setOpened] = useState(false);
  const worded = [entry.title, entry.description, entry.done, entry.open].some((t) => t.trim());
  const showWording = worded || opened; // opens by itself once Tidy my notes has filled it
  const set = (key) => (e) => onChange({ [key]: e.target.value });
  const fid = (name) => `${entry.id}-${name}`;
  const span = numbers.length === 0 ? '' : numbers.length === 1 ? ` · Photo ${numbers[0]}` : ` · Photos ${numbers[0]} to ${numbers[numbers.length - 1]}`;
  const hasWords = [entry.note, entry.materials, entry.rfi, entry.title, entry.description, entry.done, entry.open].some((t) => t.trim());
  const remove = () => (numbers.length || hasWords ? setAsking(true) : onRemove());
  const what = numbers.length ? `this note and its ${numbers.length} photo${numbers.length === 1 ? '' : 's'}` : 'this note';
  return (
    <div className="card rpt-entry">
      <div className="spread"><strong>Note {index + 1}{span}</strong>
        {!asking && <button type="button" className="link small" onClick={remove}>Remove note</button>}</div>
      {asking && (
        <div className="card soft rpt-ask">Remove {what}?
          <div className="btns"><button type="button" className="btn sm danger" onClick={onRemove}>Yes, remove</button>
            <button type="button" className="btn sm alt" onClick={() => setAsking(false)}>Keep it</button></div></div>
      )}
      {entry.photos.length > 0 && (
        <div className="photogrid">{entry.photos.map((p, i) => (
          <div key={p.id} className="ph">
            {urls[p.id] ? <img src={urls[p.id]} alt={`Photo ${numbers[i]}`} loading="lazy" /> : <span className="small">Photo {numbers[i]}</span>}
            <span className="rpt-n" aria-hidden="true">{numbers[i]}</span>
            <button type="button" className="phx" aria-label={`Remove photo ${numbers[i]}`} onClick={() => onRemovePhoto(p.id)}>×</button>
            <button type="button" className="rpt-cover" aria-pressed={coverId === p.id} aria-label={`Use photo ${numbers[i]} on the cover`}
              title="Use this photo on the cover" onClick={() => onCover(p.id)}>Cover</button>
          </div>))}
        </div>
      )}
      <label className="btn sm alt rpt-add">Add photos to this note
        <input type="file" accept="image/*" multiple hidden disabled={busy} onChange={(e) => { onAddPhotos(e.target.files); e.target.value = ''; }} /></label>
      <label htmlFor={fid('note')}>Note</label>
      <textarea id={fid('note')} maxLength={LIMITS.note} value={entry.note} onChange={set('note')}
        placeholder={numbers.length ? 'What these photos show, however it comes out.' : 'Something for the report that has no photo.'} />
      <div className="row">
        <div><label htmlFor={fid('materials')}>Materials needed</label>
          <textarea id={fid('materials')} className="rpt-short" maxLength={LIMITS.materials} value={entry.materials} onChange={set('materials')} placeholder="One per line" /></div>
        <div><label htmlFor={fid('rfi')}>RFI question</label>
          <textarea id={fid('rfi')} className="rpt-short" maxLength={LIMITS.rfi} value={entry.rfi} onChange={set('rfi')} placeholder="A question that needs an answer" /></div>
      </div>
      <label className="check"><input type="checkbox" checked={!!entry.callout} onChange={(e) => onChange({ callout: e.target.checked })} />
        <span><strong>Callout</strong>: put this on the report&rsquo;s first pages</span></label>
      <div className="rpt-word">
        {!showWording ? <button type="button" className="link small" aria-expanded="false" onClick={() => setOpened(true)}>Report wording</button> : (<>
          <p className="small muted" style={{ margin: '8px 0 0' }}><strong>Report wording.</strong> This is what prints for this note. With Description empty, your note prints as you wrote it.</p>
          <label htmlFor={fid('title')}>Title</label>
          <input id={fid('title')} maxLength={LIMITS.title} value={entry.title} onChange={set('title')} placeholder="Two or three words, like Back of house" />
          <label htmlFor={fid('description')}>Description</label>
          <textarea id={fid('description')} maxLength={LIMITS.description} value={entry.description} onChange={set('description')} />
          <div className="row">
            <div><label htmlFor={fid('done')}>Got done</label>
              <textarea id={fid('done')} className="rpt-short" maxLength={LIMITS.done} value={entry.done} onChange={set('done')} placeholder="One per line. Goes under Work completed." /></div>
            <div><label htmlFor={fid('open')}>Still open</label>
              <textarea id={fid('open')} className="rpt-short" maxLength={LIMITS.open} value={entry.open} onChange={set('open')} placeholder="One per line. Goes under Open items." /></div>
          </div>
        </>)}
      </div>
    </div>
  );
}

// A draft kept in this browser until the server has it, so a phone that sleeps mid-sentence loses nothing.
function keepDraft(id, base, content) { try { localStorage.setItem(DRAFT_KEY(id), JSON.stringify({ base, content })); } catch { /* ignore */ } }
function dropDraft(id) { try { localStorage.removeItem(DRAFT_KEY(id)); } catch { /* ignore */ } }
function readDraft(id) { try { return JSON.parse(localStorage.getItem(DRAFT_KEY(id)) || 'null'); } catch { return null; } }

// ---------------- one report ----------------
export function ReportEdit({ id }) {
  const [state, setState] = useState('loading'); // loading | missing | ok
  const [content, setContent] = useState(null);
  const [savedJson, setSavedJson] = useState('');
  const [fails, setFails] = useState(0); // saves in a row that did not go through
  const [row, setRow] = useState(null); // status, build_error, output, updated_at, build_requested_at
  const [urls, setUrls] = useState({}); // photo id -> address of its picture
  const [err, setErr] = useState('');
  const [uploading, setUploading] = useState(null);
  const [busy, setBusy] = useState('');
  const [askDelete, setAskDelete] = useState(false);
  const [tidied, setTidied] = useState(false);
  const [tidyErr, setTidyErr] = useState('');
  const [buildErr, setBuildErr] = useState('');
  const [links, setLinks] = useState({}); // addresses of the finished PDF and ZIP
  const [shareSet, setShareSet] = useState(null); // files fetched and ready for the phone's share sheet
  const [shareErr, setShareErr] = useState('');
  const contentRef = useRef(null);
  const savedRef = useRef('');
  const baseRef = useRef(null); // the saved report's updated_at that this browser's work is based on
  const chain = useRef(Promise.resolve(true));
  contentRef.current = content;

  const change = (fn) => setContent((c) => fn(c));
  const markSaved = (json) => { savedRef.current = json; setSavedJson(json); };

  // One save at a time, in order, each sending the newest content.
  const save = () => {
    chain.current = chain.current.then(async () => {
      const snapshot = contentRef.current;
      if (!snapshot) return true;
      const json = JSON.stringify(snapshot);
      if (json === savedRef.current) return true;
      const { data, error } = await sb.from('site_reports').update({ content: snapshot }).eq('id', id).select('updated_at').maybeSingle();
      if (error || !data) { setFails((n) => n + 1); return false; }
      baseRef.current = data.updated_at;
      setRow((r) => (r ? { ...r, updated_at: data.updated_at } : r));
      setFails(0);
      markSaved(json);
      if (JSON.stringify(contentRef.current) === json) dropDraft(id); else keepDraft(id, baseRef.current, contentRef.current);
      return true;
    });
    return chain.current;
  };

  useEffect(() => {
    let alive = true;
    (async () => {
      const { data, error } = await sb.from('site_reports').select('*').eq('id', id).maybeSingle();
      if (!alive) return;
      if (error || !data) { setState('missing'); return; }
      const stored = normalize(data.content);
      // Work left in this browser by a visit that ended before it was saved: pick it up, unless the
      // saved report has changed since (then the saved one is newer and wins).
      const kept = readDraft(id);
      const mine = kept && kept.base === data.updated_at ? normalize(kept.content) : null;
      if (!mine) dropDraft(id);
      baseRef.current = data.updated_at;
      markSaved(JSON.stringify(stored));
      setContent(mine || stored);
      setRow({ status: data.status, build_error: data.build_error, output: data.output, updated_at: data.updated_at, build_requested_at: data.build_requested_at });
      setState('ok');
      const photos = numberedPhotos(mine || stored);
      if (photos.length) {
        const { data: signed } = await sb.storage.from(BUCKET).createSignedUrls(photos.map((p) => photoPath(id, p.id)), 3600);
        if (!alive) return;
        const byPath = Object.fromEntries((signed || []).filter((s) => s.signedUrl).map((s) => [s.path, s.signedUrl]));
        setUrls((u) => ({ ...Object.fromEntries(photos.filter((p) => byPath[photoPath(id, p.id)]).map((p) => [p.id, byPath[photoPath(id, p.id)]])), ...u }));
      }
    })();
    return () => { alive = false; };
  }, [id]);

  // Save a moment after the last change, and keep trying while there is no signal.
  // Until the server has it, a copy stays in this browser.
  useEffect(() => {
    if (!content || JSON.stringify(content) === savedRef.current) return undefined;
    keepDraft(id, baseRef.current, content);
    const timer = setTimeout(save, fails ? RETRY_MS : SAVE_AFTER_MS);
    return () => clearTimeout(timer);
  }, [content, fails]);

  // ...and at once when the app goes to the background, the signal comes back, or this screen is left.
  useEffect(() => {
    const hidden = () => { if (document.visibilityState === 'hidden') save(); };
    document.addEventListener('visibilitychange', hidden);
    window.addEventListener('pagehide', save);
    window.addEventListener('online', save);
    return () => {
      document.removeEventListener('visibilitychange', hidden);
      window.removeEventListener('pagehide', save);
      window.removeEventListener('online', save);
      save();
    };
  }, []);

  const refreshRow = async () => {
    const { data } = await sb.from('site_reports').select('status,build_error,output,updated_at,build_requested_at').eq('id', id).maybeSingle();
    if (data) setRow(data);
  };
  // While the report is being built, look every few seconds for it to finish.
  const waiting = row?.status === 'queued' || row?.status === 'building';
  useEffect(() => {
    if (!waiting) return undefined;
    const timer = setInterval(refreshRow, POLL_MS);
    return () => clearInterval(timer);
  }, [waiting]);
  // Links to the finished files.
  const builtPdf = row?.status === 'ready' ? row.output?.pdf_path : null;
  useEffect(() => {
    setShareSet(null); setShareErr('');
    if (!builtPdf) { setLinks({}); return undefined; }
    let alive = true;
    sb.storage.from(BUCKET).createSignedUrls([builtPdf, row.output.zip_path], LINK_SECONDS).then(({ data }) => {
      if (!alive) return;
      const byPath = Object.fromEntries((data || []).filter((d) => d.signedUrl).map((d) => [d.path, d.signedUrl]));
      setLinks({ pdf: byPath[builtPdf], zip: byPath[row.output.zip_path] });
    });
    return () => { alive = false; };
  }, [builtPdf]);

  if (state === 'loading') return <Page><p className="muted">Loading…</p></Page>;
  if (state === 'missing') {
    return (<Page><h1>Report</h1><div className="card soft">This report was not found. It may have been deleted.</div>
      <div className="btns"><a className="btn" href="#/reports">All reports</a></div></Page>);
  }

  const photos = numberedPhotos(content);
  const numberOf = Object.fromEntries(photos.map((p) => [p.id, p.n]));
  const coverId = photos.some((p) => p.id === content.cover) ? content.cover : photos[0]?.id;
  const dirty = JSON.stringify(content) !== savedJson;
  const saveLabel = fails && dirty ? 'Not saved. Check your signal.' : dirty ? 'Saving…' : 'Saved';

  const setTop = (key) => (e) => change((c) => ({ ...c, [key]: e.target.value }));
  const setJob = (patch) => change((c) => ({ ...c, job: { ...c.job, ...patch } }));
  const setBy = (key) => (e) => { // remembered, to start the next report with
    const value = e.target.value;
    try { localStorage.setItem(BY_KEY, JSON.stringify({ prepared_by: content.prepared_by, role: content.role, [key]: value })); } catch { /* ignore */ }
    change((c) => ({ ...c, [key]: value }));
  };
  const setEntry = (entryId, patch) => change((c) => ({ ...c, entries: c.entries.map((e) => (e.id === entryId ? { ...e, ...patch } : e)) }));
  const clipTo = (patch) => Object.fromEntries(Object.entries(patch).map(([k, v]) => [k, typeof v === 'string' && LIMITS[k] ? v.slice(0, LIMITS[k]) : v]));

  // Shrink, upload, then add to the note. `entryId` null starts a new note with the photos picked together.
  const addPhotos = async (fileList, entryId) => {
    const files = [...fileList];
    if (!files.length) return;
    setErr('');
    const room = Math.max(0, MAX_PHOTOS - numberedPhotos(contentRef.current).length);
    const take = files.slice(0, room);
    const failed = [];
    let target = entryId;
    if (take.length) setUploading({ done: 0, total: take.length });
    for (let i = 0; i < take.length; i++) {
      try {
        const { blob, w, h } = await shrinkImage(take[i]);
        const photo = { id: newId('p'), w, h };
        const { error } = await sb.storage.from(BUCKET).upload(photoPath(id, photo.id), await blob.arrayBuffer(), { contentType: 'image/jpeg' });
        if (error) throw new Error(error.message);
        const shown = URL.createObjectURL(blob);
        setUrls((u) => ({ ...u, [photo.id]: shown }));
        const into = target || (target = newId('e'));
        // Added to whatever the form holds now, so words typed while this photo was going up are kept.
        change((c) => (c.entries.some((e) => e.id === into)
          ? { ...c, entries: c.entries.map((e) => (e.id === into ? { ...e, photos: [...e.photos, photo] } : e)) }
          : { ...c, entries: [...c.entries, { ...blankEntry([photo]), id: into }] }));
      } catch { failed.push(take[i].name); }
      setUploading({ done: i + 1, total: take.length });
    }
    setUploading(null);
    const said = [];
    if (failed.length) said.push(`${failed.length} photo${failed.length === 1 ? '' : 's'} did not upload: ${failed.join(', ')}. Try adding ${failed.length === 1 ? 'it' : 'them'} again.`);
    if (take.length < files.length) said.push(`Only ${take.length} of ${files.length} photos ${take.length === 1 ? 'was' : 'were'} added: a report can hold up to ${MAX_PHOTOS}.`);
    setErr(said.join(' '));
  };
  const dropFiles = (photoIds) => { if (photoIds.length) sb.storage.from(BUCKET).remove(photoIds.map((p) => photoPath(id, p))); };
  const removePhoto = (photoId) => {
    change((c) => ({ ...c, cover: c.cover === photoId ? null : c.cover, entries: c.entries.map((e) => ({ ...e, photos: e.photos.filter((p) => p.id !== photoId) })) }));
    dropFiles([photoId]);
  };
  const removeEntry = (entry) => {
    const gone = entry.photos.map((p) => p.id);
    change((c) => ({ ...c, cover: gone.includes(c.cover) ? null : c.cover, entries: c.entries.filter((e) => e.id !== entry.id) }));
    dropFiles(gone);
  };
  const tidy = async () => {
    setTidyErr(''); setBusy('tidy');
    try {
      const result = await reportsFn('tidy', tidyRequest(contentRef.current));
      change((c) => applyTidy(c, result));
      setTidied(true);
    } catch (x) { setTidyErr(x.message); }
    setBusy('');
  };
  const makeReport = async () => {
    setBuildErr(''); setBusy('build');
    try {
      if (!(await save())) throw new Error("Your last changes couldn't be saved. Check your signal and try again.");
      await reportsFn('build', { id });
    } catch (x) { setBuildErr(x.message); }
    await refreshRow();
    setBusy('');
  };

  // The finished report: what was built, under the names the builder gave the files.
  const output = row?.status === 'ready' ? row.output : null;
  const built = output ? photos.filter((p) => output.photo_names?.[p.id]).map((p) => ({ ...p, name: output.photo_names[p.id] })) : [];
  const stale = !!output && (dirty || Date.parse(row.updated_at) > Date.parse(output.content_at));
  const slow = waiting && Date.now() - Date.parse(row.build_requested_at || '') > SLOW_MS;
  const blocker = buildBlocker(content);
  const problem = row?.status === 'error' ? (row.build_error || 'The report could not be made. Try again.') : buildErr;

  // Sharing takes two taps on purpose: phones only open the share sheet straight from a tap, and the
  // files have to be fetched first.
  const prepareShare = async (kind) => {
    setShareErr(''); setBusy('share-' + kind);
    try {
      const wanted = [{ url: links.pdf, name: output.pdf_name, type: 'application/pdf' },
        ...(kind === 'all' ? built.map((p) => ({ url: urls[p.id], name: p.name, type: 'image/jpeg' })) : [])];
      const files = [];
      for (const item of wanted) {
        const got = await fetch(item.url);
        if (!got.ok) throw new Error('missing');
        files.push(new File([await got.blob()], item.name, { type: item.type }));
      }
      setShareSet({ files });
    } catch { setShareErr("Couldn't get the files ready to share. Check your signal and try again, or use the download links."); }
    setBusy('');
  };
  const shareNow = async () => {
    const files = shareSet.files;
    setShareSet(null);
    try { await navigator.share({ files, title: output.pdf_name.replace(/\.pdf$/i, '') }); }
    catch (x) { if (x?.name !== 'AbortError') setShareErr('Sharing did not go through. The download links still work.'); }
  };

  const removeReport = async () => {
    setErr(''); setBusy('delete');
    try {
      const files = [...photos.map((p) => photoPath(id, p.id)), row?.output?.pdf_path, row?.output?.zip_path].filter(Boolean);
      if (files.length) await sb.storage.from(BUCKET).remove(files);
      await q(sb.from('site_reports').delete().eq('id', id));
      markSaved(JSON.stringify(contentRef.current)); // nothing left to save on the way out
      dropDraft(id);
      window.location.hash = '/reports';
    } catch (x) { setErr(x.message); setBusy(''); }
  };

  return (
    <Page>
      <div className="spread"><h1>{content.job.name.trim() || 'New report'}</h1><span className="savestate small muted" role="status">{saveLabel}</span></div>

      <div className="card">
        <label htmlFor="rj-name">Job name</label>
        <input id="rj-name" maxLength={LIMITS.job_name} value={content.job.name} onChange={(e) => setJob({ name: e.target.value })} placeholder="The name that goes on the cover" />
        <label htmlFor="rj-sub">Second line</label>
        <input id="rj-sub" maxLength={LIMITS.subtitle} value={content.job.subtitle} onChange={(e) => setJob({ subtitle: e.target.value })} placeholder="Suite, area or phase (optional)" />
        <AddressBlock label="Street address" value={content.job}
          onChange={(p) => setJob({ ...clipTo(p), ...(p.address !== undefined && p.town === undefined ? { place_id: null, lat: null, lng: null } : {}) })}
          onPicked={(a) => setJob({ lat: a.lat ?? null, lng: a.lng ?? null, place_id: a.place_id || null })} />
        <div className="row rpt-two">
          <div><label htmlFor="rj-no">Report number</label><input id="rj-no" maxLength={LIMITS.report_no} value={content.report_no} onChange={setTop('report_no')} /></div>
          <div><label htmlFor="rj-date">Date</label><input id="rj-date" type="date" value={content.date} onChange={setTop('date')} /></div>
        </div>
        <div className="row rpt-two">
          <div><label htmlFor="rj-by">Prepared by</label><input id="rj-by" maxLength={LIMITS.prepared_by} value={content.prepared_by} onChange={setBy('prepared_by')} autoComplete="name" /></div>
          <div><label htmlFor="rj-role">Role</label><input id="rj-role" maxLength={LIMITS.role} value={content.role} onChange={setBy('role')} placeholder="Optional" /></div>
        </div>
      </div>

      <h2>Notes and photos</h2>
      {content.entries.map((entry, i) => (
        <EntryCard key={entry.id} entry={entry} index={i} numbers={entry.photos.map((p) => numberOf[p.id])} urls={urls} coverId={coverId} busy={!!uploading}
          onChange={(patch) => setEntry(entry.id, patch)} onRemove={() => removeEntry(entry)} onRemovePhoto={removePhoto}
          onAddPhotos={(files) => addPhotos(files, entry.id)} onCover={(photoId) => change((c) => ({ ...c, cover: photoId }))} />
      ))}
      <div className="card soft">
        <div className="btns" style={{ marginTop: 0 }}>
          <label className="btn rpt-add">Add photos
            <input type="file" accept="image/*" multiple hidden disabled={!!uploading} onChange={(e) => { addPhotos(e.target.files, null); e.target.value = ''; }} /></label>
          <button type="button" className="btn alt" onClick={() => change((c) => ({ ...c, entries: [...c.entries, blankEntry()] }))}>Add a note without photos</button>
        </div>
        <p className="small muted" style={{ margin: '8px 0 0' }}>Pick the photos that go with one note. Pick again for the next note. {photos.length} of {MAX_PHOTOS} photos used.</p>
        {uploading && <p className="small" role="status" style={{ margin: '8px 0 0' }}>Adding photo {Math.min(uploading.done + 1, uploading.total)} of {uploading.total}…</p>}
        {err && <div className="err">{err}</div>}
      </div>

      <div className="card soft">
        <div className="btns" style={{ marginTop: 0 }}>
          <button type="button" className="btn" disabled={!hasNotes(content) || busy === 'tidy'} onClick={tidy}>{busy === 'tidy' ? 'Tidying…' : 'Tidy my notes'}</button>
          {hasWording(content) && <button type="button" className="btn alt" onClick={() => { change(clearWording); setTidied(false); }}>Put my words back</button>}
        </div>
        {tidied ? <div className="ok">Notes tidied. Read the report wording under each note: that is what prints. Your own words are still in every Note box.</div>
          : <p className="small muted" style={{ margin: '8px 0 0' }}>Turns your rough notes into report wording: a title and description for each note, what got done, what is still open, and an overview. Only your words are sent, never the photos, and nothing prints until you have read it.</p>}
        {tidyErr && <div className="err">{tidyErr}</div>}
      </div>

      <div className="card">
        <label htmlFor="rj-overview" style={{ marginTop: 0 }}>Overview</label>
        <textarea id="rj-overview" maxLength={LIMITS.overview} value={content.overview} onChange={setTop('overview')} placeholder="Two or three sentences for the top of the report (optional)" />
        <label className="check"><input type="checkbox" checked={!!content.show_business} onChange={(e) => change((c) => ({ ...c, show_business: e.target.checked }))} />
          <span>Show my business name on this report</span></label>
        <p className="small muted" style={{ margin: 0 }}>Off: no company name anywhere on the report or its files.</p>
      </div>

      <div className="card">
        <h2>Make report</h2>
        {blocker && <p className="small muted">{blocker}</p>}
        {waiting && (
          <div className="card soft" role="status" style={{ margin: 0 }}>Building your report. It takes a minute or two, and you can leave this page and come back.
            {slow && <div style={{ marginTop: 8 }}>This is taking longer than usual.
              <div className="btns"><button type="button" className="btn sm" disabled={busy === 'build'} onClick={makeReport}>Try again</button></div></div>}
          </div>
        )}
        {!waiting && problem && <div className="err">{problem}</div>}
        {output && !waiting && (<>
          <div className="ok">Your report is ready{output.pages ? `: ${output.pages} pages` : ''}.</div>
          {stale && <p className="small"><strong>You changed this report after the PDF was made.</strong> Make it again to include the changes.</p>}
          {links.pdf && (
            <div className="btns">
              <a className="btn" href={links.pdf} target="_blank" rel="noreferrer">Open PDF</a>
              <a className="btn alt" href={namedLink(links.pdf, output.pdf_name)} download={output.pdf_name}>Download PDF</a>
              {links.zip && <a className="btn alt" href={namedLink(links.zip, output.zip_name)} download={output.zip_name}>Download all photos (ZIP)</a>}
            </div>
          )}
          {links.pdf && canShareFiles() && (
            <div className="btns">
              {shareSet ? <button type="button" className="btn" onClick={shareNow}>Share now ({shareSet.files.length} file{shareSet.files.length === 1 ? '' : 's'})</button> : (<>
                <button type="button" className="btn alt" disabled={busy.startsWith('share')} onClick={() => prepareShare('pdf')}>{busy === 'share-pdf' ? 'Getting the PDF…' : 'Share PDF'}</button>
                {built.length > 0 && <button type="button" className="btn alt" disabled={busy.startsWith('share')} onClick={() => prepareShare('all')}>{busy === 'share-all' ? 'Getting the files…' : 'Share PDF and photos'}</button>}
              </>)}
            </div>
          )}
          {shareErr && <div className="err">{shareErr}</div>}
          {built.length > 0 && (<>
            <p className="small muted" style={{ margin: '12px 0 0' }}>Each photo, named as in the report. Tap one to download it.</p>
            <div className="photogrid rpt-files">{built.map((p) => (
              <a key={p.id} className="ph" href={namedLink(urls[p.id], p.name)} download={p.name} title={p.name} aria-label={`Download photo ${p.n}`}>
                {urls[p.id] ? <img src={urls[p.id]} alt="" loading="lazy" /> : <span className="small">Photo {p.n}</span>}
                <span className="rpt-n" aria-hidden="true">{p.n}</span></a>))}
            </div>
          </>)}
        </>)}
        {!waiting && (
          // Once a PDF exists, opening and sending it comes first; making it again steps back unless the text has changed.
          <div className="btns"><button type="button" className={'btn' + (output && !stale ? ' alt' : '')} disabled={!!blocker || busy === 'build' || !!uploading} onClick={makeReport}>
            {busy === 'build' ? 'Starting…' : output ? 'Make report again' : problem ? 'Try again' : 'Make report'}</button></div>
        )}
      </div>

      <div className="rpt-end">
        {!askDelete ? <button type="button" className="link small" onClick={() => setAskDelete(true)}>Delete report</button> : (
          <div className="card soft">Delete this report, its photos and its PDF? This cannot be undone.
            <div className="btns"><button type="button" className="btn sm danger" disabled={busy === 'delete'} onClick={removeReport}>Yes, delete it</button>
              <button type="button" className="btn sm alt" onClick={() => setAskDelete(false)}>Keep it</button></div></div>
        )}
      </div>
    </Page>
  );
}
