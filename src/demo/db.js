// A small pretend database for the demo copy. It answers the same requests the real one does (the subset of PostgREST
// this app uses), from plain arrays in memory. Nothing here can reach the real database.

const FK = {
  request_id: 'requests', customer_id: 'customers', property_id: 'properties', employee_id: 'employees', sub_id: 'subcontractors',
  assigned_employee_id: 'employees', asset_id: 'assets', reminder_id: 'asset_reminders', assignment_id: 'assignments', job_id: 'jobs',
  estimate_id: 'estimates', invoice_id: 'invoices', vehicle_id: 'employee_vehicles', pay_stub_id: 'pay_stubs', pay_run_id: 'pay_runs',
  contract_id: 'sub_contracts', training_id: 'safety_trainings', sub_record_id: 'sub_training_records', report_document_id: 'documents',
  after_id: 'trade_schedule',
};
const VIEWS = { invoice_totals: ['invoice_id', 'invoices'], estimate_totals: ['estimate_id', 'estimates'] };
const fkTarget = (table, col) => (col === 'record_id' ? (table.startsWith('sub_') ? 'sub_training_records' : 'training_records') : FK[col]);
// Lists a row takes with it when it is deleted. Any other link to it is just emptied.
const OWNED_BY = {
  requests: null, // everything with a request_id, apart from the lists in KEEP
  estimates: ['estimate_items', 'signatures', 'time_proposals'], invoices: ['invoice_items', 'payments'], assignments: ['sub_price_items', 'request_questions'],
  customers: ['properties', 'requests'], properties: ['documents', 'inspections', 'maintenance_plan_items'],
  employees: ['employee_documents', 'employee_invites', 'employee_vehicles', 'training_records', 'time_entries', 'time_punches', 'time_off_requests', 'hours_signoffs'],
  assets: ['asset_checkouts', 'asset_files', 'asset_reminders', 'asset_service'], pay_runs: ['pay_stubs'],
  subcontractors: ['sub_documents', 'sub_invites', 'sub_training_records'], sub_contracts: ['sub_payments'],
  training_records: ['training_attempts', 'training_video_views', 'training_asks'],
};
const KEEP = ['documents', 'inspections', 'time_entries', 'time_punches', 'mileage_logs', 'asset_checkouts', 'commercial_bids'];
const ONE = { commercial_projects: true, invoice_totals: true, estimate_totals: true };  // at most one per parent

