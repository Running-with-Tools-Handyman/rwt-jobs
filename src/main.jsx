import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import { OfflineNote, startPlatform } from './platform.jsx';
import { sb } from './lib.js';
import { startDemo } from './demo/off.js';
import { BugButton, Bugs } from './bugs.jsx';
import { QuoteForm, SubPage, EstimatePage, InvoicePage, TenantPage, TrackPage, SubHome } from './public.jsx';
import { WorkOrderPage } from './crew_order.jsx';
import { Login, Dashboard, Subs, Settings, NewRequest } from './owner.jsx';
import { RequestDetail } from './request.jsx';
import { Portal } from './portal.jsx';
import { People, Inspections, InspectionReview } from './owner_portal.jsx';
import { startNav, NavRow } from './nav.jsx';
import { HR, MyHR, useMyHr, JoinPage } from './hr.jsx';
import { Page } from './owner.jsx';
import { ProjectDashboard } from './project.jsx';
import { Marketing } from './marketing.jsx';
import { MyProject } from './field.jsx';
import { SubJoin, SubTrainings } from './subs_onboard.jsx';
import { Schedule } from './schedule.jsx';
import { Financials } from './financials.jsx';
import { Assets } from './assets.jsx';
import { Bids, CommercialDashboard, CommercialProjects, CommercialSchedule, NewCommercial } from './commercial.jsx';

// The screen someone was heading for when a Google or emailed-link sign-in brought them back.
// A moment after they arrive, the sign-in library wipes its tokens out of the address. An empty
// address normally means the office dashboard, which would drop a homeowner on the wrong screen
// and lose the job link an owner had opened, so the screen they wanted is remembered here.
let signInTarget = null;

