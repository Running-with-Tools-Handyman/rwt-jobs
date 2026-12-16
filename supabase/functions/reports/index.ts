// Site reports: tidies the owner's notes with the AI, queues a report for the builder workflow,
// and hands queued reports to that workflow (see .github/workflows/reports.yml and tools/reports/).
//
// Deploy with JWT verification OFF: the builder workflow is not a signed-in user. Every action is
// checked in code instead (core.js): the owner's session for tidy and build, and for the builder the
// identity token GitHub gives its job, which says which repository, branch and workflow it is.
//
// Secrets this function reads:
//   GITHUB_DISPATCH_TOKEN   fine-grained GitHub token for the repository below, Actions: read and write.
//                           It starts the workflow; until it is set, Make report says the builder is not connected.
//   ANTHROPIC_API_KEY       already set for inspection-ai
// Optional, to point at another repository or branch: GITHUB_REPO, GITHUB_REPO_ID, GITHUB_REF.
import { createClient } from "npm:@supabase/supabase-js@2";
import { Fail, makeHandler } from "./core.js";

const URL_ = Deno.env.get("SUPABASE_URL")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
const admin = createClient(URL_, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const BUCKET = "reports";
const LINK_SECONDS = 600; // how long the builder's download links last
const WORKFLOW = "reports.yml";

// The repository whose workflow builds the reports. The builder is recognised by the repository's
// number, which never changes, so a renamed or re-created repository of the same name is not trusted.
const REPO = Deno.env.get("GITHUB_REPO") || "Running-with-Tools-Handyman/rwt-jobs";
const REPO_ID = Deno.env.get("GITHUB_REPO_ID") || "1480666238";
const BRANCH = Deno.env.get("GITHUB_REF") || "main";
const GITHUB_ISSUER = "https://token.actions.githubusercontent.com";

// GitHub's public signing keys, kept for an hour. A token signed with a key we have not seen makes
// us look again (GitHub rotates them), but at most once a minute, so bad tokens cannot make us hammer GitHub.
let keyCache: { at: number; keys: unknown[] } | null = null;
async function githubKeys(refresh: boolean) {
  const age = keyCache ? Date.now() - keyCache.at : Infinity;
  if (keyCache && age < (refresh ? 60_000 : 3_600_000)) return keyCache.keys;
  const config = await (await fetch(`${GITHUB_ISSUER}/.well-known/openid-configuration`)).json();
  const listed = typeof config?.jwks_uri === "string" && config.jwks_uri.startsWith(`${GITHUB_ISSUER}/`);
  const jwks = await (await fetch(listed ? config.jwks_uri : `${GITHUB_ISSUER}/.well-known/jwks`)).json();
  keyCache = { at: Date.now(), keys: Array.isArray(jwks?.keys) ? jwks.keys : [] };
  return keyCache.keys;
}

type Row = Record<string, unknown>;

Deno.serve(makeHandler({
  // Who counts as the builder: a run of reports.yml in that repository, on that branch, started by this function.
  builder: {
    issuer: GITHUB_ISSUER, audience: `${URL_}/functions/v1/reports`, repositoryId: REPO_ID,
    ref: `refs/heads/${BRANCH}`, workflow: `.github/workflows/${WORKFLOW}`, keys: githubKeys,
  },
  log: (line: string) => console.error("reports:", line),
  model: Deno.env.get("ANTHROPIC_MODEL") || "claude-sonnet-5-5",

  // True only for a signed-in user whose email is on the owner list (the same check the office app makes).
  async isAdmin(authHeader: string) {
    if (!authHeader) return false;
    const asCaller = createClient(URL_, ANON, { global: { headers: { Authorization: authHeader } }, auth: { persistSession: false } });
    const { data: who } = await asCaller.auth.getUser();
    if (!who?.user) return false;
    const { data } = await asCaller.rpc("is_admin");
    return data === true;
  },

  db: {
    async get(id: string) {
      const { data, error } = await admin.from("site_reports").select("*").eq("id", id).maybeSingle();
      if (error) throw error;
      return data;
    },
    // Changes the row only while it still matches `where`, and returns it; null when it no longer does.
    async update(id: string, patch: Row, where: Row = {}) {
      let query = admin.from("site_reports").update(patch).eq("id", id);
      for (const [column, value] of Object.entries(where)) query = query.eq(column, value);
      const { data, error } = await query.select("*").maybeSingle();
      if (error) throw error;
      return data;
    },
    async oldestQueued() {
      const { data, error } = await admin.from("site_reports").select("*").eq("status", "queued")
        .order("build_requested_at", { ascending: true }).limit(1).maybeSingle();
      if (error) throw error;
      return data;
    },
    async businessName() {
      const { data } = await admin.from("settings").select("business_name").eq("id", 1).maybeSingle();
      return data?.business_name || "";
    },
  },

  storage: {
    async signDownload(paths: string[]) {
      if (!paths.length) return {};
      const { data, error } = await admin.storage.from(BUCKET).createSignedUrls(paths, LINK_SECONDS);
      if (error) throw error;
      return Object.fromEntries((data || []).filter((d) => d.path && d.signedUrl).map((d) => [d.path, d.signedUrl]));
    },
    async signUpload(path: string) {
      const { data, error } = await admin.storage.from(BUCKET).createSignedUploadUrl(path);
      if (error) throw error;
      return data.signedUrl;
    },
    async remove(paths: string[]) {
      await admin.storage.from(BUCKET).remove(paths);
    },
  },

  // Starts the builder workflow. It takes no inputs: the workflow asks this function what is queued.
  async dispatch() {
    const token = Deno.env.get("GITHUB_DISPATCH_TOKEN");
    if (!token) throw new Fail(503, "The report builder is not connected yet. It needs its GitHub token.");
    const r = await fetch(`https://api.github.com/repos/${REPO}/actions/workflows/${WORKFLOW}/dispatches`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "site-reports", "Content-Type": "application/json",
      },
      body: JSON.stringify({ ref: BRANCH }),
    });
    if (!r.ok) {
      console.error("reports: GitHub would not start the workflow:", r.status);
      throw new Error(`GitHub answered ${r.status}`);
    }
  },

  async ai(body: Row) {
    const key = Deno.env.get("ANTHROPIC_API_KEY");
    if (!key) throw new Fail(503, "AI isn't set up yet (missing ANTHROPIC_API_KEY).");
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const out = await r.json().catch(() => ({}));
    if (!r.ok) {
      console.error("reports: AI request failed:", r.status, out?.error?.message);
      throw new Fail(502, "The AI did not answer. Try again in a minute.");
    }
    return out;
  },

  newId: () => crypto.randomUUID(),
  now: () => new Date().toISOString(),
}));
