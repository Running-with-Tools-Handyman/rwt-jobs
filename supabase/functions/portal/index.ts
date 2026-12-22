// Public portal API for Running With Tools Jobs.
// Everything here is reached WITHOUT logging in, so every action is gated by a
// long random token (sub link, homeowner estimate link, invoice link, work order link).
import { createClient } from "npm:@supabase/supabase-js@2";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false },
});

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });
const fail = (msg: string, status = 400) => json({ error: msg }, status);

const str = (v: unknown, max = 2000) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const num = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
};
const money = (n: number) => Math.round(n * 100) / 100;

async function sha256(text: string) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function settings() {
  const { data } = await db.from("settings").select("*").eq("id", 1).single();
  return data!;
}

async function log(request_id: string | null, actor: string, event: string, detail?: string) {
  await db.from("activity").insert({ request_id, actor, event, detail: detail ?? null });
}

// Optional email to the owner (works once RESEND_API_KEY is set as a secret).
// Every email gets a big "Open in dashboard" button (phone-friendly) plus tap-to-call/text
// buttons when the email names a phone number.
const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
function emailHtml(text: string, dash: string) {
  const job = [...text.matchAll(/https?:\/\/\S+#\/request\/[0-9a-f-]+/g)].map((m) => m[0]).pop();
  const phone = text.match(/\(?\b\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}\b/)?.[0];
  const digits = phone?.replace(/\D/g, "").slice(-10);
  const btn = (href: string, label: string, dark = true) =>
    `<a href="${href}" style="display:block;text-align:center;padding:16px 18px;margin:0 0 10px;font:700 18px Arial,sans-serif;text-decoration:none;border:2px solid #000;border-radius:8px;${dark ? "background:#000;color:#fff" : "background:#fff;color:#000"}">${label}</a>`;
  const body = esc(text).replace(/(https?:\/\/\S+)/g, '<a href="$1" style="color:#000">$1</a>').replace(/\n/g, "<br>");
  return `<div style="max-width:560px;margin:0 auto;font:16px/1.45 Arial,sans-serif;color:#000">
${job ? btn(job, "Open this job in my dashboard →") : btn(dash, "Open my dashboard →")}
${digits ? `<table width="100%" cellpadding="0" cellspacing="0"><tr><td width="50%" style="padding-right:5px">${btn(`tel:+1${digits}`, "Call " + esc(phone!), false)}</td><td width="50%" style="padding-left:5px">${btn(`sms:+1${digits}`, "Text", false)}</td></tr></table>` : ""}
<div style="padding:14px 0;border-top:1px solid #ddd;margin-top:6px">${body}</div>
<p style="font-size:13px;color:#666">${job ? `<a href="${dash}" style="color:#666">All jobs (dashboard)</a> · ` : ""}Running With Tools Jobs</p></div>`;
}
async function emailOwner(subject: string, text: string) {
  const key = Deno.env.get("RESEND_API_KEY");
  if (!key) return;
  const s = await settings();
  const from = Deno.env.get("RESEND_FROM") || "RWT Jobs <onboarding@resend.dev>";
  try {
    await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: [s.business_email], subject, text, html: emailHtml(text, appLink(s, "/")) }),
    });
  } catch (_) { /* email is best-effort */ }
}

// Owner preview: true only when the request says preview AND comes from a signed-in owner.
// Previews skip the "seen" markers and may show drafts; the app blocks every write while previewing.
async function ownerPreview(req: Request, b: Record<string, unknown>) {
  if (b.preview !== true) return false;
  const jwt = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!jwt || jwt.startsWith("sb_")) return false;
  try {
    const { data } = await db.auth.getUser(jwt);
    const email = data?.user?.email?.toLowerCase();
    if (!email) return false;
    const { data: rows } = await db.from("admin_emails").select("email");
    return (rows ?? []).some((r: { email: string }) => String(r.email).toLowerCase() === email);
  } catch { return false; }
}

function appLink(s: { app_url: string }, path: string) {
  return s.app_url ? `${s.app_url.replace(/\/$/, "")}/#${path}` : `#${path}`;
}

// ---------- totals ----------
type Item = { qty: number; unit_price: number; taxable: boolean };
function totals(items: Item[], taxPct: number) {
  const subtotal = money(items.reduce((a, i) => a + Number(i.qty) * Number(i.unit_price), 0));
  const taxable = items.filter((i) => i.taxable).reduce((a, i) => a + Number(i.qty) * Number(i.unit_price), 0);
  const tax = money((taxable * Number(taxPct)) / 100);
  return { subtotal, tax, total: money(subtotal + tax) };
}

// Job-type answers: { "Plumbing: Is water leaking right now?": "Slow drip", ... }
function cleanAnswers(v: unknown) {
  const out: Record<string, string> = {};
  if (v && typeof v === "object" && !Array.isArray(v)) {
    for (const [k, a] of Object.entries(v as Record<string, unknown>).slice(0, 24)) {
      const key = str(k, 160), val = str(a, 300);
      if (key && val) out[key] = val;
    }
  }
  return out;
}

// Photos/videos a homeowner attaches to a request (before any job exists)
const MEDIA = /^(image\/(jpeg|png|webp|heic|heif)|video\/(mp4|quicktime|webm))$/;
async function requestMedia(rid: string) {
  const { data: docs } = await db.from("documents").select("id, storage_path, mime, created_at").eq("request_id", rid).is("job_id", null).like("storage_path", "%/req-%").order("created_at");
  if (!docs?.length) return [];
  const { data: urls } = await db.storage.from("docs").createSignedUrls(docs.map((d) => d.storage_path), 3600);
  return docs.map((d, i) => ({ id: d.id, mime: d.mime, url: urls?.[i]?.signedUrl ?? null }));
}
async function requestMediaUrl(rid: string, pid: string | null, mimeIn: unknown) {
  if (!pid) return fail("This request has no address on file. Please call us.", 409);
  const mime = str(mimeIn, 60).toLowerCase();
  if (!MEDIA.test(mime)) return fail("Please add a photo (JPG, PNG, HEIC) or a short video (MP4/MOV).");
  const { count } = await db.from("documents").select("id", { count: "exact", head: true }).eq("request_id", rid).is("job_id", null);
  if ((count ?? 0) >= 20) return fail("That's the limit for this request (20 photos or videos).", 409);
  const ext = ({ "image/jpeg": "jpg", "video/quicktime": "mov" } as Record<string, string>)[mime] ?? mime.split("/")[1];
  const { data, error } = await db.storage.from("docs").createSignedUploadUrl(`${pid}/req-${rid}/${crypto.randomUUID()}.${ext}`);
  if (error || !data) return fail("Couldn't start the upload. Please try again.", 500);
  return json({ path: data.path, upload_token: data.token });
}
async function requestMediaSaved(rid: string, pid: string | null, b: Record<string, unknown>, who: string) {
  const path = str(b.path, 300);
  const prefix = `${pid}/req-${rid}/`;
  if (!pid || !path.startsWith(prefix) || path.includes("..")) return fail("Bad file path.");
  const name = path.slice(prefix.length);
  const { data: found } = await db.storage.from("docs").list(prefix.slice(0, -1), { search: name, limit: 1 });
  if (!found?.length) return fail("The file didn't finish uploading. Please try again.", 409);
  const { error } = await db.from("documents").insert({
    property_id: pid, request_id: rid, kind: "photo", storage_path: path,
    filename: str(b.filename, 200) || name, mime: str(b.mime, 60) || null, size_bytes: Number(b.size) || null,
  });
  if (error) return fail("Couldn't save the file. Please try again.", 500);
  await log(rid, who, "Photo or video added", str(b.filename, 120));
  return json({ ok: true, media: await requestMedia(rid) });
}
async function requestQuestions(rid: string) {
  const { data } = await db.from("request_questions").select("id, question, answer, answered_at, created_at, scope_ref").eq("request_id", rid).order("created_at");
  return data ?? [];
}

