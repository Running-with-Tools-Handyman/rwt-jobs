// The Commercial side: about 30 projects under way around Charlotte, a year of finished ones, and the bids behind them.
import { addDays, addMonths, at, monday, nextWorkday, workdays } from './when.js';
import { TRADE_CREWS } from './data_team.js';
import { payApp } from '../commercial_calc.js';

const PEOPLE = 'Dana Pope|Chris Vann|Morgan Ellis|Jordan Webb|Casey Lund|Taylor Rusk|Alex Boone|Jamie Crane|Robin Hale|Avery Knox|Drew Lyle|Reese Colby|Quinn Marsh|Sam Tolbert|Riley Dunn|Pat Everly|Lee Sandoval|Kerry Bloom|Jesse Marlow|Rowan Teel|Blair Stokes|Cameron Fry|Devon Pratt|Emerson Gill|Finley Rowe|Harper Nash|Jules Avent|Kai Benson|Logan Mears|Micah Orr'.split('|');
const STREETS = ['Sample Oak Ave', 'Sample Commerce Dr', 'Sample Mill Rd', 'Sample Center St', 'Sample Park Blvd'];
const KINDS = { M: 'Medical / dental', R: 'Retail', O: 'Office', I: 'Industrial / warehouse', F: 'Restaurant / food service', C: 'Church / nonprofit', X: 'Mixed-use', A: 'Multi-family / apartments', S: 'School / daycare', H: 'Hotel / hospitality' };
const read = (text) => text.trim().split('\n').map((l) => l.split('|'));
const PROJECTS = read(`
Uptown Dental Suite Build-Out|Queen City Dental Group|M|Charlotte|NC|28202|35.227|-80.843
Gastonia Clinic Renovation|Gaston Community Clinic|M|Gastonia|NC|28054|35.262|-81.160
SouthPark Boutique Fit-Out|Magnolia & Main|R|Charlotte|NC|28211|35.152|-80.828
Matthews Medical Plaza|Four Mile Family Medicine|M|Matthews|NC|28105|35.117|-80.723
Raleigh Tech Office Fit-Out|Oak City Analytics|O|Raleigh|NC|27601|35.779|-78.639
Steele Creek Warehouse Offices|Carolina Freight Hub|I|Charlotte|NC|28273|35.133|-80.951
Huntersville Corporate Suite|Northlake Software|O|Huntersville|NC|28078|35.411|-80.843
Mooresville Showroom|Lakeside Marine Sales|R|Mooresville|NC|28117|35.585|-80.872
South End Taproom|Railyard Taproom Co.|F|Charlotte|NC|28203|35.212|-80.859
Indian Trail Church Hall|Grace Point Church|C|Indian Trail|NC|28079|35.077|-80.669
Plaza Midwood Bakery|Rise Up Bakehouse|F|Charlotte|NC|28205|35.221|-80.811
Concord Distribution Offices|Speedway Logistics|I|Concord|NC|28027|35.396|-80.683
Fort Mill Office Build-Out|Kingsley Benefits Group|O|Fort Mill|SC|29708|35.030|-80.965
NoDa Retail Shells|Mill District Retail LLC|R|Charlotte|NC|28205|35.247|-80.803
Cornelius Lakefront Cafe|Blue Heron Cafe|F|Cornelius|NC|28031|35.482|-80.878
Matthews Fitness Studio|Ironworks Fitness|R|Matthews|NC|28105|35.121|-80.710
Airport Area Flex Space|Runway Flex Partners|I|Charlotte|NC|28208|35.224|-80.920
Belmont Main Street Mixed-Use|Belmont Yard LLC|X|Belmont|NC|28012|35.243|-81.037
Gastonia Apartment Clubhouse|Crowders View Apartments|A|Gastonia|NC|28056|35.231|-81.146
University Area Urgent Care|Piedmont Urgent Care|M|Charlotte|NC|28262|35.308|-80.745
Huntersville Daycare Addition|Little Acorns Learning|S|Huntersville|NC|28078|35.405|-80.862
North Raleigh Physical Therapy|Triangle Motion PT|M|Raleigh|NC|27609|35.842|-78.625
Rock Hill Hotel Lobby Remodel|Riverwalk Inn|H|Rock Hill|SC|29730|34.944|-80.990
Concord Pizza Kitchen|Brick & Ember Pizza|F|Concord|NC|28025|35.409|-80.580
Dilworth Law Office|Latta & Pike Law|O|Charlotte|NC|28203|35.206|-80.852
Mooresville Race Shop Offices|Turn Four Motorsports|I|Mooresville|NC|28115|35.574|-80.812
Davidson Professional Suites|Old Mill Professional Park|O|Davidson|NC|28036|35.499|-80.846
Mint Hill Veterinary Clinic|Fairview Road Vet|M|Mint Hill|NC|28227|35.180|-80.655
Monroe Manufacturing Break Rooms|Union Precision Parts|I|Monroe|NC|28110|35.005|-80.560
Ballantyne Office Refresh|Corridor Wealth Partners|O|Charlotte|NC|28277|35.055|-80.848`);
const FINISHED = read(`
Lake Norman Eye Center|Lakeview Eye Care|M|Cornelius|NC|28031|35.478|-80.870
Uptown Coworking Floor|Tryon Commons|O|Charlotte|NC|28202|35.229|-80.840
Pineville Furniture Showroom|Carolina Home Outlet|R|Pineville|NC|28134|35.083|-80.892
Gastonia Food Hall|Loray Eats LLC|F|Gastonia|NC|28052|35.260|-81.195
Rock Hill Bank Branch|Old Town Savings|O|Rock Hill|SC|29730|34.925|-81.027
Kannapolis Lab Offices|Research Row Labs|M|Kannapolis|NC|28081|35.497|-80.621
Harrisburg Preschool|Bright Start Preschool|S|Harrisburg|NC|28075|35.323|-80.657
Steele Creek Gym|Summit Climbing|R|Charlotte|NC|28273|35.118|-80.960
Matthews Senior Center|Four Mile Seniors|C|Matthews|NC|28105|35.116|-80.717
Mount Holly Brewery|Catawba Bend Brewing|F|Mount Holly|NC|28120|35.298|-81.016
Fort Mill Dental|Baxter Family Dental|M|Fort Mill|SC|29708|35.022|-80.948
Concord Hotel Corridors|Speedway Suites|H|Concord|NC|28027|35.371|-80.706`);
const BIDS = [  // name, client, status, amount, walk-through, due (days from today)
  ['Ballantyne Surgery Center', 'Corridor Surgical Partners', 'bidding', null, 2, 9], ['Belmont Library Interior', 'Belmont Friends of the Library', 'bidding', null, -3, 4], ['Steele Creek Pharmacy', 'Steele Creek Drug', 'bidding', 218000, -6, 1],
  ['Huntersville Pediatric Clinic', 'Lakeside Pediatrics', 'submitted', 412500, -20, -8], ['Uptown Law Library', 'Fourth Ward Legal', 'submitted', 186400, -26, -12], ['Clover Fire Station Kitchen', 'Town Station Group', 'submitted', 97300, -18, -5], ['Mooresville Boat Dealer Offices', 'Harbor Point Marine', 'submitted', 264900, -30, -15],
  ['Dilworth Law Office', 'Latta & Pike Law', 'won', 148000, -58, -44], ['Mint Hill Veterinary Clinic', 'Fairview Road Vet', 'won', 171500, -52, -40], ['NoDa Art Studios', 'Mill Row Studios', 'lost', 139800, -63, -49], ['Concord Bowling Alley', 'Ten Pin Concord', 'lost', 388000, -90, -75], ['Airport Cargo Mezzanine', 'Runway Freight', 'passed', null, -40, -30],
];
// The six people-heavy trades are the company's own crews. These are done by subs: [trade, place in x.subs, share, work].
const BY_SUB = [['Fire sprinkler', 8, 5, 'Heads and piping'], ['Low voltage / alarm', 9, 4, 'Data, cameras and alarm'], ['Flooring', 7, 8, 'LVT and carpet tile'], ['Concrete', 6, 6, 'Saw cut and patch slab'], ['Finish carpentry', 3, 7, 'Doors, trim and millwork']];
const PHOTO = { Framing: 'framing', Plumbing: 'plumbing', Electrical: 'electric', HVAC: 'hvac', Drywall: 'finish', Painting: 'finish' };

