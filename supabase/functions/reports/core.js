// Logic of the "reports" edge function: tidy the owner's notes with the AI, queue a report for the
// builder, and hand queued reports to the builder workflow.
//
// It is plain JavaScript with no Deno or Supabase imports so it can be tested with Node:
//   node --test supabase/functions/reports/core.test.js
// index.ts wires it to the real database, storage, GitHub and AI.
//
// Who may call what:
//   tidy, build                  the signed-in owner (deps.isAdmin)
//   builder_next, builder_done   the builder workflow, proved by the identity token GitHub gives its job
//                                (x-builder-token; see verifyBuilder). There is no shared secret.

// How many characters each box of the form may hold. The same numbers live in
// tools/reports/from_app.py (LIMITS) and src/report_content.js; a test keeps the three in step.
export const LIMITS = {
  job_name: 60, subtitle: 80, address: 60, town: 30, state: 20, zip: 10,
  report_no: 12, date: 20, prepared_by: 32, role: 32, overview: 800,
  title: 60, note: 800, description: 800, done: 400, open: 400, materials: 400, rfi: 400,
};
export const MAX_PHOTOS = 40;
const MAX_TIDY_ENTRIES = 60;
const MAX_TIDY_CHARS = 20000;
const SAFE_ID = /^[A-Za-z0-9_-]{1,40}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

// An answer the caller is meant to read: the message is written for the owner.
export class Fail extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const text = (value) => (typeof value === 'string' ? value.trim() : '');

// ---------- who the builder is ----------

// The builder is a run of this repository's reports workflow, on the main branch, started by the
// function. It proves that with the identity token GitHub Actions issues to each job (OpenID Connect):
// a token signed by GitHub that names the repository, the branch, the workflow file and what started
// the run. Nothing secret is shared between the two sides, so there is nothing to copy, leak or rotate.
//
// trust = { issuer, audience, repositoryId, ref, workflow, keys(refresh) -> GitHub's public keys }
class Refused extends Error {}

const LEEWAY_SECONDS = 60; // allowed difference between GitHub's clock and ours

function fromBase64Url(part) {
  const padded = part.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(part.length / 4) * 4, '=');
  return Uint8Array.from(atob(padded), (c) => c.charCodeAt(0));
}
const readPart = (part) => JSON.parse(new TextDecoder().decode(fromBase64Url(part)));

export async function verifyBuilder(token, trust, nowSeconds) {
  const refuse = (why) => { throw new Refused(why); };
  if (!trust || !trust.repositoryId) refuse('no repository is trusted');
  const parts = typeof token === 'string' ? token.split('.') : [];
  if (parts.length !== 3 || !parts.every(Boolean)) refuse('not a token');
  let header;
  let claims;
  try { header = readPart(parts[0]); claims = readPart(parts[1]); } catch { refuse('unreadable token'); }
  if (!header || !claims || header.alg !== 'RS256' || typeof header.kid !== 'string') refuse('unexpected signing method');

  const named = (keys) => (Array.isArray(keys) ? keys : []).find((k) => k && k.kid === header.kid && k.kty === 'RSA');
  const jwk = named(await trust.keys(false)) || named(await trust.keys(true)); // GitHub rotates its keys now and then
  if (!jwk) refuse('unknown signing key');
  let genuine = false;
  try {
    const key = await crypto.subtle.importKey('jwk', { kty: 'RSA', n: jwk.n, e: jwk.e, alg: 'RS256', ext: true },
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    genuine = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, fromBase64Url(parts[2]), new TextEncoder().encode(`${parts[0]}.${parts[1]}`));
  } catch { genuine = false; }
  if (!genuine) refuse('bad signature');

  // Only now is anything the token says believed. It is GitHub's own from here on, so a refusal may
  // note what the token names: that is how a wrong address, branch or workflow file on either side is
  // found. Each value is shortened and written as JSON, so nothing in it can break the log line.
  const names = ['aud', 'repository_id', 'ref', 'event_name', 'workflow_ref']
    .map((claim) => `${claim} ${JSON.stringify(claims[claim] ?? null).slice(0, 120)}`).join(', ');
  const wrong = (what) => refuse(`wrong ${what}; the token names ${names}; this function is ${JSON.stringify(trust.audience)}`);
  if (claims.iss !== trust.issuer) wrong('issuer');
  if (!(Array.isArray(claims.aud) ? claims.aud : [claims.aud]).includes(trust.audience)) wrong('audience');
  if (typeof claims.exp !== 'number' || claims.exp < nowSeconds - LEEWAY_SECONDS) refuse('expired');
  if (typeof claims.nbf === 'number' && claims.nbf > nowSeconds + LEEWAY_SECONDS) refuse('not valid yet');
  // The repository's number, not its name: a name can be given up and taken by someone else.
  if (typeof claims.repository_id !== 'string' || claims.repository_id !== String(trust.repositoryId)) wrong('repository');
  if (claims.ref !== trust.ref) wrong('branch');
  if (claims.event_name !== 'workflow_dispatch') wrong('trigger');
  if (typeof claims.workflow_ref !== 'string' || !claims.workflow_ref.endsWith(`/${trust.workflow}@${trust.ref}`)) wrong('workflow');
  return claims;
}

