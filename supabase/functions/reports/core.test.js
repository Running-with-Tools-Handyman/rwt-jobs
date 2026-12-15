// Checks on the reports function's logic. Run: node --test supabase/functions/reports/core.test.js
// Nothing here touches Supabase, GitHub or the AI: every outside service is a stand-in.
import test from 'node:test';
import assert from 'node:assert/strict';
import { LIMITS, makeHandler, photoPaths, tidyRequest, tidyResult } from './core.js';

const REPORT = '11111111-2222-4333-8444-555555555555';
const OTHER = '99999999-2222-4333-8444-555555555555';
const OWNER = { Authorization: 'Bearer owner' };
const BUILDER = { 'x-builder-key': 'the-key' };

const content = (changes = {}) => ({
  v: 1, job: { name: 'Corner Cafe' }, show_business: false,
  entries: [
    { id: 'e1', photos: [{ id: 'p1' }, { id: 'p2' }], note: 'cleaned up boh reorganized material', materials: '', rfi: '' },
    { id: 'e2', photos: [{ id: 'p3' }], note: 'stall panels organized missing hardware', materials: 'Hinges', rfi: 'Which hinge set?' },
  ],
  ...changes,
});
const row = (changes = {}) => ({
  id: REPORT, status: 'draft', content: content(), build_id: null, build_requested_at: null, build_error: null,
  output: null, updated_at: '2026-12-15T11:00:00.000Z', ...changes,
});
const wording = (entries, overview = 'Back of house was cleaned up.') => ({
  stop_reason: 'tool_use', content: [{ type: 'tool_use', name: 'report_wording', input: { overview, entries } }],
});

function world(rows = [], overrides = {}) {
  const table = new Map(rows.map((r) => [r.id, structuredClone(r)]));
  const calls = { dispatch: 0, signed: [], uploads: [], removed: [], ai: [] };
  let made = 0;
  const deps = {
    builderKey: 'the-key', model: 'test-model',
    isAdmin: async (auth) => auth === 'Bearer owner',
    db: {
      get: async (id) => (table.has(id) ? structuredClone(table.get(id)) : null),
      update: async (id, patch, where = {}) => {
        const found = table.get(id);
        if (!found || Object.entries(where).some(([k, v]) => found[k] !== v)) return null;
        Object.assign(found, structuredClone(patch));
        return structuredClone(found);
      },
      oldestQueued: async () => {
        const queued = [...table.values()].filter((r) => r.status === 'queued')
          .sort((a, b) => (a.build_requested_at < b.build_requested_at ? -1 : 1));
        return queued.length ? structuredClone(queued[0]) : null;
      },
      businessName: async () => 'Pretend Handyman Co',
    },
    storage: {
      signDownload: async (paths) => { calls.signed.push(...paths); return Object.fromEntries(paths.map((p) => [p, `https://signed.example/${p}`])); },
      signUpload: async (path) => { calls.uploads.push(path); return `https://upload.example/${path}`; },
      remove: async (paths) => { calls.removed.push(...paths); },
    },
    dispatch: async () => { calls.dispatch += 1; },
    ai: async (body) => { calls.ai.push(body); return wording([]); },
    newId: () => `0000000${++made}-0000-4000-8000-000000000000`,
    now: () => '2026-12-15T12:00:00.000Z',
    ...overrides,
  };
  const handle = makeHandler(deps);
  const post = async (body, headers = {}) => {
    const answer = await handle(new Request('https://x.example/functions/v1/reports', {
      method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body),
    }));
    return { status: answer.status, body: await answer.json() };
  };
  return { table, calls, handle, post };
}

test('a missing or unknown action is refused', async () => {
  const { post } = world();
  assert.deepEqual(await post({}, OWNER), { status: 400, body: { error: 'Unknown action.' } });
  assert.equal((await post({ action: 'delete_everything' }, { ...OWNER, ...BUILDER })).status, 400);
});

