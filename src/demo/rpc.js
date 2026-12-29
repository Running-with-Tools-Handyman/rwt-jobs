// The database functions the app calls, written again for the demo copy (the real ones live in supabase/migrations).
// Each gets (db, me, arguments). me = { user_id, email, employee, admin }.
import { DbError } from './db.js';
import { addDays } from './when.js';

const stop = (msg) => { throw new DbError(msg); };
const by = (k, desc) => (a, b) => { const x = a[k] ?? '\uffff', y = b[k] ?? '\uffff'; return (x < y ? -1 : x > y ? 1 : 0) * (desc ? -1 : 1); };
const last = (list, k) => [...list].sort(by(k, true))[0];
const dayOf = (iso) => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
const weekOf = (d) => addDays(d, -((new Date(d + 'T12:00:00').getDay() + 6) % 7));
const nameOf = (e) => `${e.preferred_name || e.first_name} ${e.last_name}`;
const OPEN = ['approved', 'scheduled', 'in_progress'];
const pickOf = (o, keys) => Object.fromEntries(keys.split(' ').map((k) => [k, o?.[k] ?? null]));

const emp = (me) => me.employee || stop('No employee file uses this sign-in. Ask the office.');
const onCrew = (db, me, rid) => !!me.employee && db.where('project_crew', { request_id: rid, employee_id: me.employee.id }).length > 0;
const place = (db, r) => {
  const p = db.get('properties', r.property_id) || {}, c = db.get('customers', r.customer_id) || {};
  return { ...pickOf(p, 'address town state zip pin_note access_notes'), lat: p.pin_lat ?? p.lat ?? null, lng: p.pin_lng ?? p.lng ?? null, customer: c.name ?? null, phone: c.phone ?? null };
};
const jobToday = (db, rid) => db.where('jobs', { request_id: rid }).filter((j) => ['scheduled', 'in_progress'].includes(j.status) && j.scheduled_start
  && dayOf(j.scheduled_start) <= db.today() && dayOf(j.scheduled_end || j.scheduled_start) >= db.today()).sort(by('scheduled_start'))[0];
const workOrder = (j, eid) => (j && !j.sub_id && (!j.employee_id || j.employee_id === eid) ? j.token : null);
const feet = (db, rid, lat, lng) => {
  const p = db.get('properties', db.get('requests', rid)?.property_id);
  if (!p?.lat || lat == null) return null;
  return Math.round(Math.hypot((lat - (p.pin_lat ?? p.lat)) * 364000, (lng - (p.pin_lng ?? p.lng)) * 298000));
};