// ---------- photos ----------

// Storage paths are rebuilt from the report id and the photo ids, never taken from the content,
// so a report can only ever point at files in its own folder.
export function photoPaths(reportId, content) {
  const paths = [];
  for (const entry of Array.isArray(content?.entries) ? content.entries : []) {
    for (const photo of Array.isArray(entry?.photos) ? entry.photos : []) {
      const id = typeof photo?.id === 'string' ? photo.id : '';
      if (!SAFE_ID.test(id)) throw new Fail(400, 'A photo in this report has a name the builder cannot use.');
      paths.push({ id, path: `${reportId}/${id}.jpg` });
    }
  }
  return paths;
}

// What stops a report from being built, in the owner's words; null when it can be built.
function buildProblem(content, photos) {
  if (!text(content?.job?.name)) return 'Add a job name before making the report.';
  if (!photos.length) return 'Add at least one photo before making the report.';
  if (photos.length > MAX_PHOTOS) return `A report can hold up to ${MAX_PHOTOS} photos. This one has ${photos.length}.`;
  return null;
}

// ---------- tidy my notes ----------

const TIDY_TOOL = {
  name: 'report_wording',
  description: 'Return the report wording for every note, and the overview.',
  input_schema: {
    type: 'object',
    properties: {
      overview: { type: 'string', description: 'Two to four sentences for the top of the report.' },
      entries: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            id: { type: 'string', description: 'The id given with the note.' },
            title: { type: 'string' },
            description: { type: 'string' },
            done: { type: 'string', description: 'One short line per finished item, or empty.' },
            open: { type: 'string', description: 'One short line per open item, or empty.' },
            materials: { type: 'string', description: 'One part or material per line, or empty.' },
            callout: { type: 'boolean' },
          },
          required: ['id', 'title', 'description', 'done', 'open', 'materials', 'callout'],
        },
      },
    },
    required: ['overview', 'entries'],
  },
};

function tidyInput(body) {
  if (!Array.isArray(body?.entries)) throw new Fail(400, 'There are no notes to tidy.');
  if (body.entries.length > MAX_TIDY_ENTRIES) throw new Fail(400, 'That is too many notes to tidy at once.');
  const entries = body.entries
    .map((e) => ({
      id: typeof e?.id === 'string' ? e.id : '',
      note: text(e?.note), materials: text(e?.materials), rfi: text(e?.rfi),
      photos: Number.isInteger(e?.photos) && e.photos > 0 ? e.photos : 0,
    }))
    .filter((e) => SAFE_ID.test(e.id));
  const size = entries.reduce((n, e) => n + e.note.length + e.materials.length + e.rfi.length, 0);
  if (size > MAX_TIDY_CHARS) throw new Fail(400, 'The notes are too long to tidy at once.');
  if (!entries.some((e) => e.note)) throw new Fail(400, 'Write a note on at least one card first.');
  return { job_name: text(body.job_name).slice(0, LIMITS.job_name), entries };
}