test('only POST is served, and the browser preflight is answered', async () => {
  const { handle } = world();
  assert.equal((await handle(new Request('https://x.example/', { method: 'GET' }))).status, 405);
  const preflight = await handle(new Request('https://x.example/', { method: 'OPTIONS' }));
  assert.equal(preflight.status, 200);
  assert.equal(preflight.headers.get('access-control-allow-origin'), '*');
});

test('tidy and build need the signed-in owner', async () => {
  const { post, calls, table } = world([row()]);
  for (const headers of [{}, { Authorization: 'Bearer someone-else' }, BUILDER]) {
    assert.equal((await post({ action: 'tidy', entries: [{ id: 'e1', note: 'x' }] }, headers)).status, 401);
    assert.equal((await post({ action: 'build', id: REPORT }, headers)).status, 401);
  }
  assert.equal(calls.ai.length + calls.dispatch, 0);
  assert.equal(table.get(REPORT).status, 'draft');
});

test('builder actions need the builder key', async () => {
  const { post, table } = world([row({ status: 'queued', build_requested_at: '2026-12-15T11:30:00.000Z' })]);
  for (const headers of [{}, OWNER, { 'x-builder-key': 'the-kex' }, { 'x-builder-key': 'the-key-and-more' }]) {
    assert.equal((await post({ action: 'builder_next' }, headers)).status, 401);
    assert.equal((await post({ action: 'builder_done', id: REPORT, build_id: OTHER, ok: true }, headers)).status, 401);
  }
  assert.equal(table.get(REPORT).status, 'queued');
});

test('with no builder key configured, nobody is the builder', async () => {
  const { post } = world([], { builderKey: '' });
  assert.equal((await post({ action: 'builder_next' }, { 'x-builder-key': '' })).status, 401);
  assert.equal((await post({ action: 'builder_next' })).status, 401);
});

test('the AI is asked for wording with every note and told to add nothing', () => {
  const input = { job_name: 'Corner Cafe', entries: [
    { id: 'e1', note: 'cleaned up boh', materials: '', rfi: '', photos: 2 },
    { id: 'e2', note: 'missing hardware', materials: 'Hinges', rfi: 'Which hinge set?', photos: 1 }] };
  const body = tidyRequest(input, 'test-model');
  assert.equal(body.model, 'test-model');
  assert.deepEqual(body.tool_choice, { type: 'tool', name: 'report_wording' });
  assert.equal(body.tools[0].name, 'report_wording');
  const prompt = body.messages[0].content;
  for (const expected of ['Corner Cafe', 'id e1', 'cleaned up boh', 'id e2', 'missing hardware', 'Hinges', 'Which hinge set?',
    'Use only what the notes say', 'You cannot see the photos', `description ${LIMITS.description}`]) {
    assert.ok(prompt.includes(expected), `prompt is missing: ${expected}`);
  }
});

test('tidy returns wording for the notes it was given and nothing else', async () => {
  const answer = wording([
    { id: 'e1', title: ' Back of house ', description: 'Back of house was cleaned up.', done: 'Cleaned up\nMaterial reorganized', open: '', materials: '', callout: false },
    { id: 'e2', title: 'Stall panels', description: 'x'.repeat(900), done: 'Organized', open: 'Hardware is missing', materials: 'Stall hardware', callout: 'yes' },
    { id: 'e2', title: 'Said twice', description: '', done: '', open: '', materials: '', callout: true },
    { id: 'made-up', title: 'Invented', description: '', done: '', open: '', materials: '', callout: true },
  ]);
  const { post, calls } = world([], { ai: async (body) => { calls.ai.push(body); return answer; } });
  const sent = { action: 'tidy', job_name: 'Corner Cafe', entries: [
    { id: 'e1', note: 'cleaned up boh reorganized material', materials: '', rfi: '', photos: 2 },
    { id: 'e2', note: 'stall panels organized missing hardware', materials: 'Hinges', rfi: '', photos: 1 }] };
  const { status, body } = await post(sent, OWNER);
  assert.equal(status, 200);
  assert.equal(calls.ai.length, 1);
  assert.equal(body.overview, 'Back of house was cleaned up.');
  assert.deepEqual(body.entries.map((e) => e.id), ['e1', 'e2']);
  assert.deepEqual(body.entries[0], { id: 'e1', title: 'Back of house', description: 'Back of house was cleaned up.',
    done: 'Cleaned up\nMaterial reorganized', open: '', materials: '', callout: false });
  assert.equal(body.entries[1].description.length, LIMITS.description);     // cut to what a page can hold
  assert.equal(body.entries[1].materials, '');      // he had already listed materials on that note
  assert.equal(body.entries[1].callout, false);     // only a real true counts
});

