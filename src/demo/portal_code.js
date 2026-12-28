// Runs the real code behind the customer and sub pages (supabase/functions/portal) inside the demo, against the pretend
// database. It has no email or card keys here, so it can't send or charge anything.
let handler;
globalThis.Deno = {
  env: { get: (k) => ({ SUPABASE_URL: 'https://demo-inner.invalid', SUPABASE_SERVICE_ROLE_KEY: 'demo' })[k] },
  serve: (f) => { handler = f; },
};
await import('../../supabase/functions/portal/index.ts');
export const serve = (request) => handler(request);