// The request sent to the AI. Only the owner's words go: no photos, no links.
export function tidyRequest(input, model) {
  const notes = input.entries.map((e, i) => [
    `Note ${i + 1} (id ${e.id}, ${e.photos} photo${e.photos === 1 ? '' : 's'}):`,
    e.note || '(nothing written)',
    e.materials ? `Materials already listed: ${e.materials}` : '',
    e.rfi ? `RFI already written: ${e.rfi}` : '',
  ].filter(Boolean).join('\n')).join('\n\n');
  const prompt = `You are helping the person in charge of a construction jobsite turn rough site notes into the wording of a site report.
The notes were typed or dictated on a phone, so expect missing punctuation and words the phone misheard.

Job: ${input.job_name || '(not named)'}

${notes}

For each note write:
- title: two to five words naming the place or thing the note is about, like "Back of house" or "Stall panels". No period.
- description: the note rewritten as plain, complete sentences, for the page that shows its photos. Keep every fact in it.
- done: what the note says was finished or done, one short line per item. Empty if nothing.
- open: what the note says is missing, unfinished, wrong or needs action, one short line per item. Empty if nothing.
- materials: only when the note says a part or material is missing or needed, and no materials are already listed for that note: that part or material, one per line. Otherwise empty.
- callout: true only when the note itself says "callout" or "call out". Leave that word out of the title and description.

Then write overview: two to four sentences for the top of the report that say what was done and what is still open, following the order of the notes.

Rules:
- Use only what the notes say. Do not add causes, people, trades, dates, quantities, places or advice that are not in the notes. When a note is unclear, stay close to its own words instead of guessing.
- You cannot see the photos. Do not describe what a photo shows.
- Fix a dictation mistake only when the words around it make the intended word certain, such as "walls are grouped" in a note about tile meaning "grouted".
- Plain words. Past tense for finished work, present tense for what is open. No headings, no bullet characters, no company names.
- A note with nothing written gets an empty title, description, done and open.
- Stay within these lengths, in characters: title ${LIMITS.title}, description ${LIMITS.description}, done ${LIMITS.done}, open ${LIMITS.open}, materials ${LIMITS.materials}, overview ${LIMITS.overview}.

Use the report_wording tool for your answer.`;
  return {
    model, max_tokens: 16000, tools: [TIDY_TOOL], tool_choice: { type: 'tool', name: 'report_wording' },
    messages: [{ role: 'user', content: prompt }],
  };
}

// Cut wording to what its box can hold, at a word break when one is near.
function clip(value, key) {
  const whole = text(value);
  const max = LIMITS[key];
  if (whole.length <= max) return whole;
  const cut = whole.slice(0, max);
  const space = cut.lastIndexOf(' ');
  return (space > max * 0.6 ? cut.slice(0, space) : cut).trim();
}

// The AI's answer, checked: only notes that were sent, each once, every box within its limit.
export function tidyResult(answer, input) {
  if (answer?.stop_reason === 'max_tokens') throw new Fail(502, 'The notes were too long for the AI to finish. Tidy fewer notes at a time.');
  const use = (Array.isArray(answer?.content) ? answer.content : []).find((c) => c?.type === 'tool_use' && c.name === 'report_wording');
  if (!use) throw new Fail(502, 'The AI did not return report wording. Try again.');
  const sent = new Map(input.entries.map((e) => [e.id, e]));
  const entries = [];
  for (const raw of Array.isArray(use.input?.entries) ? use.input.entries : []) {
    const id = typeof raw?.id === 'string' ? raw.id : '';
    if (!sent.has(id)) continue;
    const original = sent.get(id);
    sent.delete(id);
    entries.push({
      id, title: clip(raw.title, 'title'), description: clip(raw.description, 'description'),
      done: clip(raw.done, 'done'), open: clip(raw.open, 'open'),
      materials: original.materials ? '' : clip(raw.materials, 'materials'),
      callout: raw.callout === true,
    });
  }
  return { overview: clip(use.input?.overview, 'overview'), entries };
}