// ---- safety trainings ----
const training = (db, id) => db.get('safety_trainings', id);
const ytId = (url) => (String(url || '').match(/(?:v=|youtu\.be\/|embed\/)([\w-]{11})/) || [])[1];
const videosOf = (t) => (t.links || []).filter((l) => l.kind === 'video' && ytId(l.url)).map((l) => [ytId(l.url), ytId(l.es?.url)]);   // [English, Spanish]
const views = (db, rec, sub) => db.all('training_video_views').filter((w) => (sub ? w.sub_record_id : w.record_id) === rec.id);
function myTrainings(db, records, sub) {
  const rank = (r) => `${r.completed_on ? 1 : 0}${r.completed_on || ''}${r.due_on || '9'}${String(training(db, r.training_id)?.sort).padStart(3, '0')}`;
  return [...records].sort((a, b) => rank(a).localeCompare(rank(b))).map((r) => {
    const t = training(db, r.training_id);
    return {
      record_id: r.id, ...pickOf(t, 'title description topics title_es description_es lesson_es category osha_ref lesson links hands_on pass_pct'),
      questions: db.where('training_questions', { training_id: t.id }).length,
      videos: views(db, r, sub).map((w) => ({ id: w.video_id, duration: w.duration_sec, pieces: w.pieces, pct: w.watched_pct, done: !!(w.completed_at || w.excused_by), excused: !!w.excused_by, unplayable: w.unplayable })),
      asks: db.all('training_asks').filter((a) => (sub ? a.sub_record_id : a.record_id) === r.id).map((a) => pickOf(a, 'question asked_at answer answered_by answered_at')),
      ...pickOf(r, 'test_passed_on best_score due_on completed_on expires_on'),
    };
  });
}
function openTest(db, rec, sub, lang) {
  if (!rec) stop('That training is not assigned to you.');
  const t = training(db, rec.training_id), es = lang === 'es';
  const seen = new Set(views(db, rec, sub).filter((w) => w.completed_at || w.excused_by).map((w) => w.video_id));
  if (videosOf(t).some(([en, sp]) => !(seen.has(en) || seen.has(sp)) && !(es && !sp))) stop('Watch every video to the end first. Then the test opens.');
  return { title: es ? t.title_es : t.title, pass_pct: t.pass_pct, lang, questions: db.where('training_questions', { training_id: t.id }).sort((a, b) => a.sort - b.sort)
    .map((x) => ({ id: x.id, question: es ? x.question_es : x.question, choices: (es ? x.choices_es : x.choices).map((c, i) => ({ i, t: c })) })) };
}
function gradeTest(db, rec, sub, lang, { p_answers = {}, p_ack }) {
  openTest(db, rec, sub, lang);
  if (!p_ack) stop('Check the box that says you understood the training before you submit.');
  const t = training(db, rec.training_id), es = lang === 'es', qs = db.where('training_questions', { training_id: t.id });
  const wrong = qs.filter((x) => String(p_answers[x.id]) !== String(x.answer));
  const pct = Math.floor((100 * (qs.length - wrong.length)) / qs.length), passed = pct >= t.pass_pct;
  db.insert(sub ? 'sub_training_attempts' : 'training_attempts', { record_id: rec.id, [sub ? 'sub_id' : 'employee_id']: rec.sub_id || rec.employee_id, training_id: t.id, correct: qs.length - wrong.length, total: qs.length, score: pct, passed, answers: p_answers, lang, acknowledged: true });
  const patch = { best_score: Math.max(rec.best_score || 0, pct) };
  if (passed) patch.test_passed_on = db.today();
  if (passed && !t.hands_on && !rec.completed_on) Object.assign(patch, { completed_on: db.today(), expires_on: t.renew_months ? addDays(db.today(), Math.round(t.renew_months * 30.4)) : null, trainer: rec.trainer || 'Online lesson and test' });
  db.update(sub ? 'sub_training_records' : 'training_records', [rec], patch);
  return { score: pct, correct: qs.length - wrong.length, total: qs.length, passed, pass_pct: t.pass_pct, hands_on: t.hands_on, retry_at: null,
    missed: wrong.map((x) => ({ question: es ? x.question_es : x.question, ...(passed ? { right: (es ? x.choices_es : x.choices)[x.answer], explain: es ? x.explain_es : x.explain } : {}) })) };
}
function logVideo(db, rec, sub, { p_video, p_duration, p_pieces = [], p_unplayable }) {
  if (!rec) stop('That training is not assigned to you.');
  let w = views(db, rec, sub).find((x) => x.video_id === p_video);
  w ||= db.insert('training_video_views', { [sub ? 'sub_record_id' : 'record_id']: rec.id, [sub ? 'sub_id' : 'employee_id']: rec.sub_id || rec.employee_id, training_id: rec.training_id, video_id: p_video });
  const pieces = [...new Set([...(w.pieces || []), ...(p_pieces || [])])], need = Math.max(1, Math.ceil((p_duration || w.duration_sec || 60) / 10));
  const pct = Math.min(100, Math.round((100 * pieces.length) / need));
  db.update('training_video_views', [w], { pieces, duration_sec: p_duration || w.duration_sec, watched_pct: pct, unplayable: !!p_unplayable, completed_at: w.completed_at || (pct >= 90 ? db.now().toISOString() : null) });
  return { id: p_video, duration: w.duration_sec, pieces, pct, done: !!w.completed_at, excused: false, unplayable: w.unplayable };
}
function certificate(db, id, sub) {
  const r = db.get(sub ? 'sub_training_records' : 'training_records', id);
  if (!r?.completed_on) return null;
  const t = training(db, r.training_id), who = sub ? db.get('subcontractors', r.sub_id) : db.get('employees', r.employee_id);
  const a = last(db.where(sub ? 'sub_training_attempts' : 'training_attempts', { record_id: id }).filter((x) => x.passed), 'taken_at');
  return { sub: !!sub, name: sub ? who.name : `${who.first_name} ${who.last_name}`, company: sub ? who.company : null, ...pickOf(t, 'title title_es osha_ref hands_on pass_pct'),
    ...pickOf(r, 'completed_on expires_on trainer signoff_name signoff_png practical_done'), score: a?.score ?? null, test_on: a?.taken_at ?? null, lang: a?.lang ?? 'en', acknowledged: !!a?.acknowledged };
}
const myRecord = (db, me, id) => db.where('training_records', { id, employee_id: emp(me).id })[0];
const subBy = (db, token) => db.all('subcontractors').find((s) => s.portal_token === token) || stop('This link is not active. Ask the office for your job board link.');
const subRecord = (db, a) => db.where('sub_training_records', { id: a.p_record, sub_id: subBy(db, a.p_token).id })[0];

