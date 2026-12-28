// Drawn signatures: mouse or trackpad on a computer, finger on a phone or tablet.
import React, { useEffect, useRef } from 'react';
import { fmtDate } from './lib.js';

export function SignaturePad({ onChange }) {
  const ref = useRef(null);
  const drawing = useRef(false);
  const dirty = useRef(false);
  const changed = useRef(onChange);
  changed.current = onChange;
  useEffect(() => {
    const c = ref.current;
    const ratio = window.devicePixelRatio || 1;
    const rect = c.getBoundingClientRect();
    c.width = rect.width * ratio; c.height = rect.height * ratio;
    const ctx = c.getContext('2d');
    ctx.scale(ratio, ratio); ctx.lineWidth = 2.5; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#000';
    const pos = (e) => { const r = c.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    const down = (e) => { e.preventDefault(); drawing.current = true; const [x, y] = pos(e); ctx.beginPath(); ctx.moveTo(x, y); c.setPointerCapture?.(e.pointerId); };
    const move = (e) => { if (!drawing.current) return; e.preventDefault(); const [x, y] = pos(e); ctx.lineTo(x, y); ctx.stroke(); dirty.current = true; };
    const up = () => { if (!drawing.current) return; drawing.current = false; if (dirty.current) changed.current(c.toDataURL('image/png')); };
    c.addEventListener('pointerdown', down); c.addEventListener('pointermove', move);
    c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up); c.addEventListener('pointerleave', up);
    return () => { c.removeEventListener('pointerdown', down); c.removeEventListener('pointermove', move); c.removeEventListener('pointerup', up); c.removeEventListener('pointercancel', up); c.removeEventListener('pointerleave', up); };
  }, []);
  const clear = () => { const c = ref.current; c.getContext('2d').clearRect(0, 0, c.width, c.height); dirty.current = false; changed.current(''); };
  return (<div><canvas ref={ref} className="sigpad" /><div className="spread small"><span className="muted">Sign above with your finger or mouse</span><button type="button" className="link" onClick={clear}>Clear</button></div></div>);
}

// Today's date, shown under a signature, in the business's time zone.
export const todayEastern = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
export function SignDate() {
  return <div className="sigdate"><span className="muted small">Date</span> <strong>{fmtDate(todayEastern())}</strong></div>;
}

// Print name + drawn signature + date, all in one block.
export function SignBlock({ name, setName, setSig, nameLabel = 'Print your full name' }) {
  return (<div className="signblock">
    <label>{nameLabel}</label>
    <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
    <label>Signature</label>
    <SignaturePad onChange={setSig} />
    <SignDate />
  </div>);
}

// A signature already on file: the drawing, then the printed name and date.
export function SignedLine({ png, name, date }) {
  return (<div className="signed">
    {png && <img className="sigimg" src={png} alt={'Signature of ' + (name || 'signer')} />}
    <div className="small">{[name, date && fmtDate(date)].filter(Boolean).join(' · ')}</div>
  </div>);
}
