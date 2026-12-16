// Settings > Google: connects the business Google account and keeps Calendar, Tasks and Contacts
// up to date from the app. One way only: the app is the record, Google gets a copy.
//
//   POST { action: "start" }       office user  -> { url } to send the browser to Google's consent screen
//   GET  ?code=...&state=...       Google comes back here; saves the token, makes the calendars, task lists
//                                  and contact groups, then sends the browser back to #/settings/google
//   POST { action: "sync" }        office user, or the hourly job (x-cron-key) -> { ok, note }
//   POST { action: "disconnect" }  office user -> forgets and revokes the Google token
//
// Secrets: GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET (the Web client in Google Cloud). The return address
// to add in Google Cloud is this function's URL: https://<project>.supabase.co/functions/v1/google
// Deploy with JWT checking off (Google's redirect carries no Supabase login); every action checks for itself.
import { createClient } from "npm:@supabase/supabase-js@2";

const URL_ = Deno.env.get("SUPABASE_URL")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
const db = createClient(URL_, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const CLIENT_ID = Deno.env.get("GOOGLE_CLIENT_ID") || "";
const CLIENT_SECRET = Deno.env.get("GOOGLE_CLIENT_SECRET") || "";
const SELF = `${URL_}/functions/v1/google`;
const TZ = "America/New_York";
const SCOPES = [
  "openid", "email",
  "https://www.googleapis.com/auth/calendar.app.created",   // only calendars this app makes
  "https://www.googleapis.com/auth/tasks",
  "https://www.googleapis.com/auth/contacts",
];
const MAX_WRITES = 150;          // per run, to stay inside Google's per-minute limits; the rest goes next run
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, GET, OPTIONS" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });

const CALENDARS: Record<string, string> = { jobs: "RWT Jobs", visits: "RWT Estimate visits", team: "RWT Team" };
const TASKLISTS: Record<string, string> = { followups: "RWT Follow-ups", materials: "RWT Materials", hr: "RWT HR", reminders: "RWT Reminders" };
const GROUPS: Record<string, string> = { customers: "RWT Customers", subs: "RWT Subs", employees: "RWT Employees" };

// ---------------- small helpers ----------------
const enc = new TextEncoder();
const b64url = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
async function hmac(text: string) {
  const key = await crypto.subtle.importKey("raw", enc.encode(CLIENT_SECRET + ":rwt-state"), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64url(new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(text))));
}
async function hashOf(v: unknown) {
  const d = await crypto.subtle.digest("SHA-1", enc.encode(JSON.stringify(v)));
  return Array.from(new Uint8Array(d)).map((x) => x.toString(16).padStart(2, "0")).join("");
}
const nyDate = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: TZ });   // YYYY-MM-DD
const addDays = (ymd: string, n: number) => { const d = new Date(ymd + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const addMonths = (ymd: string, n: number) => { const d = new Date(ymd + "T12:00:00Z"); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 10); };
const fmtDay = (ymd: string) => new Date(ymd + "T12:00:00Z").toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" });
const short = (e: { first_name: string; last_name: string; preferred_name?: string | null }) => `${e.preferred_name || e.first_name} ${(e.last_name || "").slice(0, 1)}.`.trim();
const full = (e: { first_name: string; last_name: string; preferred_name?: string | null }) => `${e.preferred_name || e.first_name} ${e.last_name || ""}`.trim();
const one = <T,>(x: T | T[] | null | undefined): T | null => (Array.isArray(x) ? x[0] ?? null : x ?? null);
async function q<T = any>(p: PromiseLike<{ data: T | null; error: { message: string } | null }>): Promise<T> {
  const { data, error } = await p;
  if (error) throw new Error(error.message);
  return data as T;
}

async function settingsRow() {
  return await q<any>(db.from("google_settings").select("*").eq("id", 1).single());
}
async function appUrl() {
  const { data } = await db.from("settings").select("app_url, business_email").eq("id", 1).single();
  return { app: String(data?.app_url || "").replace(/\/$/, ""), email: data?.business_email || "" };
}
async function isOffice(req: Request) {
  const auth = req.headers.get("Authorization") || "";
  if (!auth.startsWith("Bearer ")) return false;
  const user = createClient(URL_, ANON, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
  const { data } = await user.rpc("is_admin");
  return data === true;
}
async function cronOk(req: Request) {
  const key = req.headers.get("x-cron-key");
  if (!key) return false;
  const { data } = await db.from("app_secrets").select("value").eq("name", "cron_key").single();
  return !!data?.value && data.value === key;
}

// ---------------- Google access ----------------
class GoogleGone extends Error {}
async function accessToken(): Promise<string | null> {
  const { data: s } = await db.from("google_secret").select("refresh_token").eq("id", 1).maybeSingle();
  if (!s?.refresh_token) return null;
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: CLIENT_ID, client_secret: CLIENT_SECRET, refresh_token: s.refresh_token, grant_type: "refresh_token" }),
  });
  const t = await r.json().catch(() => ({}));
  if (!r.ok) {
    if (t.error === "invalid_grant") throw new GoogleGone("Google ended the connection (password change, removed access, or the app was left in Testing mode). Press Connect Google again.");
    throw new Error(`Google sign-in refresh failed: ${t.error_description || t.error || r.status}`);
  }
  return t.access_token;
}