// ---- homeowner portal ----
const profileOf = (db, me) => db.all('profiles').find((p) => p.user_id === me.user_id);
const homesOf = (db, p) => db.all('properties').filter((x) => (p.role === 'realtor' ? x.realtor_user_id === p.user_id : p.customer_id && x.customer_id === p.customer_id));
function myHome(db, me, pid) {
  const p = profileOf(db, me), home = db.get('properties', pid);
  if (!home || !(me.admin || (p && homesOf(db, p).includes(home)))) stop('not allowed');
  return home;
}
function stage(db, r) {
  const s = r.status;
  if (s === 'cancelled' || s === 'in_progress' || s === 'scheduled' || s === 'approved') return s;
  if (s === 'paid' || s === 'closed') return 'paid';
  if (s === 'completed' || s === 'invoiced') return 'complete';
  if (s === 'estimate_sent') return 'estimate_ready';
  if (db.where('assignments', { request_id: r.id }).some((a) => ['requested', 'customer_choosing', 'confirmed'].includes(a.visit_status) && !['declined', 'withdrawn'].includes(a.status))) return 'visit';
  return s === 'new' ? 'received' : 'preparing';
}
const homeRequests = (db, pid) => db.where('requests', { property_id: pid }).sort(by('created_at', true)).map((r) => ({
  ...pickOf(r, 'id number track_token work_types description urgency created_at'), status: stage(db, r),
  estimates: db.where('estimates', { request_id: r.id }).filter((e) => !['draft', 'void'].includes(e.status)).map((e) => ({ ...pickOf(e, 'number status token sent_at signed_at scope_text'), total: db.totals('estimate', e).total })),
  invoices: db.where('invoices', { request_id: r.id }).filter((v) => !['draft', 'void'].includes(v.status)).map((v) => { const t = db.totals('invoice', v); return { ...pickOf(v, 'number kind status token due_date'), total: t.total, paid: t.paid }; }),
  jobs: db.where('jobs', { request_id: r.id }).filter((j) => j.status !== 'cancelled').sort(by('scheduled_start')).map((j) => pickOf(j, 'scheduled_start scheduled_end status completion_notes completed_at')),
}));
const inspectionsOf = (db, pid) => db.where('inspections', { property_id: pid }).sort(by('created_at', true));

// ---- time ----
function weekHours(db, me, week) {
  const wk = weekOf(week || addDays(db.today(), -7)), e = emp(me), days = {};
  for (const t of db.where('time_entries', { employee_id: e.id }).filter((x) => x.work_date >= wk && x.work_date <= addDays(wk, 6))) {
    const d = (days[t.work_date] ||= { date: t.work_date, hours: 0, jobs: [] });
    d.hours = Math.round((d.hours + Number(t.hours)) * 100) / 100;
    const n = db.get('requests', t.request_id)?.number;
    if (n && !d.jobs.includes('#' + n)) d.jobs.push('#' + n);
  }
  const list = Object.values(days).sort(by('date'));
  return { week_start: wk, week_end: addDays(wk, 6), this_week: weekOf(db.today()), days: list, total: Math.round(list.reduce((a, d) => a + d.hours, 0) * 100) / 100,
    signoff: db.where('hours_signoffs', { employee_id: e.id, week_start: wk })[0] || null };
}