// ---------- maps: job location, sub starting point, drive time ----------
// Free services (no key): OpenStreetMap Nominatim for addresses, OSRM for driving routes.
// Results are cached in the database so each address/route is looked up once.
const UA = "RWT-Jobs/1.0 (rwthandy@gmail.com)";
const STATE_BY_TOWN: Record<string, string> = { "lake wylie": "SC", clover: "SC", york: "SC", "rock hill": "SC", "fort mill": "SC", belmont: "NC", cramerton: "NC", gastonia: "NC", "mount holly": "NC", charlotte: "NC" };
const HOME_BASE = { lat: 35.1085, lng: -81.0425 }; // Lake Wylie
type Pt = { lat: number; lng: number };
const round1 = (n: number) => Math.round(n * 10) / 10;
function crowMiles(a: Pt, b: Pt) {
  const R = 3958.8, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
async function geocode(q: string): Promise<Pt | null> {
  if (!q.trim()) return null;
  try {
    const u = `https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=us&viewbox=-81.9,35.6,-80.3,34.6&q=${encodeURIComponent(q)}`;
    const r = await fetch(u, { headers: { "User-Agent": UA, "Accept-Language": "en" }, signal: AbortSignal.timeout(6000) });
    if (!r.ok) return null;
    const j = await r.json();
    return j?.[0] ? { lat: Number(j[0].lat), lng: Number(j[0].lon) } : null;
  } catch { return null; }
}
// deno-lint-ignore no-explicit-any
async function propertySpot(p: any): Promise<(Pt & { pinned: boolean; note: string | null }) | null> {
  if (!p) return null;
  if (p.pin_lat != null && p.pin_lng != null) return { lat: p.pin_lat, lng: p.pin_lng, pinned: true, note: p.pin_note ?? null };
  if (p.lat != null && p.lng != null) return { lat: p.lat, lng: p.lng, pinned: false, note: null };
  if (p.geocoded_at && Date.now() - Date.parse(p.geocoded_at) < 864e5) return null; // tried in the last day
  const st = STATE_BY_TOWN[String(p.town || "").toLowerCase()] ?? "";
  let g = await geocode([p.address, p.town, st, p.zip].filter(Boolean).join(", "));
  if (!g && p.zip) g = await geocode([p.address, p.zip].join(", "));
  await db.from("properties").update({ geocoded_at: new Date().toISOString(), ...(g ? { lat: g.lat, lng: g.lng } : {}) }).eq("id", p.id);
  return g ? { ...g, pinned: false, note: null } : null;
}
// deno-lint-ignore no-explicit-any
async function subStart(sub: any): Promise<Pt | null> {
  if (!sub?.home_address) return null;
  if (sub.home_lat != null && sub.home_lng != null) return { lat: sub.home_lat, lng: sub.home_lng };
  const g = await geocode(sub.home_address);
  if (g) await db.from("subcontractors").update({ home_lat: g.lat, home_lng: g.lng }).eq("id", sub.id);
  return g;
}
async function drive(a: Pt, b: Pt) {
  try {
    const u = `https://router.project-osrm.org/route/v1/driving/${a.lng},${a.lat};${b.lng},${b.lat}?overview=false`;
    const r = await fetch(u, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(6000) });
    const j = await r.json();
    if (j?.code === "Ok" && j.routes?.[0]) return { miles: round1(j.routes[0].distance / 1609.344), minutes: Math.max(1, Math.round(j.routes[0].duration / 60)), source: "route" };
  } catch { /* fall through to estimate */ }
  const m = crowMiles(a, b) * 1.3;
  return { miles: round1(m), minutes: Math.round((m / 38) * 60) + 4, source: "estimate" };
}
// One-way drive for an assignment, cached until the sub's home or the job pin changes.
// deno-lint-ignore no-explicit-any
async function travelFor(a: any, start: Pt, spot: Pt) {
  const key = `${start.lat.toFixed(4)},${start.lng.toFixed(4)}>${spot.lat.toFixed(4)},${spot.lng.toFixed(4)}`;
  if (a.travel_from === key && a.travel_miles != null) return { miles: Number(a.travel_miles), minutes: a.travel_minutes, source: a.travel_source };
  const t = await drive(start, spot);
  await db.from("assignments").update({ travel_miles: t.miles, travel_minutes: t.minutes, travel_from: key, travel_source: t.source }).eq("id", a.id);
  return t;
}
const SUB_GEO = "id, home_address, home_lat, home_lng, cost_per_mile";

async function subSetHome(token: string, b: Record<string, unknown>) {
  let subId: string | null = null;
  if (/^[a-f0-9]{30,64}$/.test(token)) {
    const { data: s } = await db.from("subcontractors").select("id, active").eq("portal_token", token).maybeSingle();
    if (s?.active) subId = s.id;
    if (!subId) {
      const { data: a } = await db.from("assignments").select("sub_id, status").eq("token", token).maybeSingle();
      if (a && !["withdrawn"].includes(a.status)) subId = a.sub_id;
    }
  }
  if (!subId) return fail("This link is no longer active.", 404);
  const address = str(b.address, 200);
  const cpm = b.cost_per_mile === undefined || b.cost_per_mile === "" ? null : Number(b.cost_per_mile);
  if (cpm !== null && (!Number.isFinite(cpm) || cpm < 0 || cpm > 5)) return fail("Cost per mile should be between $0 and $5.");
  const patch: Record<string, unknown> = {};
  if (cpm !== null) patch.cost_per_mile = money(cpm);
  if (address) {
    if (address.length < 6) return fail("Add your full street address, town and state.");
    const g = await geocode(address);
    if (!g) return fail("We couldn't find that address. Try adding the town, state and ZIP.");
    if (crowMiles(g, HOME_BASE) > 150) return fail("That address is over 150 miles away. Please check it.");
    Object.assign(patch, { home_address: address, home_lat: g.lat, home_lng: g.lng });
  }
  if (!Object.keys(patch).length) return fail("Nothing to save.");
  await db.from("subcontractors").update(patch).eq("id", subId);
  return json({ ok: true });
}

// ---------- actions ----------
async function intake(b: Record<string, unknown>) {
  if (str(b.website)) return json({ ok: true }); // honeypot: bots fill hidden field
  const name = str(b.name, 120), phone = str(b.phone, 40), address = str(b.address, 200);
  const description = str(b.description, 5000);
  if (!name || !phone || !address || !description) return fail("Please fill in name, phone, address and a description.");
  const email = str(b.email, 200).toLowerCase() || null;
  const digits = phone.replace(/\D/g, "").slice(-10);

  // Match an existing homeowner by phone or email, so repeat homeowners build history.
  // Searched in the database (not a capped list), and a match never overwrites the email on file:
  // anyone can type a phone number, so a different email is only noted for the office to check.
  let customerId: string | null = null, storedEmail: string | null = null;
  const cands: { id: string; phone: string | null; email: string | null }[] = [];
  if (digits.length >= 7) {
    const { data } = await db.from("customers").select("id, phone, email").ilike("phone", `%${digits.slice(-4)}%`).limit(200);
    cands.push(...(data ?? []));
  }
  if (email) {
    const { data } = await db.from("customers").select("id, phone, email").ilike("email", email.replace(/[%_\\]/g, "\\$&")).limit(20);
    cands.push(...(data ?? []));
  }
  for (const c of cands) {
    if ((digits.length >= 7 && c.phone && c.phone.replace(/\D/g, "").slice(-10) === digits) || (email && c.email && c.email.toLowerCase() === email)) {
      customerId = c.id; storedEmail = c.email ? c.email.toLowerCase() : null;
      break;
    }
  }
  const okToText = b.ok_to_text === true || b.ok_to_text === "true";
  let contactNote = "";
  if (!customerId) {
    const { data: c, error } = await db.from("customers").insert({
      name, phone, email, contact_method: str(b.contact_method, 20) || null, ok_to_text: okToText,
    }).select("id").single();
    if (error) return fail("Could not save your request. Please call us.", 500);
    customerId = c.id;
  } else {
    // fill an empty email, but never replace one on file
    await db.from("customers").update({ contact_method: str(b.contact_method, 20) || null, ...(okToText ? { ok_to_text: true } : {}), ...(email && !storedEmail ? { email } : {}) }).eq("id", customerId);
    if (email && storedEmail && email !== storedEmail) contactNote = `Form gave a different email (${email}) than the one on file (${storedEmail}). The one on file was kept. Check with the customer before changing it.`;
  }

  let propertyId: string | null = null;
  const { data: props } = await db.from("properties").select("id, address").eq("customer_id", customerId);
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
  const match = (props ?? []).find((p) => norm(p.address) === norm(address));
  if (match) propertyId = match.id;
  else {
    const { data: p } = await db.from("properties").insert({
      customer_id: customerId, address, town: str(b.town, 80) || null, zip: str(b.zip, 12) || null,
      own_rent: str(b.own_rent, 40) || null, access_notes: str(b.notes, 2000) || null,
      lat: Number.isFinite(Number(b.lat)) && b.lat !== null && b.lat !== "" ? Number(b.lat) : null,
      lng: Number.isFinite(Number(b.lng)) && b.lng !== null && b.lng !== "" ? Number(b.lng) : null,
      place_id: str(b.place_id, 300) || null,
    }).select("id").single();
    propertyId = p?.id ?? null;
  }

  const workTypes = Array.isArray(b.work_types) ? (b.work_types as unknown[]).map((w) => str(w, 60)).filter(Boolean).slice(0, 12) : [];
  const { data: r, error: rErr } = await db.from("requests").insert({
    customer_id: customerId, property_id: propertyId, work_types: workTypes, description,
    urgency: str(b.urgency, 80) || null, returning_customer: b.returning === true || b.returning === "true",
    internal_notes: [str(b.notes, 2000), contactNote].filter(Boolean).join("\n\n") || null, source: "app form", answers: cleanAnswers(b.answers),
  }).select("id, number, track_token").single();
  if (rErr) return fail("Could not save your request. Please call us.", 500);
  await log(r.id, "customer", "Request submitted", `${name} · ${address}`);

  const s = await settings();
  await emailOwner(`New request #${r.number}: ${name} (${str(b.town, 80) || "no town"})`,
    `${name}\n${phone}${email ? "\n" + email : ""}\n${address}${b.town ? ", " + str(b.town) : ""}\n\nWork: ${workTypes.join(", ")}\nUrgency: ${str(b.urgency)}\n\n${description}\n\nNotes: ${str(b.notes)}${contactNote ? "\n\nHeads up: " + contactNote : ""}\n\nOpen: ${appLink(s, `/request/${r.id}`)}`);
  return json({ ok: true, number: r.number, track: r.track_token });
}

