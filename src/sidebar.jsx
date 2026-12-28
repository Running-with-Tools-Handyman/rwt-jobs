// The office sidebar: a glassy panel down the left side of every owner screen.
// On a computer it is always there and folds down to a narrow strip of icons (the choice is remembered).
// On a phone it stays out of the way and slides in from the left when "More" is tapped in the bottom bar.
import { CountUp } from './motion.jsx';
import React, { useEffect, useRef, useState } from 'react';
import { sb, link, FILTERS } from './lib.js';
import { isApple, isInstalled } from './platform.jsx';
import { division, bigProjects } from './division.js';
import { ACTIVE } from './commercial_calc.js';

const SITE_URL = 'https://runningwithtoolshandyman.com/';
const LOGO_URL = 'https://runningwithtoolshandyman.com/wp-content/uploads/2023/01/my-project-12.png?w=96';
const FOLD_KEY = 'rwt_sidebar_folded';

// Simple line icons (24 x 24).
const PATHS = {
  today: 'M4 10.5 12 4l8 6.5V20a1 1 0 0 1-1 1h-4.5v-6h-5v6H5a1 1 0 0 1-1-1z',
  plus: 'M12 5v14M5 12h14',
  calendar: 'M5 6.5A1.5 1.5 0 0 1 6.5 5h11A1.5 1.5 0 0 1 19 6.5v12a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 18.5zM5 10h14M9 3.5V7M15 3.5V7M8.5 13.5h2M13.5 13.5h2M8.5 16.5h2',
  project: 'M4 7.5A1.5 1.5 0 0 1 5.5 6H10l2 2h6.5A1.5 1.5 0 0 1 20 9.5v9a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.5zM8.5 14l2.5 2.5 4.5-4.5',
  inspect: 'M9 4h6v3H9zM7 5.5H5.5A1.5 1.5 0 0 0 4 7v12.5A1.5 1.5 0 0 0 5.5 21h13a1.5 1.5 0 0 0 1.5-1.5V7a1.5 1.5 0 0 0-1.5-1.5H17M8 12.5l2.5 2.5L16 10',
  subs: 'M14.5 6.5a4 4 0 0 0-5.2 5.2L4 17l3 3 5.3-5.3a4 4 0 0 0 5.2-5.2L15 12l-3-3z',
  clients: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20c.6-3.5 3.2-5.5 6.5-5.5s5.9 2 6.5 5.5M16 4.3a3.5 3.5 0 0 1 0 6.4M18 14.8c1.9.7 3.2 2.5 3.5 5.2',
  hr: 'M4 6.5A1.5 1.5 0 0 1 5.5 5h13A1.5 1.5 0 0 1 20 6.5v11a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5zM9 12a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM5.8 16c.5-1.7 1.7-2.6 3.2-2.6s2.7.9 3.2 2.6M14.5 9.5H18M14.5 12.5H18',
  megaphone: 'M4 10v4a1 1 0 0 0 1 1h2l5 4V5L7 9H5a1 1 0 0 0-1 1zM16 8.5a4.5 4.5 0 0 1 0 7M18.5 6a8 8 0 0 1 0 12',
  settings: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4',
  left: 'M14.5 6 8.5 12l6 6',
  right: 'M9.5 6l6 6-6 6',
  down: 'M6 9.5l6 6 6-6',
  link: 'M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1 1M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1-1',
  globe: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3c2.5 2.5 3.5 5.5 3.5 9s-1 6.5-3.5 9c-2.5-2.5-3.5-5.5-3.5-9s1-6.5 3.5-9z',
  out: 'M15 4h3.5A1.5 1.5 0 0 1 20 5.5v13a1.5 1.5 0 0 1-1.5 1.5H15M10 16l4-4-4-4M14 12H4',
  dots: 'M5 12h.01M12 12h.01M19 12h.01',
  truck: 'M3 6.5h11v9H3zM14 9.5h3.5l3 3.5v2.5H14M6.5 18.5a1.8 1.8 0 1 0 0-.1M17 18.5a1.8 1.8 0 1 0 0-.1',
  money: 'M4 20h16M6 16v-4M10 16V8M14 16v-6M18 16V5',
  bid: 'M7 3.5h7l4 4V20a.5.5 0 0 1-.5.5H7a.5.5 0 0 1-.5-.5V4a.5.5 0 0 1 .5-.5zM14 3.5V8h4M9.5 12h5M9.5 15h5',
  bug: 'M8 9a4 4 0 0 1 8 0v5a4 4 0 0 1-8 0zM12 9v9M9 5.5 7.5 4M15 5.5 16.5 4M8 11H4.5M19.5 11H16M8 15.5H5M19 15.5h-3',
};
const Icon = ({ name }) => (
  <svg className="sbi" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={PATHS[name]} /></svg>
);