test('tidy refuses what it cannot do well', async () => {
  const { post, calls } = world();
  const many = Array.from({ length: 61 }, (_, i) => ({ id: `e${i}`, note: 'x' }));
  assert.equal((await post({ action: 'tidy', entries: many }, OWNER)).status, 400);
  assert.equal((await post({ action: 'tidy', entries: [{ id: 'e1', note: 'x'.repeat(20001) }] }, OWNER)).status, 400);
  assert.deepEqual(await post({ action: 'tidy', entries: [{ id: 'e1', note: '  ' }] }, OWNER),
    { status: 400, body: { error: 'Write a note on at least one card first.' } });
  assert.equal((await post({ action: 'tidy', entries: 'nope' }, OWNER)).status, 400);
  assert.equal(calls.ai.length, 0);
});

test('an AI answer that is cut off or has no wording is an error, not a half result', () => {
  const input = { job_name: '', entries: [{ id: 'e1', note: 'x', materials: '', rfi: '', photos: 0 }] };
  assert.throws(() => tidyResult({ stop_reason: 'end_turn', content: [{ type: 'text', text: 'Sure!' }] }, input), /did not return/);
  assert.throws(() => tidyResult({ ...wording([]), stop_reason: 'max_tokens' }, input), /too long/);
});

test('photo paths are rebuilt from ids, and odd ids are refused', () => {
  assert.deepEqual(photoPaths(REPORT, content()),
    [{ id: 'p1', path: `${REPORT}/p1.jpg` }, { id: 'p2', path: `${REPORT}/p2.jpg` }, { id: 'p3', path: `${REPORT}/p3.jpg` }]);
  for (const bad of ['../p1', `${OTHER}/p1`, 'p1.png', '', 'a b', 'x'.repeat(41)]) {
    assert.throws(() => photoPaths(REPORT, content({ entries: [{ id: 'e1', photos: [{ id: bad }] }] })), /cannot use/, `accepted ${bad}`);
  }
  assert.deepEqual(photoPaths(REPORT, {}), []);
});

test('build queues the report and starts the builder', async () => {
  const { post, table, calls } = world([row({ build_error: 'old trouble' })]);
  assert.deepEqual(await post({ action: 'build', id: REPORT }, OWNER), { status: 200, body: { ok: true } });
  const saved = table.get(REPORT);
  assert.deepEqual([saved.status, saved.build_requested_at, saved.build_error], ['queued', '2026-12-15T12:00:00.000Z', null]);
  assert.equal(calls.dispatch, 1);
});

test('build names what is missing instead of queueing', async () => {
  const { post, table, calls } = world([
    row({ content: content({ job: { name: ' ' } }) }),
    row({ id: OTHER, content: content({ entries: [{ id: 'e1', photos: [], note: 'words only' }] }) }),
  ]);
  assert.deepEqual(await post({ action: 'build', id: REPORT }, OWNER),
    { status: 400, body: { error: 'Add a job name before making the report.' } });
  assert.deepEqual(await post({ action: 'build', id: OTHER }, OWNER),
    { status: 400, body: { error: 'Add at least one photo before making the report.' } });
  assert.equal((await post({ action: 'build', id: '44444444-2222-4333-8444-555555555555' }, OWNER)).status, 404);
  assert.equal((await post({ action: 'build', id: 'not-an-id' }, OWNER)).status, 404);
  assert.equal(calls.dispatch, 0);
  assert.equal(table.get(REPORT).status, 'draft');
});