async function getAssignment(token: string) {
  const { data } = await db.from("assignments").select("*, subcontractors(name, company), requests(*, customers(name), properties(*))").eq("token", token).single();
  return data;
}

async function subView(token: string, preview = false) {
  const a = await getAssignment(token);
  if (!a || a.status === "withdrawn") return fail("This link is no longer active.", 404);
  if (!a.viewed_at && !preview) {
    await db.from("assignments").update({ viewed_at: new Date().toISOString(), status: a.status === "sent" ? "viewed" : a.status }).eq("id", a.id);
    await log(a.request_id, "sub", "Sub opened the job", a.subcontractors?.name);
  }
  const { data: items } = await db.from("sub_price_items").select("kind, description, qty, unit, unit_cost, scope_ref").eq("assignment_id", a.id).order("sort");
  const r = a.requests, p = r.properties;
  const s = await settings();
  const spot = await propertySpot(p);
  // Scope lines for the sub (no homeowner prices; code refs only as plain text)
  // deno-lint-ignore no-explicit-any
  const scope = (Array.isArray(r.scope) ? r.scope : []).slice(0, 80).map((x: any) => ({
    id: str(x.id, 60), title: str(x.title, 300), detail: str(x.detail, 2000), qty: num(x.qty) || null, unit: str(x.unit, 20) || null,
    priority: Number(x.priority) || null, refs: Array.isArray(x.code_refs) ? x.code_refs.slice(0, 4).map((c: { authority?: string }) => str(c?.authority, 160)).filter(Boolean) : [],
  })).filter((x: { id: string; title: string }) => x.id && x.title);
  const { data: sg } = await db.from("subcontractors").select(SUB_GEO).eq("id", a.sub_id).single();
  const start = await subStart(sg);
  const travel = spot && start ? await travelFor(a, start, spot) : null;
  return json({
    scope, location: spot, travel, home: { address: sg?.home_address ?? null, found: !!start, cost_per_mile: Number(sg?.cost_per_mile ?? 0.7) },
    business: { name: s.business_name, phone: s.business_phone },
    sub: a.subcontractors, status: a.status, message: a.message, notes: a.sub_notes, days: a.sub_days_estimate,
    visit: { status: a.visit_status, options: a.visit_options ?? [], date: a.visit_date, window: a.visit_window, note: a.visit_note },
    request: {
      number: r.number, work_types: r.work_types, description: r.description, urgency: r.urgency,
      customer_first_name: (r.customers?.name || "").split(" ")[0],
      address: p?.address, town: p?.town, access_notes: p?.access_notes, home_type: p?.home_type, year_built: p?.year_built,
      appliances: p?.appliances ?? [], filter_size: p?.filter_size, parts: r.parts ?? [], answers: r.answers ?? {},
      stories: p?.stories, sqft: p?.sqft, baths: p?.baths, half_baths: p?.half_baths, acres: p?.acres, flood_zone: p?.flood_zone, jurisdiction: p?.jurisdiction,
    },
    media: await requestMedia(r.id), questions: await requestQuestions(r.id),
    items: items ?? [],
  });
}

async function subSubmit(token: string, b: Record<string, unknown>) {
  const a = await getAssignment(token);
  if (!a || a.status === "withdrawn") return fail("This link is no longer active.", 404);
  if (b.decline === true) {
    await db.from("assignments").update({ status: "declined", sub_notes: str(b.notes, 3000) || null }).eq("id", a.id);
    await log(a.request_id, "sub", "Sub declined", `${a.subcontractors?.name}: ${str(b.notes, 300)}`);
    await emailOwner(`Sub declined request #${a.requests.number}`, `${a.subcontractors?.name} declined.\n${str(b.notes)}`);
    return json({ ok: true });
  }
  const raw = Array.isArray(b.items) ? (b.items as Record<string, unknown>[]) : [];
  const items = raw.slice(0, 60).map((i, idx) => ({
    assignment_id: a.id, sort: idx,
    kind: ["labor", "material", "other"].includes(str(i.kind)) ? str(i.kind) : "labor",
    description: str(i.description, 300), qty: num(i.qty) || 1, unit: str(i.unit, 20) || null, unit_cost: num(i.unit_cost),
    scope_ref: str(i.scope_ref, 60) || null,
  })).filter((i) => i.description);
  if (!items.length) return fail("Add at least one line item.");
  await db.from("sub_price_items").delete().eq("assignment_id", a.id);
  await db.from("sub_price_items").insert(items);
  await db.from("assignments").update({
    status: "priced", priced_at: new Date().toISOString(), sub_notes: str(b.notes, 3000) || null, sub_days_estimate: str(b.days, 80) || null,
  }).eq("id", a.id);
  const total = money(items.reduce((s, i) => s + i.qty * i.unit_cost, 0));
  if (["new", "assigned"].includes(a.requests.status)) await db.from("requests").update({ status: "priced" }).eq("id", a.request_id);
  await log(a.request_id, "sub", "Sub submitted price", `${a.subcontractors?.name}: $${total.toFixed(2)}`);
  const s = await settings();
  await emailOwner(`Price in for request #${a.requests.number}: $${total.toFixed(2)}`,
    `${a.subcontractors?.name} priced request #${a.requests.number} at $${total.toFixed(2)} (your cost).\n\nReview and send the estimate: ${appLink(s, `/request/${a.request_id}`)}`);
  return json({ ok: true, total });
}

async function getEstimate(token: string) {
  const { data } = await db.from("estimates").select("*, requests(id, number, status, customers(name, email, phone), properties(address, town, zip))").eq("token", token).single();
  return data;
}

async function estimateView(token: string, req: Request, preview = false) {
  const e = await getEstimate(token);
  if (!e || e.status === "void" || (e.status === "draft" && !preview)) return fail("This estimate isn't available. Please contact us.", 404);
  if (e.status === "sent" && !preview) {
    await db.from("estimates").update({ status: "viewed", viewed_at: new Date().toISOString() }).eq("id", e.id);
    await log(e.request_id, "customer", "Homeowner opened estimate", `#${e.number}`);
    e.status = "viewed";
  }
  const { data: items } = await db.from("estimate_items").select("kind, description, qty, unit, unit_price, taxable").eq("estimate_id", e.id).order("sort");
  const t = totals(items ?? [], e.tax_rate_pct);
  const { data: sig } = await db.from("signatures").select("signer_name, signed_at, signature_png").eq("estimate_id", e.id).order("signed_at", { ascending: false }).limit(1).maybeSingle();
  const { data: props } = await db.from("time_proposals").select("proposed_date, window_label, chosen").eq("estimate_id", e.id).order("proposed_date");
  const { data: dep } = await db.from("invoices").select("token, status").eq("estimate_id", e.id).eq("kind", "deposit").neq("status", "void").maybeSingle();
  const { data: job } = await db.from("jobs").select("scheduled_start, scheduled_end, status").eq("estimate_id", e.id).neq("status", "cancelled").order("scheduled_start").limit(1).maybeSingle();
  const s = await settings();
  const expired = e.valid_until && e.status !== "signed" && new Date(e.valid_until + "T23:59:59") < new Date();
  void req;
  return json({
    business: { name: s.business_name, phone: s.business_phone, email: s.business_email, service_area: s.service_area },
    estimate: {
      number: e.number, status: e.status, scope_text: e.scope_text, valid_until: e.valid_until, expired,
      deposit_pct: e.deposit_pct, tax_rate_pct: e.tax_rate_pct, agreement_text: e.agreement_text, sent_at: e.sent_at,
    },
    request_number: e.requests.number,
    customer: { name: e.requests.customers?.name },
    property: e.requests.properties,
    items: items ?? [], totals: t, deposit: money((t.total * Number(e.deposit_pct)) / 100),
    signature: sig ?? null, proposals: props ?? [], deposit_invoice: dep ?? null, job: job ?? null,
  });
}

