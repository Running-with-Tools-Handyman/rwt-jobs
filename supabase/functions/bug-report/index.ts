// Bug report emails for the office "Report a bug" button.
//   { kind: "new", id }  -> called by the bug_reports insert trigger: emails that one report,
//                           with the screenshot attached, to settings.business_email.
//   { kind: "eod" }      -> called by pg_cron at 01:00 and 02:00 UTC; sends only when it is
//                           9 PM in New York: today's bugs plus any still waiting, with a link
//                           to Claude to review and approve the fix plans.
// Both need the shared cron key (x-cron-key), like notify and review-requests.
import { createClient } from "npm:@supabase/supabase-js@2";
import { encodeBase64 } from "jsr:@std/encoding@1/base64";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "Content-Type": "application/json" } });
const esc = (t: unknown) => String(t ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const TZ = "America/New_York";
const CLAUDE_URL = Deno.env.get("BUG_CLAUDE_URL") || "https://claude.ai/code/project/chan_01Do284nWqo14rbTKN2mPAos";
const STATUS: Record<string, string> = { new: "New", planned: "Plan ready, needs your OK", approved: "Fix approved", fixing: "Being fixed", fixed: "Fixed", closed: "Closed" };
const when = (d: string) => new Date(d).toLocaleString("en-US", { timeZone: TZ, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const nyDate = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: TZ }); // YYYY-MM-DD
const btn = (href: string, label: string, dark = true) =>
  `<a href="${esc(href)}" style="display:inline-block;padding:12px 18px;margin:6px 8px 6px 0;font:700 16px Arial,sans-serif;text-decoration:none;border:2px solid #000;border-radius:8px;background:${dark ? "#000" : "#fff"};color:${dark ? "#fff" : "#000"}">${esc(label)}</a>`;

type Bug = {
  id: string; number: number; created_at: string; reporter_email: string | null; description: string;
  page_url: string | null; page_title: string | null; screenshot_path: string | null; browser: string | null;
  user_agent: string | null; viewport: string | null; errors: string[] | null; status: string;
  claude_plan: string | null; emailed_at: string | null;
};

async function settings() {
  const { data: s } = await db.from("settings").select("business_name, business_email, app_url").eq("id", 1).single();
  return { name: s?.business_name || "RWT Jobs", to: s?.business_email || "", app: String(s?.app_url || "").replace(/\/$/, "") };
}

async function send(to: string, subject: string, html: string, text: string, attachments?: { filename: string; content: string }[]) {
  const key = Deno.env.get("RESEND_API_KEY");
  if (!key) return { ok: false, detail: "email not set up" };
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: Deno.env.get("RESEND_FROM") || "RWT Jobs <onboarding@resend.dev>", to: [to], subject, html, text, attachments }),
  });
  return { ok: res.ok, detail: res.ok ? "sent" : `${res.status} ${await res.text()}` };
}