// Main screens. `match` says which addresses light each one up.
const NAV = [
  { href: '#/', label: 'Jobs', icon: 'today', match: (h) => h === '' || h === '/' || h.startsWith('/?') || h.startsWith('/request') },
  { href: '#/schedule', label: 'Schedule', icon: 'calendar', match: (h) => h.startsWith('/schedule') },
  { href: '#/new', label: 'New request', icon: 'plus', match: (h) => h === '/new' || h.startsWith('/new?') },
  { href: '#/new-project', label: 'Add project', icon: 'project', match: (h) => h.startsWith('/new-project') },
  { href: '#/inspections', label: 'Inspections', icon: 'inspect', match: (h) => h.startsWith('/inspection') },
  { href: '#/subs', label: 'Subs', icon: 'subs', match: (h) => h.startsWith('/subs') },
  { href: '#/people', label: 'Clients', icon: 'clients', match: (h) => h.startsWith('/people') },
  { href: '#/financials', label: 'Financials', icon: 'money', match: (h) => h.startsWith('/financials') },
  { href: '#/assets', label: 'Assets', icon: 'truck', match: (h) => h.startsWith('/assets') },
  { href: '#/hr', label: 'HR', icon: 'hr', match: (h) => h.startsWith('/hr'), hrOnly: true },
  { href: '#/marketing', label: 'Marketing', icon: 'megaphone', match: (h) => h.startsWith('/marketing') },
  { href: '#/settings', label: 'Settings', icon: 'settings', match: (h) => h.startsWith('/settings') },
];

// The Commercial side's menu: the same shared screens, its own overview, projects, schedule, bids and money.
const shared = (label) => NAV.find((n) => n.label === label);
const COMMERCIAL_NAV = [
  { href: '#/commercial', label: 'Overview', icon: 'today', match: (h) => /^\/commercial(\?|$)/.test(h) },
  { href: '#/commercial/projects', label: 'Projects', icon: 'project', match: (h) => /^\/(commercial\/projects|project\/|request\/)/.test(h) },
  { href: '#/commercial/schedule', label: 'Schedule', icon: 'calendar', match: (h) => h.startsWith('/commercial/schedule') },
  { href: '#/commercial/bids', label: 'Bids', icon: 'bid', match: (h) => h.startsWith('/commercial/bids') },
  { href: '#/commercial/new', label: 'Add project', icon: 'plus', match: (h) => h.startsWith('/commercial/new') },
  shared('Subs'), shared('Clients'),
  { href: '#/commercial/financials', label: 'Financials', icon: 'money', match: (h) => h.startsWith('/commercial/financials') },
  shared('Assets'), shared('HR'), shared('Settings'),
];
const DOTS = ['#2747d8', '#0f766e', '#b45309', '#9d174d', '#6d28d9', '#15803d', '#475569'];

// The stages listed under "Jobs", each with its own colour dot. Keys are the dashboard's filters.
const STAGES = [ // white through to the dark blue accent, in the order a job moves
  ['new', '#ffffff'],
  ['pricing', '#c9d3ee'],
  ['estimate', '#93a6dc'],
  ['schedule', '#6080cf'],
  ['active', '#3d5fd0'],
  ['bill', '#1e3a8a'],
];