test('when the builder cannot be started the report says so', async () => {
  const { post, table } = world([row()], { dispatch: async () => { throw new Error('GitHub answered 404 for https://api.github.com/secret-path'); } });
  const { status, body } = await post({ action: 'build', id: REPORT }, OWNER);
  assert.equal(status, 502);
  assert.equal(body.error, 'Could not start the report builder. Try again in a minute.');
  assert.deepEqual([table.get(REPORT).status, table.get(REPORT).build_error], ['error', 'Could not start the report builder. Try again in a minute.']);
});

test('builder_next hands over the oldest queued report with short-lived links', async () => {
  const { post, table, calls } = world([
    row({ id: OTHER, status: 'queued', build_requested_at: '2026-12-15T11:50:00.000Z' }),
    row({ status: 'queued', build_requested_at: '2026-12-15T11:40:00.000Z' }),
  ]);
  const { status, body } = await post({ action: 'builder_next' }, BUILDER);
  assert.equal(status, 200);
  const job = body.report;
  const build = '00000001-0000-4000-8000-000000000000';
  assert.deepEqual([job.id, job.build_id, job.business_name], [REPORT, build, '']);
  assert.deepEqual(job.content, content());
  assert.deepEqual(job.photos, ['p1', 'p2', 'p3'].map((id) => ({ id, url: `https://signed.example/${REPORT}/${id}.jpg` })));
  assert.deepEqual(job.upload, { pdf: `https://upload.example/${REPORT}/out/${build}/report.pdf`,
    zip: `https://upload.example/${REPORT}/out/${build}/photos.zip` });
  assert.deepEqual([table.get(REPORT).status, table.get(REPORT).build_id], ['building', build]);
  assert.equal(table.get(OTHER).status, 'queued');
  assert.deepEqual(calls.signed, [`${REPORT}/p1.jpg`, `${REPORT}/p2.jpg`, `${REPORT}/p3.jpg`]);
});

test('builder_next answers null when nothing is queued', async () => {
  const { post } = world([row(), row({ id: OTHER, status: 'ready' })]);
  assert.deepEqual(await post({ action: 'builder_next' }, BUILDER), { status: 200, body: { report: null } });
});

test('the business name travels only when the report asks for it', async () => {
  const { post } = world([row({ status: 'queued', build_requested_at: 'a', content: content({ show_business: true }) })]);
  assert.equal((await post({ action: 'builder_next' }, BUILDER)).body.report.business_name, 'Pretend Handyman Co');
});

test('a queued report that cannot be built is marked and the next one is handed over', async () => {
  const broken = content({ entries: [{ id: 'e1', photos: [{ id: '../../etc/passwd' }] }] });
  const { post, table } = world([
    row({ status: 'queued', build_requested_at: '2026-12-15T11:40:00.000Z', content: broken }),
    row({ id: OTHER, status: 'queued', build_requested_at: '2026-12-15T11:50:00.000Z' }),
  ]);
  const { body } = await post({ action: 'builder_next' }, BUILDER);
  assert.equal(body.report.id, OTHER);
  assert.deepEqual([table.get(REPORT).status, table.get(REPORT).build_error],
    ['error', 'A photo in this report has a name the builder cannot use.']);
});

test('a photo with no link is left out so the builder can name it', async () => {
  const { post } = world([row({ status: 'queued', build_requested_at: 'a' })], {
    storage: { signDownload: async (paths) => ({ [paths[0]]: 'https://signed.example/first' }), signUpload: async (p) => `u/${p}`, remove: async () => {} },
  });
  assert.deepEqual((await post({ action: 'builder_next' }, BUILDER)).body.report.photos, [{ id: 'p1', url: 'https://signed.example/first' }]);
});

const BUILD = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
const building = (changes = {}) => row({ status: 'building', build_id: BUILD, build_requested_at: '2026-12-15T11:40:00.000Z', ...changes });
const done = (changes = {}) => ({
  action: 'builder_done', id: REPORT, build_id: BUILD, ok: true, pages: 10,
  pdf_name: 'Corner Cafe - Site Report SR-007.pdf', zip_name: 'Corner Cafe - Photos SR-007.zip',
  photo_names: { p1: '01_Back-of-house_1-of-2.jpg', p2: '02_Back-of-house_2-of-2.jpg' }, ...changes,
});