export function fillBig(x) {
  const { add, today, day, db, of, phone, subs } = x;
  const full = (e) => `${e.first_name} ${e.last_name}`;
  const file = (title) => [{ path: `demo/paper-${title}.svg`, name: `${title}.pdf`, size: 214000, type: 'image/svg+xml' }];
  const crews = x.trades.flatMap((t) => t.crews.map((people, k) => ({ trade: t.trade, k, people: people.filter((e) => e.status === 'active'), free: null })));
  x.onSite = new Set();

  const open = (row, number, status, startsOn) => {
    const [name, business, kind, town, state, zip, lat, lng] = row, n = number - 9001;
    const c = add('customers', { name: PEOPLE[(n + (number > 9100 ? 7 : 0)) % 30], phone: phone(state === 'SC' ? '803' : '704'), email: `${PEOPLE[n % 30].replace(' ', '.')}@example.com`.toLowerCase(), contact_method: 'Email', created_at: at(addDays(startsOn, -30)) });
    const p = add('properties', { customer_id: c.id, address: `${100 + (n % 100) * 7} ${STREETS[n % 5]}`, town, state, zip, lat: Number(lat) + ((n * 13) % 11 - 5) / 900, lng: Number(lng) + ((n * 7) % 11 - 5) / 900, access_notes: 'Check in with the site lead. Hard hat, vest and eye protection.' });
    const r = add('requests', { number, customer_id: c.id, property_id: p.id, work_types: ['Commercial'], description: `${name} for ${business}.`, urgency: 'Flexible', status, source: 'commercial contract', property_kind: 'commercial', client_role: n % 2 ? 'building_owner' : 'business_tenant', commercial_type: KINDS[kind], business_name: business, created_at: at(addDays(startsOn, -21), '10:00') });
    return { r, p, c, n, name, business, kind, lines: [], blocks: [] };
  };
  const finishBilling = (j, scale) => {
    j.lines.forEach((l, k) => { l.amount = Math.round((l.amount * scale) / 100) * 100; const s = add('sov_items', { request_id: j.r.id, description: l.trade, amount: l.amount, sort: k }); l.id = s.id; });
    j.contract = j.lines.reduce((a, l) => a + l.amount, 0);
  };
  const bill = (j, number, pcts, sent, paid) => {
    const lines = j.lines.map((l, k) => ({ id: l.id, description: l.trade, amount: l.amount, pct: pcts[k] })), earlier = db.where('pay_apps', { request_id: j.r.id });
    const { completed, retainage, previous, due } = payApp(lines, j.keep ?? 10, earlier);
    if (due <= 0) return;
    add('pay_apps', { request_id: j.r.id, number, period_to: sent, retainage_pct: j.keep ?? 10, lines, completed, retainage, previous, due, status: paid ? 'paid' : 'sent', sent_on: sent, paid_on: paid, paid_amount: paid ? due : null, paid_how: paid ? 'Check' : null, created_at: at(sent) });
  };
  const contacts = (j) => {
    add('project_contacts', { request_id: j.r.id, role: 'Owner', name: j.c.name, company: j.business, phone: j.c.phone, email: j.c.email });
    add('project_contacts', { request_id: j.r.id, role: 'Architect', name: of(['Ellen Marsh', 'Tomas Reid', 'Joy Kessler']), company: 'Sample Studio Architects', phone: phone('704'), email: 'plans@example.com' });
    add('project_contacts', { request_id: j.r.id, role: 'City / county inspector', name: of(['Inspector Hall', 'Inspector Boyd']), company: `${j.p.town} Building Department`, phone: phone('704') });
  };

  // ---- under way ----
  const w0 = addDays(monday(today), -42), subFree = {};
  const jobs = PROJECTS.map((row, n) => {
    const base = 60 + (n * 37) % 90, plan = []; let ready = w0;
    TRADE_CREWS.forEach(([trade, , , , , , share, work]) => {
      if ((n % 5 === 2 && trade === 'HVAC') || (n % 7 === 3 && trade === 'Framing')) return;
      const crew = crews.filter((c) => c.trade === trade).sort((a, b) => { const A = a.free > ready ? a.free : ready, B = b.free > ready ? b.free : ready; return A < B ? -1 : A > B ? 1 : a.k - b.k; })[0];
      const start = crew.free > ready ? crew.free : ready;
      plan.push({ trade, work, share, crew, start, end: addDays(start, 4) }); crew.free = ready = addDays(start, 7);
    });
    const first = plan[0].start, last = plan[plan.length - 1];
    const j = open(row, 9001 + n, first > today ? 'scheduled' : 'in_progress', first);
    j.first = first;
    add('commercial_projects', { request_id: j.r.id, name: j.name, starts_on: first, ends_on: addDays(last.end, 10), retainage_pct: 10, created_at: j.r.created_at });
    j.lines.push({ trade: 'General conditions', amount: base * 8, pct: 0 });
    let prev = null;
    plan.forEach((b) => {
      // a few crews are running behind, the way real ones do
      const state = b.end < today ? 'done' : b.start <= today ? 'working' : 'planned', late = [4, 13, 22].includes(n) && b.end < today && b.end >= addDays(today, -8);
      const status = late ? 'working' : state, pct = status === 'done' ? 100 : status === 'working' ? (late ? 80 : 50) : 0;
      const block = add('trade_schedule', { request_id: j.r.id, trade: b.trade, task: b.work, employee_ids: b.crew.people.map((e) => e.id), who: b.crew.people.map(full).join(', '), starts_on: b.start, ends_on: b.end, status, after_id: prev, note: late ? 'Waiting on material. Should finish this week.' : null, created_at: j.r.created_at });
      for (const e of b.crew.people) add('project_crew', { request_id: j.r.id, employee_id: e.id, name: full(e), role: e.job_title, trade: b.trade, hourly_cost: Math.round(e.pay_rate * 1.2 * 100) / 100, created_at: j.r.created_at });
      if (b.start <= today && b.end >= today) for (const e of b.crew.people) { x.onSite.add(e.id); x.todayJob[e.id] ||= j.r.id; }
      j.lines.push({ trade: b.trade, amount: base * b.share, pct }); j.blocks.push({ ...b, status, pct }); prev = block.id;
    });
    const over = j.blocks.reduce((a, b) => a + b.pct, 0) / j.blocks.length;
    j.lines[0].pct = over ? Math.max(20, Math.round(over / 5) * 5) : 0;
    // one or two trades go to subs
    for (const [trade, which, share, work] of [BY_SUB[n % 5], ...(n % 3 === 0 ? [BY_SUB[(n + 2) % 5]] : [])]) {
      const anchor = trade === 'Concrete' ? addDays(first, 0) : ['Flooring', 'Finish carpentry'].includes(trade) ? addDays(last.start, 7) : addDays(first, 7);
      const start = subFree[which] > anchor ? subFree[which] : anchor, end = addDays(start, 4), status = end < today ? 'done' : start <= today ? 'working' : 'planned', s = subs[which];
      subFree[which] = addDays(start, 7);
      add('trade_schedule', { request_id: j.r.id, trade, task: work, sub_id: s.id, who: s.company, starts_on: start, ends_on: end, status, created_at: j.r.created_at });
      j.lines.push({ trade, amount: base * share, pct: status === 'done' ? 100 : status === 'working' ? 50 : 0, sub: s, status, start, end, work });
    }
    contacts(j);
    return j;
  });
  // The month's billing comes to about $1.8 million: $2 million of work done, less the 10% clients hold back.
  const done = jobs.reduce((a, j) => a + j.lines.reduce((t, l) => t + (l.amount * l.pct) / 100, 0), 0), scale = 2e6 / done;
  const month = today.slice(0, 8) + '01', dom = Number(today.slice(8));
  let docs = 0, sentCount = 0;
  const started = jobs.filter((j) => j.lines.some((l) => l.pct));
  for (const j of jobs) {
    finishBilling(j, scale);
    const { r, n } = j, worked = j.lines.reduce((a, l) => a + (l.amount * l.pct) / 100, 0);
    db.update('requests', [r], { contract_amount: j.contract, progress_pct: Math.round((100 * worked) / j.contract) });
    add('activity', { request_id: r.id, actor: 'owner', event: 'Project added by office', detail: `commercial project · price $${j.contract.toLocaleString('en-US')}`, created_at: r.created_at });
    const sent = addDays(month, Math.floor((sentCount * dom) / Math.max(1, started.length)));
    if (worked) { sentCount++; const paid = addDays(sent, 10); bill(j, 1, j.lines.map((l) => l.pct), sent, sentCount % 5 !== 0 && paid <= today ? paid : null); }
    for (const l of j.lines) if (l.trade !== 'General conditions') add('trade_budgets', { request_id: r.id, trade: l.trade, amount: Math.round((l.amount * 0.78) / 100) * 100 });
    // subs: contract, payments and lien waivers
    for (const l of j.lines.filter((k) => k.sub)) {
      const amount = Math.round((l.amount * 0.74) / 50) * 50;
      const k = add('sub_contracts', { request_id: r.id, sub_id: l.sub.id, sub_name: l.sub.company, trade: l.trade, amount, scope: l.work, status: l.status === 'done' ? 'finished' : n % 6 === 4 && l.status === 'planned' ? 'sent' : 'signed', signed_on: n % 6 === 4 && l.status === 'planned' ? null : addDays(j.first, -8), files: file('Sub contract'), created_at: at(addDays(j.first, -12)) });
      if (l.status === 'done') add('sub_payments', { request_id: r.id, contract_id: k.id, paid_on: addDays(l.end, 3) > today ? today : addDays(l.end, 3), amount: amount * 0.9, waiver_on: n % 7 === 6 ? null : addDays(l.end, 4) > today ? null : addDays(l.end, 4), files: n % 7 === 6 ? [] : file('Lien waiver') });
    }
    // material receipts, daily reports and photos for the work that has happened
    for (const b of j.blocks.filter((k) => k.start <= today)) {
      const line = j.lines.find((l) => l.trade === b.trade), lead = db.where('project_crew', { request_id: r.id }).filter((c) => c.trade === b.trade);
      const spent = (line.amount * line.pct) / 100;
      add('project_receipts', { request_id: r.id, vendor: { Plumbing: 'Sample Pipe & Supply', Electrical: 'Sample Electric Supply', HVAC: 'Sample Air Distributors', Painting: 'Sample Paints' }[b.trade] || 'Sample Building Materials', amount: Math.round(spent * 0.55 * 100) / 100, purchased_on: b.start, category: 'materials', trade: b.trade, paid_by: 'Vendor account', storage_path: 'demo/paper-Supplier invoice.svg', created_at: at(b.start) });
      const last = b.end < today ? b.end : workdays(today, -1);
      if (last >= b.start) {
        const days = Math.min(5, Math.max(1, Math.round((Date.parse(last) - Date.parse(b.start)) / 864e5) + 1));
        add('daily_reports', { request_id: r.id, report_date: last, hours: lead.map((c) => ({ crew_id: c.id, name: c.name, hours: days * 8 })), weather: of(['Clear, 61°F', 'Cloudy, 54°F', 'Light rain, 49°F']), work_done: `${b.trade}: ${b.work.toLowerCase()}. ${b.status === 'done' ? 'Finished and cleaned up.' : 'On track.'}`, next_steps: b.status === 'done' ? 'Ready for the next trade.' : 'Keep going in the next rooms.', progress_pct: null, written_by: lead[0]?.name || 'Site lead', created_at: at(last, '16:20') });
        add('project_photos', { request_id: r.id, storage_path: `demo/${PHOTO[b.trade]}-after-${++docs}.svg`, caption: `${b.trade}: ${b.work.toLowerCase()}`, taken_on: last, created_at: at(last, '15:40') });
      }
    }
    add('project_photos', { request_id: r.id, storage_path: `demo/site-before-${++docs}.svg`, caption: 'Building before we started', taken_on: addDays(j.first, -5), created_at: at(addDays(j.first, -5)) });
    // plans (one project still has none, so the reminder shows)
    if (n !== 27) for (const [k, title] of ['A1.1 Floor plan', 'A2.1 Ceiling plan', 'E1.0 Power and lighting', 'P1.0 Plumbing'].slice(0, 2 + (n % 3)).entries()) {
      const set = db.uuid(), doc = (version, now, issued) => add('project_documents', { request_id: r.id, kind: 'plans', name: title, storage_path: `demo/plan-${title}.svg`, file_name: `${title}.pdf`, mime_type: 'image/svg+xml', size_bytes: 3400000, plan_set: set, version, is_current: now, issued_on: issued, created_at: at(issued) });
      if (!k && n % 4 === 0) { doc(1, false, addDays(j.first, -40)); doc(2, true, addDays(j.first, -6)); } else doc(1, true, addDays(j.first, -40));
    }
    for (const [kind, title] of [['contract', 'Signed contract'], ['insurance', 'Certificate of insurance']]) add('project_documents', { request_id: r.id, kind, name: title, storage_path: `demo/paper-${title}.svg`, file_name: `${title}.pdf`, mime_type: 'image/svg+xml', size_bytes: 260000, created_at: at(addDays(j.first, -18)) });
    // permits and city inspections
    add('project_permits', { request_id: r.id, name: 'Building permit', permit_no: `SAMPLE-B-${2200 + n}`, authority: `${j.p.town} Building Department`, status: j.first > addDays(today, 10) ? 'applied' : 'issued', applied_on: addDays(j.first, -30), issued_on: j.first > addDays(today, 10) ? null : addDays(j.first, -9), expires_on: j.first > addDays(today, 10) ? null : n === 8 ? day(17) : addDays(j.first, 180), fee: 640 + n * 15, files: file('Building permit') });
    for (const b of j.blocks.filter((k) => ['Plumbing', 'Electrical', 'HVAC'].includes(k.trade))) {
      add('project_permits', { request_id: r.id, name: `${b.trade} permit`, permit_no: b.start <= addDays(today, 14) ? `SAMPLE-${b.trade[0]}-${3100 + n}` : null, authority: `${j.p.town} Building Department`, status: b.start <= addDays(today, 14) ? 'issued' : 'needed', applied_on: b.start <= addDays(today, 14) ? addDays(b.start, -20) : null, issued_on: b.start <= addDays(today, 14) ? addDays(b.start, -8) : null, expires_on: b.start <= addDays(today, 14) ? addDays(b.start, 180) : null, fee: 185 });
      const failed = n === 5 && b.trade === 'Plumbing', on = nextWorkday(addDays(b.end, 3));
      if (b.status !== 'planned') add('city_inspections', { request_id: r.id, name: `${b.trade} rough-in`, trade: b.trade, inspect_on: on, inspector: of(['Inspector Hall', 'Inspector Boyd']), status: on >= today ? 'scheduled' : failed ? 'failed' : 'passed', note: failed ? 'Add a nail plate at the hall wall, then call for a re-inspection.' : null });
    }
    add('city_inspections', { request_id: r.id, name: 'Final building inspection', status: 'to_schedule' });
    // questions, submittals, safety, change orders
    const ask = [['Ceiling height at the corridor', 'The plan shows 9 ft but the duct needs 10 in. Can we drop it to 8 ft 6 in?', 'Yes, 8 ft 6 in is fine in the corridor only.'], ['Door hardware finish', 'The schedule does not list a finish for the entry doors.', 'Satin black to match the storefront.'], ['Water heater location', 'The closet on P1.0 is 2 in too narrow for the unit.', 'Move it to the janitor closet.']][n % 3];
    if (n % 2 === 0) { const open = n % 4 === 0; add('rfis', { request_id: r.id, number: 1, subject: ask[0], question: ask[1], asked_to: 'Architect', asked_on: day(-9 - (n % 5)), due_on: n === 4 ? day(-2) : day(open ? 1 + (n % 6) : -3), answer: open ? null : ask[2], answered_on: open ? null : day(-5), status: open ? 'open' : 'answered' }); }
    [['Lighting fixtures', 'Electrical'], ['Paint colors and samples', 'Painting'], ['Rooftop unit', 'HVAC']].slice(0, 1 + (n % 3)).forEach(([title, trade], k) => { const st = [['approved', 'sent', 'approved_noted'], ['sent', 'approved', 'to_send'], ['approved', n === 11 ? 'revise' : 'approved', 'sent']][n % 3][k]; add('submittals', { request_id: r.id, number: k + 1, title, trade, sent_to: 'Architect', status: st, sent_on: st === 'to_send' ? null : day(-14 - k), due_on: day(3 + k + (n % 4)), returned_on: ['sent', 'to_send'].includes(st) ? null : day(-4), files: st === 'to_send' ? [] : file(title) }); });
    if (j.first <= today) {
      add('safety_log', { request_id: r.id, kind: 'toolbox', happened_on: monday(today) < j.first ? j.first : monday(today), title: of(['Ladder safety', 'Fall protection', 'Silica dust', 'Lockout and tagout', 'Lifting and back safety']), details: 'Ten minutes before work started. Everyone signed the sheet.', people: 'Whole crew', files: file('Toolbox talk sign-in sheet') });
      if (n === 3) add('safety_log', { request_id: r.id, kind: 'near_miss', happened_on: day(-6), title: 'Tool dropped from a lift', details: 'Nobody was below. The area was taped off.', action_taken: 'Tool lanyards are now required on lifts.' });
      if (n % 4 === 1) add('safety_log', { request_id: r.id, kind: 'walk', happened_on: day(-2), title: 'Weekly safety walk', details: 'Cords covered, exits clear, extinguishers in date.' });
      if (n % 3 === 0) add('change_orders', { request_id: r.id, number: 1, title: of(['Add four data drops', 'Upgrade the lobby ceiling', 'Move the sink wall 2 ft']), description: 'Asked for by the client on site.', amount: 1800 + n * 240, status: n % 2 ? 'approved' : 'pending', approved_by: n % 2 ? j.c.name : null, decided_at: n % 2 ? at(day(-4)) : null });
      if (n % 5 === 0) x.checkOut(['Scissor lift 19 ft', 'Rotary laser level', 'Demo hammer', 'Towable generator', 'Skid steer', 'Box truck'][n / 5], r, j.blocks[0].crew.people[0], 4 + (n % 4), 12);
    }
    if (j.r.progress_pct >= 60) {
      for (const [k, [item, location, trade]] of [['Touch up paint at the door frame', 'Exam room 2', 'Painting'], ['Outlet cover is cracked', 'Break room', 'Electrical'], ['Adjust the door closer', 'Entry', 'Finish carpentry'], ['Seal around the hand sink', 'Restroom', 'Plumbing']].entries()) add('punch_items', { request_id: r.id, item, location, trade, who: j.blocks.find((b) => b.trade === trade)?.crew.people.map(full)[0] || null, due_on: day(4 + k), status: ['fixed', 'open', 'open', 'accepted'][k] });
      ['Certificate of occupancy', 'As-built drawings', 'Warranties', 'Final lien waivers', 'Keys and access codes'].forEach((title, k) => add('closeout_items', { request_id: r.id, title, status: k === 2 ? 'received' : 'needed', expires_on: k === 2 ? day(365) : null }));
    }
  }

  // ---- finished over the past year: three pay applications each, all paid ----
  FINISHED.forEach((row, n) => {
    const m = -11 + n, first = nextWorkday(addDays(addMonths(today, m - 2), 3)), j = open(row, 9101 + n, 'closed', first), size = 880 + ((n * 317) % 390) + n * 18;
    j.first = first; j.keep = 0;
    add('commercial_projects', { request_id: j.r.id, name: j.name, starts_on: first, ends_on: addDays(first, 78), retainage_pct: 0, created_at: j.r.created_at });
    j.lines.push({ trade: 'General conditions', amount: size * 80 }); TRADE_CREWS.forEach(([trade, , , , , , share]) => j.lines.push({ trade, amount: size * share * 9.2 }));
    finishBilling(j, 1);
    db.update('requests', [j.r], { contract_amount: j.contract, progress_pct: 100 });
    let start = first, prev = null;
    TRADE_CREWS.forEach(([trade, , , , , , , work], k) => {
      const crew = crews.filter((c) => c.trade === trade)[n % 3] || crews.find((c) => c.trade === trade), l = j.lines[k + 1];
      prev = add('trade_schedule', { request_id: j.r.id, trade, task: work, employee_ids: crew.people.map((e) => e.id), who: crew.people.map(full).join(', '), starts_on: start, ends_on: addDays(start, 11), status: 'done', after_id: prev, created_at: j.r.created_at }).id;
      add('trade_budgets', { request_id: j.r.id, trade, amount: Math.round(l.amount * 0.76) });
      add('project_receipts', { request_id: j.r.id, vendor: 'Sample Building Materials', amount: Math.round(l.amount * 0.39), purchased_on: start, category: 'materials', trade, paid_by: 'Vendor account', created_at: at(start) });
      const members = crew.people.map((e) => add('project_crew', { request_id: j.r.id, employee_id: e.id, name: full(e), role: e.job_title, trade, hourly_cost: Math.round(e.pay_rate * 1.2 * 100) / 100, created_at: j.r.created_at }));
      add('daily_reports', { request_id: j.r.id, report_date: addDays(start, 11), hours: members.map((c) => ({ crew_id: c.id, name: c.name, hours: Math.round((l.amount * 0.3) / members.length / c.hourly_cost) })), weather: 'Clear', work_done: `${trade}: ${work.toLowerCase()}. Finished.`, written_by: members[0]?.name || 'Site lead', created_at: at(addDays(start, 11), '16:00') });
      start = addDays(start, 14);
    });
    [35, 75, 100].forEach((pct, k) => { const sent = addDays(addMonths(today, m - 1 + k), 7 + (n % 9)); if (sent < today.slice(0, 8) + '01') bill(j, k + 1, j.lines.map(() => pct), sent, addDays(sent, 14) <= today ? addDays(sent, 14) : null); });
    for (const title of ['Certificate of occupancy', 'Warranties', 'Final lien waivers']) add('closeout_items', { request_id: j.r.id, title, status: 'given', expires_on: title === 'Warranties' ? addDays(first, 440) : null, files: file(title) });
    add('project_photos', { request_id: j.r.id, storage_path: `demo/finish-after-${900 + n}.svg`, caption: 'Finished space', taken_on: addDays(first, 78) });
    contacts(j);
  });

  BIDS.forEach(([name, client, status, amount, walk, due], i) => {
    const won = status === 'won' && jobs.find((j) => j.name === name);
    add('commercial_bids', { name, client, contact_name: PEOPLE[(i * 4 + 2) % 30], phone: phone('704'), email: 'bids@example.com', address: `${200 + i * 31} ${STREETS[i % 5]}`, town: PROJECTS[(i * 3) % 30][3], state: 'NC', zip: PROJECTS[(i * 3) % 30][5], walk_on: day(walk), due_on: day(due), amount: won ? won.contract : amount, status, submitted_on: ['bidding', 'passed'].includes(status) ? null : day(due - 1), decided_on: ['won', 'lost', 'passed'].includes(status) ? day(due + 8) : null,
      notes: { bidding: 'Waiting on two sub prices.', lost: 'They went with a lower price.', passed: 'Too far out on the schedule.' }[status] || null, files: status === 'bidding' ? [] : file('Bid proposal'), request_id: won ? won.r.id : null, created_at: at(day(Math.min(walk, 0) - 6)) });
  });

}
