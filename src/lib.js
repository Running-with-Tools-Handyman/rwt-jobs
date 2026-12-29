import { createClient } from '@supabase/supabase-js';
import { DEMO, demoUrl, demoOptions, demoClient } from './demo/off.js';   // the demo build swaps this file for demo/on.js

// Public, safe-to-share values. The anon key only allows what database rules permit
// (nothing, unless you are signed in as the owner).
export const SUPABASE_URL = DEMO ? demoUrl : 'https://egjkkbgirefvpqealihs.supabase.co';
export const SUPABASE_KEY = DEMO ? 'demo' : 'sb_publishable_s3D6IfxRNMev7gagnerrqg_AxVNYpZw';

export const sb = demoClient(createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { flowType: 'implicit', detectSessionInUrl: true, persistSession: true },
  ...demoOptions,
}));

// Calls to the public portal (sub / homeowner / invoice / work order pages).
// Owner preview: a public page opened from the job page with ?preview=1 shows exactly what the
// homeowner or sub sees, without marking anything as seen and with every action turned off.
// The flag sticks for the tab (sessionStorage), so links inside the preview stay in preview.
export function isPreview() {
  try {
    if (/[?&]preview=1\b/.test(window.location.hash)) { sessionStorage.setItem('rwt_preview', '1'); return true; }
    return sessionStorage.getItem('rwt_preview') === '1';
  } catch { return false; }
}
export function endPreview() { try { sessionStorage.removeItem('rwt_preview'); } catch { /* ignore */ } }
const PREVIEW_READS = /(_view|^sub_home|^public_config)$/;
export async function portal(action, body = {}, fn = 'portal') {
  let auth = SUPABASE_KEY;
  if (fn === 'portal' && isPreview()) {
    if (!PREVIEW_READS.test(action)) throw new Error("Preview only: buttons are turned off here so nothing happens for real.");
    const { data } = await sb.auth.getSession();
    if (data.session) auth = data.session.access_token;
    body = { ...body, preview: true };
  }
  const r = await fetch(`${SUPABASE_URL}/functions/v1/${fn}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: SUPABASE_KEY, Authorization: `Bearer ${auth}` },
    body: JSON.stringify({ action, ...body }),
  });
  let data = {};
  try { data = await r.json(); } catch { /* ignore */ }
  if (!r.ok || data.error) throw new Error(data.error || 'Something went wrong. Please try again.');
  return data;
}

export const appBase = () => window.location.origin + window.location.pathname;
export const link = (path) => `${appBase()}#${path}`;

export const fmt$ = (n) => (Number(n) || 0).toLocaleString('en-US', { style: 'currency', currency: 'USD' });
export const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
export const fmtDate = (d) => (d ? new Date(d.length === 10 ? d + 'T12:00:00' : d).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }) : '');
export const fmtDateTime = (d) => (d ? new Date(d).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '');
export const telHref = (p) => `tel:${String(p || '').replace(/[^\d+]/g, '')}`;
export const smsHref = (p, body) => `sms:${String(p || '').replace(/[^\d+]/g, '')}?&body=${encodeURIComponent(body)}`;
export const mailHref = (to, subject, body) => `mailto:${to || ''}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
export const mapHref = (addr) => `https://maps.google.com/?q=${encodeURIComponent(addr || '')}`;

export function lineTotal(items, field = 'unit_price') {
  return round2(items.reduce((a, i) => a + (Number(i.qty) || 0) * (Number(i[field]) || 0), 0));
}
export function totalsFor(items, taxPct) {
  const subtotal = lineTotal(items);
  const taxable = round2(items.filter((i) => i.taxable).reduce((a, i) => a + (Number(i.qty) || 0) * (Number(i.unit_price) || 0), 0));
  const tax = round2((taxable * (Number(taxPct) || 0)) / 100);
  return { subtotal, tax, total: round2(subtotal + tax) };
}

export const STATUS_LABEL = {
  new: 'New', assigned: 'Sent to sub', priced: 'Price in', estimate_sent: 'Estimate sent', approved: 'Signed',
  scheduled: 'Scheduled', in_progress: 'In progress', completed: 'Completed', invoiced: 'Invoiced', paid: 'Paid',
  closed: 'Closed', cancelled: 'Cancelled',
};

// What homeowners see. Never mentions subs, costs or markup.
export const CUSTOMER_STAGE = {
  received: 'Received', preparing: 'Preparing your estimate', visit: 'Estimate visit', estimate_ready: 'Estimate ready',
  approved: 'Approved', scheduled: 'Scheduled', in_progress: 'In progress', complete: 'Complete', paid: 'Paid', cancelled: 'Cancelled',
};
export const fmtVisit = (date, win) => (date ? `${fmtDate(date)}${win ? ', ' + win : ''}` : '');

// The job list's filters: [key, label, statuses]. The dashboard and the sidebar both use them.
export const FILTERS = [
  ['open', 'Open', ['new', 'assigned', 'priced', 'estimate_sent', 'approved', 'scheduled', 'in_progress', 'completed', 'invoiced']],
  ['new', 'New', ['new']],
  ['pricing', 'Pricing', ['assigned', 'priced']],
  ['estimate', 'Estimate out', ['estimate_sent']],
  ['schedule', 'To schedule', ['approved']],
  ['active', 'Scheduled', ['scheduled', 'in_progress']],
  ['bill', 'To bill / collect', ['completed', 'invoiced']],
  ['done', 'Done', ['paid', 'closed', 'cancelled']],
];

// Where a job opens from the office lists: the project dashboard once it is scheduled or under way,
// the full job page before that. A project on the Commercial side (r.big) always opens its project page.
export const jobHref = (r) => (r.big || ['scheduled', 'in_progress'].includes(r.status) ? `#/project/${r.id}` : `#/request/${r.id}`);

// Today's date (YYYY-MM-DD) in the business's time zone. new Date().toISOString() is UTC, which
// is already tomorrow after 7 PM Eastern (8 PM in summer).
export const todayET = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