async function newBug(id: string) {
  const { data: b } = await db.from("bug_reports").select("*").eq("id", id).single<Bug>();
  if (!b) return json({ ok: true, skipped: "not found" });
  if (b.emailed_at) return json({ ok: true, skipped: "already emailed" });
  const s = await settings();
  if (!s.to) return json({ ok: true, skipped: "no business email" });

  let attachments: { filename: string; content: string }[] | undefined;
  let shotLink = "";
  if (b.screenshot_path) {
    const { data: file } = await db.storage.from("bugs").download(b.screenshot_path);
    if (file && file.size < 15_000_000) attachments = [{ filename: `bug-${b.number}.png`, content: encodeBase64(new Uint8Array(await file.arrayBuffer())) }];
    const { data: signed } = await db.storage.from("bugs").createSignedUrl(b.screenshot_path, 60 * 60 * 24 * 7);
    shotLink = signed?.signedUrl || "";
  }
  const appLink = `${s.app}/#/bugs/${b.number}`;
  const subject = `Bug #${b.number}: ${b.description.replace(/\s+/g, " ").slice(0, 70)}${b.description.length > 70 ? "…" : ""}`;
  const errs = (b.errors || []).slice(-5);
  const rows: [string, string][] = [
    ["Page", b.page_url ? `<a href="${esc(b.page_url)}" style="color:#000">${esc(b.page_title ? `${b.page_title} · ` : "")}${esc(b.page_url)}</a>` : "—"],
    ["Who", esc(b.reporter_email || "unknown")],
    ["When", esc(when(b.created_at))],
    ["Browser", esc([b.browser, b.viewport].filter(Boolean).join(" · ") || "—")],
  ];
  const html = `<div style="max-width:600px;margin:0 auto;font:16px/1.5 Arial,sans-serif;color:#000">
<p style="font-weight:800;letter-spacing:.5px;text-transform:uppercase;margin:0 0 16px">${esc(s.name)} · Bug report</p>
<h2 style="margin:0 0 8px">Bug #${b.number}</h2>
<p style="white-space:pre-wrap;border-left:4px solid #000;padding-left:12px">${esc(b.description)}</p>
<table style="border-collapse:collapse;font-size:14px">${rows.map(([k, v]) => `<tr><td style="padding:3px 12px 3px 0;color:#555;vertical-align:top">${k}</td><td style="padding:3px 0">${v}</td></tr>`).join("")}</table>
${errs.length ? `<p style="font-size:13px;color:#555;margin-top:12px">Errors on the page just before:<br>${errs.map((e) => esc(e)).join("<br>")}</p>` : ""}
<p>${attachments ? "The screenshot is attached." : shotLink ? "" : "No screenshot came with this one."}</p>
${btn(appLink, "Open in the app")}${shotLink ? btn(shotLink, "View screenshot", false) : ""}
<p style="font-size:14px;color:#555">Claude will look into this bug and write up a plan to fix it. Nothing gets changed until you approve the plan, in the app or in <a href="${esc(CLAUDE_URL)}" style="color:#000">Claude</a>.</p>
</div>`;
  const text = `Bug #${b.number}\n\n${b.description}\n\nPage: ${b.page_url || "-"}\nWho: ${b.reporter_email || "unknown"}\nWhen: ${when(b.created_at)}\nBrowser: ${b.browser || "-"} ${b.viewport || ""}\n${errs.length ? `\nErrors just before:\n${errs.join("\n")}\n` : ""}\nOpen in the app: ${appLink}\n${shotLink ? `Screenshot: ${shotLink}\n` : ""}\nClaude will write a fix plan; nothing changes until you approve it: ${CLAUDE_URL}`;
  const r = await send(s.to, subject, html, text, attachments);
  await db.from("bug_reports").update({ emailed_at: r.ok ? new Date().toISOString() : null, email_detail: r.detail.slice(0, 500) }).eq("id", b.id);
  return json({ ok: r.ok }, r.ok ? 200 : 502);
}