export const RPC = {
  customer_stage: (db, me, { rid }) => stage(db, db.get('requests', rid)),
  notify_customer: () => null,
  is_admin: (db, me) => me.admin,
  is_hr_admin: (db, me) => me.admin,
  my_employee_id: (db, me) => me.employee?.id ?? null,
  my_geofence_feet: (db) => db.get('payroll_settings', 1)?.geofence_feet ?? 500,
  crew_options: (db) => db.all('employees').filter((e) => ['active', 'on_leave'].includes(e.status)).sort((a, b) => nameOf(a).localeCompare(nameOf(b))).map((e) => ({ id: e.id, name: nameOf(e), ...pickOf(e, 'job_title phone pay_rate pay_type') })),
  access_list: (db, me) => {
    const lower = (list) => db.all(list).map((x) => (x.email || '').toLowerCase()).filter(Boolean);
    const office = lower('admin_emails'), hr = lower('hr_admin_emails'), logins = Object.fromEntries(db.all('demo_logins').map((l) => [l.email, l]));
    return [...new Set([...office, ...hr, ...lower('employees'), ...lower('profiles')])].map((email) => {
      const u = logins[email], e = db.all('employees').find((x) => (x.email || '').toLowerCase() === email), p = db.all('profiles').find((x) => x.email === email);
      return { email, login: !!u, providers: u ? [u.provider] : [], created_at: u?.created_at || null, last_sign_in_at: u?.last_sign_in_at || null, blocked: !!u?.blocked, office: office.includes(email), hr: hr.includes(email),
        employee: e ? { id: e.id, name: nameOf(e), status: e.status, job_title: e.job_title } : null, portal: p ? { name: p.full_name, role: p.role, status: p.status } : null, me: email === me.email };
    }).sort((a, b) => String(b.last_sign_in_at || '').localeCompare(String(a.last_sign_in_at || '')) || a.email.localeCompare(b.email));
  },
  access_set: (db, me, { p_email, p_level }) => {
    const email = p_email.trim().toLowerCase();
    for (const [table, on] of [['admin_emails', p_level !== 'none'], ['hr_admin_emails', p_level === 'office_hr']]) {
      const have = db.all(table).filter((x) => x.email === email);
      if (on && !have.length) db.insert(table, { email }); else if (!on) db.remove(table, have);
    }
    db.update('employees', db.all('employees').filter((e) => (e.email || '').toLowerCase() === email), { dashboard_access: p_level });
    return null;
  },
  access_block: (db, me, { p_email, p_block }) => {
    if (p_email === me.email) stop("You can't block yourself.");
    const u = db.all('demo_logins').find((l) => l.email === p_email) || db.insert('demo_logins', { email: p_email, provider: 'email' });
    db.update('demo_logins', [u], { blocked: p_block });
    return null;
  },
  hr_set_access: (db, me, { eid, level }) => { const e = db.get('employees', eid); db.update('employees', [e], { dashboard_access: level }); return e.email ? RPC.access_set(db, me, { p_email: e.email, p_level: level }) : null; },
  delete_request: (db, me, { rid }) => { db.remove('documents', db.where('documents', { request_id: rid })); db.remove('requests', db.where('requests', { id: rid })); return []; },
  remove_homeowner: (db, me, { cid }) => { db.update('customers', [db.get('customers', cid)], { removed_at: db.now().toISOString() }); return 'removed'; },
  restore_homeowner: (db, me, { cid }) => { db.update('customers', [db.get('customers', cid)], { removed_at: null }); return null; },
  remove_subcontractor: (db, me, { sid }) => { db.update('subcontractors', [db.get('subcontractors', sid)], { active: false, removed_at: db.now().toISOString() }); return 'removed'; },
  restore_subcontractor: (db, me, { sid }) => { db.update('subcontractors', [db.get('subcontractors', sid)], { active: true, removed_at: null }); return null; },
  remove_portal_account: (db, me, { uid }) => { db.remove('profiles', db.where('profiles', { user_id: uid })); return null; },
  refresh_property_records: () => null,

  // ---- employee ----
  my_clock: (db, me) => {
    if (!me.employee) return null;
    const mine = db.where('time_punches', { employee_id: me.employee.id }), wk = weekOf(db.today());
    return { open: mine.find((t) => !t.clock_out) || null, week: mine.filter((t) => dayOf(t.clock_in) >= wk).sort(by('clock_in', true)).map((t) => pickOf(t, 'id clock_in clock_out request_id')),
      jobs: (RPC.my_jobs(db, me) || []).map((j) => ({ id: j.id, label: `#${j.number}${j.address ? ' · ' + j.address : ''}` })) };
  },
  my_jobs: (db, me) => {
    if (!me.employee) return null;
    const eid = me.employee.id;
    return db.where('project_crew', { employee_id: eid }).map((c) => {
      const r = db.get('requests', c.request_id);
      if (!r || !OPEN.includes(r.status)) return null;
      const j = db.where('jobs', { request_id: r.id }).filter((x) => ['scheduled', 'in_progress'].includes(x.status)).sort(by('scheduled_start'))[0];
      const o = last(db.where('on_my_way', { employee_id: eid, request_id: r.id }).filter((x) => dayOf(x.sent_at) === db.today()), 'sent_at');
      return { id: r.id, number: r.number, status: r.status, role: c.role ?? null, work: r.work_types, description: r.description, ...place(db, r), job_id: j?.id ?? null, starts: j?.scheduled_start ?? null, ends: j?.scheduled_end ?? null,
        instructions: j?.instructions ?? null, work_order: workOrder(j, eid), today: !!jobToday(db, r.id), omw: o ? pickOf(o, 'id sent_at eta_at eta_minutes') : null };
    }).filter(Boolean).sort(by('starts'));
  },
  my_schedule: (db, me, { p_days = 7 }) => {
    if (!me.employee) return null;
    const end = addDays(db.today(), p_days - 1);
    return db.where('project_crew', { employee_id: me.employee.id }).flatMap((c) => {
      const r = db.get('requests', c.request_id);
      if (!r || !OPEN.includes(r.status)) return [];
      return db.where('jobs', { request_id: r.id }).filter((j) => ['scheduled', 'in_progress'].includes(j.status) && j.scheduled_start && dayOf(j.scheduled_start) <= end && dayOf(j.scheduled_end || j.scheduled_start) >= db.today())
        .map((j) => ({ job_id: j.id, request_id: r.id, number: r.number, status: j.status, work: r.work_types, starts: j.scheduled_start, ends: j.scheduled_end, instructions: j.instructions, ...place(db, r), work_order: workOrder(j, me.employee.id) }));
    }).sort(by('starts'));
  },
  my_project: (db, me, { p_request }) => {
    const r = db.get('requests', p_request);
    if (!r || !onCrew(db, me, r.id)) return null;
    const list = (t) => db.where(t, { request_id: r.id });
    return { id: r.id, number: r.number, status: r.status, progress_pct: r.progress_pct || 0, work: r.work_types, description: r.description, ...place(db, r),
      visits: list('jobs').filter((j) => j.status !== 'cancelled').sort(by('scheduled_start')).map((j) => ({ id: j.id, status: j.status, starts: j.scheduled_start, ends: j.scheduled_end, instructions: j.instructions })),
      crew: list('project_crew').map((c) => ({ name: c.name, role: c.role, me: c.employee_id === me.employee.id, kind: c.sub_id ? 'sub' : 'employee' })),
      materials: list('project_materials').filter((m) => m.status !== 'returned').map((m) => pickOf(m, 'item qty unit status supplier note')),
      changes: list('change_orders').filter((x) => x.status === 'approved').map((x) => pickOf(x, 'number title description decided_at')),
      reports: list('daily_reports').sort(by('report_date', true)).slice(0, 30).map((d) => ({ date: d.report_date, ...pickOf(d, 'weather work_done issues next_steps progress_pct written_by') })),
      photos: list('project_photos').sort(by('taken_on', true)).slice(0, 60).map((p) => ({ path: p.storage_path, caption: p.caption, taken_on: p.taken_on })) };
  },
  my_commercial_project: (db, me, { p_request }) => {
    const cp = db.where('commercial_projects', { request_id: p_request })[0];
    if (!cp || !onCrew(db, me, p_request)) return null;
    return { name: cp.name, plans: db.where('project_documents', { request_id: p_request, kind: 'plans', is_current: true }).map((d) => ({ name: d.name, version: d.version, issued_on: d.issued_on ?? null, path: d.storage_path, added: d.created_at })),
      trades: db.where('trade_schedule', { request_id: p_request }).filter((s) => s.ends_on >= addDays(db.today(), -7)).sort(by('starts_on')).map((s) => ({ ...pickOf(s, 'trade task who starts_on ends_on status'), me: s.employee_ids.includes(me.employee.id) })) };
  },
  on_my_way: (db, me, { p_request, p_eta_minutes, p_lat, p_lng }) => {
    const e = emp(me), now = db.now(), eta = new Date(now.getTime() + p_eta_minutes * 6e4);
    const row = db.insert('on_my_way', { employee_id: e.id, request_id: p_request, job_id: jobToday(db, p_request)?.id || null, eta_minutes: p_eta_minutes, eta_at: eta.toISOString(), lat: p_lat ?? null, lng: p_lng ?? null });
    db.insert('activity', { request_id: p_request, actor: 'employee', event: 'On my way', detail: `${nameOf(e)} · arriving about ${eta.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York' })}` });
    return pickOf(row, 'id sent_at eta_at eta_minutes');
  },
  clock_in: (db, me, { p_request, p_lat, p_lng, p_far_reason }) => {
    const e = emp(me);
    if (db.where('time_punches', { employee_id: e.id }).some((t) => !t.clock_out)) stop('You are already clocked in.');
    if (!p_request) stop('Pick the project you are working on. You can only clock in to a project you are assigned to.');
    const way = last(db.where('on_my_way', { employee_id: e.id, request_id: p_request }).filter((o) => dayOf(o.sent_at) === db.today()), 'sent_at');
    if (jobToday(db, p_request) && !way) stop('Tap "On my way" for this job first. It lets the office and the customer know you are coming.');
    if (way && !way.arrived_at) db.update('on_my_way', [way], { arrived_at: db.now().toISOString() });
    return db.insert('time_punches', { employee_id: e.id, request_id: p_request, in_lat: p_lat ?? null, in_lng: p_lng ?? null, in_feet: feet(db, p_request, p_lat, p_lng), far_reason: p_far_reason || null });
  },
  clock_out: (db, me, { p_lat, p_lng, p_note }) => {
    const t = db.where('time_punches', { employee_id: emp(me).id }).find((x) => !x.clock_out) || stop('You are not clocked in.');
    const out = new Date(Math.max(db.now().getTime(), Date.parse(t.clock_in) + 6e4)).toISOString();
    return db.update('time_punches', [t], { clock_out: out, out_lat: p_lat ?? null, out_lng: p_lng ?? null, out_feet: feet(db, t.request_id, p_lat, p_lng), note: p_note || null })[0];
  },
  crew_daily_report: (db, me, a) => {
    const row = db.insert('daily_reports', { request_id: a.p_request, work_done: a.p_work_done || null, issues: a.p_issues || null, next_steps: a.p_next_steps || null, written_by: nameOf(emp(me)), employee_id: me.employee.id });
    for (const p of a.p_photos || []) db.insert('project_photos', { request_id: a.p_request, storage_path: p.path, caption: p.caption || null });
    return row.id;
  },
  my_week_hours: (db, me, { p_week } = {}) => (me.employee ? weekHours(db, me, p_week) : null),
  sign_my_hours: (db, me, { p_week, p_agree = true, p_note }) => {
    const w = weekHours(db, me, p_week), e = emp(me), have = w.signoff;
    const row = { employee_id: e.id, week_start: w.week_start, hours: w.total, agrees: p_agree, note: p_note || null, signed_at: db.now().toISOString() };
    return have ? db.update('hours_signoffs', [have], row)[0] : db.insert('hours_signoffs', row);
  },
  my_time_off: (db, me) => db.where('time_off_requests', { employee_id: me.employee?.id ?? '-' }).sort(by('starts', true)),
  request_time_off: (db, me, a) => {
    if (a.p_ends < a.p_starts) stop('The last day off has to be on or after the first.');
    return db.insert('time_off_requests', { employee_id: emp(me).id, starts: a.p_starts, ends: a.p_ends, kind: a.p_kind, hours: a.p_hours || 0, note: a.p_note || null });
  },
  cancel_time_off: (db, me, { p_id }) => { db.update('time_off_requests', [db.get('time_off_requests', p_id)], { status: 'cancelled', decided_at: db.now().toISOString() }); return null; },
  my_assets: (db, me) => db.all('assets').filter((a) => !['sold', 'retired'].includes(a.status)).flatMap((a) => {
    const c = db.where('asset_checkouts', { asset_id: a.id }).find((x) => !x.returned_on);
    const mine = a.assigned_employee_id && a.assigned_employee_id === me.employee?.id;
    if (!me.employee || !(mine || c?.employee_id === me.employee.id)) return [];
    return [{ ...pickOf(a, 'id kind name asset_tag plate meter meter_reading'), out_on: c?.out_on ?? null, due_back: c?.due_back ?? null, job_number: db.get('requests', c?.request_id)?.number ?? null, assigned: !!mine }];
  }),
  my_pay_stubs: (db, me) => db.where('pay_stubs', { employee_id: me.employee?.id ?? '-' }).map((s) => { const r = db.get('pay_runs', s.pay_run_id); return r.status === 'draft' ? null : { ...s, period_start: r.period_start, period_end: r.period_end, pay_date: r.pay_date }; }).filter(Boolean).sort(by('pay_date', true)),
  my_hr: (db, me) => (me.employee ? {
    employee: pickOf(me.employee, 'first_name preferred_name last_name job_title handbook_signed_on'), lang: me.employee.training_lang,
    handbook: [...db.all('handbook_sections')].sort((a, b) => a.sort - b.sort).map((h) => pickOf(h, 'title body')), handbook_updated: last(db.all('handbook_sections'), 'updated_at')?.updated_at ?? null,
    trainings: myTrainings(db, db.where('training_records', { employee_id: me.employee.id }), false),
  } : null),
  my_onboarding: (db, me) => (me.employee ? { ...pickOf(me.employee, 'id first_name last_name preferred_name email phone address birth_date ssn_last4 emergency_name emergency_relation emergency_phone emergency_phone2 drivers_license_no drivers_license_state drivers_license_expires onboarded_at'),
    uploads: db.where('employee_documents', { employee_id: me.employee.id }).filter((d) => ['dl_front', 'dl_back', 'id_front', 'id_back', 'w4', 'state_w4', 'direct_deposit'].includes(d.kind)).map((d) => pickOf(d, 'kind created_at')) } : null),
  save_my_onboarding: (db, me, { d }) => {
    const keys = 'first_name last_name preferred_name phone address birth_date ssn_last4 emergency_name emergency_relation emergency_phone emergency_phone2 drivers_license_no drivers_license_state drivers_license_expires'.split(' ');
    const at = db.now().toISOString();
    db.update('employees', [emp(me)], { ...Object.fromEntries(keys.filter((k) => k in d).map((k) => [k, d[k] || null])), onboarded_at: at });
    return at;
  },
  add_my_document: (db, me, { p_kind, p_path }) => { db.insert('employee_documents', { employee_id: emp(me).id, kind: p_kind, file_path: p_path, signed_on: db.today() }); return null; },
  sign_my_paper: (db, me, { p_kind, p_name, p_sig }) => {
    if (p_kind === 'handbook_ack') db.update('employees', [emp(me)], { handbook_signed_on: db.today() });
    db.insert('employee_documents', { employee_id: emp(me).id, kind: p_kind, title: 'Signed in the app', signed_on: db.today(), signer_name: p_name, signature_png: p_sig });
    return db.today();
  },
  claim_invite: () => ({ ok: true }),
  invite_info: (db, me, { p_token }) => {
    const i = db.all('employee_invites').find((x) => x.token === p_token);
    if (!i) return { ok: false, reason: 'This link is not valid.' };
    if (i.used_at) return { ok: false, used: true, reason: 'This link was already used. Sign in with the email you used before.' };
    const e = db.get('employees', i.employee_id);
    return { ok: true, first_name: e.preferred_name || e.first_name };
  },
  set_my_training_lang: (db, me, { p_lang }) => { db.update('employees', [emp(me)], { training_lang: p_lang }); return null; },
  ask_training: (db, me, { p_record, p_question }) => { const r = myRecord(db, me, p_record); db.insert('training_asks', { record_id: r.id, employee_id: r.employee_id, training_id: r.training_id, question: p_question, lang: me.employee.training_lang }); return null; },
  log_training_video: (db, me, a) => logVideo(db, myRecord(db, me, a.p_record), false, a),
  my_test: (db, me, a) => openTest(db, myRecord(db, me, a.p_record), false, me.employee.training_lang),
  submit_test: (db, me, a) => gradeTest(db, myRecord(db, me, a.p_record), false, me.employee.training_lang, a),
  my_training_certificate: (db, me, { p_record }) => certificate(db, p_record, false),
  office_training_certificate: (db, me, { p_record, p_sub }) => certificate(db, p_record, p_sub),

  // ---- subs, by their private link ----
  sub_trainings: (db, me, { p_token }) => { const s = subBy(db, p_token); return { name: s.name, lang: s.training_lang, trainings: myTrainings(db, db.where('sub_training_records', { sub_id: s.id }), true) }; },
  sub_set_training_lang: (db, me, { p_token, p_lang }) => { db.update('subcontractors', [subBy(db, p_token)], { training_lang: p_lang }); return null; },
  sub_ask_training: (db, me, a) => { const r = subRecord(db, a); db.insert('training_asks', { sub_record_id: r.id, sub_id: r.sub_id, training_id: r.training_id, question: a.p_question }); return null; },
  sub_log_training_video: (db, me, a) => logVideo(db, subRecord(db, a), true, a),
  sub_test: (db, me, a) => openTest(db, subRecord(db, a), true, subBy(db, a.p_token).training_lang),
  sub_submit_test: (db, me, a) => gradeTest(db, subRecord(db, a), true, subBy(db, a.p_token).training_lang, a),
  sub_training_certificate: (db, me, a) => (subRecord(db, a) ? certificate(db, a.p_record, true) : null),
  sub_invite_info: (db, me, { p_token }) => {
    const i = db.all('sub_invites').find((x) => x.token === p_token);
    if (!i) return { ok: false, reason: 'This link is not valid.' };
    const s = db.get('subcontractors', i.sub_id);
    return { ok: true, submitted: !!i.submitted_at, docs: db.where('sub_documents', { sub_id: s.id }).map((d) => pickOf(d, 'kind created_at')),
      sub: pickOf(s, 'name company phone email trades home_address sc_registration insurance_expires business_type ein_last4 website years_in_business nc_license license_expires has_gl_insurance insurance_carrier insurance_policy has_workers_comp wc_expires payment_method payment_note emergency_name emergency_phone agreement_signed_on') };
  },
  sub_save_onboarding: (db, me, { p_token, p, p_signer, p_sig }) => {
    const i = db.all('sub_invites').find((x) => x.token === p_token), at = db.now().toISOString();
    db.update('subcontractors', [db.get('subcontractors', i.sub_id)], { ...Object.fromEntries(Object.entries(p || {}).map(([k, v]) => [k, v === '' ? null : v])), agreement_signer: p_signer, agreement_sig_png: p_sig, agreement_signed_on: db.today(), onboarding_status: 'submitted', onboarded_at: at });
    db.update('sub_invites', [i], { submitted_at: at });
    return null;
  },
  sub_add_document: (db, me, { p_token, p_kind, p_path, p_expires }) => { db.insert('sub_documents', { sub_id: db.all('sub_invites').find((x) => x.token === p_token).sub_id, kind: p_kind, file_path: p_path, expires_on: p_expires || null }); return null; },

  // ---- homeowner, landlord and realtor accounts ----
  ensure_profile: (db, me, a) => profileOf(db, me) || db.insert('profiles', { user_id: me.user_id, email: me.email, full_name: a.p_name, phone: a.p_phone, role: a.p_role, brokerage: a.p_brokerage || null, license_no: a.p_license || null }),
  update_my_profile: (db, me, a) => { db.update('profiles', [profileOf(db, me)], { full_name: a.p_name, phone: a.p_phone, brokerage: a.p_brokerage, license_no: a.p_license }); return null; },
  portal_overview: (db, me) => {
    const p = profileOf(db, me);
    if (!p) return { profile: null };
    return { profile: p, homes: homesOf(db, p).map((h) => {
      const c = db.get('customers', h.customer_id) || {}, realtor = p.role === 'realtor', landlord = p.role === 'landlord';
      return { ...pickOf(h, 'id address town zip nickname client_side closing_date repair_deadline'), tenant_name: landlord ? h.tenant_name ?? null : null, tenant_token: landlord ? h.tenant_token : null,
        client_name: realtor ? c.name : null, client_email: realtor ? c.email : null, client_phone: realtor ? c.phone : null, requests: homeRequests(db, h.id), inspections: inspectionsOf(db, h.id).map((i) => pickOf(i, 'id status created_at')) };
    }) };
  },
  portal_property: (db, me, { pid }) => {
    const h = myHome(db, me, pid), p = profileOf(db, me), { lat: _a, lng: _b, place_id: _c, ...home } = h;
    return { property: home, client: p?.role === 'realtor' ? pickOf(db.get('customers', h.customer_id), 'name email phone') : null,
      documents: db.where('documents', { property_id: pid }).sort(by('created_at', true)).map((d) => ({ ...pickOf(d, 'id kind filename mime created_at'), path: d.storage_path })),
      plan: db.where('maintenance_plan_items', { property_id: pid, active: true }).sort(by('next_due')), requests: homeRequests(db, pid),
      inspections: inspectionsOf(db, pid).map((i) => ({ ...pickOf(i, 'id status created_at notes'), summary: i.ai_summary ?? null, item_count: i.ai_items?.items?.length || 0 })) };
  },
  update_home_profile: (db, me, { pid, d }) => { db.update('properties', [myHome(db, me, pid)], Object.fromEntries(Object.entries(d).map(([k, v]) => [k, v === '' ? null : v]))); return null; },
  add_my_home: (db, me, a) => {
    const p = profileOf(db, me);
    return db.insert('properties', { customer_id: p.customer_id, address: a.p_address, town: a.p_town, zip: a.p_zip, nickname: a.p_nickname, tenant_name: a.p_tenant_name, tenant_phone: a.p_tenant_phone }).id;
  },
  realtor_add_property: (db, me, a) => {
    const c = db.insert('customers', { name: a.p_client_name, email: a.p_client_email || null, phone: a.p_client_phone || null, realtor_user_id: me.user_id });
    return db.insert('properties', { customer_id: c.id, address: a.p_address, town: a.p_town, zip: a.p_zip, realtor_user_id: me.user_id, client_side: a.p_client_side, closing_date: a.p_closing || null, repair_deadline: a.p_deadline || null }).id;
  },
  new_tenant_link: (db, me, { pid }) => { const t = db.hex(48); db.update('properties', [myHome(db, me, pid)], { tenant_token: t }); return t; },
  create_portal_request: (db, me, a) => {
    const h = myHome(db, me, a.pid), p = profileOf(db, me);
    const r = db.insert('requests', { customer_id: h.customer_id, property_id: h.id, work_types: a.p_work_types || [], description: a.p_description, urgency: a.p_urgency, source: `${p.role} portal`, returning_customer: true });
    db.insert('activity', { request_id: r.id, actor: p.role, event: 'Request submitted from portal', detail: p.full_name });
    return r.number;
  },
  set_plan_item: (db, me, a) => { myHome(db, me, a.pid); db.upsert('maintenance_plan_items', { property_id: a.pid, task_slug: a.p_slug, title: a.p_title, frequency: a.p_freq, mode: a.p_mode, next_due: addDays(db.today(), 30), active: a.p_active ?? true }); return null; },
  add_document: (db, me, a) => { myHome(db, me, a.pid); return db.insert('documents', { property_id: a.pid, kind: a.p_kind, storage_path: a.p_path, filename: a.p_filename, mime: a.p_mime, size_bytes: a.p_size ?? null }).id; },
  start_inspection: (db, me, a) => db.insert('inspections', { property_id: a.pid, requested_by: me.user_id, report_document_id: a.p_report || null, photo_document_ids: a.p_photos || [], notes: a.p_notes || null }).id,
};