async function tidy(deps, body) {
  const input = tidyInput(body);
  return tidyResult(await deps.ai(tidyRequest(input, deps.model)), input);
}

// ---------- make report ----------

const CANNOT_START = 'Could not start the report builder. Try again in a minute.';

// What to tell the owner when GitHub would not start the workflow. 401, 403 and 404 are its answers to a
// token that has expired, lacks Actions access or cannot see the repository: trying again will not help.
export function startProblem(status) {
  return [401, 403, 404].includes(status)
    ? "GitHub did not accept the report builder's token. It may have expired or be missing Actions access. The builder needs a new token."
    : CANNOT_START;
}

// Asks GitHub to run the builder workflow on the branch. It sends no inputs, so nothing about a report
// leaves: the workflow asks this function what is queued.
// settings = { token, repository, workflow, branch, log }; fetcher is fetch.
export async function startWorkflow(settings, fetcher) {
  const token = text(settings.token); // a pasted token often ends in a space or a line break
  if (!token) throw new Fail(503, 'The report builder is not connected yet. It needs its GitHub token.');
  const answer = await fetcher(`https://api.github.com/repos/${settings.repository}/actions/workflows/${settings.workflow}/dispatches`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'site-reports', 'Content-Type': 'application/json',
    },
    body: JSON.stringify({ ref: settings.branch }),
  });
  if (!answer.ok) {
    if (settings.log) settings.log(`GitHub would not start the workflow: ${answer.status}`); // the status, never the token
    throw new Fail(502, startProblem(answer.status));
  }
}

async function build(deps, body) {
  const id = typeof body?.id === 'string' ? body.id : '';
  const row = UUID.test(id) ? await deps.db.get(id) : null;
  if (!row) throw new Fail(404, 'That report was not found.');
  const problem = buildProblem(row.content, photoPaths(id, row.content));
  if (problem) throw new Fail(400, problem);
  await deps.db.update(id, { status: 'queued', build_requested_at: deps.now(), build_error: null });
  try {
    await deps.dispatch();
  } catch (e) {
    const message = e instanceof Fail ? e.message : CANNOT_START;
    await deps.db.update(id, { status: 'error', build_error: message });
    throw new Fail(502, message);
  }
  return { ok: true };
}

// ---------- the builder workflow ----------

const LINK_TRIES = 5;

async function builderNext(deps) {
  for (let i = 0; i < LINK_TRIES; i++) {
    const queued = await deps.db.oldestQueued();
    if (!queued) break;
    const buildId = deps.newId();
    const row = await deps.db.update(queued.id, { status: 'building', build_id: buildId }, { status: 'queued' });
    if (!row) continue;     // another run took it first
    try {
      const photos = photoPaths(row.id, row.content);
      const problem = buildProblem(row.content, photos);
      if (problem) throw new Fail(400, problem);
      const links = await deps.storage.signDownload(photos.map((p) => p.path));
      const out = `${row.id}/out/${buildId}`;
      return {
        report: {
          id: row.id, build_id: buildId, content: row.content,
          business_name: row.content?.show_business === true ? await deps.db.businessName() : '',
          // A photo with no link is left out; the builder then names it for the owner ("Photo 3 did not upload").
          photos: photos.filter((p) => links[p.path]).map((p) => ({ id: p.id, url: links[p.path] })),
          upload: { pdf: await deps.storage.signUpload(`${out}/report.pdf`), zip: await deps.storage.signUpload(`${out}/photos.zip`) },
        },
      };
    } catch (e) {
      const message = e instanceof Fail ? e.message : 'The report builder could not get this report ready. Try again.';
      await deps.db.update(row.id, { status: 'error', build_error: message }, { status: 'building', build_id: buildId });
    }
  }
  return { report: null };
}

// A file name is shown to the owner and used for downloads: keep it one plain name.
function plainName(value, ending, fallback) {
  const name = String(value ?? '').replace(/[\u0000-\u001f\u007f/\\]/g, '').replace(/^[.\s]+/, '').trim();
  return name && name.length <= 120 && name.toLowerCase().endsWith(ending) ? name : fallback;
}

