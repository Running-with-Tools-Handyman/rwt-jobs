// The strip along the bottom of the demo: says it is made-up data, and switches who you are looking as.
import './bar.css';

export function mountBar({ db, who, startOver }) {
  const L = db.links;
  const VIEWS = [
    ['Office', [['owner', '#/', 'Owner: handyman dashboard'], ['owner', '#/commercial', 'Owner: Commercial dashboard']]],
    ['Field', [['crew', '#/', 'Employee: my jobs and hours'], ['owner', L.crewOrder, 'Employee: work order'], ['owner', L.sub, 'Sub: job list'], ['owner', L.price, 'Sub: price a job']]],
    ['Customers', [['out', '#/quote', 'New customer: ask for a quote'], ['owner', L.estimate, 'Homeowner: estimate to sign'], ['owner', L.track, 'Homeowner: job tracker'], ['owner', L.invoice, 'Homeowner: invoice'], ['homeowner', '#/portal', 'Homeowner account'], ['landlord', '#/portal', 'Landlord account'], ['owner', L.tenant, 'Tenant: report a problem'], ['realtor', '#/portal', 'Realtor account']]],
  ];
  const all = VIEWS.flatMap(([, v]) => v);
  const bar = Object.assign(document.createElement('aside'), { className: 'demobar noprint' });
  bar.setAttribute('aria-label', 'Demo controls');
  const text = document.createElement('span'); text.className = 'demobar-text';
  text.innerHTML = '<b>Demo</b><i> Every name, job and price is made up.</i>';
  const label = document.createElement('label'), select = document.createElement('select');
  label.append('View as ', select);
  VIEWS.forEach(([name, views]) => {
    const g = document.createElement('optgroup'); g.label = name;
    for (const v of views) g.append(new Option(v[2], all.indexOf(v)));
    select.append(g);
  });
  const show = () => {
    const hash = location.hash.split('?')[0] || '#/', as = who();
    const at = all.findIndex(([p, h]) => h === hash && (p === as || !['#/', '#/portal'].includes(h)));
    const home = as === 'owner' ? (hash.startsWith('#/commercial') ? 1 : 0) : all.findIndex(([p]) => p === as);
    select.value = String(at >= 0 ? at : home);
  };
  select.addEventListener('change', () => {
    const [as, hash] = all[Number(select.value)];
    sessionStorage.setItem('who', as);
    history.pushState(null, '', location.pathname + location.search + hash);
    location.reload();
  });
  const again = Object.assign(document.createElement('button'), { type: 'button', textContent: 'Start over', title: 'Put the sample data back the way it was' });
  again.addEventListener('click', () => { sessionStorage.setItem('who', 'owner'); history.replaceState(null, '', location.pathname + location.search + '#/'); startOver(); });
  bar.append(text, label, again);
  document.body.append(bar);
  document.documentElement.classList.add('in-demo');
  addEventListener('hashchange', show);
  show();
}