test('builder_done marks the report ready and records what was built', async () => {
  const { post, table, calls } = world([building()]);
  assert.deepEqual(await post(done(), BUILDER), { status: 200, body: { ok: true } });
  const saved = table.get(REPORT);
  assert.deepEqual([saved.status, saved.build_error], ['ready', null]);
  assert.deepEqual(saved.output, {
    pdf_path: `${REPORT}/out/${BUILD}/report.pdf`, zip_path: `${REPORT}/out/${BUILD}/photos.zip`,
    pdf_name: 'Corner Cafe - Site Report SR-007.pdf', zip_name: 'Corner Cafe - Photos SR-007.zip', pages: 10,
    photo_names: { p1: '01_Back-of-house_1-of-2.jpg', p2: '02_Back-of-house_2-of-2.jpg' },
    built_at: '2026-12-15T12:00:00.000Z', content_at: '2026-12-15T11:40:00.000Z' });
  assert.deepEqual(calls.removed, []);
});

test('a build that says it finished but sent no files is an error, not a dead link', async () => {
  const { post, table } = world([building()], {
    storage: { signDownload: async (paths) => ({ [paths[0]]: 'https://signed.example/only-the-pdf' }), signUpload: async (p) => `u/${p}`, remove: async () => {} },
  });
  assert.deepEqual(await post(done(), BUILDER), { status: 200, body: { ok: true } });
  assert.deepEqual([table.get(REPORT).status, table.get(REPORT).build_error, table.get(REPORT).output],
    ['error', 'The finished report did not arrive. Try again.', null]);
});

test('the files of the build before are removed', async () => {
  const old = { pdf_path: `${REPORT}/out/old/report.pdf`, zip_path: `${REPORT}/out/old/photos.zip` };
  const { post, calls } = world([building({ output: old })]);
  await post(done(), BUILDER);
  assert.deepEqual(calls.removed, [old.pdf_path, old.zip_path]);
});

test('builder_done ignores a build id that is not current', async () => {
  const { post, table } = world([building(), row({ id: OTHER, status: 'ready', build_id: BUILD })]);
  assert.deepEqual(await post(done({ build_id: OTHER }), BUILDER), { status: 200, body: { ok: false } });
  assert.deepEqual(await post(done({ id: OTHER }), BUILDER), { status: 200, body: { ok: false } });      // not building any more
  assert.deepEqual(await post(done({ id: 'nope' }), BUILDER), { status: 200, body: { ok: false } });
  assert.equal(table.get(REPORT).status, 'building');
  assert.equal(table.get(OTHER).status, 'ready');
});

test('a failed build is recorded with words the owner can read', async () => {
  const { post, table } = world([building(), building({ id: OTHER })]);
  await post(done({ ok: false, error: 'Photo 3 did not upload. Remove it and add it again.' }), BUILDER);
  assert.deepEqual([table.get(REPORT).status, table.get(REPORT).build_error], ['error', 'Photo 3 did not upload. Remove it and add it again.']);
  await post(done({ id: OTHER, ok: false, error: 'HTTPError' }), BUILDER);
  assert.equal(table.get(OTHER).build_error, 'The report builder hit a problem (HTTPError). Try again.');
});

test('file names sent back are kept plain', async () => {
  const { post, table } = world([building()]);
  await post(done({ pdf_name: '../../evil\n.pdf', zip_name: 'x'.repeat(300), pages: 'ten',
    photo_names: { p1: 'a/b.jpg', 'bad id': '01.jpg', p2: '02_Fine.jpg' } }), BUILDER);
  const out = table.get(REPORT).output;
  assert.deepEqual([out.pdf_name, out.zip_name, out.pages], ['evil.pdf', 'Photos.zip', null]);
  assert.deepEqual(out.photo_names, { p1: 'ab.jpg', p2: '02_Fine.jpg' });
});