async function builderDone(deps, body) {
  const id = typeof body?.id === 'string' ? body.id : '';
  const buildId = typeof body?.build_id === 'string' ? body.build_id : '';
  const row = UUID.test(id) && UUID.test(buildId) ? await deps.db.get(id) : null;
  // Only the build the row is waiting for may finish it. A late or repeated answer changes nothing.
  if (!row || row.status !== 'building' || row.build_id !== buildId) return { ok: false };
  const current = { status: 'building', build_id: buildId };

  if (body.ok !== true) {
    const said = text(String(body.error ?? '')).slice(0, 300);
    const message = /^[A-Za-z_]\w*$/.test(said) ? `The report builder hit a problem (${said}). Try again.`
      : said || 'The report builder hit a problem. Try again.';
    await deps.db.update(id, { status: 'error', build_error: message }, current);
    return { ok: true };
  }

  const out = `${id}/out/${buildId}`;
  const photoNames = {};
  for (const [photoId, name] of Object.entries(body.photo_names && typeof body.photo_names === 'object' ? body.photo_names : {}).slice(0, MAX_PHOTOS)) {
    const plain = plainName(name, '.jpg', '');
    if (SAFE_ID.test(photoId) && plain) photoNames[photoId] = plain;
  }
  const output = {
    pdf_path: `${out}/report.pdf`, zip_path: `${out}/photos.zip`,
    pdf_name: plainName(body.pdf_name, '.pdf', 'Site report.pdf'), zip_name: plainName(body.zip_name, '.zip', 'Photos.zip'),
    pages: Number.isInteger(body.pages) ? body.pages : null, photo_names: photoNames,
    built_at: deps.now(), content_at: row.build_requested_at,
  };
  // "Done" is believed only if both files are really there: a report marked ready with nothing to open helps nobody.
  const arrived = await deps.storage.signDownload([output.pdf_path, output.zip_path]);
  if (!arrived[output.pdf_path] || !arrived[output.zip_path]) {
    await deps.db.update(id, { status: 'error', build_error: 'The finished report did not arrive. Try again.' }, current);
    return { ok: true };
  }
  const saved = await deps.db.update(id, { status: 'ready', build_error: null, output }, current);
  const old = [row.output?.pdf_path, row.output?.zip_path].filter((p) => typeof p === 'string' && p && p !== output.pdf_path && p !== output.zip_path);
  if (saved && old.length) {
    try { await deps.storage.remove(old); } catch { /* an old file left behind is not worth failing the build over */ }
  }
  return { ok: true };
}

// ---------- the function ----------

export function makeHandler(deps) {
  return async function handle(req) {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
    if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
    let body = {};
    try { body = await req.json(); } catch { /* an empty body is an unknown action */ }
    const action = typeof body?.action === 'string' ? body.action : '';
    try {
      if (action === 'builder_next' || action === 'builder_done') {
        try {
          await verifyBuilder(req.headers.get('x-builder-token') || '', deps.builder, Math.floor(Date.parse(deps.now()) / 1000));
        } catch (e) {
          if (!(e instanceof Refused)) return json({ error: 'The builder could not be checked just now. Try again.' }, 503);
          if (deps.log) deps.log(`builder refused: ${e.message}`); // the reason, never the token
          return json({ error: 'Not allowed.' }, 401);
        }
        return json(action === 'builder_next' ? await builderNext(deps) : await builderDone(deps, body));
      }
      if (action === 'tidy' || action === 'build') {
        if (!(await deps.isAdmin(req.headers.get('Authorization') || ''))) return json({ error: 'Please sign in as the owner.' }, 401);
        return json(action === 'tidy' ? await tidy(deps, body) : await build(deps, body));
      }
      return json({ error: 'Unknown action.' }, 400);
    } catch (e) {
      if (e instanceof Fail) return json({ error: e.message }, e.status);
      return json({ error: 'Something went wrong. Please try again.' }, 500);
    }
  };
}