function useHash() {
  const get = () => {
    const h = window.location.hash.replace(/^#/, '');
    if (h.includes('access_token') || h.includes('error_description')) {
      let r = '/';
      try { r = localStorage.getItem('rwt_return') === '/portal' ? '/portal' : (localStorage.getItem('rwt_owner_return') || '/'); } catch { /* ignore */ }
      signInTarget = r;
      return r;
    }
    return h.startsWith('/') ? h : '/';
  };
  const [h, setH] = useState(get());
  useEffect(() => {
    const on = () => {
      // The tokens were just cleared: put the address of the screen they wanted in their place (same step of the history).
      if (signInTarget && window.location.hash.replace(/^#/, '') === '') {
        window.history.replaceState(window.history.state, '', window.location.pathname + '#' + signInTarget);
        signInTarget = null;
      }
      setH(get());
    };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return h;
}

function OwnerGate({ children }) {
  const [state, setState] = useState({ loading: true, session: null, admin: false });
  useEffect(() => {
    let alive = true;
    const check = async (session) => {
      if (!session) {
        // remember the job link that was opened (e.g. from an email) so sign-in lands there
        const h = window.location.hash.replace(/^#/, '');
        try { if (/^\/(request|project|job|subs|people|inspections?|settings|new|hr|me|marketing|bugs|financials|assets|commercial)\b/.test(h)) localStorage.setItem('rwt_owner_return', h); } catch { /* ignore */ }
        return alive && setState({ loading: false, session: null, admin: false });
      }
      // clean the sign-in tokens out of the address bar and go back to the page that was opened
      let back = '/';
      try { back = localStorage.getItem('rwt_owner_return') || '/'; localStorage.removeItem('rwt_owner_return'); } catch { /* ignore */ }
      if (window.location.hash.includes('access_token')) {
        window.history.replaceState(window.history.state, '', window.location.pathname + '#' + back);
        window.dispatchEvent(new HashChangeEvent('hashchange'));
      }
      const { data } = await sb.rpc('is_admin');
      if (alive) setState({ loading: false, session, admin: !!data });
    };
    sb.auth.getSession().then(({ data }) => check(data.session));
    const { data: sub } = sb.auth.onAuthStateChange((_e, session) => check(session));
    return () => { alive = false; sub.subscription.unsubscribe(); };
  }, []);
  if (state.loading) return <div className="wrap">Loading…</div>;
  if (!state.session) return <Login />;
  if (!state.admin) return <NotOffice />;
  return <>{children}<BugButton /></>;
}

// Signed in but not an office user: an employee sees their trainings and the handbook, anyone else a pointer to the portal.
function NotOffice() {
  const [hr, reload] = useMyHr();
  if (hr.loading) return <div className="wrap">Loading…</div>;
  // #/job/<request id>: an employee's project tracker (only their own projects; the database checks).
  const [, a, b] = window.location.hash.replace(/^#/, '').split('?')[0].split('/');
  if (hr.data && a === 'job' && b) return <MyProject id={b} />;
  if (hr.data) return (<>
    <NavRow top />
    <div className="wrap narrow">
      <MyHR data={hr.data} reload={reload} />
      <div className="btns"><button className="btn alt" onClick={() => sb.auth.signOut()}>Sign out</button></div>
    </div>
  </>);
  return (<>
    <NavRow top />
    <div className="wrap narrow"><div className="card soft">This is the office area. Looking for your home or realtor portal?</div>
      <div className="btns"><a className="btn" href="#/portal">Go to my portal</a><button className="btn alt" onClick={() => sb.auth.signOut()}>Sign out</button></div></div>
  </>);
}

// #/me for office users who are also on the employee list.
function MyPage() {
  const [hr, reload] = useMyHr();
  return (
    <Page>
      {hr.loading ? <p>Loading…</p> : hr.data ? <MyHR data={hr.data} reload={reload} office />
        : <div className="card soft">There's no employee file with your email yet, so there are no trainings or handbook to show.</div>}
    </Page>
  );
}

function App() {
  const h = useHash();
  const path = h.split('?')[0];
  const parts = path.split('/').filter(Boolean);
  const [a, b, c] = parts;

  // Public pages (no login)
  if (a === 'quote') return <QuoteForm />;
  if (a === 's' && b) return <SubPage token={b} />;
  if (a === 'e' && b) return <EstimatePage token={b} />;
  if (a === 'i' && b) return <InvoicePage token={b} />;
  if (a === 'w' && b) return <WorkOrderPage token={b} />;
  if (a === 't' && b) return <TenantPage token={b} />;
  if (a === 'track' && b) return <TrackPage token={b} />;
  if (a === 'sub' && b) return <SubHome token={b} />;
  if (a === 'subjoin' && b) return <SubJoin token={b} />;
  if (a === 'subtrain' && b) return <SubTrainings token={b} />;
  if (a === 'portal') return <Portal sub={b} id={c} />;
  if (a === 'join' && b) return <JoinPage token={b} />;
  if (a === 'myinfo') return <JoinPage />;

  // Owner pages
  let page;
  if (a === 'request' && b) page = <RequestDetail id={b} />;
  else if (a === 'job' && b) page = <ProjectDashboard id={b} />;   // office users opening an employee tracker link get the full dashboard
  else if (a === 'project' && b) page = <ProjectDashboard id={b} tab={new URLSearchParams(h.split('?')[1] || '').get('tab')} />;
  else if (a === 'commercial') {
    page = b === 'projects' ? <CommercialProjects /> : b === 'schedule' ? <CommercialSchedule /> : b === 'bids' ? <Bids /> : b === 'new' ? <NewCommercial />
      : b === 'financials' ? <Financials key="commercial" commercial /> : <CommercialDashboard />;
  } else if (a === 'subs') page = <Subs />;
  else if (a === 'people') page = <People />;
  else if (a === 'inspections') page = <Inspections />;
  else if (a === 'inspection' && b) page = <InspectionReview id={b} />;
  else if (a === 'settings') page = <Settings />;
  else if (a === 'hr') page = <HR sub={b} id={c} />;
  else if (a === 'me') page = <MyPage />;
  else if (a === 'financials') page = <Financials />;
  else if (a === 'schedule') page = <Schedule />;
  else if (a === 'assets') page = <Assets sub={b} id={c} />;
  else if (a === 'marketing') page = <Marketing sub={b} />;
  else if (a === 'bugs') page = <Bugs id={b} />;
  else if (a === 'new') page = <NewRequest />;
  else if (a === 'new-project') page = <NewRequest project />;
  else page = <Dashboard />;
  return <OwnerGate>{page}</OwnerGate>;
}

// Blueprint house drawings (public/site) behind the glassy screens; the address is worked out here so it is right wherever the app is hosted.
// They draw themselves in once, unless the person has "reduce motion" turned on.
const stillDrawings = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
for (const [name, file] of [['--bp-elev', stillDrawings ? 'house-elevation-still.svg' : 'house-elevation.svg'], ['--bp-section', stillDrawings ? 'house-section.svg' : 'house-section-draw.svg']]) {
  document.documentElement.style.setProperty(name, `url("${new URL('site/' + file, document.baseURI).href}")`);
}

startNav();
startPlatform();
startDemo();
createRoot(document.getElementById('root')).render(<><OfflineNote /><App /></>);