function useHashPath() {
  const get = () => window.location.hash.replace(/^#/, '');
  const [h, setH] = useState(get());
  useEffect(() => {
    const on = () => setH(get());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return h;
}

// How many open jobs sit at each stage. Loaded once per visit, then refreshed when a screen changes.
function useStageCounts(h) {
  const [counts, setCounts] = useState(null);
  useEffect(() => {
    let alive = true;
    Promise.all([bigProjects(), sb.from('requests').select('id, status, number').limit(2000)]).then(([big, { data: all, error }]) => {
      if (!alive || error || !Array.isArray(all)) return;
      const data = all.filter((r) => !big[r.id]);
      setCounts({ ...Object.fromEntries(FILTERS.map(([k, , st]) => [k, data.filter((r) => st.includes(r.status)).length])),
        projects: all.filter((r) => big[r.id] && ACTIVE.includes(r.status)).map((r) => ({ id: r.id, number: r.number, name: big[r.id].name })).sort((a, b) => a.name.localeCompare(b.name)) });
    });
    return () => { alive = false; };
  }, [h.split('?')[0]]);
  return counts;
}

// Whether this person may see the HR tab (employee files are private to HR admins).
function useIsHr() {
  const [hr, setHr] = useState(false);
  useEffect(() => { sb.rpc('is_hr_admin').then(({ data, error }) => setHr(!error && !!data)); }, []);
  return hr;
}

function useEmail() {
  const [email, setEmail] = useState('');
  useEffect(() => { sb.auth.getSession().then(({ data }) => setEmail(data.session?.user?.email || '')); }, []);
  return email;
}
const initials = (email) => {
  const name = (email || '').split('@')[0].split(/[._-]+/).filter(Boolean);
  return ((name[0] || '?')[0] + (name[1] ? name[1][0] : '')).toUpperCase();
};

// open / onClose: the phone drawer. On a computer the sidebar is always shown and these do nothing.
export function Sidebar({ open = false, onClose = () => {}, side = division() }) {
  const commercial = side === 'commercial';
  const h = useHashPath();
  const counts = useStageCounts(h);
  const email = useEmail();
  const isHr = useIsHr();
  const [folded, setFolded] = useState(() => { let saved = null;
    try { saved = localStorage.getItem(FOLD_KEY); } catch { /* ignore */ }
    return saved ? saved === '1' : window.innerWidth <= 1100;   // tablets start folded, so the page gets the room
   });
  const [jobsOpen, setJobsOpen] = useState(true);
  const [menu, setMenu] = useState(false);
  const [term, setTerm] = useState('');
  const [copied, setCopied] = useState(false);
  const searchRef = useRef(null);
  const isFolded = folded && !open; // the phone drawer always opens full width

  const fold = (v) => { setFolded(v); try { localStorage.setItem(FOLD_KEY, v ? '1' : '0'); } catch { /* ignore */ } };

  // Ctrl+K (or Cmd+K on a Mac) jumps to the search box from anywhere.
  useEffect(() => {
    const key = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (folded) fold(false);
        setTimeout(() => searchRef.current?.focus(), 30);
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [folded]);

  useEffect(() => { onClose(); setMenu(false); }, [h]); // close the phone drawer once a screen is picked

  const search = (e) => {
    e.preventDefault();
    const t = term.trim();
    if (commercial) { window.location.hash = '/commercial/projects' + (t ? '?q=' + encodeURIComponent(t) : ''); return; }
    window.location.hash = '/?' + new URLSearchParams(t ? { f: 'open', q: t } : { f: 'open' }).toString();
  };
  const copyQuote = async () => {
    try { await navigator.clipboard.writeText(link('/quote')); setCopied(true); setTimeout(() => setCopied(false), 1800); } catch { /* ignore */ }
  };
  const params = new URLSearchParams(h.split('?')[1] || '');
  const onDash = h === '' || h === '/' || h.startsWith('/?');
  const openCount = counts ? counts.open : null;

  return (<>
    {open && <div className="sbback" onClick={onClose} aria-hidden="true" />}
    <aside className={'side noprint' + (isFolded ? ' folded' : '') + (open ? ' open' : '')} aria-label="Office menu">
      {!open && (
        <button type="button" className="sbhandle" onClick={() => fold(!folded)} aria-label={folded ? 'Open sidebar' : 'Fold sidebar'} title={folded ? 'Open sidebar' : 'Fold sidebar'}>
          <Icon name={folded ? 'right' : 'left'} />
        </button>
      )}
      <div className="sidein">
        <div className="sbhead">
          <a className="sblogo" href={SITE_URL} title="Back to runningwithtoolshandyman.com"><img src={LOGO_URL} alt="" /></a>
          <div className="sbname"><strong>Running With Tools</strong><span>{commercial ? 'Commercial projects' : 'Jobs office'}</span></div>
          <button type="button" className="sbfold" onClick={() => (open ? onClose() : fold(!folded))}
            aria-label={open ? 'Close menu' : (folded ? 'Open sidebar' : 'Fold sidebar')} title={open ? 'Close menu' : (folded ? 'Open sidebar' : 'Fold sidebar')}>
            <Icon name={isFolded ? 'right' : 'left'} />
          </button>
        </div>

        {isFolded ? (
          <button type="button" className="sbitem sbsearchbtn" title="Search jobs" aria-label="Search jobs" onClick={() => { fold(false); setTimeout(() => searchRef.current?.focus(), 30); }}><Icon name="search" /></button>
        ) : (
          <form className="sbsearch" onSubmit={search} role="search">
            <Icon name="search" />
            <input ref={searchRef} value={term} onChange={(e) => setTerm(e.target.value)} placeholder={commercial ? 'Search projects…' : 'Search jobs…'} aria-label={commercial ? 'Search projects by name, client, address or number' : 'Search jobs by name, phone, address or job number'} />
            <kbd>{isApple ? '⌘K' : 'Ctrl K'}</kbd>
          </form>
        )}

        <div className="sbscroll">
          <nav className="sbnav">
            {(commercial ? COMMERCIAL_NAV : NAV).filter((n) => !n.hrOnly || isHr || h.startsWith('/hr')).map((n) => {
              const on = n.match(h) && !(n.href === '#/' && params.get('f') && params.get('f') !== 'open');
              const badge = n.href === '#/' && counts && counts.new ? counts.new : 0;
              return (
                <a key={n.href} href={n.href} className={'sbitem' + (on ? ' on' : '')} aria-current={on ? 'page' : undefined} title={isFolded ? n.label : undefined}>
                  <Icon name={n.icon} /><span className="sblabel">{n.label}</span>
                  {badge > 0 && <span className="sbbadge" title={`${badge} new request${badge === 1 ? '' : 's'}`}>{badge}</span>}
                </a>
              );
            })}
          </nav>

          {commercial ? (
            <div className="sbsec">
              {isFolded ? <div className="sbrule" /> : <div className="sbsechead"><span>Active projects{counts ? ` · ${counts.projects.length}` : ''}</span></div>}
              {(counts?.projects || []).slice(0, 12).map((p, i) => (
                <a key={p.id} href={`#/project/${p.id}`} className={'sbstage' + (h.startsWith(`/project/${p.id}`) ? ' on' : '')} title={isFolded ? p.name : undefined}>
                  <span className="sbdot" style={{ background: DOTS[i % DOTS.length] }} /><span className="sblabel">{p.name}</span></a>))}
            </div>) : (<div className="sbsec">
            {isFolded ? <div className="sbrule" /> : (
              <button type="button" className="sbsechead" onClick={() => setJobsOpen(!jobsOpen)} aria-expanded={jobsOpen}>
                <span>By stage{openCount != null ? ` · ${openCount} open` : ''}</span><Icon name={jobsOpen ? 'down' : 'right'} />
              </button>
            )}
            {(jobsOpen || isFolded) && STAGES.map(([k, color]) => {
              const label = FILTERS.find((f) => f[0] === k)[1];
              const on = onDash && params.get('f') === k;
              return (
                <a key={k} href={`#/?f=${k}`} className={'sbstage' + (on ? ' on' : '')} title={isFolded ? `${label} (${counts ? counts[k] : '…'})` : undefined}>
                  <span className="sbdot" style={{ background: color, boxShadow: `0 0 8px ${color}66` }} />
                  <span className="sblabel">{label}</span>
                  <span className="sbcount">{counts ? <CountUp value={counts[k]} onceKey={'stage-' + k} /> : '…'}</span>
                </a>
              );
            })}
          </div>)}
        </div>

        {!commercial && <div className="sbcard" title={isFolded ? 'Copy the homeowner quote form link' : undefined}>
          <button type="button" className="sbring" onClick={copyQuote} aria-label="Copy the homeowner quote form link"><Icon name="link" /></button>
          <div className="sbcardtext"><strong>Quote form</strong><span>{copied ? 'Link copied' : 'For homeowners'}</span></div>
          <button type="button" className="sbcardbtn" onClick={copyQuote}>{copied ? 'Copied' : 'Copy'}</button>
        </div>}

        <div className="sbuser">
          <button type="button" className="sbavatar" title={email} onClick={() => setMenu(!menu)} aria-label="Account menu" aria-expanded={menu}>{initials(email)}<i /></button>
          <div className="sbwho"><strong>Owner</strong><span>{email}</span></div>
          <button type="button" className="sbmore" onClick={() => setMenu(!menu)} tabIndex={-1} aria-hidden="true"><Icon name="dots" /></button>
          {menu && (
            <div className="sbmenu" role="menu">
              {!isInstalled() && <a href="#/settings?get=app" role="menuitem"><Icon name="plus" />Install the app</a>}
              <a href="#/me" role="menuitem"><Icon name="hr" />My trainings & handbook</a>
              <a href="#/bugs" role="menuitem"><Icon name="bug" />Bug reports</a>
              <a href={SITE_URL} role="menuitem"><Icon name="globe" />Go to the website</a>
              <button type="button" role="menuitem" onClick={() => sb.auth.signOut()}><Icon name="out" />Sign out</button>
            </div>
          )}
        </div>
      </div>
    </aside>
  </>);
}
