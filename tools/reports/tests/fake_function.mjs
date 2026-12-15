// A stand-in for the deployed "reports" function, for the builder's tests: the real logic
// (supabase/functions/reports/core.js) over a table and a bucket held in memory.
//
//   REPORTS_BUILDER_KEY=... node fake_function.mjs      prints its port on the first line
//
//   POST /fn             the function itself
//   GET, PUT /file/...   the short-lived storage links
//   POST /admin/row      {id, content} adds a report;  GET /admin/row?id=  reads one;  GET /admin/files  lists the bucket
import http from 'node:http';
import { makeHandler } from '../../../supabase/functions/reports/core.js';

const rows = new Map();
const files = new Map();
let base = '';
let made = 0;

const handle = makeHandler({
  builderKey: process.env.REPORTS_BUILDER_KEY || '', model: 'none',
  isAdmin: async (auth) => auth === 'Bearer owner',
  db: {
    get: async (id) => (rows.has(id) ? structuredClone(rows.get(id)) : null),
    update: async (id, patch, where = {}) => {
      const row = rows.get(id);
      if (!row || Object.entries(where).some(([k, v]) => row[k] !== v)) return null;
      Object.assign(row, structuredClone(patch));
      return structuredClone(row);
    },
    oldestQueued: async () => {
      const queued = [...rows.values()].filter((r) => r.status === 'queued').sort((a, b) => (a.build_requested_at < b.build_requested_at ? -1 : 1));
      return queued.length ? structuredClone(queued[0]) : null;
    },
    businessName: async () => 'Pretend Handyman Co',
  },
  storage: {
    signDownload: async (paths) => Object.fromEntries(paths.filter((p) => files.has(p)).map((p) => [p, `${base}/file/${p}?token=pretend`])),
    signUpload: async (path) => `${base}/file/${path}?token=pretend`,
    remove: async (paths) => { paths.forEach((p) => files.delete(p)); },
  },
  dispatch: async () => {},
  ai: async () => ({}),
  newId: () => `${String(++made).padStart(8, '0')}-0000-4000-8000-000000000000`,
  now: () => new Date().toISOString(),
});

const server = http.createServer(async (req, res) => {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const body = Buffer.concat(chunks);
  const url = new URL(req.url, base);
  const send = (status, data, type = 'application/json') => { res.writeHead(status, { 'content-type': type }); res.end(data); };
  if (url.pathname === '/fn') {
    const answer = await handle(new Request(`${base}/fn`, { method: req.method, headers: req.headers, body: req.method === 'POST' ? body : undefined }));
    return send(answer.status, Buffer.from(await answer.arrayBuffer()));
  }
  if (url.pathname.startsWith('/file/')) {
    const name = decodeURIComponent(url.pathname.slice('/file/'.length));
    if (req.method === 'PUT') { files.set(name, body); return send(200, '{}'); }
    return files.has(name) ? send(200, files.get(name), 'application/octet-stream') : send(404, '{}');
  }
  if (url.pathname === '/admin/row' && req.method === 'POST') {
    const { id, content } = JSON.parse(body.toString());
    rows.set(id, { id, content, status: 'draft', build_id: null, build_requested_at: null, build_error: null, output: null, updated_at: new Date().toISOString() });
    return send(200, '{}');
  }
  if (url.pathname === '/admin/row') return send(200, JSON.stringify(rows.get(url.searchParams.get('id')) || null));
  if (url.pathname === '/admin/files') return send(200, JSON.stringify([...files.keys()].sort()));
  return send(404, '{}');
});
server.listen(0, '127.0.0.1', () => {
  base = `http://127.0.0.1:${server.address().port}`;
  console.log(server.address().port);
});