// What the real database fills in by itself on a new row.
const J = (v) => () => structuredClone(v);
const today = (db) => db.today();
const files = { files: J([]) };
export const DEFAULTS = {
  requests: { status: 'new', source: 'website', work_types: J([]), parts: J([]), answers: J({}), scope: J([]), progress_pct: 0, track_token: 'token', number: 'next' },
  customers: { ok_to_text: false, email_updates: true }, properties: { paint_colors: J([]), appliances: J([]), tenant_token: 'token' },
  assignments: { status: 'sent', token: 'token', visit_options: J([]) }, sub_price_items: { kind: 'labor', qty: 1, unit_cost: 0, sort: 0 },
  estimates: { status: 'draft', markup_pct: 25, tax_rate_pct: 0, deposit_pct: 0, token: 'token', number: 'next' },
  estimate_items: { kind: 'labor', qty: 1, unit_cost: 0, unit_price: 0, taxable: false, sort: 0 },
  invoices: { kind: 'final', status: 'draft', tax_rate_pct: 0, token: 'token', number: 'next' }, invoice_items: { qty: 1, unit_price: 0, taxable: false, sort: 0 },
  payments: { method: 'card', paid_at: 'now' }, jobs: { status: 'scheduled', payout_status: 'not_ready', token: 'token' }, signatures: { agreed: true, signed_at: 'now' },
  time_proposals: { chosen: false }, documents: { kind: 'other' }, inspections: { status: 'uploaded', photo_document_ids: J([]) },
  maintenance_plan_items: { mode: 'remind', active: true }, request_questions: { asked_by: 'sub' }, customer_notifications: { ref: '', status: 'queued' },
  change_orders: { number: 1, amount: 0, status: 'pending' }, daily_reports: { report_date: today, hours: J([]) }, project_materials: { qty: 1, status: 'needed', sort: 0 },
  project_receipts: { purchased_on: today, category: 'materials' }, project_photos: { taken_on: today }, project_documents: { kind: 'other', version: 1, is_current: true },
  city_inspections: { status: 'to_schedule', ...files }, closeout_items: { status: 'needed', ...files }, commercial_bids: { status: 'bidding', ...files },
  commercial_projects: { retainage_pct: 10 }, project_permits: { status: 'needed', ...files }, punch_items: { status: 'open', ...files },
  rfis: { number: 1, asked_on: today, status: 'open', ...files }, submittals: { number: 1, status: 'to_send', ...files },
  safety_log: { kind: 'toolbox', happened_on: today, ...files }, sov_items: { amount: 0, sort: 0 }, sub_contracts: { amount: 0, retainage_pct: 10, status: 'draft', ...files },
  sub_payments: { paid_on: today, waiver_type: 'partial', ...files }, trade_budgets: { amount: 0 }, trade_schedule: { employee_ids: J([]), status: 'planned' },
  pay_apps: { retainage_pct: 10, lines: J([]), completed: 0, retainage: 0, previous: 0, due: 0, status: 'draft' },
  employees: { employment_type: 'full_time', status: 'active', work_state: 'SC', pay_type: 'hourly', pay_schedule: 'weekly', overtime_exempt: false, drives_company_vehicle: false,
    dashboard_access: 'none', w4_filing_status: 'single', w4_step2: false, w4_dependents: 0, w4_other_income: 0, w4_deductions: 0, w4_extra: 0, fed_exempt: false,
    withholding_state: 'SC', state_allowances: 0, state_extra: 0, state_exempt: false, training_lang: 'en' },
  employee_invites: { token: 'token', expires_at: (db) => new Date(db.now().getTime() + 14 * 864e5).toISOString() }, employee_vehicles: { active: true },
  subcontractors: { active: true, portal_token: 'token', cost_per_mile: 0.7, training_lang: 'en' },
  sub_invites: { token: 'token', expires_at: (db) => new Date(db.now().getTime() + 14 * 864e5).toISOString() },
  training_records: { assigned_on: today }, sub_training_records: { assigned_on: today }, training_attempts: { taken_at: 'now', lang: 'en', acknowledged: false },
  sub_training_attempts: { taken_at: 'now', lang: 'en', acknowledged: false }, training_asks: { lang: 'en', asked_at: 'now' }, training_video_views: { pieces: J([]), watched_pct: 0, unplayable: false },
  pay_runs: { status: 'draft' }, time_entries: { source: 'manual' }, time_punches: { clock_in: 'now', edited_by_office: false }, on_my_way: { sent_at: 'now' },
  time_off_requests: { kind: 'vacation', hours: 0, status: 'pending' }, hours_signoffs: { agrees: true, signed_at: 'now' }, review_requests: { status: 'pending' },
  assets: { status: 'in_service', condition: 'good', financed: false, meter: 'none' }, asset_checkouts: { out_on: today }, asset_files: { kind: 'photo' },
  asset_reminders: { active: true }, asset_service: { done_on: today, kind: 'maintenance', cost: 0 }, mileage_logs: { trip_date: today, round_trip: false, status: 'submitted' },
  marketing_items: { data: J({}), custom: false, sort: 0 }, bug_reports: { errors: J([]), status: 'new', number: 'next' }, handbook_sections: { sort: 0, body: '' },
  safety_trainings: { required_for_all: true, active: true, links: J([]), practical: J([]), pass_pct: 80, hands_on: false, category: 'core', sort: 0 },
  profiles: { status: 'active' },
};
const CONFLICT = { settings: 'id', asset_settings: 'id', payroll_settings: 'id', commercial_projects: 'request_id', profiles: 'user_id', maintenance_plan_items: 'property_id,task_slug', marketing_items: 'section,key', trade_budgets: 'request_id,trade', realtor_invites: 'email' };
const NO_ID = ['commercial_projects', 'profiles', 'realtor_invites', 'admin_emails', 'hr_admin_emails', 'employee_invites', 'sub_invites'];