async function estimateSign(token: string, b: Record<string, unknown>, req: Request) {
  const e = await getEstimate(token);
  if (!e || !["sent", "viewed"].includes(e.status)) return fail("This estimate can't be signed. Please contact us.", 409);
  if (e.valid_until && new Date(e.valid_until + "T23:59:59") < new Date()) return fail("This estimate has expired. Please contact us for an updated one.", 409);
  const signer = str(b.signer_name, 120);
  const png = str(b.signature_png, 400000);
  if (!signer) return fail("Please type your full name.");
  if (!png.startsWith("data:image/png;base64,") || png.length < 500) return fail("Please draw your signature.");
  if (b.agree !== true) return fail("Please check the box to accept the agreement.");
  const rawProps = Array.isArray(b.proposals) ? (b.proposals as Record<string, unknown>[]) : [];
  const proposals = rawProps.slice(0, 3).map((p) => ({ proposed_date: str(p.date, 10), window_label: str(p.window, 20) || "Any time" }))
    .filter((p) => /^\d{4}-\d{2}-\d{2}$/.test(p.proposed_date));
  if (!proposals.length) return fail("Please suggest at least one day that works for you.");

  const { data: items } = await db.from("estimate_items").select("kind, description, qty, unit, unit_price, taxable").eq("estimate_id", e.id).order("sort");
  const t = totals(items ?? [], e.tax_rate_pct);
  const snapshot = {
    estimate_number: e.number, request_number: e.requests.number, customer: e.requests.customers?.name,
    property: e.requests.properties, scope_text: e.scope_text, items, totals: t, deposit_pct: e.deposit_pct,
    agreement_text: e.agreement_text, valid_until: e.valid_until,
  };
  const docHash = await sha256(JSON.stringify(snapshot));
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("cf-connecting-ip") || null;
  const now = new Date().toISOString();
  // Claim the estimate first, in one step: only the first of two quick taps (or two open tabs)
  // gets past this, so there is never a second signature or a second deposit invoice.
  const { data: claimed } = await db.from("estimates").update({ status: "signed", signed_at: now })
    .eq("id", e.id).in("status", ["sent", "viewed"]).select("id");
  if (!claimed?.length) return fail("This estimate was already signed. Refresh the page to see it.", 409);
  const { error } = await db.from("signatures").insert({
    estimate_id: e.id, signer_name: signer, signature_png: png, agreed: true, doc_snapshot: snapshot, doc_hash: docHash,
    ip, user_agent: str(req.headers.get("user-agent"), 400) || null,
  });
  if (error) {
    await db.from("estimates").update({ status: e.status, signed_at: null }).eq("id", e.id);
    return fail("Could not save your signature. Please try again.", 500);
  }
  await db.from("requests").update({ status: "approved" }).eq("id", e.request_id);
  await db.from("time_proposals").insert(proposals.map((p) => ({ ...p, estimate_id: e.id, note: str(b.schedule_note, 500) || null })));

  // Deposit invoice, if the estimate asks for one.
  let depositToken: string | null = null;
  const depositAmt = money((t.total * Number(e.deposit_pct)) / 100);
  if (depositAmt > 0) {
    const { data: inv } = await db.from("invoices").insert({
      request_id: e.request_id, estimate_id: e.id, kind: "deposit", status: "sent", tax_rate_pct: 0,
      sent_at: now, notes: `Deposit (${e.deposit_pct}%) for estimate #${e.number}`,
    }).select("id, token").single();
    if (inv) {
      await db.from("invoice_items").insert({ invoice_id: inv.id, description: `Deposit, ${e.deposit_pct}% of estimate #${e.number}`, qty: 1, unit_price: depositAmt });
      depositToken = inv.token;
    }
  }
  await log(e.request_id, "customer", "Estimate signed", `${signer} · $${t.total.toFixed(2)} · ${proposals.map((p) => p.proposed_date + " " + p.window_label).join(", ")}`);
  const s = await settings();
  await emailOwner(`SIGNED: estimate #${e.number} ($${t.total.toFixed(2)})`,
    `${signer} signed estimate #${e.number} for $${t.total.toFixed(2)}.\n\nSuggested times:\n${proposals.map((p) => `- ${p.proposed_date} ${p.window_label}`).join("\n")}\n${str(b.schedule_note) ? "\nNote: " + str(b.schedule_note) : ""}\n\nConfirm a time: ${appLink(s, `/request/${e.request_id}`)}`);
  return json({ ok: true, deposit_token: depositToken });
}

async function estimateDecline(token: string, b: Record<string, unknown>) {
  const e = await getEstimate(token);
  if (!e || !["sent", "viewed"].includes(e.status)) return fail("This estimate can't be changed.", 409);
  await db.from("estimates").update({ status: "declined", declined_reason: str(b.reason, 1000) || null }).eq("id", e.id);
  await log(e.request_id, "customer", "Estimate declined", str(b.reason, 300));
  await emailOwner(`Declined: estimate #${e.number}`, `${e.requests.customers?.name} declined estimate #${e.number}.\nReason: ${str(b.reason)}`);
  return json({ ok: true });
}

async function getInvoice(token: string) {
  const { data } = await db.from("invoices").select("*, requests(id, number, status, customers(name, email), properties(address, town))").eq("token", token).single();
  return data;
}

async function invoiceState(inv: { id: string; tax_rate_pct: number }) {
  const { data: items } = await db.from("invoice_items").select("description, qty, unit_price, taxable").eq("invoice_id", inv.id).order("sort");
  const t = totals(items ?? [], inv.tax_rate_pct);
  const { data: pays } = await db.from("payments").select("amount, method, paid_at").eq("invoice_id", inv.id).order("paid_at");
  const paid = money((pays ?? []).reduce((a, p) => a + Number(p.amount), 0));
  return { items: items ?? [], totals: t, payments: pays ?? [], paid, balance: money(Math.max(t.total - paid, 0)) };
}

async function invoiceView(token: string, preview = false) {
  const inv = await getInvoice(token);
  if (!inv || inv.status === "void" || (inv.status === "draft" && !preview)) return fail("This invoice isn't available. Please contact us.", 404);
  const st = await invoiceState(inv);
  const s = await settings();
  return json({
    business: { name: s.business_name, phone: s.business_phone, email: s.business_email },
    invoice: { number: inv.number, kind: inv.kind, status: inv.status, notes: inv.notes, due_date: inv.due_date, sent_at: inv.sent_at },
    request_number: inv.requests.number, customer: { name: inv.requests.customers?.name }, property: inv.requests.properties,
    ...st, card_enabled: !!Deno.env.get("STRIPE_SECRET_KEY"), payment_instructions: s.payment_instructions,
  });
}

async function invoiceCheckout(token: string) {
  const key = Deno.env.get("STRIPE_SECRET_KEY");
  if (!key) return fail("Card payments aren't set up yet. Please use the payment instructions on this page.", 409);
  const inv = await getInvoice(token);
  if (!inv || ["draft", "void", "paid"].includes(inv.status)) return fail("This invoice can't be paid online.", 409);
  const st = await invoiceState(inv);
  if (st.balance <= 0) return fail("This invoice is already paid.", 409);
  const s = await settings();
  const back = appLink(s, `/i/${token}`);
  const form = new URLSearchParams();
  form.set("mode", "payment");
  form.set("success_url", back + "?paid=1");
  form.set("cancel_url", back);
  form.set("client_reference_id", inv.id);
  form.set("metadata[invoice_id]", inv.id);
  form.set("payment_intent_data[metadata][invoice_id]", inv.id);
  if (inv.requests.customers?.email) form.set("customer_email", inv.requests.customers.email);
  form.set("line_items[0][quantity]", "1");
  form.set("line_items[0][price_data][currency]", "usd");
  form.set("line_items[0][price_data][unit_amount]", String(Math.round(st.balance * 100)));
  form.set("line_items[0][price_data][product_data][name]", `${s.business_name}: Invoice #${inv.number}${inv.kind === "deposit" ? " (deposit)" : ""}`);
  const r = await fetch("https://api.stripe.com/v1/checkout/sessions", {
    method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/x-www-form-urlencoded" }, body: form,
  });
  const out = await r.json();
  if (!r.ok) return fail("Card payment couldn't start. Please try again or contact us.", 502);
  return json({ url: out.url });
}

async function getJob(token: string) {
  const { data } = await db.from("jobs").select("*, subcontractors(name), employees(first_name, preferred_name, last_name), requests(id, number, description, work_types, parts, scope, customers(name, phone), properties(*))").eq("token", token).single();
  return data;
}

// Who a work order is for. Nobody picked means the owner is doing it.
// deno-lint-ignore no-explicit-any
function jobPerson(j: any): { name: string; kind: "sub" | "employee" | "owner" } {
  if (j.sub_id) return { name: j.subcontractors?.name ?? "The sub", kind: "sub" };
  if (j.employee_id) return { name: `${j.employees?.preferred_name || j.employees?.first_name || "An employee"} ${j.employees?.last_name ?? ""}`.trim(), kind: "employee" };
  return { name: "", kind: "owner" };
}

