// Dragging on the Commercial schedule. One set of rules for the mouse and for fingers: a mouse drags once it moves,
// a finger has to press and hold first so the page can still be scrolled. Where something can land is marked in the page:
//   data-track="<row>" data-from data-days   a timeline row; the day comes from how far across it you are
//   data-day="YYYY-MM-DD"                    a calendar day or a day in a list
//   data-block="<id>"                        a piece of work, for dropping a person on it
import { useEffect, useRef, useState } from 'react';
import { addDays } from './commercial_calc.js';

const HOLD = 280, EDGE = 56;

function locate(x, y) {
  const el = document.elementFromPoint(x, y);
  if (!el) return null;
  const block = el.closest('[data-block]')?.dataset.block || null, track = el.closest('[data-track]');
  if (track) {
    const r = track.getBoundingClientRect(), days = Number(track.dataset.days);
    return { block, row: track.dataset.track, day: addDays(track.dataset.from, Math.min(days - 1, Math.max(0, Math.floor(((x - r.left) / r.width) * days)))) };
  }
  const day = el.closest('[data-day]')?.dataset.day;
  return day || block ? { block, row: null, day: day || null } : null;
}

// onDrop(payload, over, from). Returns { drag: { payload, over, from } while dragging, start(event, payload), chip: ref for the label that follows the pointer }.
export function useDrag(onDrop) {
  const [drag, setDrag] = useState(null);
  const chip = useRef(null), live = useRef(null), drop = useRef(onDrop);
  drop.current = onDrop;
  useEffect(() => {
    const hold = (e) => { if (live.current?.on) e.preventDefault(); };     // once something is picked up, the page must not scroll under it
    window.addEventListener('touchmove', hold, { passive: false });
    return () => { window.removeEventListener('touchmove', hold); live.current?.stop(false); };
  }, []);

  const start = (e, payload) => {
    if (e.button || live.current) return;
    const touch = e.pointerType !== 'mouse';
    const s = { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, on: false, from: locate(e.clientX, e.clientY), over: null };
    const show = () => {
      if (chip.current) chip.current.style.transform = `translate(${Math.min(s.x + 14, window.innerWidth - 190)}px, ${s.y + (touch ? -64 : 16)}px)`;
      const o = locate(s.x, s.y);
      if (o?.day !== s.over?.day || o?.row !== s.over?.row || o?.block !== s.over?.block) { s.over = o; setDrag({ payload, from: s.from, over: o }); }
    };
    const edges = () => {                                                    // near an edge, scroll that way
      if (!s.on) return;
      const low = window.innerWidth < 900 ? EDGE + 60 : EDGE;                // the phone's menu bar covers the bottom
      const dy = s.y < EDGE ? -9 : s.y > window.innerHeight - low ? 9 : 0;
      if (dy) window.scrollBy(0, dy);
      const box = document.elementFromPoint(s.x, s.y)?.closest('.tl-scroll');
      let dx = 0;
      if (box) { const r = box.getBoundingClientRect(), left = r.left + (box.querySelector('.tl-label')?.offsetWidth || 0); dx = s.x > r.right - 40 ? 9 : s.x < left + 24 ? -9 : 0; if (dx) box.scrollLeft += dx; }
      if (dx || dy) show();
      s.raf = requestAnimationFrame(edges);
    };
    const begin = () => {
      s.on = true;
      document.body.classList.add('is-dragging');
      window.getSelection()?.removeAllRanges();
      if (touch) navigator.vibrate?.(15);
      s.over = locate(s.x, s.y);
      setDrag({ payload, from: s.from, over: s.over });
      requestAnimationFrame(show);
      s.raf = requestAnimationFrame(edges);
    };
    const move = (ev) => {
      if (ev.pointerId !== e.pointerId) return;
      s.x = ev.clientX; s.y = ev.clientY;
      const far = Math.hypot(s.x - s.x0, s.y - s.y0);
      if (s.on) show();
      else if (touch) { if (far > 9) s.stop(false); }                         // a swipe, not a hold
      else if (far > 5) begin();
    };
    const up = (ev) => { if (ev.pointerId === e.pointerId) s.stop(true); };
    const cancel = (ev) => { if (ev.pointerId === e.pointerId) s.stop(false); };
    const key = (ev) => { if (ev.key === 'Escape' && s.on) { ev.preventDefault(); s.stop(false); } };
    const menu = (ev) => { if (touch) ev.preventDefault(); };                 // no copy/paste menu on a long press
    s.stop = (commit) => {
      clearTimeout(s.timer); cancelAnimationFrame(s.raf);
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', cancel);
      window.removeEventListener('keydown', key); window.removeEventListener('contextmenu', menu);
      live.current = null;
      if (!s.on) return;
      s.on = false;
      document.body.classList.remove('is-dragging');
      const eat = (ev) => { ev.stopPropagation(); ev.preventDefault(); };      // letting go is not also a click
      window.addEventListener('click', eat, true);
      setTimeout(() => window.removeEventListener('click', eat, true), 60);
      const over = commit ? locate(s.x, s.y) : null;
      setDrag(null);
      if (over) drop.current(payload, over, s.from);
    };
    live.current = s;
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', cancel);
    window.addEventListener('keydown', key); window.addEventListener('contextmenu', menu);
    if (touch) s.timer = setTimeout(begin, HOLD);
  };
  return { drag, start, chip };
}
