// The demo copy (`vite build --mode demo`, served from /demo/). The same app, talking to a pretend database in the
// browser that is filled with made-up people and jobs. It has no address, key or login for the real one.
//
// - Every request the app makes goes through answer() below. Any request to another website is refused.
// - Changes are kept in this browser until the day ends or someone taps "Start over", so a job signed as the homeowner
//   shows as signed in the office. They are kept as a list of the requests made, played back when a page opens.
import { Db, DbError, parseSelect, readParams, pick, shape } from './db.js';
import { pictureUrl } from './pictures.js';
import { mountBar } from './bar.js';

export const DEMO = true;
export const demoUrl = 'https://demo.invalid';
const INNER = 'https://demo-inner.invalid';          // the customer and sub pages' own code, talking to the same pretend database
const LOG = 'changes';

// The demo sits on the same website as the real app, so everything it remembers gets its own prefix. That way it can
// never read or change the real app's sign-in or settings in this browser.
const PREFIX = 'rwt-demo:';
for (const how of ['getItem', 'setItem', 'removeItem']) {
  const real = Storage.prototype[how];
  Storage.prototype[how] = function (key, ...rest) { return real.call(this, PREFIX + key, ...rest); };
}
const realFetch = window.fetch.bind(window);

export const who = () => sessionStorage.getItem('who') || 'owner';

let clock = null;                                     // set while old changes are played back
const db = new Db(() => (clock ? new Date(clock) : new Date()));
let people;                                           // { owner: { email, name, id }, crew: ... }, filled in with the data
let trainings = null;
// The sample data borrows the app's own math, and the app's files import this one, so it loads on first use instead of
// at the top: importing it there would go round in a circle.
let RPC, filling = null;
const ready = () => (filling ||= Promise.all([import('./data.js'), import('./rpc.js')]).then(([data, rpc]) => {
  RPC = rpc.RPC;
  people = data.fillDemo(db);
  db.after = (...a) => rpc.after(db, ...a);
  db.dirty = false;
  if (import.meta.env.DEV || new URLSearchParams(location.search).has('check')) window.demoDb = db;
}));

// ---------------- signing in ----------------
const b64 = (o) => btoa(JSON.stringify(o)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
function session(as = who()) {
  const p = people[as] || people.owner, exp = Math.floor(Date.now() / 1000) + 30 * 86400;
  const user = { id: p.user_id, aud: 'authenticated', role: 'authenticated', email: p.email, app_metadata: { provider: 'google', providers: ['google'] }, user_metadata: { full_name: p.name }, created_at: '2026-01-02T15:00:00Z' };
  return { access_token: `${b64({ alg: 'none' })}.${b64({ sub: p.user_id, email: p.email, role: 'authenticated', exp })}.demo`, refresh_token: as, token_type: 'bearer', expires_in: 30 * 86400, expires_at: exp, user };
}
function whoIs(headers) {
  const jwt = (headers.get('authorization') || '').split('.')[1];
  let email = '', user_id = null;
  try { const c = JSON.parse(atob(jwt.replace(/-/g, '+').replace(/_/g, '/'))); email = c.email; user_id = c.sub; } catch { /* a public page */ }
  return { email, user_id, admin: !!email && db.all('admin_emails').some((a) => a.email === email), employee: email ? db.all('employees').find((e) => e.email === email && e.status !== 'terminated') : null };
}

// ---------------- answering one request ----------------
const reply = (body, status = 200, headers = {}) => new Response(status === 204 ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } });

function table(name, method, url, headers, body) {
  const params = url.searchParams, prefer = headers.get('prefer') || '', at = readParams(params);
  const fields = parseSelect(params.get('select') || '*');
  const one = (headers.get('accept') || '').includes('pgrst.object');
  const out = (rows, status, more) => {
    if (!one) return reply(rows, status, more);
    if (rows.length === 1) return reply(rows[0], status, more);
    return reply({ code: 'PGRST116', details: `The result contains ${rows.length} rows`, hint: null, message: 'Cannot coerce the result to a single JSON object' }, 406);
  };
  if (method === 'GET' || method === 'HEAD') {
    db.cache = new Map();
    const page = { ...at[''], limit: null, offset: 0 };
    let rows = pick(db.all(name), page).map((r) => shape(db, name, r, fields, at)).filter(Boolean);
    const total = rows.length;
    rows = pick(rows, { tests: [], order: null, limit: at[''].limit, offset: at[''].offset });
    db.cache = null;
    const range = { 'Content-Range': `${rows.length ? `0-${rows.length - 1}` : '*'}/${prefer.includes('count=') ? total : '*'}` };
    return method === 'HEAD' ? new Response(null, { status: 200, headers: range }) : out(rows, 200, range);
  }
  let rows;
  if (method === 'POST') {
    const list = Array.isArray(body) ? body : [body];
    const merge = prefer.includes('resolution=');
    rows = list.map((r) => (merge ? db.upsert(name, r, params.get('on_conflict'), prefer.includes('ignore-duplicates')) : db.insert(name, r))).filter(Boolean);
  } else {
    rows = pick(db.all(name), at['']);
    if (method === 'PATCH') db.update(name, rows, body); else if (method === 'DELETE') db.remove(name, rows);
  }
  if (!prefer.includes('return=representation')) return reply(null, method === 'POST' ? 201 : 204);
  return out(rows.map((r) => shape(db, name, r, fields, {})), method === 'POST' ? 201 : 200);
}

function auth(path, method, body) {
  if (path === 'logout') return reply(null, 204);
  if (path === 'user') return reply(session().user);
  if (path === 'token' || path === 'signup') return reply(session());
  return reply({});                                    // "email me a link": pretend it went out
}

function storage(path, method, body) {
  const list = (paths, bucket) => paths.map((p) => ({ path: p, error: null, signedURL: `/object/sign/${bucket}/${encodeURI(p)}` }));
  let m;
  if ((m = path.match(/^object\/sign\/([^/]+)$/))) return reply(list(body.paths, m[1]));
  if ((m = path.match(/^object\/upload\/sign\/([^/]+)\/(.+)$/))) return reply({ url: `/object/upload/sign/${m[1]}/${m[2]}?token=demo` });
  if (path.startsWith('object/list/')) return reply([{ name: body.search || 'file', id: 'demo', metadata: { size: 200000, mimetype: 'image/jpeg' } }]);
  return reply([]);
}

let portalCode = null;
async function functions(name, body, request) {
  if (name === 'portal') {
    portalCode ||= import('./portal_code.js').then((m) => m.serve);
    const r = await (await portalCode)(new Request(request.url, { method: 'POST', headers: request.headers, body: JSON.stringify(body) }));
    // photo links in the answer point at the pretend storage; swap in the pictures themselves
    const text = await r.text();
    const swapped = text.replace(new RegExp(`"${INNER}/storage/v1/object/sign/[^/]+/([^"?]+)[^"]*"`, 'g'), (_, p) => JSON.stringify(pictureUrl(decodeURI(p))));
    return new Response(swapped, { status: r.status, headers: { 'Content-Type': 'application/json' } });
  }
  if (name === 'records' && body.action === 'search') {
    const want = String(body.q || '').toLowerCase();
    return reply({ results: db.all('properties').filter((p) => p.address.toLowerCase().includes(want.replace(/^\d+\s*/, ''))).slice(0, 5).map((p) => ({ address: p.address, town: p.town, state: p.state, zip: p.zip, lat: p.lat, lng: p.lng })) });
  }
  if (name === 'inspection-ai') {
    const i = db.get('inspections', body.inspection_id), sample = db.all('inspections').find((x) => x.ai_items?.items?.length);
    if (i && sample) db.update('inspections', [i], { status: 'ready', ai_summary: sample.ai_summary, ai_items: structuredClone(sample.ai_items) });
  }
  return reply({ ok: true });                          // emails, bug reports and so on: nothing leaves the demo
}

async function answer(request, body) {
  const url = new URL(request.url), method = request.method;
  const [, area, , ...rest] = url.pathname.split('/');
  const path = rest.join('/');
  try {
    if (/training/.test(url.pathname + url.search) || /my_hr|test/.test(path)) await loadTrainings();
    if (area === 'auth') return auth(path, method, body);
    if (area === 'storage') return storage(path, method, body);
    if (area === 'functions') return await functions(path, body || {}, request);
    if (path.startsWith('rpc/')) {
      const f = RPC[path.slice(4)];
      if (!f) { console.error('demo: no function', path); return reply({ code: 'PGRST202', message: `demo: no function ${path.slice(4)}` }, 404); }
      return reply(f(db, whoIs(request.headers), body || Object.fromEntries(url.searchParams)) ?? null);
    }
    return table(path, method, url, request.headers, body);
  } catch (e) {
    if (e instanceof DbError) return reply({ code: e.code, message: e.message, details: null, hint: null }, e.status);
    console.error('demo', url.pathname, e);
    return reply({ code: 'DEMO', message: 'Something went wrong in the demo. Tap Start over.' }, 500);
  }
}

