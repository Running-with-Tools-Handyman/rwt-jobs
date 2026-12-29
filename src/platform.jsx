// What differs between iPhone / iPad, Android, Windows and Mac, kept in one place:
// installing the app, opening private files, taking photos, and working through a lost signal.
import React, { useEffect, useState } from 'react';
import { DEMO } from './demo/off.js';

const nav = typeof navigator === 'undefined' ? {} : navigator;
const UA = nav.userAgent || '';
// An iPad says it is a Mac; only the iPad has a touch screen.
const isIPad = /iPad/.test(UA) || (/Macintosh/.test(UA) && nav.maxTouchPoints > 1);
export const isIOS = isIPad || /iPhone|iPod/.test(UA);
export const isAndroid = /Android/.test(UA);
export const isMac = /Macintosh/.test(UA) && !isIPad;
export const isApple = isIOS || isMac;
export const isPhone = isIOS || isAndroid;   // has a texting app
export const isInstalled = () => nav.standalone === true || !!window.matchMedia?.('(display-mode: standalone)').matches;

// Opens a private file. `getLink` asks for the short-lived link and resolves to it. The tab has to open before
// that wait: iPhones, iPads and Safari block a tab that opens after it, and the tap would seem to do nothing.
export async function openLink(getLink) {
  const w = window.open('', '_blank');
  if (w) w.opener = null;
  let url;
  try {
    url = await getLink();
    if (!url) throw new Error('Could not open the file.');
  } catch (e) { w?.close(); throw e; }
  if (w) w.location.replace(url); else window.location.href = url;
}
// The same for a file in one of the storage buckets.
export const openStored = (sb, bucket, path, seconds = 300) => openLink(async () => {
  const { data, error } = await sb.storage.from(bucket).createSignedUrl(path, seconds);
  if (error) throw new Error(error.message);
  return data?.signedUrl;
});

// iPhones save photos as HEIC, which Windows and Android can't show. Apple devices can read them, so they are
// turned into a JPEG there before uploading. Anything else, or a photo that can't be read, goes up as it is.
export async function webPhoto(file) {
  if (!/^image\/hei[cf]/i.test(file.type) && !/\.hei[cf]$/i.test(file.name || '')) return file;
  const src = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = src;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.naturalWidth; c.height = img.naturalHeight;
    c.getContext('2d').drawImage(img, 0, 0);
    const blob = await new Promise((done) => { c.toBlob(done, 'image/jpeg', 0.9); });
    return blob ? new File([blob], (file.name || 'photo').replace(/\.hei[cf]$/i, '') + '.jpg', { type: 'image/jpeg' }) : file;
  } catch { return file; } finally { URL.revokeObjectURL(src); }
}

// Android's photo picker has no camera in it, so Android gets its own button. An iPhone's picker already offers "Take Photo".
export function CameraButton({ onFiles, disabled = false, className = 'btn sm alt', label = 'Take a photo', ...rest }) {
  if (!isAndroid) return null;
  return (
    <label className={className + (disabled ? ' disabled' : '')} {...rest}>{label}
      <input type="file" className="sr" accept="image/*" capture="environment" aria-label={label} disabled={disabled}
        onChange={(e) => { const files = [...e.target.files]; e.target.value = ''; if (files.length) onFiles(files); }} />
    </label>);
}

// ---------------- installing ----------------
let prompt = null;                 // Chrome, Edge and Samsung Internet hand over their install window
const listeners = new Set();
const tell = () => listeners.forEach((f) => f());

// Steps for browsers that have no install window of their own.
function steps() {
  if (isIOS) return ['Tap the Share button (the square with an arrow pointing up).', 'Scroll down and tap Add to Home Screen.', 'Tap Add.'];
  if (isAndroid) return ['Tap the menu (three dots).', 'Tap Add to Home screen, then Install.'];
  if (isMac && !/Chrome|Edg|Firefox/.test(UA)) return ['In the menu bar, click File.', 'Click Add to Dock, then Add.'];
  if (/Firefox/.test(UA)) return ['Open this page in Chrome or Edge. Firefox can’t install it on a computer.'];
  return ['Open the browser menu (three dots, top right).', /Edg\//.test(UA) ? 'Click More tools, then Apps, then Install this site as an app.' : 'Click Cast, save, and share, then Install page as app.'];
}
const PLACE = isPhone ? 'home screen' : isMac ? 'Dock' : 'desktop and Start menu';

export function GetApp() {
  const [, redraw] = useState(0);
  useEffect(() => { const f = () => redraw((n) => n + 1); listeners.add(f); return () => { listeners.delete(f); }; }, []);
  if (isInstalled()) return null;
  const install = async () => {
    const p = prompt;
    prompt = null;                 // each one works once
    p.prompt();
    await p.userChoice;
    tell();
  };
  return (
    <div className="card getapp" id="get-app">
      <h2 style={{ marginTop: 0 }}>Put this app on your {isIPad ? 'iPad' : isPhone ? 'phone' : 'computer'}</h2>
      <p className="small muted" style={{ marginTop: 0 }}>It gets its own icon on your {PLACE} and opens full screen, without the browser bars.</p>
      {prompt ? <button type="button" className="btn" onClick={install}>Install the app</button>
        : <ol className="small">{steps().map((s) => <li key={s}>{s}</li>)}</ol>}
    </div>);
}

// Installing always opens the office / employee sign-in, so pages people reach from their own private link
// (a sub's jobs, a customer's tracker, the homeowner portal) go without the install file. Adding one of those
// to a home screen then keeps that page's own address.
const OWN_PAGE = /^#\/(quote|s|e|i|w|t|track|sub|subjoin|subtrain|portal|join|myinfo)(\/|\?|$)/;
function matchManifest() {
  const link = document.querySelector('link[rel="manifest"]');
  const own = OWN_PAGE.test(window.location.hash);
  if (own) link?.remove();
  else if (!link) document.head.append(Object.assign(document.createElement('link'), { rel: 'manifest', href: './manifest.webmanifest' }));
}

// ---------------- no signal ----------------
export function OfflineNote() {
  const [off, setOff] = useState(nav.onLine === false);
  useEffect(() => {
    const on = () => setOff(nav.onLine === false);
    window.addEventListener('online', on); window.addEventListener('offline', on);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', on); };
  }, []);
  return off ? <div className="offnote noprint" role="status">No internet. Changes won’t save until you’re back online.</div> : null;
}

export function startPlatform() {
  document.documentElement.classList.add(isIOS ? 'on-ios' : isAndroid ? 'on-android' : isMac ? 'on-mac' : 'on-pc');
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); prompt = e; tell(); });
  window.addEventListener('appinstalled', () => { prompt = null; tell(); });
  matchManifest();
  window.addEventListener('hashchange', matchManifest);
  // With a mouse wheel, scrolling the page over a number box you just typed in would change the number.
  document.addEventListener('wheel', (e) => { if (e.target.type === 'number' && e.target === document.activeElement) e.target.blur(); }, { passive: true });
  // public/sw.js lets the installed app open without a signal. It never keeps any job or customer data.
  if (import.meta.env.PROD && !DEMO && 'serviceWorker' in nav) window.addEventListener('load', () => { nav.serviceWorker.register('./sw.js').catch(() => { /* the app works without it */ }); });
}