function api(token: string) {
  let writes = 0;
  const call = async (method: string, url: string, body?: unknown, write = method !== "GET") => {
    if (write) writes++;
    for (let attempt = 0; attempt < 3; attempt++) {
      const r = await fetch(url, { method, headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
      if (r.status === 429 || r.status >= 500) { await new Promise((ok) => setTimeout(ok, 1500 * (attempt + 1))); continue; }
      const text = await r.text();
      const data = text ? JSON.parse(text) : {};
      return { ok: r.ok, status: r.status, data };
    }
    return { ok: false, status: 429, data: { error: { message: "Google is busy; will retry next sync" } } };
  };
  return { call, get writes() { return writes; } };
}
type Api = ReturnType<typeof api>;
const gErr = (r: { status: number; data: any }) => `${r.status} ${r.data?.error?.message || r.data?.error || ""}`.trim();

// ---------------- where things live in Google ----------------
async function ensureHomes(g: Api, s: any, want: { cals: string[]; lists: string[]; groups: string[] }) {
  const calendars = { ...(s.calendars || {}) }, tasklists = { ...(s.tasklists || {}) }, groups = { ...(s.groups || {}) };
  const gone: string[] = [];
  for (const k of want.cals) {
    if (calendars[k]) {
      const r = await g.call("GET", `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendars[k])}`);
      if (r.ok) continue;
      if (r.status !== 404 && r.status !== 403) throw new Error(`Calendar check: ${gErr(r)}`);
      gone.push(calendars[k]);
    }
    const r = await g.call("POST", "https://www.googleapis.com/calendar/v3/calendars", { summary: CALENDARS[k], timeZone: TZ, description: "Kept up to date by the RWT Jobs app. Changes made here are replaced on the next sync." });
    if (!r.ok) throw new Error(`Making the ${CALENDARS[k]} calendar: ${gErr(r)}`);
    calendars[k] = r.data.id;
  }
  for (const k of want.lists) {
    if (tasklists[k]) {
      const r = await g.call("GET", `https://tasks.googleapis.com/tasks/v1/users/@me/lists/${encodeURIComponent(tasklists[k])}`);
      if (r.ok) continue;
      if (r.status !== 404) throw new Error(`Task list check: ${gErr(r)}`);
      gone.push(tasklists[k]);
    }
    const r = await g.call("POST", "https://tasks.googleapis.com/tasks/v1/users/@me/lists", { title: TASKLISTS[k] });
    if (!r.ok) throw new Error(`Making the ${TASKLISTS[k]} task list: ${gErr(r)}`);
    tasklists[k] = r.data.id;
  }
  for (const k of want.groups) {
    if (groups[k]) {
      const r = await g.call("GET", `https://people.googleapis.com/v1/${groups[k]}?maxMembers=0`);
      if (r.ok) continue;
      if (r.status !== 404) throw new Error(`Contact label check: ${gErr(r)}`);
    }
    const r = await g.call("POST", "https://people.googleapis.com/v1/contactGroups", { contactGroup: { name: GROUPS[k] } });
    if (!r.ok) throw new Error(`Making the ${GROUPS[k]} contact label: ${gErr(r)}`);
    groups[k] = r.data.resourceName;
  }
  if (gone.length) await db.from("google_links").delete().in("home", gone);
  await db.from("google_settings").update({ calendars, tasklists, groups }).eq("id", 1);
  return { calendars, tasklists, groups };
}

// ---------------- what should be in Google ----------------
type Want = { key: string; kind: "event" | "task" | "contact"; cat: string; home: string; body: any; invite?: boolean };

function visitTimes(date: string, win: string | null) {
  // "8-10am", "8:30 AM - 11 AM", "1–3pm" -> timed; anything else -> all day
  const m = String(win || "").match(/(\d{1,2})(?::(\d\d))?\s*(am|pm)?\s*(?:-|–|to)\s*(\d{1,2})(?::(\d\d))?\s*(am|pm)?/i);
  if (!m) return { start: { date }, end: { date: addDays(date, 1) } };
  const h = (hh: string, ap: string | undefined, fallback: string | undefined) => {
    if (Number(hh) === 12 && !ap) return 12;          // "9 to 12" means noon
    let n = Number(hh) % 12; const p = (ap || fallback || (Number(hh) < 7 ? "pm" : "am")).toLowerCase();
    if (p === "pm") n += 12; return n;
  };
  const sh = h(m[1], m[3], m[6]), eh = h(m[4], m[6], m[3]);
  const t = (hr: number, mi?: string) => `${date}T${String(hr).padStart(2, "0")}:${mi || "00"}:00`;
  if (eh <= sh) return { start: { date }, end: { date: addDays(date, 1) } };
  return { start: { dateTime: t(sh, m[2]), timeZone: TZ }, end: { dateTime: t(eh, m[5]), timeZone: TZ } };
}

async function wanted(s: any, homes: { calendars: any; tasklists: any; groups: any }, app: string): Promise<Want[]> {
  const out: Want[] = [];
  const today = nyDate(new Date());
  const since = addDays(today, -30);
  const link = (path: string) => (app ? `${app}/#${path}` : "");
  const addr = (p: any) => (p ? [p.address, p.town, p.state].filter(Boolean).join(", ") : "");

  const needEmployees = s.cal_birthdays || s.cal_anniversaries || s.cal_time_off || s.cal_crew_invites || s.task_hr || s.contacts_employees;
  const employees: any[] = needEmployees ? await q(db.from("employees").select("id, first_name, last_name, preferred_name, email, phone, address, birth_date, hire_date, status, drivers_license_expires, everify_done_on, new_hire_reported_on, handbook_signed_on, work_state")) : [];
  const empById = new Map(employees.map((e) => [e.id, e]));
  const active = employees.filter((e) => e.status === "active" || e.status === "on_leave");

  // ----- Calendar: jobs -----
  if (s.cal_jobs) {
    const jobs: any[] = await q(db.from("jobs").select("id, request_id, status, scheduled_start, scheduled_end, instructions, subcontractors(name), requests(number, work_types, description, customers(name, phone), properties(address, town, state))")
      .in("status", ["scheduled", "in_progress", "completed"]).gte("scheduled_end", since + "T00:00:00Z").not("scheduled_start", "is", null));
    const crew: any[] = jobs.length ? await q(db.from("project_crew").select("request_id, employee_id, name").in("request_id", [...new Set(jobs.map((j) => j.request_id))])) : [];
    for (const j of jobs) {
      const r = one(j.requests) as any || {}, c = one(r.customers) as any || {}, p = one(r.properties);
      const team = crew.filter((x) => x.request_id === j.request_id);
      const names = [...team.map((x) => (x.employee_id && empById.get(x.employee_id) ? full(empById.get(x.employee_id)) : x.name)).filter(Boolean), one(j.subcontractors as any)?.name].filter(Boolean);
      const attendees = s.cal_crew_invites ? [...new Set(team.map((x) => empById.get(x.employee_id)?.email).filter(Boolean))].map((email) => ({ email })) : [];
      out.push({
        key: `job:${j.id}`, kind: "event", cat: "cal_jobs", home: homes.calendars.jobs, invite: attendees.length > 0,
        body: {
          summary: `${j.status === "completed" ? "Done: " : ""}#${r.number} ${c.name || "Job"}${(r.work_types || []).length ? " · " + r.work_types.join(", ") : ""}`,
          location: addr(p),
          description: [j.instructions || r.description || "", names.length ? `Crew: ${names.join(", ")}` : "", c.phone ? `Customer: ${c.name} ${c.phone}` : "", link(`/project/${j.request_id}`)].filter(Boolean).join("\n\n"),
          start: { dateTime: j.scheduled_start, timeZone: TZ }, end: { dateTime: j.scheduled_end || j.scheduled_start, timeZone: TZ },
          attendees, guestsCanModify: false, transparency: "opaque",
        },
      });
    }
  }

  // ----- Calendar: estimate visits -----
  if (s.cal_visits) {
    const visits: any[] = await q(db.from("assignments").select("id, request_id, visit_date, visit_window, visit_note, subcontractors(name, phone), requests(number, work_types, customers(name, phone), properties(address, town, state))")
      .eq("visit_status", "confirmed").gte("visit_date", since));
    for (const a of visits) {
      const r = one(a.requests) as any || {}, c = one(r.customers) as any || {}, sub = one(a.subcontractors) as any;
      out.push({
        key: `visit:${a.id}`, kind: "event", cat: "cal_visits", home: homes.calendars.visits,
        body: {
          summary: `Estimate visit #${r.number} ${c.name || ""}${sub?.name ? ` (${sub.name})` : ""}`.trim(),
          location: addr(one(r.properties)),
          description: [a.visit_window ? `Window: ${a.visit_window}` : "", a.visit_note || "", c.phone ? `Customer: ${c.name} ${c.phone}` : "", sub?.phone ? `Sub: ${sub.name} ${sub.phone}` : "", link(`/request/${a.request_id}`)].filter(Boolean).join("\n\n"),
          ...visitTimes(a.visit_date, a.visit_window),
        },
      });
    }
  }

  // ----- Calendar: team (birthdays, anniversaries, time off) -----
  const y = Number(today.slice(0, 4));
  const inWindow = (d: string) => d >= addDays(today, -7) && d <= addDays(today, 400);
  const onYear = (md: string, yr: number) => {
    let d = `${yr}-${md}`;
    if (md === "02-29" && !(yr % 4 === 0 && (yr % 100 !== 0 || yr % 400 === 0))) d = `${yr}-02-28`;
    return d;
  };
  const allDay = (d: string, end?: string) => ({ start: { date: d }, end: { date: addDays(end || d, 1) }, transparency: "transparent" });
  for (const e of active) {
    for (const yr of [y, y + 1]) {
      if (s.cal_birthdays && e.birth_date) {
        const d = onYear(e.birth_date.slice(5, 10), yr);
        if (inWindow(d)) out.push({ key: `bday:${e.id}:${yr}`, kind: "event", cat: "cal_birthdays", home: homes.calendars.team, body: { summary: `${short(e)}'s birthday`, ...allDay(d) } });
      }
      if (s.cal_anniversaries && e.hire_date) {
        const n = yr - Number(e.hire_date.slice(0, 4));
        const d = onYear(e.hire_date.slice(5, 10), yr);
        if (n >= 1 && inWindow(d)) out.push({ key: `anniv:${e.id}:${yr}`, kind: "event", cat: "cal_anniversaries", home: homes.calendars.team, body: { summary: `${short(e)}: ${n} year${n === 1 ? "" : "s"} at RWT`, ...allDay(d) } });
      }
    }
  }
  if (s.cal_time_off) {
    const off: any[] = await q(db.from("time_off").select("id, employee_id, start_date, end_date, kind, note").eq("status", "approved").gte("end_date", since));
    for (const t of off) {
      const e = empById.get(t.employee_id);
      if (!e) continue;
      out.push({ key: `off:${t.id}`, kind: "event", cat: "cal_time_off", home: homes.calendars.team, body: { summary: `${short(e)} off (${t.kind})`, description: t.note || "", ...allDay(t.start_date, t.end_date) } });
    }
  }

  // ----- Tasks -----
  const due = (ymd: string | null) => (ymd ? `${ymd}T00:00:00.000Z` : undefined);
  const task = (key: string, cat: string, list: string, title: string, notes: string, dueOn: string | null) =>
    out.push({ key, kind: "task", cat, home: list, body: { title, notes: notes.slice(0, 8000), ...(dueOn ? { due: due(dueOn) } : {}) } });

  if (s.task_followups) {
    const L = homes.tasklists.followups;
    const reqs: any[] = await q(db.from("requests").select("id, number, created_at, description, work_types, customers(name, phone, email)").eq("status", "new").lt("created_at", new Date(Date.now() - 24 * 3600e3).toISOString()));
    for (const r of reqs) {
      const c = one(r.customers) as any || {};
      task(`task:req:${r.id}`, "task_followups", L, `Call ${c.name || "customer"} about new request #${r.number}`,
        [c.phone, c.email, (r.work_types || []).join(", "), String(r.description || "").slice(0, 400), link(`/request/${r.id}`)].filter(Boolean).join("\n"), today);
    }
    const ests: any[] = await q(db.from("estimates").select("id, number, request_id, sent_at, valid_until, requests(customers(name, phone))").in("status", ["sent", "viewed"]).lt("sent_at", new Date(Date.now() - 3 * 864e5).toISOString()));
    for (const e of ests) {
      const c = one((one(e.requests) as any)?.customers) as any || {};
      task(`task:est:${e.id}`, "task_followups", L, `Follow up with ${c.name || "customer"} on estimate #${e.number}`,
        [c.phone, e.valid_until ? `Good until ${fmtDay(e.valid_until)}` : "", link(`/request/${e.request_id}`)].filter(Boolean).join("\n"), addDays(nyDate(new Date(e.sent_at)), 3));
    }
    const invs: any[] = await q(db.from("invoices").select("id, number, request_id, due_date, requests(customers(name, phone))").not("status", "in", "(draft,void,paid)").is("paid_at", null).not("sent_at", "is", null).lt("due_date", today));
    for (const v of invs) {
      const c = one((one(v.requests) as any)?.customers) as any || {};
      task(`task:inv:${v.id}`, "task_followups", L, `Call ${c.name || "customer"} about past-due invoice #${v.number}`,
        [c.phone, `Was due ${fmtDay(v.due_date)}`, link(`/request/${v.request_id}`)].filter(Boolean).join("\n"), today);
    }
  }

  if (s.task_materials) {
    const mats: any[] = await q(db.from("project_materials").select("request_id, item, qty, unit, supplier, note, sort, requests!inner(number, status, customers(name), jobs(scheduled_start, status))")
      .eq("status", "needed").in("requests.status", ["approved", "scheduled", "in_progress"]));
    const byReq = new Map<string, any[]>();
    for (const m of mats) byReq.set(m.request_id, [...(byReq.get(m.request_id) || []), m]);
    for (const [rid, items] of byReq) {
      const r = one(items[0].requests) as any || {};
      const next = (r.jobs || []).filter((j: any) => ["scheduled", "in_progress"].includes(j.status) && j.scheduled_start).map((j: any) => j.scheduled_start).sort()[0];
      const lines = items.sort((a, b) => a.sort - b.sort).map((m) => `- ${Number(m.qty)}${m.unit ? " " + m.unit : ""} ${m.item}${m.supplier ? ` (${m.supplier})` : ""}${m.note ? ` - ${m.note}` : ""}`);
      task(`task:mat:${rid}`, "task_materials", homes.tasklists.materials, `Materials for #${r.number} ${one(r.customers as any)?.name || ""} (${items.length})`.replace(/\s+\(/, " ("),
        [...lines, "", "Mark items Ordered or On site in the app and this task closes by itself.", link(`/project/${rid}?tab=materials`)].join("\n"),
        next ? addDays(nyDate(new Date(next)), -1) : null);
    }
  }

  if (s.task_hr) {
    const L = homes.tasklists.hr, soon = addDays(today, 45);
    for (const e of active) {
      if (e.drivers_license_expires && e.drivers_license_expires <= soon)
        task(`task:dl:${e.id}`, "task_hr", L, `Driver's license expires: ${full(e)}`, `Expires ${fmtDay(e.drivers_license_expires)}. Get a copy of the new one for the file.\n${link(`/hr/employee/${e.id}`)}`, e.drivers_license_expires);
      const hiredRecently = e.hire_date && e.hire_date >= addDays(today, -90);
      const missing = [!e.handbook_signed_on && "Handbook signature", e.work_state !== "NC" && !e.everify_done_on && "E-Verify", !e.new_hire_reported_on && "New-hire report to the state"].filter(Boolean);
      if (hiredRecently && missing.length)
        task(`task:onb:${e.id}`, "task_hr", L, `Finish onboarding: ${full(e)}`, `Still to do:\n${missing.map((m) => "- " + m).join("\n")}\n${link(`/hr/employee/${e.id}`)}`, addDays(e.hire_date, 3));
    }
    const docs: any[] = await q(db.from("employee_documents").select("id, employee_id, kind, title, expires_on").not("expires_on", "is", null).lte("expires_on", soon));
    for (const d of docs) {
      const e = empById.get(d.employee_id);
      if (!e || !active.includes(e)) continue;
      task(`task:doc:${d.id}`, "task_hr", L, `${d.title || d.kind} expires: ${full(e)}`, `Expires ${fmtDay(d.expires_on)}.\n${link(`/hr/employee/${e.id}`)}`, d.expires_on);
    }
    const trs: any[] = await q(db.from("training_records").select("id, employee_id, due_on, completed_on, expires_on, safety_trainings(title)"));
    for (const t of trs) {
      const e = empById.get(t.employee_id);
      if (!e || !active.includes(e)) continue;
      const title = (one(t.safety_trainings) as any)?.title || "Training";
      if (!t.completed_on && t.due_on && t.due_on <= addDays(today, 14))
        task(`task:trn:${t.id}`, "task_hr", L, `Training due: ${full(e)} - ${title}`, `Due ${fmtDay(t.due_on)}.\n${link(`/hr/employee/${e.id}`)}`, t.due_on);
      else if (t.completed_on && t.expires_on && t.expires_on <= soon)
        task(`task:trn:${t.id}`, "task_hr", L, `Training runs out: ${full(e)} - ${title}`, `Runs out ${fmtDay(t.expires_on)}. Assign it again.\n${link(`/hr/employee/${e.id}`)}`, t.expires_on);
    }
  }

  if (s.task_equipment) {
    const L = homes.tasklists.reminders;
    const rem: any[] = await q(db.from("asset_reminders").select("id, title, every_months, last_done_on, asset_id, assets(name, status)").eq("active", true).not("every_months", "is", null).not("last_done_on", "is", null));
    for (const r of rem) {
      const a = one(r.assets) as any;
      if (!a || ["sold", "retired", "lost"].includes(a.status)) continue;
      const d = addMonths(r.last_done_on, r.every_months);
      if (d <= addDays(today, 14))
        task(`task:svc:${r.id}`, "task_equipment", L, `${r.title}: ${a.name}`, `Due ${fmtDay(d)} (every ${r.every_months} months, last done ${fmtDay(r.last_done_on)}). Log it in the app when done.\n${link(`/assets/item/${r.asset_id}`)}`, d);
    }
    const subs: any[] = await q(db.from("subcontractors").select("id, name, company, insurance_expires, wc_expires").eq("active", true).is("removed_at", null));
    for (const sb of subs) {
      for (const [k, label, d] of [["gl", "Liability insurance", sb.insurance_expires], ["wc", "Workers' comp", sb.wc_expires]] as const) {
        if (d && d <= addDays(today, 30))
          task(`task:sub${k}:${sb.id}`, "task_equipment", L, `${label} runs out: ${sb.company || sb.name}`, `Runs out ${fmtDay(d)}. Ask ${sb.name} for a new certificate before the next job.\n${link("/subs")}`, d);
      }
    }
  }

  // ----- Contacts -----
  const person = (name: string, phone: string | null, email: string | null, address: string | null, org: string | null, note: string) => {
    const parts = String(name || "").trim().split(/\s+/);
    return {
      names: [{ givenName: parts.slice(0, -1).join(" ") || parts[0] || "", familyName: parts.length > 1 ? parts[parts.length - 1] : "" }],
      phoneNumbers: phone ? [{ value: phone, type: "mobile" }] : [],
      emailAddresses: email ? [{ value: email }] : [],
      addresses: address ? [{ formattedValue: address, type: "home" }] : [],
      organizations: org ? [{ name: org }] : [],
      biographies: [{ value: note, contentType: "TEXT_PLAIN" }],
    };
  };
  if (s.contacts_customers) {
    const cs: any[] = await q(db.from("customers").select("id, name, phone, email, properties(address, town, state)").is("removed_at", null));
    for (const c of cs) {
      if (!c.name || (!c.phone && !c.email)) continue;
      out.push({ key: `contact:cust:${c.id}`, kind: "contact", cat: "contacts_customers", home: homes.groups.customers, body: person(c.name, c.phone, c.email, addr((c.properties || [])[0]), null, "RWT customer (from the RWT Jobs app)") });
    }
  }
  if (s.contacts_subs) {
    const ss: any[] = await q(db.from("subcontractors").select("id, name, company, phone, email, trades").eq("active", true).is("removed_at", null));
    for (const x of ss) {
      if (!x.name || (!x.phone && !x.email)) continue;
      out.push({ key: `contact:sub:${x.id}`, kind: "contact", cat: "contacts_subs", home: homes.groups.subs, body: person(x.name, x.phone, x.email, null, x.company, `RWT sub${(x.trades || []).length ? ": " + x.trades.join(", ") : ""}`) });
    }
  }
  if (s.contacts_employees) {
    for (const e of active) {
      if (!e.phone && !e.email) continue;
      out.push({ key: `contact:emp:${e.id}`, kind: "contact", cat: "contacts_employees", home: homes.groups.employees, body: person(full(e), e.phone, e.email, null, "Running with Tools", "RWT employee") });
    }
  }
  return out.filter((w) => w.home);
}

// ---------------- write the differences ----------------
async function sync() {
  const s = await settingsRow();
  if (!CLIENT_ID || !CLIENT_SECRET) return { ok: false, note: "Google isn't set up on the server yet (client ID and secret missing)." };
  let token: string | null;
  try { token = await accessToken(); } catch (e) {
    if (e instanceof GoogleGone) {
      await db.from("google_secret").delete().eq("id", 1);
      await db.from("google_settings").update({ last_error: e.message, connected_at: null }).eq("id", 1);
    }
    throw e;
  }
  if (!token) return { ok: false, note: "Not connected." };
  const g = api(token);
  const { app } = await appUrl();
  const homes = await ensureHomes(g, s, {
    cals: [s.cal_jobs && "jobs", s.cal_visits && "visits", (s.cal_birthdays || s.cal_anniversaries || s.cal_time_off) && "team"].filter(Boolean) as string[],
    lists: [s.task_followups && "followups", s.task_materials && "materials", s.task_hr && "hr", s.task_equipment && "reminders"].filter(Boolean) as string[],
    groups: [s.contacts_customers && "customers", s.contacts_subs && "subs", s.contacts_employees && "employees"].filter(Boolean) as string[],
  });
  const want = await wanted(s, homes, app);            // throws on any read error, before anything is removed
  const links: any[] = await q(db.from("google_links").select("*"));
  const have = new Map(links.map((l) => [l.key, l]));
  const count = { added: 0, changed: 0, removed: 0, done: 0, failed: 0 };
  const errors: string[] = [];
  const fail = (what: string, r: { status: number; data: any }) => { count.failed++; if (errors.length < 3) errors.push(`${what}: ${gErr(r)}`); };
  const save = (w: Want, id: string, hash: string) => db.from("google_links").upsert({ key: w.key, kind: w.kind, home: w.home, google_id: id, hash, updated_at: new Date().toISOString() });
  const cal = (home: string) => `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(home)}/events`;
  const tl = (home: string) => `https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(home)}/tasks`;
  let left = 0;

  for (const w of want) {
    const hash = await hashOf([w.home, w.body]);
    const l = have.get(w.key);
    have.delete(w.key);
    if (l && l.hash === hash) continue;
    if (g.writes >= MAX_WRITES) { left++; continue; }
    const moved = l && l.home !== w.home;
    if (w.kind === "event") {
      const qs = `?sendUpdates=${w.invite ? "all" : "none"}`;
      if (l && !moved) {
        const r = await g.call("PUT", `${cal(w.home)}/${encodeURIComponent(l.google_id)}${qs}`, w.body);
        if (r.ok) { await save(w, l.google_id, hash); count.changed++; continue; }
        if (r.status !== 404 && r.status !== 410) { fail("Calendar", r); continue; }
      }
      const r = await g.call("POST", cal(w.home) + qs, w.body);
      if (r.ok) { await save(w, r.data.id, hash); count.added++; } else fail("Calendar", r);
    } else if (w.kind === "task") {
      if (l && !moved) {
        const r = await g.call("PATCH", `${tl(w.home)}/${encodeURIComponent(l.google_id)}`, w.body);
        if (r.ok) { await save(w, l.google_id, hash); count.changed++; continue; }
        if (r.status !== 404) { fail("Tasks", r); continue; }
      }
      const r = await g.call("POST", tl(w.home), w.body);
      if (r.ok) { await save(w, r.data.id, hash); count.added++; } else fail("Tasks", r);
    } else {
      if (l) {
        const cur = await g.call("GET", `https://people.googleapis.com/v1/${l.google_id}?personFields=metadata`);
        if (cur.ok) {
          const r = await g.call("PATCH", `https://people.googleapis.com/v1/${l.google_id}:updateContact?updatePersonFields=names,phoneNumbers,emailAddresses,addresses,organizations,biographies`, { ...w.body, etag: cur.data.etag });
          if (r.ok) { await save(w, l.google_id, hash); count.changed++; } else fail("Contacts", r);
          continue;
        }
        if (cur.status !== 404) { fail("Contacts", cur); continue; }
      }
      const r = await g.call("POST", "https://people.googleapis.com/v1/people:createContact?personFields=metadata", { ...w.body, memberships: [{ contactGroupMembership: { contactGroupResourceName: w.home } }] });
      if (r.ok) { await save(w, r.data.resourceName, hash); count.added++; } else fail("Contacts", r);
      await new Promise((ok) => setTimeout(ok, 400));   // Contacts allows about 1 write a second
    }
  }

  // Things in Google the app no longer wants
  const on = (cat: string) => !!s[cat];
  const catOf = (key: string) => (key.startsWith("job:") ? "cal_jobs" : key.startsWith("visit:") ? "cal_visits" : key.startsWith("bday:") ? "cal_birthdays" : key.startsWith("anniv:") ? "cal_anniversaries" : key.startsWith("off:") ? "cal_time_off"
    : /^task:(req|est|inv):/.test(key) ? "task_followups" : key.startsWith("task:mat:") ? "task_materials" : /^task:(dl|onb|doc|trn):/.test(key) ? "task_hr" : "task_equipment");
  for (const l of have.values()) {
    if (g.writes >= MAX_WRITES) { left++; continue; }
    if (l.kind === "contact") { await db.from("google_links").delete().eq("key", l.key); continue; }   // never delete from the phone's contacts
    if (l.kind === "event") {
      const r = await g.call("DELETE", `${cal(l.home)}/${encodeURIComponent(l.google_id)}?sendUpdates=all`);
      if (r.ok || r.status === 404 || r.status === 410) { await db.from("google_links").delete().eq("key", l.key); count.removed++; } else fail("Calendar", r);
    } else if (on(catOf(l.key))) {   // the work is done: tick it off
      const r = await g.call("PATCH", `${tl(l.home)}/${encodeURIComponent(l.google_id)}`, { status: "completed" });
      if (r.ok || r.status === 404) { await db.from("google_links").delete().eq("key", l.key); count.done++; } else fail("Tasks", r);
    } else {                          // the switch was turned off: take the open task away
      const r = await g.call("DELETE", `${tl(l.home)}/${encodeURIComponent(l.google_id)}`);
      if (r.ok || r.status === 404) { await db.from("google_links").delete().eq("key", l.key); count.removed++; } else fail("Tasks", r);
    }
  }

  const bits = [count.added && `${count.added} added`, count.changed && `${count.changed} updated`, count.done && `${count.done} ticked off`, count.removed && `${count.removed} removed`].filter(Boolean);
  const note = `${bits.length ? bits.join(", ") : "Everything was already up to date"}.${left ? ` ${left} more on the next sync.` : ""}${count.failed ? ` ${count.failed} couldn't be sent.` : ""}`;
  await db.from("google_settings").update({ last_sync_at: new Date().toISOString(), last_sync_note: note, last_error: errors.length ? errors.join(" | ").slice(0, 900) : null }).eq("id", 1);
  return { ok: true, note, errors, counts: count, left };
}

// ---------------- connect / disconnect ----------------
async function start(req: Request) {
  if (!CLIENT_ID || !CLIENT_SECRET) return json({ error: "Google isn't set up on the server yet. Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET as Supabase function secrets." }, 400);
  const body = b64url(enc.encode(JSON.stringify({ t: Date.now(), n: crypto.randomUUID() })));
  const state = `${body}.${await hmac(body)}`;
  const { email } = await appUrl();
  const p = new URLSearchParams({
    client_id: CLIENT_ID, redirect_uri: SELF, response_type: "code", scope: SCOPES.join(" "),
    access_type: "offline", prompt: "consent", include_granted_scopes: "true", state, ...(email ? { login_hint: email } : {}),
  });
  return json({ url: `https://accounts.google.com/o/oauth2/v2/auth?${p}` });
}

async function callback(u: URL) {
  const { app } = await appUrl();
  const back = (msg: string) => Response.redirect(`${app || "https://running-with-tools-handyman.github.io/rwt-jobs"}/#/settings/google?google=${encodeURIComponent(msg)}`, 302);
  if (u.searchParams.get("error")) return back(u.searchParams.get("error") === "access_denied" ? "cancelled" : "error");
  const [body, sig] = String(u.searchParams.get("state") || "").split(".");
  if (!body || sig !== await hmac(body)) return back("error");
  try {
    const st = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(body.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0))));
    if (Date.now() - st.t > 15 * 60e3) return back("expired");
  } catch { return back("error"); }

  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ code: String(u.searchParams.get("code") || ""), client_id: CLIENT_ID, client_secret: CLIENT_SECRET, redirect_uri: SELF, grant_type: "authorization_code" }),
  });
  const t = await r.json().catch(() => ({}));
  if (!r.ok || !t.refresh_token) return back("error");
  let email = "";
  try { email = JSON.parse(atob(String(t.id_token).split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).email || ""; } catch { /* not needed */ }
  await db.from("google_secret").upsert({ id: 1, refresh_token: t.refresh_token, updated_at: new Date().toISOString() });
  const s = await settingsRow();
  // A different Google account: start fresh (the old calendars and lists belong to the other account).
  const fresh = s.google_email && email && s.google_email.toLowerCase() !== email.toLowerCase();
  if (fresh) await db.from("google_links").delete().neq("key", "");
  await db.from("google_settings").update({
    google_email: email || null, connected_at: new Date().toISOString(), scopes: t.scope || SCOPES.join(" "), last_error: null,
    ...(fresh ? { calendars: {}, tasklists: {}, groups: {} } : {}),
  }).eq("id", 1);
  // First sync runs after the browser is sent back, so the person isn't left waiting on Google's page.
  // @ts-ignore EdgeRuntime is provided by Supabase
  EdgeRuntime.waitUntil(sync().catch(async (e) => { await db.from("google_settings").update({ last_error: String(e?.message || e) }).eq("id", 1); }));
  return back("connected");
}

