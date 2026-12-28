// The row under the top bar on every screen: Back on the left, a link to the website on the right.
import React from 'react';

const SITE_HOME = 'https://runningwithtoolshandyman.com/';

// ---- is there a page to go back to? ----
// A browser won't say whether Back leads anywhere, so the screens opened in this tab are numbered
// as people move around. The number rides along in history.state, which the browser keeps with
// each step and hands back after a reload and when its own Back / Forward buttons are used.
//   n    how many app screens deep this step is (0 = the first app screen opened in this tab)
//   out  true when the tab was already showing another page (the website, an inbox) before the app
let here = { n: 0, out: false };
let lastHash = '';
const SIGN_IN = /access_token|error_description/; // what the address looks like coming back from a Google or emailed-link sign-in
const JUST_PAID = /[?&]paid=1\b/; // ...and coming back from a finished card payment

const saved = () => (window.history.state && window.history.state.rwt) || null;
const save = (v) => { here = v; window.history.replaceState({ ...(window.history.state || {}), rwt: v }, ''); };

export function startNav() {
  lastHash = window.location.hash;
  // Arriving from a sign-in or a finished payment counts as a fresh start: going back from there only
  // leads into the steps that were just completed.
  save(saved() || { n: 0, out: !SIGN_IN.test(lastHash) && !JUST_PAID.test(lastHash) && window.history.length > 1 });
  window.addEventListener('hashchange', () => {
    const was = lastHash;
    lastHash = window.location.hash;
    const s = saved();
    if (s) here = s; // Back or Forward landed on a step that is already numbered
    else if (SIGN_IN.test(was)) save({ ...here }); // the sign-in tokens being cleared out of the address, not a new screen
    else save({ n: here.n + 1, out: here.out }); // a link was followed: one screen deeper
  });
}

// Where "up one level" is for each inner screen. Top screens (the dashboard, the portal home, and
// every page people reach from a texted or emailed link) have none: Back leaves for the website.
function parentOf(path) {
  const [a, b] = path.split('/').filter(Boolean);
  if (a === 'inspection') return '/inspections';
  if (a === 'hr' && b) return '/hr';
  if (a === 'commercial') return b ? '/commercial' : '/';
  if (['request', 'new', 'new-project', 'subs', 'people', 'inspections', 'settings', 'hr', 'me', 'marketing'].includes(a)) return '/';
  if (a === 'portal' && b) return '/portal';
  return null;
}

function goBack(top) {
  if (here.n > 0 || here.out) { window.history.back(); return; }
  // Nothing to go back to: this screen was opened on its own, from a link or the home-screen icon.
  const up = top ? null : parentOf(window.location.hash.replace(/^#/, '').split('?')[0]);
  if (!up) { window.location.href = SITE_HOME; return; }
  // Step up in place, so Back on the list doesn't bounce straight back to this screen.
  window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search + '#' + up);
  window.dispatchEvent(new HashChangeEvent('hashchange'));
}

// top: a sign-in or "not yours" screen. It is a top screen whatever address it is showing on.
// side: which side of the office is showing (office screens only). Next to Website, a button goes to the other side.
export function NavRow({ top = false, side = null }) {
  return (
    <nav className="navrow noprint" aria-label="Back and website">
      <button type="button" className="backbtn" aria-label="Back" onClick={() => goBack(top)}><span aria-hidden="true">←</span> Back</button>
      <span className="navlinks">
        <a className="sitelink" href={SITE_HOME} title="runningwithtoolshandyman.com">Website</a>
        {side && (side === 'commercial'
          ? <a className="sidebtn" href="#/" title="Back to the handyman jobs">Handyman</a>
          : <a className="sidebtn" href="#/commercial" title="Large commercial projects">Commercial</a>)}
      </span>
    </nav>
  );
}