async function endOfDay(force: boolean) {
  const now = new Date();
  const hour = Number(now.toLocaleString("en-US", { timeZone: TZ, hour: "numeric", hourCycle: "h23" }));
  if (!force && hour !== 21) return json({ ok: true, skipped: `not 9 PM in New York (hour ${hour})` });
  const today = nyDate(now);
  const since = new Date(now.getTime() - 36 * 3600_000).toISOString();
  const { data: recent } = await db.from("bug_reports").select("*").gte("created_at", since).order("number");
  const { data: waiting } = await db.from("bug_reports").select("*").in("status", ["new", "planned", "approved", "fixing"]).order("number");
  const todays = ((recent || []) as Bug[]).filter((b) => nyDate(new Date(b.created_at)) === today);
  const older = ((waiting || []) as Bug[]).filter((b) => !todays.some((t) => t.id === b.id));
  if (!todays.length && !older.length) return json({ ok: true, skipped: "no bugs" });
  const s = await settings();
  if (!s.to) return json({ ok: true, skipped: "no business email" });
  const needOk = [...todays, ...older].filter((b) => b.status === "planned").length;
  const dayName = now.toLocaleDateString("en-US", { timeZone: TZ, weekday: "long", month: "long", day: "numeric" });
  const subject = `Bugs for ${dayName}: ${todays.length} new${needOk ? `, ${needOk} waiting for your OK` : ""}`;
  const item = (b: Bug) => `<tr><td style="padding:8px 10px 8px 0;vertical-align:top;font-weight:700;white-space:nowrap"><a href="${esc(`${s.app}/#/bugs/${b.number}`)}" style="color:#000">#${b.number}</a></td>
<td style="padding:8px 0;vertical-align:top">${esc(b.description.slice(0, 220))}${b.description.length > 220 ? "…" : ""}<br>
<span style="font-size:13px;color:#555">${esc(STATUS[b.status] || b.status)} · ${esc(when(b.created_at))} · ${esc(b.reporter_email || "")}</span>
${b.claude_plan ? `<br><span style="font-size:13px">Plan: ${esc(b.claude_plan.replace(/\s+/g, " ").slice(0, 200))}${b.claude_plan.length > 200 ? "…" : ""}</span>` : ""}</td></tr>`;
  const section = (title: string, list: Bug[]) => list.length ? `<h3 style="margin:18px 0 4px">${title}</h3><table style="border-collapse:collapse;width:100%;font-size:15px">${list.map(item).join("")}</table>` : "";
  const html = `<div style="max-width:620px;margin:0 auto;font:16px/1.5 Arial,sans-serif;color:#000">
<p style="font-weight:800;letter-spacing:.5px;text-transform:uppercase;margin:0 0 16px">${esc(s.name)} · End of day bug report</p>
<p>${todays.length ? `${todays.length} bug${todays.length === 1 ? " was" : "s were"} reported today.` : "No new bugs today."}${needOk ? ` ${needOk} fix plan${needOk === 1 ? " is" : "s are"} ready and waiting for your OK.` : ""}</p>
${section("Reported today", todays)}${section("Still open from before", older)}
<p style="margin-top:18px">${btn(CLAUDE_URL, "Review and approve fixes in Claude")}${btn(`${s.app}/#/bugs`, "See bugs in the app", false)}</p>
<p style="font-size:13px;color:#555">In Claude, say "approve bug #N" (or "approve all") and Claude will make the fix and open it for your review.</p>
</div>`;
  const list = (l: Bug[]) => l.map((b) => `#${b.number} [${STATUS[b.status] || b.status}] ${b.description.replace(/\s+/g, " ").slice(0, 160)}`).join("\n");
  const text = `${subject}\n\n${todays.length ? `Reported today:\n${list(todays)}\n\n` : ""}${older.length ? `Still open:\n${list(older)}\n\n` : ""}Review and approve fixes in Claude: ${CLAUDE_URL}\nSee bugs in the app: ${s.app}/#/bugs`;
  const r = await send(s.to, subject, html, text);
  return json({ ok: r.ok, detail: r.detail }, r.ok ? 200 : 502);
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const { data: sec } = await db.from("app_secrets").select("value").eq("name", "cron_key").single();
  if (!sec?.value || req.headers.get("x-cron-key") !== sec.value) return json({ error: "Forbidden" }, 403);
  let b: { kind?: string; id?: string; force?: boolean } = {};
  try { b = await req.json(); } catch { /* empty */ }
  try {
    if (b.kind === "new" && b.id) return await newBug(String(b.id));
    if (b.kind === "eod") return await endOfDay(!!b.force);
    return json({ error: "unknown kind" }, 400);
  } catch (e) {
    return json({ ok: false, error: String((e as Error).message || e) }, 500);
  }
});