// What the real database does by itself after a row changes.
export function after(db, table, how, row, old) {
  if (table === 'time_punches') {
    const id = (row || old).id;
    db.remove('time_entries', db.where('time_entries', { source_ref: 'punch:' + id }));
    if (row?.clock_out) {
      let h = (Date.parse(row.clock_out) - Date.parse(row.clock_in)) / 36e5;
      if (h > 6) h -= (db.get('payroll_settings', 1)?.auto_lunch_minutes || 0) / 60;
      db.insert('time_entries', { employee_id: row.employee_id, work_date: dayOf(row.clock_in), hours: Math.max(0.01, Math.round(h * 100) / 100), request_id: row.request_id, note: row.note || null, source: 'clock', source_ref: 'punch:' + id });
    }
  }
  if (table === 'asset_service' && how === 'insert') {
    const a = db.get('assets', row.asset_id), r = db.get('asset_reminders', row.reminder_id);
    if (a && row.meter != null && Number(row.meter) > Number(a.meter_reading || 0)) Object.assign(a, { meter_reading: Number(row.meter), meter_read_on: row.done_on });
    if (r) Object.assign(r, { last_done_on: row.done_on, last_done_meter: row.meter ?? r.last_done_meter });
  }
  if (table === 'mileage_logs' && row && how !== 'delete') {
    const e = db.get('employees', row.employee_id);
    if (row.odometer_end && row.odometer_start) row.miles = row.odometer_end - row.odometer_start;
    row.who ||= e ? nameOf(e) : null;
    row.rate ??= db.get('asset_settings', 1)?.mileage_rate ?? 0.725;
    row.amount = row.asset_id ? 0 : Math.round(row.miles * row.rate * 100) / 100;
  }
}