// The tick-off list. Work orders sent before it existed show the job's task list, or the labor lines of the
// estimate. Hours, materials and prices never go out with it.
// deno-lint-ignore no-explicit-any
function jobTasks(j: any, items: any[]) {
  const from = Array.isArray(j.tasks) ? j.tasks : Array.isArray(j.requests?.scope) && j.requests.scope.length ? j.requests.scope
    : items.filter((i) => i.kind === "labor").map((i, k) => ({ id: `e${k}`, title: i.description, qty: i.qty, unit: i.unit }));
  // deno-lint-ignore no-explicit-any
  return from.filter((t: any) => t?.title).map((t: any, k: number) => ({ id: String(t.id ?? k), title: t.title, detail: t.detail || "", qty: t.qty ?? null, unit: t.unit || "", done_at: t.done_at ?? null }));
}
// deno-lint-ignore no-explicit-any
function jobBring(j: any) {
  const from = Array.isArray(j.bring) ? j.bring : Array.isArray(j.requests?.parts) ? j.requests.parts : [];
  // deno-lint-ignore no-explicit-any
  return from.filter((x: any) => x?.item).map((x: any, k: number) => ({ id: String(x.id ?? k), item: x.item, model: x.model || "", qty: x.qty || 1, loaded: !!x.loaded }));
}
async function estimateLines(id: string | null) {
  if (!id) return [];
  const { data } = await db.from("estimate_items").select("kind, description, qty, unit").eq("estimate_id", id).order("sort");
  return data ?? [];
}

async function jobView(token: string) {
  const j = await getJob(token);
  if (!j || j.status === "cancelled") return fail("This work order is no longer active.", 404);
  const scope = await estimateLines(j.estimate_id);
  let scopeText = null;
  if (j.estimate_id) {
    const { data: e } = await db.from("estimates").select("scope_text, number").eq("id", j.estimate_id).single();
    scopeText = e?.scope_text ?? null;
  }
  const s = await settings();
  const r = j.requests;
  const photos = await jobPhotos(j.id);
  const { data: way } = await db.from("on_my_way").select("sent_at, eta_at").eq("job_id", j.id).order("sent_at", { ascending: false }).limit(1).maybeSingle();
  const location = await propertySpot(r.properties);
  const { tenant_token: _t, lat: _a, lng: _b, place_id: _c, pin_lat: _d, pin_lng: _e, records: _f, owner_occupied: _g, ...p } = r.properties ?? {};
  return json({
    location,
    business: { name: s.business_name, phone: s.business_phone },
    parts: r.parts ?? [], photos,
    tasks: jobTasks(j, scope), bring: jobBring(j), assigned: jobPerson(j), on_way: way ?? null, media: await requestMedia(r.id), request_id: r.id,
    payout: j.sub_id ? { status: j.payout_status, amount: j.sub_amount ?? (await subAmountFor(j)), paid_at: j.payout_paid_at, method: j.payout_method } : null,
    job: { status: j.status, scheduled_start: j.scheduled_start, scheduled_end: j.scheduled_end, instructions: j.instructions, completion_notes: j.completion_notes },
    sub: j.subcontractors, request_number: r.number, work_types: r.work_types, description: r.description,
    customer: r.customers, property: p, scope, scope_text: scopeText,
  });
}

async function jobUpdate(token: string, b: Record<string, unknown>) {
  const j = await getJob(token);
  if (!j || j.status === "cancelled") return fail("This work order is no longer active.", 404);
  const status = str(b.status, 20);
  if (!["in_progress", "completed"].includes(status)) return fail("Invalid status.");
  // Only forward: scheduled -> in progress -> completed. A finished job can't be reopened from the
  // work order link, and a second "complete" changes nothing (no second payout or email).
  if (j.status === "completed") return status === "completed" ? json({ ok: true, already: true }) : fail("This job is already marked complete. Call the office if something needs another visit.", 409);
  if (status === "in_progress" && j.status === "in_progress") return json({ ok: true, already: true });
  const patch: Record<string, unknown> = { status, completion_notes: str(b.notes, 4000) || j.completion_notes };
  if (status === "completed") {
    const { count } = await db.from("documents").select("id", { count: "exact", head: true }).eq("job_id", j.id).eq("phase", "after");
    if (!count) return fail("Add at least one After photo of the finished work first.", 409);
    if (Array.isArray(j.tasks) && jobTasks(j, []).some((t) => !t.done_at)) return fail("Tick off every task first. If one can't be done, tell the office from this page.", 409);
    patch.completed_at = new Date().toISOString();
    if (j.sub_id) {
      patch.payout_status = "submitted";
      patch.payout_submitted_at = new Date().toISOString();
      if (j.sub_amount == null) patch.sub_amount = await subAmountFor(j);
    }
  }
  await db.from("jobs").update(patch).eq("id", j.id);
  // A job with another visit still to come stays under way.
  const { count: more } = await db.from("jobs").select("id", { count: "exact", head: true }).eq("request_id", j.request_id).neq("id", j.id).in("status", ["scheduled", "in_progress"]);
  const who = jobPerson(j);
  // never move the request backwards (for example an invoiced or paid job)
  if (status === "in_progress" || !more) await db.from("requests").update({ status: status === "completed" ? "completed" : "in_progress" }).eq("id", j.request_id)
    .not("status", "in", status === "completed" ? "(completed,invoiced,paid,closed,cancelled)" : "(in_progress,completed,invoiced,paid,closed,cancelled)");
  await log(j.request_id, who.kind, status === "completed" ? (more ? "Visit finished" : "Job marked complete") : "Job started", `${who.name} ${str(b.notes, 300)}`.trim());
  if (status === "completed") {
    const s = await settings();
    const name = who.name || "You";
    if (more) await emailOwner(`Visit finished: request #${j.requests.number}`, `${name} finished this visit on request #${j.requests.number}. ${more === 1 ? "One more visit is" : `${more} more visits are`} on the schedule.\n${str(b.notes)}\n\nOpen: ${appLink(s, `/request/${j.request_id}`)}`);
    else await emailOwner(`Job complete: request #${j.requests.number}`, `${name} marked request #${j.requests.number} complete.\n${str(b.notes)}\n\nSend the final invoice: ${appLink(s, `/request/${j.request_id}`)}`);
  }
  return json({ ok: true });
}

// Tick a task done or an item loaded (and back). The first tick on an older work order saves its list.
async function jobTick(token: string, b: Record<string, unknown>) {
  const j = await getJob(token);
  if (!j || j.status === "cancelled") return fail("This work order is no longer active.", 404);
  if (j.status === "completed") return fail("This job is already marked complete.", 409);
  const id = str(b.id, 60), done = b.done === true;
  if (b.list === "bring") {
    const bring = jobBring(j);
    const x = bring.find((y: { id: string }) => y.id === id);
    if (!x) return fail("The office changed this list. Reload the page to see it.", 409);
    x.loaded = done;
    const { error } = await db.from("jobs").update({ bring }).eq("id", j.id);
    return error ? fail("Couldn't save that. Please try again.", 500) : json({ ok: true, bring });
  }
  const tasks = jobTasks(j, Array.isArray(j.tasks) ? [] : await estimateLines(j.estimate_id));
  const t = tasks.find((y: { id: string }) => y.id === id);
  if (!t) return fail("The office changed this list. Reload the page to see it.", 409);
  t.done_at = done ? new Date().toISOString() : null;
  const { error } = await db.from("jobs").update({ tasks }).eq("id", j.id);
  return error ? fail("Couldn't save that. Please try again.", 500) : json({ ok: true, tasks });
}

// "On my way" from the work order link. Emails the customer the arrival time, and the office who is coming.
// (An employee signed in on their phone goes through the on_my_way database function instead.)
async function jobOnWay(token: string, b: Record<string, unknown>) {
  const j = await getJob(token);
  if (!j || j.status !== "scheduled") return fail("This job already started or is no longer active.", 409);
  const eta = Math.round(Number(b.eta_minutes));
  if (!(eta >= 1 && eta <= 240)) return fail("Pick how many minutes until you get there.");
  const { data: last } = await db.from("on_my_way").select("sent_at, eta_at").eq("job_id", j.id).order("sent_at", { ascending: false }).limit(1).maybeSingle();
  if (last && Date.now() - Date.parse(last.sent_at) < 180000) return fail("You just sent this. Wait a few minutes before sending a new time.", 429);
  const { data: o, error } = await db.from("on_my_way").insert({
    employee_id: j.employee_id, request_id: j.request_id, job_id: j.id, eta_minutes: eta, eta_at: new Date(Date.now() + eta * 60000).toISOString(),
  }).select("id, sent_at, eta_at").single();
  if (error) return fail("Couldn't send that. Please try again or call the office.", 500);
  const who = jobPerson(j);
  const at = new Date(o.eta_at).toLocaleTimeString("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" });
  await log(j.request_id, who.kind, "On my way", `${who.name ? who.name + " · " : ""}arriving about ${at}`);
  await db.rpc("notify_customer", { rid: j.request_id, kind: "omw_customer", ref: o.id });
  if (who.kind !== "owner") await db.rpc("notify_customer", { rid: j.request_id, kind: "omw_owner", ref: o.id });
  return json({ ok: true, on_way: { sent_at: o.sent_at, eta_at: o.eta_at } });
}

