// Which side of the office is showing: 'handyman' (the everyday jobs) or 'commercial' (large contracting projects,
// #/commercial...). Screens both sides share (Subs, Clients, Assets, HR, Settings, a project) keep whichever side the
// person came from, so the menu doesn't jump. The choice lasts as long as the browser tab.
import { useEffect, useState } from 'react';
import { sb } from './lib.js';

const KEY = 'rwt_division';
const HANDYMAN_ONLY = /^\/?($|\?)|^\/(new|new-project|marketing|inspections?|schedule|financials)([/?]|$)/;

export function setDivision(d) { try { sessionStorage.setItem(KEY, d); } catch { /* ignore */ } }
export function division(h = window.location.hash.replace(/^#/, '')) {
  if (/^\/commercial([/?]|$)/.test(h)) setDivision('commercial');
  else if (HANDYMAN_ONLY.test(h)) setDivision('handyman');
  try { return sessionStorage.getItem(KEY) === 'commercial' ? 'commercial' : 'handyman'; } catch { return 'handyman'; }
}

// The database step for the Commercial side hasn't been run yet.
export const notSetUp = (m) => /commercial_projects|commercial_bids|trade_schedule|pay_apps|sub_contracts|relationship between/.test(m || '')
  && /does not exist|schema cache|Could not find/i.test(m || '');

// Every project on the Commercial side, as { request id: its commercial_projects row }. Empty if the setup hasn't been run,
// so the handyman screens keep working either way.
export async function bigProjects() {
  const { data, error } = await sb.from('commercial_projects').select('*').limit(2000);
  return error ? {} : Object.fromEntries((data || []).map((x) => [x.request_id, x]));
}
export function useBigProjects() {
  const [big, setBig] = useState(null);
  useEffect(() => { let live = true; bigProjects().then((b) => { if (live) setBig(b); }); return () => { live = false; }; }, []);
  return big;
}
