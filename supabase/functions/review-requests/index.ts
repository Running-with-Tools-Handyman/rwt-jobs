// Sends the "how did we do?" Google review request a day after a job is completed.
// Runs every hour from the database scheduler. Goes by EMAIL (Resend, same as job updates)
// when the customer has an email and hasn't turned updates off. If there's no email, a text
// goes out only when a texting service (Twilio) is connected AND the customer agreed to texts;
// everything else waits in the office dashboard for a one-tap send.
import { createClient } from "npm:@supabase/supabase-js@2";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

function safeEqual(a: string, b: string) {
  if (!a || !b || a.length !== b.length) return false;
  let x = 0;
  for (let i = 0; i < a.length; i++) x |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return x === 0;
}

const e164 = (p: string) => {
  const d = (p || "").replace(/\D/g, "");
  if (d.length === 10) return "+1" + d;
  if (d.length === 11 && d.startsWith("1")) return "+" + d;
  return null;
};

function reviewText(name: string | null, business: string, url: string) {
  const first = String(name || "").trim().split(" ")[0];
  return `Hi${first ? " " + first : ""}, thanks for choosing ${business}! If you were happy with the work, a quick Google review helps a small local business a lot: ${url} Reply STOP to opt out.`;
}

Deno.serve(async (req) => {
  // the scheduler's key lives in a locked table only the server can read
  const { data: k } = await db.from("app_secrets").select("value").eq("name", "cron_key").maybeSingle();
  if (!safeEqual(req.headers.get("x-cron-key") || "", k?.value || "")) return new Response("forbidden", { status: 403 });

  const { data: s } = await db.from("settings").select("business_name, business_email, google_review_url, review_requests_on").eq("id", 1).single();
  if (!s?.review_requests_on || !s.google_review_url) return Response.json({ ok: true, skipped: "off" });

  const sid = Deno.env.get("TWILIO_ACCOUNT_SID"), tok = Deno.env.get("TWILIO_AUTH_TOKEN"), from = Deno.env.get("TWILIO_FROM");
  const resend = Deno.env.get("RESEND_API_KEY");
  const canText = !!(sid && tok && from);
  if (!resend && !canText) return Response.json({ ok: true, skipped: "no email or texting service connected" });

  const { data: due } = await db.from("review_requests").select("*, customers(email, email_updates), requests(source)").eq("status", "pending")
    .lte("due_at", new Date().toISOString()).limit(25);
  let sent = 0, failed = 0, waiting = 0;
  for (const r of due ?? []) {
    // deno-lint-ignore no-explicit-any
    const c = r.customers as any;
    const email = c?.email && c.email_updates !== false && resend ? String(c.email) : "";
    if (email) {
      const first = String(r.name || "").trim().split(" ")[0];
      const subject = `How did we do? (${s.business_name})`;
      const url = s.google_review_url;
      const text = `Hi${first ? " " + first : ""},\n\nThanks for choosing ${s.business_name}! If you were happy with the work, a quick Google review helps a small local business a lot. It takes about a minute:\n\n${url}\n\nIf anything wasn't right, just reply to this email and we'll make it right.`;
      const esc = (t: string) => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
      const html = `<div style="max-width:560px;margin:0 auto;font:16px/1.5 Arial,sans-serif;color:#000">
<p style="font-weight:800;letter-spacing:.5px;text-transform:uppercase;margin:0 0 16px">${esc(s.business_name)}</p>
<p>Hi${first ? " " + esc(first) : ""},</p><p>Thanks for choosing ${esc(s.business_name)}! If you were happy with the work, a quick Google review helps a small local business a lot. It takes about a minute.</p>
<a href="${esc(url)}" style="display:block;text-align:center;padding:16px 18px;margin:18px 0;font:700 18px Arial,sans-serif;text-decoration:none;border:2px solid #000;border-radius:8px;background:#000;color:#fff">Leave a Google review</a>
<p>If anything wasn't right, just reply to this email and we'll make it right.</p></div>`;
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST", headers: { Authorization: `Bearer ${resend}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from: Deno.env.get("RESEND_FROM") || "RWT Jobs <onboarding@resend.dev>", to: [email], reply_to: s.business_email || undefined, subject, text, html }),
      });
      if (res.ok) {
        await db.from("review_requests").update({ status: "sent", sent_at: new Date().toISOString(), method: "auto email" }).eq("id", r.id);
        await db.from("activity").insert({ request_id: r.request_id, actor: "system", event: "Review request emailed", detail: r.name });
        sent++;
      } else {
        await db.from("review_requests").update({ status: "failed", error: `email ${res.status}: ${(await res.text()).slice(0, 250)}` }).eq("id", r.id);
        failed++;
      }
      continue;
    }
    if (!canText || !r.ok_to_text) { waiting++; continue; } // waits in the office dashboard for a one-tap send
    const to = e164(r.phone);
    if (!to) { await db.from("review_requests").update({ status: "failed", error: "bad phone number" }).eq("id", r.id); failed++; continue; }
    const body = new URLSearchParams({ To: to, From: from!, Body: reviewText(r.name, s.business_name, s.google_review_url) });
    const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
      method: "POST", headers: { Authorization: "Basic " + btoa(`${sid}:${tok}`), "Content-Type": "application/x-www-form-urlencoded" }, body,
    });
    if (res.ok) {
      await db.from("review_requests").update({ status: "sent", sent_at: new Date().toISOString(), method: "auto text" }).eq("id", r.id);
      await db.from("activity").insert({ request_id: r.request_id, actor: "system", event: "Review request texted", detail: r.name });
      sent++;
    } else {
      const err = await res.json().catch(() => ({}));
      await db.from("review_requests").update({ status: "failed", error: String(err?.message || res.status).slice(0, 300) }).eq("id", r.id);
      failed++;
    }
  }
  return Response.json({ ok: true, sent, failed, waiting });
});