const money = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
export class DbError extends Error { constructor(message, status = 400, code = 'P0001') { super(message); this.status = status; this.code = code; } }

// Repeatable "random" numbers, so every tab builds the same people, prices and links.
export function randomFrom(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export class Db {
  constructor(clock = () => new Date()) {
    this.tables = {}; this.clock = clock; this.dirty = false; this.seq = { requests: 1000, estimates: 2000, invoices: 3000, bug_reports: 0, activity: 0 };
    this.reseed(20260101);
  }
  reseed(n) { this.rnd = randomFrom(n); }
  now() { return this.clock(); }
  today() { return this.now().toLocaleDateString('en-CA', { timeZone: 'America/New_York' }); }
  hex(len) { let s = ''; while (s.length < len) s += Math.floor(this.rnd() * 16).toString(16); return s; }
  uuid() { const h = this.hex(32); return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20)}`; }

  all(table) {
    if (table === 'invoice_totals') return this.all('invoices').map((v) => this.totals('invoice', v));
    if (table === 'estimate_totals') return this.all('estimates').map((e) => this.totals('estimate', e));
    return (this.tables[table] ||= []);
  }
  get(table, id) { return id == null ? undefined : this.all(table).find((r) => r.id === id); }
  where(table, match) { const keys = Object.entries(match); return this.all(table).filter((r) => keys.every(([k, v]) => (r[k] ?? null) === v)); }
  totals(kind, row) {
    const items = this.where(`${kind}_items`, { [`${kind}_id`]: row.id });
    const sum = (list, f) => list.reduce((a, i) => a + Number(i.qty) * Number(i[f] || 0), 0);
    const subtotal = money(sum(items, 'unit_price')), tax = money((sum(items.filter((i) => i.taxable), 'unit_price') * Number(row.tax_rate_pct || 0)) / 100);
    const more = kind === 'invoice' ? { paid: money(this.where('payments', { invoice_id: row.id }).reduce((a, p) => a + Number(p.amount), 0)) } : { cost_total: money(sum(items, 'unit_cost')) };
    return { [`${kind}_id`]: row.id, subtotal, tax, total: money(subtotal + tax), ...more };
  }

  // ---- writes ----
  insert(table, given) {
    if (VIEWS[table]) throw new DbError(`cannot insert into view "${table}"`);
    const row = {}, iso = this.now().toISOString();
    if (table === 'activity') row.id = ++this.seq.activity; else if (!NO_ID.includes(table)) row.id = this.uuid();
    row.created_at = iso;
    for (const [k, v] of Object.entries(DEFAULTS[table] || {})) {
      if (given[k] !== undefined) continue;
      row[k] = v === 'token' ? this.hex(48) : v === 'next' ? ++this.seq[table] : v === 'now' ? iso : typeof v === 'function' ? v(this) : v;
    }
    for (const [k, v] of Object.entries(given)) if (v !== undefined) row[k] = v;
    this.all(table).push(row);
    this.dirty = true;
    this.after?.(table, 'insert', row, null);
    return row;
  }
  update(table, rows, patch) {
    for (const r of rows) {
      const old = { ...r };
      Object.assign(r, patch, 'updated_at' in r ? { updated_at: this.now().toISOString() } : {});
      this.after?.(table, 'update', r, old);
    }
    if (rows.length) this.dirty = true;
    return rows;
  }
  remove(table, rows) {
    if (!rows.length) return rows;
    this.dirty = true;
    const gone = new Set(rows);
    this.tables[table] = this.all(table).filter((r) => !gone.has(r));
    const ids = new Set(rows.map((r) => r.id).filter(Boolean));
    for (const t of Object.keys(this.tables)) {
      const cols = Object.keys(FK).concat('record_id').filter((c) => fkTarget(t, c) === table);
      for (const c of cols) {
        const hit = this.all(t).filter((r) => ids.has(r[c]));
        if (!hit.length) continue;
        const owned = table === 'requests' ? !KEEP.includes(t) : (OWNED_BY[table] || []).includes(t);
        if (owned) this.remove(t, hit); else for (const r of hit) r[c] = null;
      }
    }
    for (const r of rows) this.after?.(table, 'delete', null, r);
    return rows;
  }
  upsert(table, given, onConflict, ignore) {
    const keys = (onConflict || CONFLICT[table] || 'id').split(',');
    const found = this.all(table).find((r) => keys.every((k) => given[k] != null && String(r[k]) === String(given[k])));
    if (!found) return this.insert(table, given);
    if (!ignore) this.update(table, [found], given);
    return ignore ? null : found;
  }

  // ---- reads ----
  // Rows linked to `row` under the name of another table: { many, rows }.
  linked(table, row, name) {
    const up = Object.keys(FK).concat('record_id').find((c) => c in row && fkTarget(table, c) === name && (table !== 'inspections' || c !== 'report_document_id'))
      || (VIEWS[table]?.[1] === name ? VIEWS[table][0] : null);
    if (up) return { many: false, rows: row[up] == null ? [] : this.all(name).filter((r) => r.id === row[up]) };
    if (VIEWS[name]) return { many: false, rows: [this.totals(name.split('_')[0], row)] };
    const down = Object.keys(FK).concat('record_id').find((c) => fkTarget(name, c) === table && c !== 'after_id');
    if (!down) return { many: false, rows: [] };   // a link up that this row doesn't have
    const index = this.index(name, down);
    return { many: !ONE[name], rows: index.get(row.id) || [] };
  }
  index(name, col) {
    const key = `${name}.${col}`, list = this.all(name);
    const have = this.cache?.get(key);
    if (have) return have;
    const m = new Map();
    for (const r of list) { if (r[col] == null) continue; const l = m.get(r[col]); if (l) l.push(r); else m.set(r[col], [r]); }
    this.cache?.set(key, m);
    return m;
  }
}

// ---------------- reading a request's address ----------------
// "a,b:c,d!inner(e,f(*))" -> [{ name, as, inner, sub }]
export function parseSelect(text) {
  let i = 0;
  const list = () => {
    const out = [];
    for (;;) {
      let word = '';
      while (i < text.length && !',()'.includes(text[i])) word += text[i++];
      let sub = null;
      if (text[i] === '(') { i++; sub = list(); i++; }
      word = word.trim();
      if (word) {
        const colon = word.replace('::', '  ').indexOf(':');
        const as = colon > 0 ? word.slice(0, colon) : null;
        const [name, ...hints] = (colon > 0 ? word.slice(colon + 1) : word).split('::')[0].split('!');
        out.push({ name, as: as || name, inner: hints.includes('inner'), sub });
      }
      if (text[i] !== ',') return out;
      i++;
    }
  };
  return list();
}
const split = (s) => {   // commas that are not inside (), {} or ""
  const out = []; let depth = 0, quoted = false, cur = '';
  for (const c of s) {
    if (c === '"') quoted = !quoted;
    if (!quoted && '({'.includes(c)) depth++;
    if (!quoted && ')}'.includes(c)) depth--;
    if (c === ',' && !depth && !quoted) { out.push(cur); cur = ''; } else cur += c;
  }
  return cur ? [...out, cur] : out;
};
const plain = (s) => s.replace(/^"(.*)"$/s, '$1').replace(/\\(.)/g, '$1');
const DATE = /^\d{4}-\d\d-\d\d/;
export function compare(a, b) {
  if (typeof a === 'number' || typeof b === 'number') return Number(a) - Number(b);
  if (typeof a === 'boolean') return Number(a) - Number(b === true || b === 'true');
  a = String(a); b = String(b);
  if (DATE.test(a) && DATE.test(b) && (a.length > 10 || b.length > 10)) return Date.parse(a) - Date.parse(b);
  return a < b ? -1 : a > b ? 1 : 0;
}
function test(v, op, arg) {
  if (op === 'is') return arg === 'null' ? v == null : String(v) === arg;
  if (v == null) return false;
  switch (op) {
    case 'eq': return compare(v, arg) === 0; case 'neq': return compare(v, arg) !== 0;
    case 'gt': return compare(v, arg) > 0; case 'gte': return compare(v, arg) >= 0; case 'lt': return compare(v, arg) < 0; case 'lte': return compare(v, arg) <= 0;
    case 'in': return split(arg.slice(1, -1)).some((x) => String(v) === plain(x));
    case 'cs': { const want = split(arg.slice(1, -1)).map(plain); return Array.isArray(v) && want.every((x) => v.includes(x)); }
    case 'ov': { const want = split(arg.slice(1, -1)).map(plain); return Array.isArray(v) && want.some((x) => v.includes(x)); }
    case 'like': case 'ilike': return new RegExp('^' + arg.split(/[%*]/).map((x) => x.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*') + '$', op === 'ilike' ? 'is' : 's').test(String(v));
    default: throw new DbError(`demo: filter "${op}" is not supported`, 501);
  }
}
function condition(col, text) {
  let not = false;
  if (text.startsWith('not.')) { not = true; text = text.slice(4); }
  const dot = text.indexOf('.'), op = text.slice(0, dot), arg = text.slice(dot + 1);
  return (row) => (op !== 'is' && row[col] == null ? false : test(row[col], op, op === 'in' || op === 'cs' || op === 'ov' ? arg : plain(arg)) !== not);
}
function logic(kind, text) {
  const parts = split(text.replace(/^\(|\)$/g, '')).map((p) => {
    const m = p.match(/^(not\.)?(and|or)(\(.*\))$/s);
    if (m) { const f = logic(m[2], m[3]); return m[1] ? (r) => !f(r) : f; }
    const dot = p.indexOf('.');
    return condition(p.slice(0, dot), p.slice(dot + 1));
  });
  return kind === 'and' ? (r) => parts.every((f) => f(r)) : (r) => parts.some((f) => f(r));
}
function sorter(text) {
  const keys = text.split(',').map((k) => { const [col, ...more] = k.split('.'); const desc = more.includes('desc'); return { col, desc, nullsFirst: more.includes('nullsfirst') || (desc && !more.includes('nullslast')) }; });
  return (a, b) => {
    for (const { col, desc, nullsFirst } of keys) {
      const x = a[col] ?? null, y = b[col] ?? null;
      if (x === null || y === null) { if (x === y) continue; return (x === null) === nullsFirst ? -1 : 1; }
      const c = compare(x, y);
      if (c) return desc ? -c : c;
    }
    return 0;
  };
}
// The filters, order and limit that apply to one table: '' is the table asked for, 'a.b' a list inside it.
export function readParams(params) {
  const at = {};
  const spot = (path) => (at[path] ||= { tests: [], order: null, limit: null, offset: 0 });
  for (const [key, value] of params) {
    if (['select', 'on_conflict', 'columns'].includes(key)) continue;
    const bits = key.split('.'), col = bits.pop(), here = spot(bits.join('.'));
    if (col === 'order') here.order = sorter(value);
    else if (col === 'limit') here.limit = Number(value);
    else if (col === 'offset') here.offset = Number(value);
    else if (col === 'or' || col === 'and') here.tests.push(logic(col, value));
    else here.tests.push(condition(col, value));
  }
  spot('');
  return at;
}
export function pick(rows, how) {
  if (!how) return rows;
  let out = how.tests.length ? rows.filter((r) => how.tests.every((f) => f(r))) : rows;
  if (how.order) out = [...out].sort(how.order);
  if (how.limit != null || how.offset) out = out.slice(how.offset, how.limit == null ? undefined : how.offset + how.limit);
  return out;
}
export function shape(db, table, row, fields, at, path = '') {
  const out = {};
  for (const f of fields) {
    if (f.name === '*') { Object.assign(out, row); continue; }
    if (!f.sub) { out[f.as] = row[f.name] ?? null; continue; }
    const here = path ? `${path}.${f.as}` : f.as;
    const { many, rows } = db.linked(table, row, f.name);
    const kept = pick(rows, at[here]).map((r) => shape(db, f.name, r, f.sub, at, here)).filter(Boolean);
    if (f.inner && !kept.length) return null;
    out[f.as] = many ? kept : kept[0] || null;
  }
  return out;
}