// "Found something extra, or can't finish something?" goes to the office before any extra work is done.
async function jobExtra(token: string, b: Record<string, unknown>) {
  const j = await getJob(token);
  if (!j || j.status === "cancelled") return fail("This work order is no longer active.", 404);
  const text = str(b.text, 1000);
  if (!text) return fail("Write what you found first.");
  const { count } = await db.from("activity").select("id", { count: "exact", head: true }).eq("request_id", j.request_id).eq("event", "Message from the job")
    .gte("created_at", new Date(Date.now() - 864e5).toISOString());
  if ((count ?? 0) >= 20) return fail("That's a lot of messages for one day. Please call the office.", 429);
  const who = jobPerson(j);
  await log(j.request_id, who.kind, "Message from the job", `${who.name ? who.name + ": " : ""}${text}`);
  const s = await settings();
  await emailOwner(`From the job: request #${j.requests.number}`, `${who.name || "You"} wrote from ${j.requests.properties?.address ?? "the job"}:\n\n${text}\n\nThey were told to wait for your OK before doing anything extra.\n\nOpen: ${appLink(s, `/request/${j.request_id}`)}`);
  return json({ ok: true });
}

// ---------- job photos (before / after) and sub payment ----------
// deno-lint-ignore no-explicit-any
async function subAmountFor(j: any): Promise<number | null> {
  if (!j.sub_id) return null;
  const { data: a } = await db.from("assignments").select("id").eq("request_id", j.request_id).eq("sub_id", j.sub_id).eq("status", "priced").order("priced_at", { ascending: false }).limit(1).maybeSingle();
  if (!a) return null;
  const { data: items } = await db.from("sub_price_items").select("qty, unit_cost").eq("assignment_id", a.id);
  return money((items ?? []).reduce((t, i) => t + Number(i.qty) * Number(i.unit_cost), 0));
}

async function jobPhotos(jobId: string) {
  const { data: docs } = await db.from("documents").select("id, phase, storage_path, filename, created_at").eq("job_id", jobId).order("created_at");
  if (!docs?.length) return [];
  const { data: urls } = await db.storage.from("docs").createSignedUrls(docs.map((d) => d.storage_path), 3600);
  return docs.map((d, i) => ({ id: d.id, phase: d.phase, url: urls?.[i]?.signedUrl ?? null, created_at: d.created_at }));
}

async function jobPhotoUrl(token: string, b: Record<string, unknown>) {
  const j = await getJob(token);
  if (!j || j.status === "cancelled") return fail("This work order is no longer active.", 404);
  if (j.payout_status === "paid") return fail("This job is closed out. Call the office to add photos.", 409);
  const phase = str(b.phase, 10) === "before" ? "before" : "after";
  const mime = str(b.mime, 60).toLowerCase();
  if (!/^image\/(jpeg|png|webp|heic|heif)$/.test(mime)) return fail("Please upload a photo (JPG, PNG or HEIC).");
  const { count } = await db.from("documents").select("id", { count: "exact", head: true }).eq("job_id", j.id);
  if ((count ?? 0) >= 40) return fail("That's the photo limit for this job (40).", 409);
  const ext = mime.split("/")[1].replace("jpeg", "jpg");
  const pid = j.requests.properties?.id;
  if (!pid) return fail("This job has no address on file. Call the office.", 409);
  const path = `${pid}/job-${j.id}/${phase}-${crypto.randomUUID()}.${ext}`;
  const { data, error } = await db.storage.from("docs").createSignedUploadUrl(path);
  if (error || !data) return fail("Couldn't start the upload. Please try again.", 500);
  return json({ path: data.path, upload_token: data.token });
}

async function jobPhotoSaved(token: string, b: Record<string, unknown>) {
  const j = await getJob(token);
  if (!j || j.status === "cancelled") return fail("This work order is no longer active.", 404);
  const pid = j.requests.properties?.id;
  const path = str(b.path, 300);
  const prefix = `${pid}/job-${j.id}/`;
  if (!pid || !path.startsWith(prefix) || path.includes("..")) return fail("Bad photo path.");
  const name = path.slice(prefix.length);
  const { data: found } = await db.storage.from("docs").list(prefix.slice(0, -1), { search: name, limit: 1 });
  if (!found?.length) return fail("The photo didn't finish uploading. Please try again.", 409);
  const phase = name.startsWith("before-") ? "before" : "after";
  const { error } = await db.from("documents").insert({
    property_id: pid, request_id: j.request_id, job_id: j.id, kind: "photo", phase, storage_path: path,
    filename: str(b.filename, 200) || name, mime: str(b.mime, 60) || null, size_bytes: Number(b.size) || null,
  });
  if (error) return fail("Couldn't save the photo. Please try again.", 500);
  return json({ ok: true, photos: await jobPhotos(j.id) });
}

async function jobPhotoDelete(token: string, b: Record<string, unknown>) {
  const j = await getJob(token);
  if (!j || j.status !== "scheduled" && j.status !== "in_progress") return fail("Photos can't be removed after the job is marked complete.", 409);
  const { data: d } = await db.from("documents").select("id, storage_path").eq("id", str(b.id, 60)).eq("job_id", j.id).maybeSingle();
  if (!d) return fail("Photo not found.", 404);
  await db.storage.from("docs").remove([d.storage_path]);
  await db.from("documents").delete().eq("id", d.id);
  return json({ ok: true, photos: await jobPhotos(j.id) });
}

// ---------- tenant problem reports (link a landlord gives their tenant) ----------
async function getTenantProperty(token: string) {
  if (!/^[a-f0-9]{30,64}$/.test(token)) return null;
  const { data } = await db.from("properties").select("id, address, town, nickname, customer_id, realtor_user_id, tenant_name, customers(name)").eq("tenant_token", token).maybeSingle();
  return data;
}

async function tenantView(token: string) {
  const p = await getTenantProperty(token);
  if (!p) return fail("This link isn't active anymore. Please ask your landlord for a new one.", 404);
  const s = await settings();
  return json({
    business: { name: s.business_name, phone: s.business_phone },
    property: { address: p.address, town: p.town, nickname: p.nickname },
    landlord: (p.customers as { name?: string } | null)?.name ?? null,
  });
}

async function tenantSubmit(token: string, b: Record<string, unknown>) {
  if (str(b.website)) return json({ ok: true }); // honeypot
  const p = await getTenantProperty(token);
  if (!p) return fail("This link isn't active anymore. Please ask your landlord for a new one.", 404);
  const name = str(b.name, 120), phone = str(b.phone, 40), description = str(b.description, 4000);
  if (!name || !phone || !description) return fail("Please add your name, phone number and what's wrong.");
  // simple flood guard: at most 5 tenant reports per property per day
  const since = new Date(Date.now() - 864e5).toISOString();
  const { count } = await db.from("requests").select("id", { count: "exact", head: true }).eq("property_id", p.id).eq("source", "tenant report").gte("created_at", since);
  if ((count ?? 0) >= 5) return fail("We've already received several reports today. Please call us.", 429);
  const urgency = str(b.urgency, 80) || "Within a week";
  const where = str(b.location, 200);
  const access = str(b.access, 500);
  const { data: r, error } = await db.from("requests").insert({
    customer_id: p.customer_id, property_id: p.id, realtor_user_id: p.realtor_user_id,
    work_types: ["Tenant report"], urgency, source: "tenant report", returning_customer: true, answers: cleanAnswers(b.answers),
    description: `${where ? where + ": " : ""}${description}`,
    internal_notes: `Reported by tenant ${name}, ${phone}${str(b.email, 200) ? ", " + str(b.email, 200) : ""}.${access ? " Access: " + access : ""} Confirm with the landlord before starting paid work.`,
  }).select("id, number, track_token").single();
  if (error) return fail("Could not save the report. Please call us.", 500);
  await log(r.id, "tenant", "Tenant reported a problem", `${name} · ${p.address}`);
  const s = await settings();
  await emailOwner(`Tenant report #${r.number}: ${p.address}`, `${name} (${phone}) reported:\n${where ? where + ": " : ""}${description}\nUrgency: ${urgency}\nAccess: ${access}\n\nOpen: ${appLink(s, `/request/${r.id}`)}`);
  return json({ ok: true, number: r.number, track: r.track_token });
}

// ---------- sub asks for an estimate visit before pricing ----------
const WINDOWS = ["Morning (8–12)", "Afternoon (12–4)", "Evening (4–8)", "Any time"];
async function subVisit(token: string, b: Record<string, unknown>) {
  const a = await getAssignment(token);
  if (!a || ["withdrawn", "declined"].includes(a.status)) return fail("This link is no longer active.", 404);
  if (a.visit_status === "confirmed") return fail("The visit is already confirmed. Call the office to change it.", 409);
  const today = new Date().toISOString().slice(0, 10);
  const raw = Array.isArray(b.options) ? (b.options as Record<string, unknown>[]) : [];
  const options = raw.slice(0, 3).map((o) => ({ date: str(o.date, 10), window: WINDOWS.includes(str(o.window, 30)) ? str(o.window, 30) : "Any time" }))
    .filter((o) => /^\d{4}-\d{2}-\d{2}$/.test(o.date) && o.date >= today);
  if (!options.length) return fail("Pick at least one day (today or later).");
  await db.from("assignments").update({ visit_status: "requested", visit_options: options, visit_note: str(b.note, 500) || null, visit_date: null, visit_window: null }).eq("id", a.id);
  await log(a.request_id, "sub", "Sub asked for an estimate visit", `${a.subcontractors?.name}: ${options.map((o) => o.date + " " + o.window).join(", ")}`);
  const s = await settings();
  await emailOwner(`Visit needed: request #${a.requests.number}`, `${a.subcontractors?.name} wants to see the job before pricing.\nTimes: ${options.map((o) => o.date + " " + o.window).join(", ")}\n${str(b.note)}\n\nConfirm a time: ${appLink(s, `/request/${a.request_id}`)}`);
  return json({ ok: true });
}