async function disconnect() {
  const { data: s } = await db.from("google_secret").select("refresh_token").eq("id", 1).maybeSingle();
  if (s?.refresh_token) await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(s.refresh_token)}`, { method: "POST" }).catch(() => null);
  await db.from("google_secret").delete().eq("id", 1);
  await db.from("google_links").delete().neq("key", "");
  await db.from("google_settings").update({ google_email: null, connected_at: null, scopes: null, calendars: {}, tasklists: {}, groups: {}, last_error: null, last_sync_note: "Disconnected. The RWT calendars, task lists and contacts stay in Google until you delete them there." }).eq("id", 1);
  return json({ ok: true });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  const u = new URL(req.url);
  try {
    if (req.method === "GET") {
      if (u.searchParams.has("code") || u.searchParams.has("error")) return await callback(u);
      return json({ ok: true });
    }
    const body = await req.json().catch(() => ({}));
    const action = body.action;
    if (action === "sync" && await cronOk(req)) return json(await sync());
    if (!await isOffice(req)) return json({ error: "Only office users can do that." }, 403);
    if (action === "start") return await start(req);
    if (action === "sync") return json(await sync());
    if (action === "disconnect") return await disconnect();
    return json({ error: "Unknown action" }, 400);
  } catch (e) {
    const msg = String((e as Error)?.message || e);
    await db.from("google_settings").update({ last_error: msg.slice(0, 900) }).eq("id", 1);
    return json({ error: msg }, 500);
  }
});