// The training lessons and tests are big, so they load the first time a screen needs them.
function loadTrainings() { trainings ||= import('./trainings.js').then((m) => m.fillTrainings(db)); return trainings; }

// ---------------- remembering changes ----------------
let played = 0, line = Promise.resolve();
const read = () => { try { const v = JSON.parse(localStorage.getItem(LOG) || '{}'); return v.day === db.today() ? v.list : []; } catch { return []; } };
function keep(entry) {
  const list = [...read(), entry];
  try { localStorage.setItem(LOG, JSON.stringify({ day: db.today(), list })); } catch { /* full: this change lasts until the page is reloaded */ }
  played = list.length;
}
async function catchUp() {
  const list = read();
  for (; played < list.length; played++) {
    const e = list[played];
    clock = e.at; db.reseed(e.at);
    await answer(new Request(e.url, { method: e.method, headers: e.headers }), e.body);
  }
  clock = null;
}
export function startOver() { localStorage.removeItem(LOG); location.reload(); }

async function handle(request) {
  const text = ['GET', 'HEAD'].includes(request.method) ? '' : await request.text();
  let body = null;
  try { body = text ? JSON.parse(text) : null; } catch { /* a file */ }
  if (request.url.startsWith(INNER)) return answer(request, body);      // part of an outer request already in line
  const turn = line.then(async () => {
    await ready();
    await catchUp();
    const at = Date.now();
    db.dirty = false; db.reseed(at); clock = at;
    const r = await answer(new Request(request.url, { method: request.method, headers: request.headers }), body);
    clock = null;
    if (db.dirty) keep({ at, url: request.url, method: request.method, headers: Object.fromEntries(['authorization', 'prefer', 'accept'].map((h) => [h, request.headers.get(h)]).filter((x) => x[1])), body });
    return r;
  });
  line = turn.catch(() => {});
  return turn;
}
window.fetch = async (input, init) => {
  const request = new Request(input, init), url = new URL(request.url);
  if (request.url.startsWith(demoUrl) || request.url.startsWith(INNER)) return handle(request);
  if (url.origin === location.origin || url.protocol === 'blob:' || url.protocol === 'data:') return realFetch(input, init);
  throw new TypeError('The demo does not contact other websites.');
};

// ---------------- the app's own connection ----------------
export const demoOptions = {
  auth: { persistSession: true, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'auth',
    storage: { getItem: async () => { await ready(); return who() === 'out' ? null : JSON.stringify(session()); }, setItem: () => { if (who() === 'out') sessionStorage.setItem('who', 'owner'); }, removeItem: () => sessionStorage.setItem('who', 'out') } },
};
const uploads = {};
export function demoClient(sb) {
  const urlFor = (p) => uploads[p] || pictureUrl(p);
  const save = async (p, file) => { uploads[p] = URL.createObjectURL(file); return { data: { path: p }, error: null }; };
  const bucket = {
    upload: save, uploadToSignedUrl: (p, _t, file) => save(p, file), remove: async () => ({ data: [], error: null }), list: async () => ({ data: [], error: null }),
    createSignedUrl: async (p) => ({ data: { signedUrl: urlFor(p) }, error: null }),
    createSignedUrls: async (paths) => ({ data: paths.map((path) => ({ path, signedUrl: urlFor(path), error: null })), error: null }),
  };
  Object.defineProperty(sb, 'storage', { value: { from: () => bucket } });
  sb.auth.signInWithOAuth = async () => { sessionStorage.setItem('who', 'owner'); location.reload(); return { data: {}, error: null }; };
  return sb;
}

export function startDemo() {
  document.title = 'Running With Tools (demo)';
  ready().then(() => mountBar({ db, who, startOver }));
}