// ---------- homeowner job tracker (no login, long random link) ----------
const STAGES = ["received", "preparing", "estimate_ready", "approved", "scheduled", "complete", "paid"];
async function getTracked(token: string) {
  if (!/^[a-f0-9]{30,64}$/.test(token)) return null;
  const { data } = await db.from("requests").select("id, number, status, source, created_at, work_types, description, answers, scope, customers(name), properties(id, address, town, zip, lat, lng, pin_lat, pin_lng, pin_note, geocoded_at)").eq("track_token", token).maybeSingle();
  return data;
}

async function trackView(token: string) {
  const r = await getTracked(token);
  if (!r) return fail("We couldn't find that job. Please call us.", 404);
  const { data: stage } = await db.rpc("customer_stage", { rid: r.id });
  const tenant = r.source === "tenant report";
  const { data: asg } = await db.from("assignments").select("visit_status, visit_options, visit_date, visit_window").eq("request_id", r.id)
    .not("visit_status", "is", null).not("status", "in", "(declined,withdrawn)").order("created_at", { ascending: false }).limit(1).maybeSingle();
  const { data: est } = await db.from("estimates").select("number, status, token, estimate_totals(total)").eq("request_id", r.id).not("status", "in", "(draft,void)").order("created_at", { ascending: false }).limit(1).maybeSingle();
  const { data: job } = await db.from("jobs").select("id, scheduled_start, scheduled_end, status, completed_at").eq("request_id", r.id).neq("status", "cancelled").order("created_at", { ascending: false }).limit(1).maybeSingle();
  const done_photos = job?.status === "completed" ? (await jobPhotos(job.id)).filter((p) => p.phase === "after").map((p) => p.url) : [];
  const { data: invs } = await db.from("invoices").select("number, kind, status, token, invoice_totals(total, paid)").eq("request_id", r.id).not("status", "in", "(draft,void)").order("created_at");
  const s = await settings();
  const visit = asg && ["requested", "customer_choosing", "confirmed"].includes(asg.visit_status ?? "") ? {
    status: asg.visit_status === "customer_choosing" ? "choose" : asg.visit_status === "confirmed" ? "confirmed" : "pending",
    date: asg.visit_date, window: asg.visit_window, options: asg.visit_status === "customer_choosing" ? asg.visit_options : [],
  } : null;
  // deno-lint-ignore no-explicit-any
  const tot = (x: any) => (Array.isArray(x) ? x[0] : x) ?? {};
  return json({
    business: { name: s.business_name, phone: s.business_phone },
    request: {
      number: r.number, created_at: r.created_at, work_types: r.work_types, description: (r.description || "").slice(0, 400), tenant,
      // deno-lint-ignore no-explicit-any
      first_name: tenant ? null : String((r.customers as any)?.name || "").split(" ")[0], address: (r.properties as any)?.address, town: (r.properties as any)?.town,
    },
    stage, stages: STAGES, visit, can_add: OPEN_STAGES.includes(String(stage)),
    location: await propertySpot(r.properties), home_base: HOME_BASE,
    answers: r.answers ?? {}, media: await requestMedia(r.id), questions: trackQuestions(await requestQuestions(r.id), r.scope),
    // What's included: titles and priority only, never prices
    // deno-lint-ignore no-explicit-any
    scope: (Array.isArray(r.scope) ? r.scope : []).slice(0, 80).map((x: any) => ({ id: str(x.id, 60), title: str(x.title, 300), priority: Number(x.priority) || null })).filter((x: { title: string }) => x.title),
    estimate: est && !tenant ? { number: est.number, status: est.status, token: est.token, total: tot(est.estimate_totals).total } : (est ? { number: est.number, status: est.status } : null),
    job: job ? { scheduled_start: job.scheduled_start, scheduled_end: job.scheduled_end, status: job.status, completed_at: job.completed_at } : null,
    done_photos,
    invoices: tenant ? [] : (invs ?? []).map((v) => ({ number: v.number, kind: v.kind, token: v.token, total: tot(v.invoice_totals).total, paid: tot(v.invoice_totals).paid, status: v.status })),
  });
}

// Questions as the homeowner sees them: plain question text, which line it's about, who asked.
// deno-lint-ignore no-explicit-any
function trackQuestions(qs: any[], scope: unknown) {
  const lines = Array.isArray(scope) ? scope : [];
  return qs.map((q) => {
    const m = String(q.question || "").match(/^About "([^"]*)": ([\s\S]*)$/);
    // deno-lint-ignore no-explicit-any
    const line = q.scope_ref ? lines.find((x: any) => x?.id === q.scope_ref) : null;
    // deno-lint-ignore no-explicit-any
    return { id: q.id, text: m ? m[2] : q.question, about: (line as any)?.title || (m ? m[1] : null), who: "Your technician", answer: q.answer, answered_at: q.answered_at, created_at: q.created_at };
  });
}

async function trackPickVisit(token: string, b: Record<string, unknown>) {
  const r = await getTracked(token);
  if (!r) return fail("We couldn't find that job.", 404);
  const { data: a } = await db.from("assignments").select("id, visit_options, subcontractors(name)").eq("request_id", r.id).eq("visit_status", "customer_choosing").order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (!a) return fail("That visit time has already been set. Call us to change it.", 409);
  const i = Number(b.index);
  const opt = Array.isArray(a.visit_options) ? a.visit_options[i] : null;
  if (!opt) return fail("Please pick one of the times shown.");
  await db.from("assignments").update({ visit_status: "confirmed", visit_date: opt.date, visit_window: opt.window, visit_confirmed_at: new Date().toISOString() }).eq("id", a.id);
  await log(r.id, "customer", "Homeowner picked estimate visit", `${opt.date} ${opt.window}`);
  const s = await settings();
  await emailOwner(`Visit time picked: request #${r.number}`, `The homeowner picked ${opt.date}, ${opt.window} for the estimate visit.\nLet the sub know: ${appLink(s, `/request/${r.id}`)}`);
  return json({ ok: true });
}

// ---------- sub asks the homeowner a question (answered on the homeowner's tracker) ----------
async function subAsk(token: string, b: Record<string, unknown>) {
  const a = await getAssignment(token);
  if (!a || ["withdrawn", "declined"].includes(a.status)) return fail("This link is no longer active.", 404);
  const q = str(b.question, 600);
  if (q.length < 2) return fail("Type your question first.");
  const { count } = await db.from("request_questions").select("id", { count: "exact", head: true }).eq("request_id", a.request_id).is("answer", null);
  if ((count ?? 0) >= 10) return fail("There are already 10 unanswered questions on this job. Call the office.", 409);
  const ref = str(b.scope_ref, 60);
  // deno-lint-ignore no-explicit-any
  const line = ref && Array.isArray(a.requests.scope) ? a.requests.scope.find((x: any) => x?.id === ref) : null;
  const full = line ? `About "${str(line.title, 120)}": ${q}` : q;
  await db.from("request_questions").insert({ request_id: a.request_id, assignment_id: a.id, asked_by: "sub", question: full, scope_ref: line ? ref : null });
  await log(a.request_id, "sub", "Sub asked the homeowner a question", `${a.subcontractors?.name}: ${full.slice(0, 200)}`);
  const s = await settings();
  await emailOwner(`Question for the homeowner: request #${a.requests.number}`, `${a.subcontractors?.name} asked:\n${full}\n\nIt's on the homeowner's tracker. Nudge them or answer for them: ${appLink(s, `/request/${a.request_id}`)}`);
  return json({ ok: true, questions: await requestQuestions(a.request_id) });
}

