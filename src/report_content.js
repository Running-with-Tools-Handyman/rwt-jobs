// What a site report holds while it is being written, and the small rules about it.
// A report is one JSON document (the `content` column of site_reports):
//
//   { v: 1,
//     job: { name, subtitle, address, town, state, zip, lat, lng, place_id },
//     report_no, date, prepared_by, role, show_business, overview, cover,
//     entries: [ { id, photos: [{ id, w, h }], note, materials, rfi, callout,
//                  title, description, done, open } ] }
//
// `note` is the owner's own words and is never changed by the app. `title`, `description`, `done`
// and `open` are the report wording: filled by "Tidy my notes" or by hand, and what the report prints.
// The builder that turns this into a PDF is tools/reports/from_app.py.

// How many characters each box may hold: sized so a full box still fits on a page of the report.
// The same numbers live in tools/reports/from_app.py and supabase/functions/reports/core.js; a test
// keeps the three in step.
export const LIMITS = {
  job_name: 60, subtitle: 80, address: 60, town: 30, state: 20, zip: 10,
  report_no: 12, date: 20, prepared_by: 32, role: 32, overview: 800,
  title: 60, note: 800, description: 800, done: 400, open: 400, materials: 400, rfi: 400,
};
export const MAX_PHOTOS = 40;
export const PHOTO_EDGE = 2000; // photos are shrunk to this many pixels on the long side before they upload

const WORDING = ['title', 'description', 'done', 'open'];

// Ids go into storage paths and file names, so: letters, digits, - and _ only.
export const newId = (prefix) => prefix + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
export const photoPath = (reportId, photoId) => `${reportId}/${photoId}.jpg`;

export function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export const blankEntry = (photos = []) => ({
  id: newId('e'), photos, note: '', materials: '', rfi: '', callout: false, title: '', description: '', done: '', open: '',
});

export function blankContent(reportNo, by = {}) {
  return {
    v: 1,
    job: { name: '', subtitle: '', address: '', town: '', state: '', zip: '', lat: null, lng: null, place_id: null },
    report_no: reportNo, date: today(), prepared_by: by.prepared_by || '', role: by.role || '',
    show_business: false, overview: '', cover: null, entries: [],
  };
}

// A stored report with anything missing filled in, so the form never meets an undefined box.
export function normalize(content) {
  const c = content && typeof content === 'object' ? content : {};
  const blank = blankContent('', {});
  return {
    ...blank, ...c, date: c.date ?? blank.date,
    job: { ...blank.job, ...(c.job && typeof c.job === 'object' ? c.job : {}) },
    entries: (Array.isArray(c.entries) ? c.entries : []).map((e) => ({
      ...blankEntry(), ...e, photos: Array.isArray(e?.photos) ? e.photos.filter((p) => p && typeof p.id === 'string') : [],
    })),
  };
}

// Every photo in report order, numbered from 1: [{ n, id, entryId }]
export function numberedPhotos(content) {
  const out = [];
  for (const entry of content.entries) for (const photo of entry.photos) out.push({ n: out.length + 1, id: photo.id, entryId: entry.id });
  return out;
}

// What still stops Make report, in words for the owner; '' when it can be made.
export function buildBlocker(content) {
  const hasName = !!content.job.name.trim();
  const hasPhoto = content.entries.some((e) => e.photos.length);
  if (hasName && hasPhoto) return '';
  if (!hasName && !hasPhoto) return 'Add a job name and at least one photo to make the report.';
  return hasName ? 'Add at least one photo to make the report.' : 'Add a job name to make the report.';
}

// What "Tidy my notes" sends: words only. No photo ids, no links.
export function tidyRequest(content) {
  return {
    job_name: content.job.name,
    entries: content.entries.map((e) => ({ id: e.id, note: e.note, materials: e.materials, rfi: e.rfi, photos: e.photos.length })),
  };
}

export const hasNotes = (content) => content.entries.some((e) => e.note.trim());
export const hasWording = (content) => content.entries.some((e) => WORDING.some((k) => e[k].trim()));

// Put the AI's wording into the report. Notes are left alone. Materials are filled only where the
// owner listed none, the callout switch is only ever turned on, and an overview he wrote himself is kept.
export function applyTidy(content, result) {
  const byId = new Map((result.entries || []).map((r) => [r.id, r]));
  const overview = typeof result.overview === 'string' ? result.overview : '';
  const replace = overview && (!content.overview.trim() || content.overview === content.ai_overview);
  return {
    ...content,
    overview: replace ? overview : content.overview,
    ai_overview: replace ? overview : content.ai_overview,
    entries: content.entries.map((e) => {
      const r = byId.get(e.id);
      if (!r) return e;
      return {
        ...e, title: r.title || '', description: r.description || '', done: r.done || '', open: r.open || '',
        materials: e.materials.trim() ? e.materials : (r.materials || ''),
        callout: e.callout || r.callout === true,
      };
    }),
  };
}

// "Put my words back": the report wording is emptied, and the overview too if the AI wrote it.
export function clearWording(content) {
  const aiWrote = !!content.ai_overview && content.overview === content.ai_overview;
  return {
    ...content, overview: aiWrote ? '' : content.overview, ai_overview: '',
    entries: content.entries.map((e) => ({ ...e, title: '', description: '', done: '', open: '' })),
  };
}

function decodeWithImg(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('unreadable')); };
    img.src = url;
  });
}

// Shrink a picked photo to a JPEG no larger than `edge` on its long side, turned the right way up.
// Returns { blob, w, h }. Full-size phone photos are slow to send and make a ZIP too big to email.
export async function shrinkImage(file, edge = PHOTO_EDGE) {
  let source;
  try {
    source = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    try { source = await decodeWithImg(file); } catch { throw new Error('This photo could not be read.'); }
  }
  const sw = source.width || source.naturalWidth;
  const sh = source.height || source.naturalHeight;
  const scale = Math.min(1, edge / Math.max(sw, sh));
  const w = Math.max(1, Math.round(sw * scale));
  const h = Math.max(1, Math.round(sh * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff'; // a see-through PNG gets a white backing
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(source, 0, 0, w, h);
  if (source.close) source.close();
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85));
  if (!blob) throw new Error('This photo could not be read.');
  return { blob, w, h };
}