// ---------- homeowner adds info from the tracker ----------
const OPEN_STAGES = ["received", "preparing", "visit", "estimate_ready", "approved", "scheduled"];
async function trackMediaUrl(token: string, b: Record<string, unknown>) {
  const r = await getTracked(token);
  if (!r) return fail("We couldn't find that job.", 404);
  return await requestMediaUrl(r.id, (r.properties as { id?: string } | null)?.id ?? null, b.mime);
}
async function trackMediaSaved(token: string, b: Record<string, unknown>) {
  const r = await getTracked(token);
  if (!r) return fail("We couldn't find that job.", 404);
  return await requestMediaSaved(r.id, (r.properties as { id?: string } | null)?.id ?? null, b, r.source === "tenant report" ? "tenant" : "customer");
}
async function trackSetPin(token: string, b: Record<string, unknown>) {
  const r = await getTracked(token);
  if (!r) return fail("We couldn't find that job.", 404);
  // deno-lint-ignore no-explicit-any
  const p = r.properties as any;
  if (!p?.id) return fail("This job has no address on file. Please call us.", 409);
  const lat = Number(b.lat), lng = Number(b.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return fail("Move the map so the pin is on your home, then tap Save.");
  const pt = { lat, lng };
  if (p.lat != null && p.lng != null && crowMiles(pt, { lat: p.lat, lng: p.lng }) > 3) return fail("That spot is more than 3 miles from the address on file. If the address is wrong, please call us.");
  if (crowMiles(pt, HOME_BASE) > 60) return fail("That spot is outside our service area. Please call us.");
  await db.from("properties").update({ pin_lat: lat, pin_lng: lng, pin_note: str(b.note, 300) || null, pin_set_at: new Date().toISOString() }).eq("id", p.id);
  await log(r.id, r.source === "tenant report" ? "tenant" : "customer", "Homeowner confirmed the spot on the map", str(b.note, 200));
  return json({ ok: true, location: { lat, lng, pinned: true, note: str(b.note, 300) || null } });
}

async function trackAnswers(token: string, b: Record<string, unknown>) {
  const r = await getTracked(token);
  if (!r) return fail("We couldn't find that job.", 404);
  const merged = { ...((r.answers as Record<string, string>) ?? {}), ...cleanAnswers(b.answers) };
  await db.from("requests").update({ answers: merged }).eq("id", r.id);
  await log(r.id, "customer", "Homeowner answered job questions");
  return json({ ok: true, answers: merged });
}
async function trackAnswerQuestion(token: string, b: Record<string, unknown>) {
  const r = await getTracked(token);
  if (!r) return fail("We couldn't find that job.", 404);
  const ans = str(b.answer, 1500);
  if (!ans) return fail("Type your answer first.");
  const { data: q } = await db.from("request_questions").select("id, question").eq("id", str(b.id, 60)).eq("request_id", r.id).maybeSingle();
  if (!q) return fail("Question not found.", 404);
  await db.from("request_questions").update({ answer: ans, answered_by: "customer", answered_at: new Date().toISOString() }).eq("id", q.id);
  await log(r.id, "customer", "Homeowner answered a question", `${q.question.slice(0, 80)} → ${ans.slice(0, 120)}`);
  const s = await settings();
  await emailOwner(`Homeowner answered: request #${r.number}`, `Q: ${q.question}\nA: ${ans}\n\n${appLink(s, `/request/${r.id}`)}`);
  return json({ ok: true, questions: trackQuestions(await requestQuestions(r.id), r.scope) });
}

// ---------- sub's own dashboard (one permanent link per sub) ----------
async function subHome(token: string) {
  if (!/^[a-f0-9]{30,64}$/.test(token)) return fail("This link isn't active. Please ask the office for a new one.", 404);
  const { data: sub } = await db.from("subcontractors").select("id, name, active").eq("portal_token", token).maybeSingle();
  if (!sub || sub.active === false) return fail("This link isn't active. Please ask the office for a new one.", 404);
  const { data: asg } = await db.from("assignments")
    .select("id, token, status, visit_status, visit_date, visit_window, created_at, travel_miles, travel_minutes, travel_from, travel_source, requests(number, status, work_types, urgency, properties(id, address, town, zip, lat, lng, pin_lat, pin_lng, pin_note, geocoded_at))")
    .eq("sub_id", sub.id).not("status", "in", "(withdrawn,declined)").order("created_at", { ascending: false }).limit(60);
  const { data: jobs } = await db.from("jobs")
    .select("token, status, scheduled_start, scheduled_end, completed_at, sub_amount, payout_status, payout_paid_at, payout_method, requests(number, work_types, properties(address, town))")
    .eq("sub_id", sub.id).neq("status", "cancelled").order("scheduled_start", { ascending: true }).limit(60);
  const s = await settings();
  // deno-lint-ignore no-explicit-any
  const place = (r: any) => ({ number: r?.number, work: (r?.work_types || []).join(", "), urgency: r?.urgency, address: r?.properties?.address, town: r?.properties?.town });
  const open = (asg ?? []).filter((a) => ["sent", "viewed"].includes(a.status) && !["cancelled", "closed", "paid"].includes((a.requests as { status?: string })?.status ?? ""));
  const since = Date.now() - 14 * 864e5;
  const { data: sg } = await db.from("subcontractors").select(SUB_GEO).eq("id", sub.id).single();
  const start = await subStart(sg);
  const trav: Record<string, { miles: number; minutes: number }> = {};
  if (start) {
    for (const a of open.slice(0, 10)) {
      // deno-lint-ignore no-explicit-any
      const spot = await propertySpot((a.requests as any)?.properties);
      if (spot) trav[a.token] = await travelFor(a, start, spot);
    }
  }
  return json({
    business: { name: s.business_name, phone: s.business_phone },
    sub: { name: sub.name },
    home: { address: sg?.home_address ?? null, found: !!start, cost_per_mile: Number(sg?.cost_per_mile ?? 0.7) },
    to_price: open.filter((a) => !a.visit_status || a.visit_status === "done").map((a) => ({ token: a.token, travel: trav[a.token] ?? null, ...place(a.requests) })),
    answered: await (async () => {
      const ids = open.map((a) => (a as { id?: string }).id).filter(Boolean) as string[];
      if (!ids.length) return [];
      const { data } = await db.from("request_questions").select("assignment_id").in("assignment_id", ids).not("answer", "is", null);
      const tok = new Set((data ?? []).map((x) => x.assignment_id));
      return open.filter((a) => tok.has((a as { id?: string }).id)).map((a) => a.token);
    })(),
    visits: (asg ?? []).filter((a) => ["requested", "customer_choosing", "confirmed"].includes(a.visit_status ?? "") && a.status !== "priced")
      .map((a) => ({ token: a.token, status: a.visit_status, date: a.visit_date, window: a.visit_window, ...place(a.requests) })),
    priced: (asg ?? []).filter((a) => a.status === "priced" && ["assigned", "priced"].includes((a.requests as { status?: string })?.status ?? "")).slice(0, 10).map((a) => ({ token: a.token, ...place(a.requests) })),
    jobs: (jobs ?? []).filter((j) => j.status !== "completed").map((j) => ({ token: j.token, status: j.status, start: j.scheduled_start, end: j.scheduled_end, ...place(j.requests) })),
    done: (jobs ?? []).filter((j) => j.status === "completed" && j.completed_at && Date.parse(j.completed_at) > since).map((j) => ({ token: j.token, completed_at: j.completed_at, ...place(j.requests) })),
    payouts: (jobs ?? []).filter((j) => ["submitted", "approved", "paid", "on_hold"].includes(j.payout_status) && (j.payout_status !== "paid" || (j.payout_paid_at && Date.parse(j.payout_paid_at) > Date.now() - 60 * 864e5)))
      .map((j) => ({ token: j.token, status: j.payout_status, amount: j.sub_amount, paid_at: j.payout_paid_at, method: j.payout_method, ...place(j.requests) })),
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return fail("Method not allowed", 405);
  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return fail("Bad request"); }
  const action = str(b.action, 40);
  const token = str(b.token, 80);
  try {
    const preview = await ownerPreview(req, b);
    switch (action) {
      case "intake": return await intake(b);
      case "public_config": { const st = await settings(); return json({ maps_key: st.maps_api_key || "" }); }
      case "sub_view": return await subView(token, preview);
      case "sub_submit": return await subSubmit(token, b);
      case "estimate_view": return await estimateView(token, req, preview);
      case "estimate_sign": return await estimateSign(token, b, req);
      case "estimate_decline": return await estimateDecline(token, b);
      case "invoice_view": return await invoiceView(token, preview);
      case "invoice_checkout": return await invoiceCheckout(token);
      case "job_view": return await jobView(token);
      case "job_update": return await jobUpdate(token, b);
      case "job_tick": return await jobTick(token, b);
      case "job_on_way": return await jobOnWay(token, b);
      case "job_extra": return await jobExtra(token, b);
      case "tenant_view": return await tenantView(token);
      case "tenant_submit": return await tenantSubmit(token, b);
      case "sub_visit": return await subVisit(token, b);
      case "track_view": return await trackView(token);
      case "track_pick_visit": return await trackPickVisit(token, b);
      case "sub_home": return await subHome(token);
      case "job_photo_url": return await jobPhotoUrl(token, b);
      case "job_photo_saved": return await jobPhotoSaved(token, b);
      case "job_photo_delete": return await jobPhotoDelete(token, b);
      case "sub_ask": return await subAsk(token, b);
      case "track_media_url": return await trackMediaUrl(token, b);
      case "track_media_saved": return await trackMediaSaved(token, b);
      case "track_answers": return await trackAnswers(token, b);
      case "track_set_pin": return await trackSetPin(token, b);
      case "sub_set_home": return await subSetHome(token, b);
      case "track_answer_question": return await trackAnswerQuestion(token, b);
      default: return fail("Unknown action");
    }
  } catch (err) {
    console.error(action, err);
    return fail("Something went wrong. Please call us.", 500);
  }
});
