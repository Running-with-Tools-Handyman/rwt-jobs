// The handyman side: homeowners, subs, two years of finished jobs and one job at every step of the way today.
import { addDays, addMonths, at, monday, nextWorkday, weekday, workdays } from './when.js';
import { priceTasks, defaultRates } from '../scope.js';
import { signature } from './pictures.js';

const TOWNS = [['Lake Wylie', 'SC', '29710', 35.107, -81.071, 0.006], ['Clover', 'SC', '29710', 35.111, -81.226, 0.012], ['York', 'SC', '29745', 34.994, -81.242, 0.012], ['Fort Mill', 'SC', '29715', 35.007, -80.945, 0.012], ['Rock Hill', 'SC', '29732', 34.94, -81.055, 0.015],
  ['Tega Cay', 'SC', '29708', 35.044, -81.011, 0.006], ['Belmont', 'NC', '28012', 35.245, -81.04, 0.009], ['Gastonia', 'NC', '28054', 35.254, -81.15, 0.014], ['Mount Holly', 'NC', '28120', 35.3, -81.02, 0.009], ['Charlotte', 'NC', '28278', 35.13, -80.99, 0.012]];
const STREETS = ['Sample Cove Ln', 'Sample Dogwood Dr', 'Sample Heron Way', 'Sample Quail Run', 'Sample Magnolia Ct', 'Sample Lantern Ln', 'Sample Creekside Dr', 'Sample Orchard Rd', 'Sample Maple St', 'Sample Shoreline Dr'];
const PEOPLE = 'Megan Harper|Tom Delaney|Aisha Grant|Walter Finch|Olivia Reyes|Greg Tanner|Nora Whitman|Sanjay Patel|Carol Hutchins|Ben Ashford|Denise Fowler|Chris Navarro|Judy Kline|Aaron Meeks|Lila Chen|Frank Moretti|Paula Jennings|Kyle Brandt|Yolanda Pierce|Peter Novak|Heather Lowe|Dominic Reed|Sharon Tate|Will Kersey|Grace Okafor|Dennis Wolfe|Amy Castillo|Roger Blaine|Stacy Moon|Victor Hale|Janet Ruiz|Eric Sundberg|Monica Shaw|Paul Granger|Tessa Boyd|Harold Quinn|Renee Dalton|Jason Pike|Linda Marsh|Oscar Bell|Kim Vance|Stuart Rowe|Angela Dunn|Phil Barrett|Claire Hobbs|Manny Soto|Beth Lawson|Terry Oakley'.split('|');
// work type, what they wrote, picture, tasks [title, hours, materials $, detail], parts, days on site, licensed trade for a sub
export const JOBS = {
  drywall: ['Drywall', 'Hole in the hallway wall from a door knob, plus two cracks over the living room window.', 'drywall', [['Cut out and patch the hallway hole', 2.5, 38, 'New backing, tape and three coats'], ['Repair two cracks over the window', 2, 22, 'Mesh tape and mud'], ['Sand, prime and touch up paint', 2.5, 45, 'Color matched']], ['Half sheet 1/2 in drywall', 'All-purpose joint compound', 'Mesh tape']],
  paint: ['Painting', 'Two bedrooms and the upstairs hallway need fresh paint. Walls only, we have a color picked out.', 'paint', [['Prep and mask two bedrooms and the hallway', 5, 40, 'Fill nail holes, cover floors'], ['Paint walls, two coats', 14, 265, 'Eggshell'], ['Clean up and final touch ups', 2, 0, '']], ['5 gal interior eggshell', 'Roller covers', 'Painters tape']],
  faucet: ['Plumbing', 'Kitchen faucet drips and the cabinet floor underneath is damp.', 'faucet', [['Remove the old faucet and install the new one', 2, 189, 'Pull-down faucet, matte black'], ['Replace both supply lines and shutoffs', 1.5, 46, ''], ['Replace the damaged cabinet floor', 2, 58, 'Sealed plywood']], ['Pull-down faucet, matte black', 'Braided supply lines (2)', 'Quarter-turn shutoffs (2)']],
  heater: ['Plumbing', 'Water heater is leaking from the bottom and it is about 14 years old.', 'heater', [['Drain and haul away the old water heater', 1.5, 25, ''], ['Install new 50 gallon electric water heater', 4, 712, 'With pan and expansion tank'], ['Test, set the temperature and check for leaks', 0.5, 0, '']], ['50 gal electric water heater', 'Expansion tank', 'Drain pan']],
  deck: ['Outdoor', 'Several deck boards are soft and the railing wobbles near the stairs.', 'deck', [['Replace soft deck boards', 9, 385, 'Pressure treated 5/4 boards'], ['Rebuild the loose railing section', 6, 210, 'New posts and balusters'], ['Wash and stain the whole deck', 10, 240, 'Two coats, semi-transparent']], ['5/4 x 6 deck boards (22)', 'Railing posts (4)', 'Deck stain, 5 gal']],
  fence: ['Outdoor', 'Storm took down about 24 feet of our privacy fence. Three posts are snapped.', 'fence', [['Pull three broken posts and set new ones', 6, 165, 'Concrete set'], ['Rebuild 24 ft of fence', 8, 340, 'Pressure treated pickets']], ['4x4x8 posts (3)', 'Fence pickets (52)', 'Fast-setting concrete (6)']],
  door: ['Doors / windows', 'Front door sticks and you can see daylight at the bottom. We want it replaced.', 'door', [['Remove the old front door and frame', 2.5, 0, ''], ['Hang new pre-hung fiberglass door', 6, 640, 'Insulated and trimmed'], ['Install smart lock and weatherstripping', 1.5, 185, '']], ['Pre-hung fiberglass door 36 in', 'Smart deadbolt', 'Door sweep']],
  bath: ['Plumbing', 'Shower grout is cracking and there is mold in the caulk. Also the toilet rocks.', 'bath', [['Remove old caulk and regrout the shower', 6, 85, ''], ['New caulk at the tub, sink and floor', 1.5, 24, 'Mildew resistant'], ['Reset the toilet with a new seal', 1.5, 32, '']], ['Sanded grout', 'Silicone caulk (4)', 'Wax ring']],
  gutter: ['Outdoor', 'Gutters overflow at the back corner and one section is pulling away.', 'gutter', [['Clean all gutters and flush the downspouts', 3, 10, ''], ['Rehang the loose section and seal the corners', 2.5, 64, 'Hidden hangers every 2 ft'], ['Add two downspout extensions', 1, 38, '']], ['Hidden hangers (20)', 'Gutter sealant', 'Downspout extensions (2)']],
  light: ['Electrical', 'Replace the old fixture in the den with a ceiling fan and swap three outlets that feel loose.', 'light', [['Install the ceiling fan with a fan-rated box', 2.5, 228, 'Existing switch'], ['Replace three outlets', 1.5, 24, 'Tamper resistant']], ['52 in ceiling fan with light', 'Fan-rated box', 'Outlets (3)']],
  tv: ['General', 'Mount a 65 inch TV over the console and hide the cords. Also hang four heavy mirrors.', 'tv', [['Mount the TV and hide the cords in the wall', 2.5, 118, 'Tilting mount'], ['Hang four mirrors', 1.5, 26, 'Into studs or anchors']], ['Tilting TV mount', 'In-wall cord kit', 'Heavy anchors']],
  list: ['General', 'Honey-do list before the holidays: squeaky doors, loose towel bars, a stuck window and a closet shelf.', 'general', [['Fix three squeaky or sticking doors', 1.5, 12, ''], ['Re-anchor two towel bars', 1, 14, ''], ['Free the stuck bedroom window', 1, 8, ''], ['Install a closet shelf and rod', 1.5, 62, '']], ['Closet shelf and rod', 'Toggle anchors']],
  trim: ['Carpentry', 'New baseboards for the first floor. Old ones are off already, about 160 feet.', 'general', [['Install baseboards', 9, 296, '160 lin ft, 5 1/4 in'], ['Caulk, fill and paint the trim', 6, 68, 'Two coats, semi-gloss']], ['5 1/4 in baseboard, 176 ft', 'Trim paint, 1 gal']],
};
const KINDS = Object.keys(JOBS);
const SUBS = [  // name, company, trades, area, insurance days, license days, comp, onboarding
  ['Hank Moser', 'Moser Electric', 'Electrical', '803', 210, 330, 'yes', 'approved'], ['Gina Pratt', 'Pratt Plumbing', 'Plumbing', '704', 145, 260, 'yes', 'approved'], ['Leo Vargas', 'Vargas Painting', 'Painting, Drywall', '704', 19, null, 'exempt', 'approved'], ['Dale Burch', 'Burch Decks & Fence', 'Outdoor, Carpentry', '803', 88, null, 'yes', 'approved'],
  ['Mina Cho', 'Cho Tile & Bath', 'Tile, Plumbing', '704', 301, null, 'yes', 'approved'], ['Trent Avery', 'Avery Roofing', 'Roofing, Gutters', '803', -6, 120, 'yes', 'approved'], ['Bill Stanton', 'Stanton Concrete', 'Concrete, Site work / demo', '704', 240, 190, 'yes', 'approved'], ['Sue Ling', 'Ling Flooring', 'Flooring', '704', 170, null, 'yes', 'approved'],
  ['Marco Bianchi', 'Bianchi Fire Protection', 'Fire sprinkler', '704', 26, 300, 'yes', 'approved'], ['Ted Rollins', 'Rollins Low Voltage', 'Low voltage / alarm', '704', 133, 205, 'yes', 'approved'], ['Ava Stone', 'Stone Glass & Doors', 'Doors / windows', '803', 77, null, 'yes', 'submitted'], ['Ron Kemp', 'Kemp Grading', 'Landscaping, Site work / demo', '803', null, null, null, 'sent'],
];

export function fillHome(x) {
  const { add, day, today, db, int, of, chance, phone, crew } = x, now = db.now();
  const S = db.get('settings', 1), ago = (hours) => new Date(now.getTime() - hours * 36e5).toISOString();

  // ---- subs ----
  x.subs = SUBS.map(([name, company, trades, area, ins, lic, comp, step], i) => {
    const s = add('subcontractors', { name, company, phone: phone(area), email: `${name.split(' ')[0]}@example.com`.toLowerCase(), trades, sc_registration: `SAMPLE-${200 + i}`, insurance_expires: ins == null ? null : day(ins), license_expires: lic == null ? null : day(lic), wc_expires: comp === 'yes' && ins != null ? day(ins + 30) : null, has_gl_insurance: ins != null, insurance_carrier: ins == null ? null : 'Sample Mutual', insurance_policy: ins == null ? null : `GL-${4400 + i}`,
      has_workers_comp: comp, business_type: i % 2 ? 'LLC' : 'Sole proprietor', years_in_business: 4 + i * 2, ein_last4: String(3100 + i * 71), home_address: `${120 + i * 9} Sample Trade Rd, ${area === '803' ? 'York, SC 29745' : 'Gastonia, NC 28054'}`, home_lat: (area === '803' ? 34.994 : 35.254) + i * 0.002, home_lng: (area === '803' ? -81.242 : -81.15) + i * 0.002,
      payment_method: of(['Zelle', 'Check']), emergency_name: 'Pat Example', emergency_phone: phone(area), onboarding_status: step, onboarded_at: step === 'sent' ? null : at(day(-300 + i * 9)), ...(step === 'sent' ? {} : { agreement_signer: name, agreement_signed_on: day(-300 + i * 9), agreement_sig_png: signature(name) }), created_at: at(day(-310 + i * 9)) });
    if (step !== 'sent') for (const [kind, title] of [['w9', 'Form W-9'], ['coi', 'Insurance certificate'], ...(comp === 'yes' ? [['wc', 'Workers comp certificate']] : []), ...(lic != null ? [['license', 'Trade license']] : [])]) add('sub_documents', { sub_id: s.id, kind, file_path: `demo/paper-${title}.svg`, expires_on: kind === 'coi' && ins != null ? day(ins) : null, created_at: s.created_at });
    if (step !== 'approved') add('sub_invites', { sub_id: s.id, created_at: at(day(-3)), submitted_at: step === 'submitted' ? at(day(-1)) : null });
    return s;
  });
  const [electric, plumb, painter, decks] = x.subs;

  // ---- homeowners ----
  const homes = PEOPLE.map((name, i) => {
    const [town, state, zip, lat, lng, spread] = TOWNS[(i * 3) % 10];
    const c = add('customers', { name, phone: phone(state === 'SC' ? '803' : '704'), email: `${name.replace(' ', '.')}@example.com`.toLowerCase(), contact_method: of(['Text', 'Call', 'Email']), ok_to_text: true, created_at: at(day(-700 + i * 9)) });
    const p = add('properties', { customer_id: c.id, address: `${100 + i * 17} ${STREETS[i % 10]}`, town, state, zip, lat: lat + (x.rnd() - 0.5) * 2 * spread, lng: lng + (x.rnd() - 0.5) * 2 * spread, own_rent: 'Own', home_type: 'Single family', year_built: String(1978 + (i * 7) % 44), stories: i % 3 ? '2' : '1', sqft: 1450 + (i * 137) % 1900, baths: 2 + (i % 2), half_baths: i % 2, county: state === 'SC' ? 'York' : 'Gaston',
      access_notes: of(['Driveway fits two trucks.', 'Friendly dog, please ring first.', 'Use the side gate.', null]), roof_age: `Replaced ${2012 + i % 11}`, water_heater: `Electric, ${2014 + i % 9}`, hvac: 'Heat pump, 2 zones', filter_size: '16x25x1', water_sewer: 'City water and sewer', shutoffs: 'Main water shutoff in the garage', created_at: c.created_at });
    return { c, p };
  });
  const rates = defaultRates(S);

  // One job, carried as far as `status` says. day numbers count from today.
  let photo = 0;
  const STEP = ['new', 'assigned', 'priced', 'estimate_sent', 'approved', 'scheduled', 'in_progress', 'completed', 'invoiced', 'paid', 'closed'];
  const job = (kind, home, status, o = {}) => {
    const [type, words, scene, tasks, parts] = JOBS[kind], { c, p } = homes[home % homes.length];
    const step = STEP.indexOf(status), when = o.on || today, est = o.estOn || addDays(when, -int(5, 11)), created = o.created || at(addDays(est, -int(1, 2)), `${String(int(8, 19)).padStart(2, '0')}:${int(10, 59)}`);
    const scope = step >= 1 || o.scoped ? tasks.map(([title, hours, materials, detail], i) => ({ id: `t${i + 1}`, title, detail, qty: null, unit: '', hours, materials: materials || null, priority: null })) : [];
    const partList = step >= 1 ? parts.map((item, i) => ({ id: `p${i}`, item, model: '', qty: 1 })) : [];
    const r = add('requests', { customer_id: c.id, property_id: p.id, work_types: [type], description: o.words || words, urgency: o.urgency || of(['Within a week', 'Within a month', 'Flexible']), status, source: o.source || of(['website', 'website', 'phone', 'referral', 'Google']), returning_customer: chance(0.35), property_kind: 'homeowner', client_role: 'homeowner', scope, parts: partList, answers: o.answers || {}, created_at: created, progress_pct: step >= 7 ? 100 : step === 6 ? o.pct ?? 50 : 0, work_draft: null, ...o.row });
    const log = (actor, event, detail, t) => add('activity', { request_id: r.id, actor, event, detail, created_at: t });
    log(r.source === 'website' ? 'customer' : 'owner', r.source === 'website' ? 'Request submitted' : 'Request added by office', type, created);
    const out = { r, c, p, scene };
    const pic = (path, more, t) => { photo++; return add('documents', { property_id: p.id, request_id: r.id, kind: 'photo', storage_path: `demo/${path}/${scene}-${more}-${photo}.svg`, filename: `photo-${photo}.jpg`, mime: 'image/jpeg', size_bytes: 1800000, created_at: t }); };
    if (o.photos !== 0 && (step < 9 || chance(0.5))) for (let i = 0; i < (o.photos || 2); i++) pic(`req-${r.id}`, 'before', created);
    const sub = o.sub, boss = o.who === undefined ? of(crew.slice(0, 5)) : o.who;
    let items = priceTasks(scope, S, rates, p).items;
    if (sub && step >= 1) {
      const a = out.asg = add('assignments', { request_id: r.id, sub_id: sub.id, status: step >= 2 ? 'priced' : 'viewed', message: 'Can you price this one?', viewed_at: at(est, '09:10'), priced_at: step >= 2 ? at(est, '12:20') : null, sub_days_estimate: '1 day', created_at: at(addDays(est, -1), '15:00'), ...o.asg });
      if (step >= 2) tasks.forEach(([title, hours, materials], i) => { add('sub_price_items', { assignment_id: a.id, kind: 'labor', description: title, qty: hours, unit: 'hr', unit_cost: 48, sort: i * 2, scope_ref: `t${i + 1}` }); if (materials) add('sub_price_items', { assignment_id: a.id, kind: 'material', description: `Materials: ${title}`, qty: 1, unit: 'lot', unit_cost: materials, sort: i * 2 + 1, scope_ref: `t${i + 1}` }); });
      out.cost = Math.round(tasks.reduce((t, [, h, m]) => t + h * 48 + m, 0));
      log('owner', 'Sent to sub for pricing', sub.name, a.created_at);
      if (step >= 2) log('sub', 'Sub sent a price', `${sub.name} · $${out.cost}`, a.priced_at);
    }
    if (step >= 3 || (step === 2 && !sub)) {
      const sent = step >= 3 ? (o.sentAt || at(est, '14:15')) : null, signed = step >= 4 ? (o.signedAt || at(addDays(est, int(0, 2)), '19:05')) : null;
      const e = out.est = add('estimates', { request_id: r.id, assignment_id: out.asg?.id || null, status: step >= 4 ? 'signed' : step === 3 ? (o.seen === false ? 'sent' : 'viewed') : 'draft', scope_text: words, markup_pct: 25, agreement_text: S.agreement_text, valid_until: addDays(est, 30), sent_at: sent, viewed_at: sent && o.seen !== false ? new Date(Date.parse(sent) + 5e6).toISOString() : null, signed_at: signed, created_at: at(est, '13:30') });
      items.forEach((i, k) => add('estimate_items', { estimate_id: e.id, ...i, sort: k }));
      if (sent) log('owner', 'Estimate sent', `#${e.number}`, sent);
      if (e.viewed_at) log('customer', 'Estimate opened', c.name, e.viewed_at);
      if (signed) {
        add('signatures', { estimate_id: e.id, signer_name: c.name, signature_png: step < 9 ? signature(c.name) : '', doc_snapshot: {}, doc_hash: db.hex(64), signed_at: signed });
        log('customer', 'Estimate signed', `Signed by ${c.name}`, signed);
        [['Morning', 0], ['Afternoon', 1]].forEach(([w, k]) => add('time_proposals', { estimate_id: e.id, proposed_date: nextWorkday(addDays(when, k)), window_label: w, chosen: step >= 5 && !k, created_at: signed }));
      }
    }
    if (step >= 5) {
      const start = o.start || at(when, of(['08:00', '08:30', '09:00', '13:00'])), hrs = Math.min(8, Math.ceil(tasks.reduce((t, k) => t + k[1], 0) / 2)), done = step >= 7 ? new Date(Date.parse(start) + hrs * 36e5).toISOString() : null;
      const some = step === 6 ? 1 : 0, startedAt = ago(1.2);
      const j = out.job = add('jobs', { request_id: r.id, estimate_id: out.est?.id || null, sub_id: sub?.id || null, employee_id: sub ? null : boss?.id || null, scheduled_start: start, scheduled_end: new Date(Date.parse(start) + hrs * 36e5).toISOString(), status: step >= 7 ? 'completed' : step === 6 ? 'in_progress' : 'scheduled', instructions: of(['Park in the driveway. Boot covers inside.', 'Customer works from home. Knock, do not ring.', 'Side gate is unlocked.']), completed_at: done, completion_notes: step >= 7 ? 'All done. Customer walked it with us and is happy.' : null,
        tasks: scope.map((t, i) => ({ id: t.id, title: t.title, detail: t.detail, qty: null, unit: '', done_at: step >= 7 ? done : i < some ? startedAt : null })), bring: partList.map((b) => ({ ...b, loaded: step >= 6 })), created_at: at(addDays(est, 2), '09:40'),
        ...(sub ? { sub_amount: out.cost, payout_status: step >= 9 ? 'paid' : step >= 7 ? 'submitted' : 'not_ready', payout_submitted_at: done, payout_paid_at: step >= 9 ? at(addDays(when, 4)) : null, payout_method: step >= 9 ? 'Zelle' : null } : {}) });
      log('owner', 'Work order sent', sub ? sub.name : boss ? `${boss.first_name} ${boss.last_name}` : 'Owner', j.created_at);
      if (!sub) for (const [k, e] of [boss, ...(o.helpers || [])].filter(Boolean).entries()) add('project_crew', { request_id: r.id, employee_id: e.id, name: `${e.first_name} ${e.last_name}`, role: k ? 'Helper' : 'Lead', hourly_cost: Math.round(e.pay_rate * 1.2 * 100) / 100, created_at: j.created_at });
      else add('project_crew', { request_id: r.id, sub_id: sub.id, name: sub.name, role: 'Sub', agreed_amount: out.cost, created_at: j.created_at });
      const mat = tasks.reduce((t, k) => t + k[2], 0), hours = tasks.reduce((t, k) => t + k[1], 0);
      if (step >= 6) log('employee', 'Job started', null, step === 6 ? startedAt : start);
      if (step >= 6 && !sub) {
        const cid = db.where('project_crew', { request_id: r.id })[0].id;
        if (mat) add('project_receipts', { request_id: r.id, vendor: of(['Sample Hardware', 'Sample Lumber Co.', 'Sample Home Center']), amount: Math.round(mat * (0.9 + x.rnd() * 0.2) * 100) / 100, purchased_on: when > today ? today : when, category: 'materials', paid_by: 'Company card', storage_path: step < 9 ? 'demo/paper-Store receipt.svg' : null, created_at: at(when > today ? today : when, '07:50') });
        if (step >= 7) add('daily_reports', { request_id: r.id, report_date: when, hours: [{ crew_id: cid, name: `${boss.first_name} ${boss.last_name}`, hours }], weather: of(['Clear', 'Cloudy', 'Light rain']), work_done: tasks.map((k) => k[0]).join('. ') + '.', next_steps: 'None. Job is finished.', progress_pct: 100, written_by: boss.first_name, created_at: done });
      }
      if (step < 9 || chance(0.35)) {
        const doc = (phase, t) => Object.assign(pic(`job-${j.id}`, phase, t), { job_id: j.id, phase });
        if (step >= 6) { doc('before', step >= 7 ? start : startedAt); doc('before', step >= 7 ? start : startedAt); }
        if (step >= 7) { doc('after', done); doc('after', done); }
      }
      if (step >= 7) log(sub ? 'sub' : 'employee', 'Job completed', null, done);
      if (step >= 8) {
        const sentAt = o.billed || at(addDays(when, 1) > today ? today : addDays(when, 1), '10:20'), total = items.reduce((t, i) => t + i.qty * i.unit_price, 0);
        const v = out.inv = add('invoices', { request_id: r.id, estimate_id: out.est.id, kind: 'final', status: step >= 9 ? 'paid' : o.part ? 'partial' : 'sent', due_date: addDays(sentAt.slice(0, 10), 7), sent_at: sentAt, created_at: sentAt, paid_at: step >= 9 ? at(o.paidOn || addDays(when, int(1, 6)), '12:30') : null });
        items.forEach((i, k) => add('invoice_items', { invoice_id: v.id, description: i.description, qty: i.qty, unit_price: i.unit_price, taxable: i.taxable, sort: k }));
        log('owner', 'Invoice sent', `#${v.number} · $${total.toFixed(2)}`, sentAt);
        if (step >= 9 || o.part) { add('payments', { invoice_id: v.id, amount: Math.round(total * (step >= 9 ? 1 : 0.5) * 100) / 100, method: of(['check', 'zelle', 'card', 'cash', 'check']), paid_at: v.paid_at || ago(30) }); log('customer', 'Payment received', null, v.paid_at || ago(30)); }
      }
    }
    return out;
  };

  // ---- finished work: this year and last ----
  let h = 0;
  for (let m = -23; m <= 0; m++) {
    const month = addMonths(today, m), busy = m < -11 ? 8 : 16 + [0, 2, 4, 6, 3, 5][((m % 6) + 6) % 6];
    for (let k = 0; k < busy; k++) {
      const on = nextWorkday(addDays(month, Math.floor((k * 27) / busy) + 1));
      if (on > day(-9)) continue;
      const kind = KINDS[h % KINDS.length], trade = JOBS[kind][0];
      const sub = h % 4 !== 1 ? null : trade === 'Electrical' ? electric : trade === 'Plumbing' ? plumb : trade === 'Painting' ? painter : trade === 'Outdoor' ? decks : null;
      job(kind, h * 5 + 3, chance(0.85) ? 'paid' : 'closed', { on, sub });
      h++;
    }
  }
  for (const [kind, home, d] of [['fence', 41, -40], ['deck', 17, -75], ['paint', 29, -21]]) { const j = job(kind, home, 'estimate_sent', { on: day(d), photos: 1 }); db.update('estimates', [j.est], { status: 'declined', declined_reason: 'Going to wait until spring.' }); j.r.status = 'cancelled'; }

  // ---- today's board ----
  const wd = (n) => (n === 0 ? today : workdays(today, n));
  const hours = Math.min(8, Math.max(0, (now.getTime() - Date.parse(at(today, '08:00'))) / 36e5));
  job('heater', 0, 'new', { created: ago(0.7), urgency: 'Emergency (active leak, no power, safety issue)', source: 'website', photos: 3, answers: { 'Plumbing: Is water leaking right now?': 'Yes, actively', 'Plumbing: Does the shutoff valve for it work?': 'Yes', 'Plumbing: Which fixture is it?': 'Water heater in the garage' } });
  job('tv', 1, 'new', { created: ago(4), source: 'website' });
  job('trim', 2, 'new', { created: ago(21), source: 'phone', photos: 0 });
  job('light', 3, 'assigned', { estOn: today, sub: electric, created: ago(28), asg: { visit_status: 'requested', visit_options: [{ date: wd(1), window: 'Morning (8–12)' }, { date: wd(2), window: 'Afternoon (12–4)' }], visit_note: 'I want to see the ceiling box before I price it.' } });
  const asked = job('fence', 4, 'assigned', { estOn: today, sub: decks, created: ago(33) });
  add('request_questions', { request_id: asked.r.id, assignment_id: asked.asg.id, question: 'Is there room to get a small trailer to the back yard?', scope_ref: 't1', created_at: ago(5) });
  job('bath', 5, 'assigned', { estOn: today, sub: x.subs[4], created: ago(47), asg: { visit_status: 'confirmed', visit_date: wd(1), visit_window: 'Morning (8–12)', visit_confirmed_at: ago(6), visit_options: [{ date: wd(1), window: 'Morning (8–12)' }] } });
  job('faucet', 6, 'priced', { estOn: day(-1), sub: plumb, created: ago(50) });
  job('door', 7, 'priced', { estOn: today, created: ago(30) });
  const sign = job('deck', 8, 'estimate_sent', { estOn: day(-1), created: ago(52), sentAt: ago(20) });
  job('paint', 9, 'estimate_sent', { estOn: day(-3), created: ago(100), sentAt: ago(70), seen: false }); job('gutter', 10, 'estimate_sent', { estOn: day(-6), created: ago(170), sentAt: ago(145) }); job('drywall', 11, 'estimate_sent', { estOn: today, created: ago(26), sentAt: ago(2) });
  job('door', 12, 'approved', { estOn: day(-3), created: ago(96), sentAt: ago(72), signedAt: ago(15) }); job('deck', 13, 'approved', { estOn: day(-4), created: ago(120), sentAt: ago(100), signedAt: ago(40) });
  // on site today
  const T = x.todayJob = {}, on = (j, ...who) => { for (const e of who) T[e.id] = j.r.id; return j; };
  const start = at(today, '08:00');
  const live = [
    on(job('paint', 14, 'in_progress', { on: today, start: at(workdays(today, -1), '08:00'), who: crew[3], helpers: [crew[5]], pct: 60 }), crew[3], crew[5]),
    on(job('deck', 15, 'in_progress', { on: today, start, who: crew[2], pct: 35 }), crew[2]), on(job('bath', 16, 'in_progress', { on: today, start, who: crew[4], pct: 45 }), crew[4]),
  ];
  const nate = on(job('faucet', 17, 'scheduled', { on: today, start: at(today, hours > 6 ? '16:30' : '13:00'), who: crew[0], estOn: day(-6) }), crew[0]);
  on(job('drywall', 18, 'scheduled', { on: today, start: new Date(now.getTime() + 15 * 6e4).toISOString(), who: crew[1], estOn: day(-5) }), crew[1]);
  // the rest of this week and next
  const ahead = [['light', 19, 1, '08:30', null, electric], ['tv', 20, 1, '13:00', crew[1]], ['door', 21, 2, '08:00', crew[2]], ['list', 22, 2, '09:00', crew[0]], ['gutter', 23, 3, '08:00', crew[4]], ['trim', 24, 3, '08:00', crew[2]], ['heater', 25, 4, '08:00', null, plumb], ['drywall', 26, 4, '09:00', crew[0]], ['paint', 27, 6, '08:00', crew[3]], ['fence', 28, 7, '08:00', null, decks], ['bath', 29, 8, '08:30', crew[4]]]
    .map(([kind, home, d, time, who, sub]) => job(kind, home, 'scheduled', { on: wd(d), start: at(wd(d), time), who, sub, estOn: day(-6) }));
  const mon = monday(today);   // earlier this week, so the week reads full whatever day it is
  if (weekday(today) > 1 || weekday(today) === 0) job('tv', 30, 'paid', { on: mon, paidOn: today });
  job('gutter', 31, 'completed', { on: workdays(today, -1) }); const pay = job('faucet', 32, 'completed', { on: workdays(today, -1), sub: plumb });
  const bill = job('door', 33, 'invoiced', { on: workdays(today, -2) }); job('light', 34, 'invoiced', { on: workdays(today, -4), sub: electric }); job('trim', 43, 'invoiced', { on: workdays(today, -1), billed: at(today, '00:20') }); job('deck', 35, 'invoiced', { on: workdays(today, -6), part: true }); job('fence', 36, 'invoiced', { on: day(-38) });
  for (const [kind, home, d] of [['heater', 37, 1], ['drywall', 38, 2], ['bath', 39, 3], ['paint', 40, 5], ['list', 42, 6]]) { const j = job(kind, home, 'paid', { on: workdays(today, -d), paidOn: d < 3 ? today : workdays(today, -d + 2) }); add('review_requests', { request_id: j.r.id, customer_id: j.c.id, name: j.c.name, phone: j.c.phone, ok_to_text: true, due_at: d > 3 ? ago(20) : ago(1), status: d > 3 ? 'sent' : 'pending', sent_at: d > 3 ? ago(19) : null, method: d > 3 ? 'email' : null }); }

  // project details on the jobs under way
  live.forEach(({ r, scene }, i) => {
    const kind = ['paint', 'deck', 'bath'][i];
    JOBS[kind][4].forEach((item, k) => add('project_materials', { request_id: r.id, item, qty: 1 + k, unit: 'ea', unit_cost: [48, 22, 14][k] || 12, supplier: 'Sample Home Center', status: ['installed', 'on_site', 'ordered'][k] || 'needed', sort: k }));
    add('change_orders', { request_id: r.id, number: 1, title: ['Paint the hallway ceiling too', 'Add a gate at the stairs', 'Replace the shower valve trim'][i], description: 'Asked for while we were there.', amount: [210, 340, 165][i], status: i === 2 ? 'pending' : 'approved', approved_by: i === 2 ? null : db.get('customers', r.customer_id).name, decided_at: i === 2 ? null : ago(18) });
    add('project_photos', { request_id: r.id, storage_path: `demo/${scene}-before-x${i}.svg`, caption: 'Before we started', taken_on: today }); add('project_photos', { request_id: r.id, storage_path: `demo/${scene}-after-x${i}.svg`, caption: 'First section finished', taken_on: today });
    const lead = db.where('project_crew', { request_id: r.id });
    add('daily_reports', { request_id: r.id, report_date: workdays(today, -1), hours: lead.map((c) => ({ crew_id: c.id, name: c.name, hours: 7.5 })), weather: 'Clear, 58°F', work_done: ['Masked both bedrooms, filled holes and cut in the first coat.', 'Pulled the soft boards and checked the joists. Joists are good.', 'Removed all the old caulk and let the shower dry.'][i], next_steps: ['Second coat, then the hallway.', 'New boards, then the railing.', 'Regrout, then reset the toilet.'][i], progress_pct: [40, 20, 25][i], written_by: lead[0].name });
    add('project_documents', { request_id: r.id, kind: 'contract', name: 'Signed estimate', storage_path: 'demo/paper-Signed estimate.svg', file_name: 'signed-estimate.pdf', mime_type: 'image/svg+xml', size_bytes: 184000 });
  });
  x.checkOut('Airless paint sprayer', live[0].r, crew[3], 1, 4); x.checkOut('Miter saw', live[1].r, crew[2], 1, 6); x.checkOut('Pipe press tool', nate.r, crew[0], 0, 2); x.checkOut('Drain machine', bill.r, crew[4], 9, 2, true); x.checkOut('Table saw', ahead[2].r, crew[2], 3, 2);
  x.logMiles([...live, nate, bill, pay].map((j) => j.r));

  // ---- accounts: a homeowner, a landlord, two realtors ----
  const account = (role, name, more = {}) => { const user_id = db.uuid(), email = `${name.replace(' ', '.')}@example.com`.toLowerCase(); add('profiles', { user_id, email, full_name: name, phone: phone('803'), role, created_at: at(day(-190)), ...more }); add('demo_logins', { email, provider: 'google', created_at: at(day(-190)), last_sign_in_at: ago(30) }); return { user_id, email, name }; };
  const mine = homes[8];
  const homeowner = account('customer', mine.c.name, { customer_id: mine.c.id, phone: mine.c.phone });
  job('faucet', 8, 'paid', { on: day(-160) }); job('light', 8, 'paid', { on: day(-300) }); job('drywall', 8, 'scheduled', { on: wd(5), start: at(wd(5), '09:00'), who: crew[1], estOn: day(-9) });
  Object.assign(mine.p, { nickname: 'Lake house', features: 'Deck, dock, crawlspace', paint_colors: [{ room: 'Living room', brand: 'Sample Paints', color: 'Morning Fog', sheen: 'Eggshell' }, { room: 'Trim', brand: 'Sample Paints', color: 'Bright White', sheen: 'Semi-gloss' }], appliances: [{ item: 'Refrigerator', brand: 'Whirlpool', model: 'WRS325', year: '2021' }, { item: 'Dishwasher', brand: 'Bosch', model: '300 Series', year: '2022' }, { item: 'Water heater', brand: 'Rheem', model: 'XE50', year: '2019' }] });
  for (const [slug, title, frequency, mode, due] of [['home-change-the-hvac-air-filter', 'Change the HVAC air filter', 'monthly', 'remind', 6], ['home-clean-gutters-and-downspouts', 'Clean gutters and downspouts', 'fall', 'we_do_it', 21], ['home-test-smoke-and-co-alarms', 'Test smoke and CO alarms', 'monthly', 'remind', 12], ['home-check-the-deck-and-railings', 'Check the deck and railings', 'spring', 'we_do_it', 80]]) add('maintenance_plan_items', { property_id: mine.p.id, task_slug: slug, title, frequency, mode, next_due: day(due) });
  for (const [kind, title] of [['warranty', 'Water heater warranty'], ['manual', 'Dishwasher manual'], ['receipt', 'Roof receipt']]) add('documents', { property_id: mine.p.id, kind, storage_path: `demo/paper-${title}.svg`, filename: `${title}.pdf`, mime: 'image/svg+xml', size_bytes: 220000, created_at: at(day(-120)) });

  const place = (c, address, [town, state, zip, lat, lng], more) => add('properties', { customer_id: c.id, address, town, state, zip, lat: lat + (x.rnd() - 0.5) * 0.01, lng: lng + (x.rnd() - 0.5) * 0.01, home_type: 'Single family', year_built: '1996', ...more });
  const boss = add('customers', { name: 'Harbor Rentals', phone: phone('803'), email: 'carla.jensen@example.com', contact_method: 'Email', created_at: at(day(-220)) });
  const landlord = account('landlord', 'Carla Jensen', { customer_id: boss.id, brokerage: 'Harbor Rentals' });
  const rentals = [['14 Sample Oak St, Unit A', 'Oak St, Unit A', 'Jordan Miles'], ['14 Sample Oak St, Unit B', 'Oak St, Unit B', 'Tara Quinn'], ['208 Sample Birch Ln', 'Birch Lane house', 'The Lopez family']].map(([address, nickname, tenant], i) => place(boss, address, TOWNS[i ? 4 : 1], { nickname, tenant_name: tenant, tenant_phone: phone('803'), own_rent: 'Rental (landlord account)' }));
  homes.push(...rentals.map((p) => ({ c: boss, p })));
  const n = homes.length;
  const tenantAsk = { source: 'tenant link', row: { client_role: 'landlord' } };
  job('bath', n - 3, 'new', { created: ago(9), words: 'Tenant: the toilet rocks and water shows up around the base.', ...tenantAsk }); job('faucet', n - 2, 'estimate_sent', { estOn: day(-2), created: ago(75), sentAt: ago(44), ...tenantAsk }); job('door', n - 1, 'paid', { on: day(-52), ...tenantAsk }); job('gutter', n - 1, 'invoiced', { on: workdays(today, -3), ...tenantAsk });

  const realtor = account('realtor', 'Simone Hart', { brokerage: 'Sample Lakeside Realty', license_no: 'SC-000123' }); const other = account('realtor', 'Jeff Lyle', { brokerage: 'Sample Key Homes', license_no: 'NC-000456' });
  account('realtor', 'Brooke Adler', { brokerage: 'Sample Coastal Group', status: 'pending', created_at: ago(8) });
  add('realtor_invites', { email: 'realtor.friend@example.com', name: 'Dana Moss', brokerage: 'Sample Homes', created_at: at(day(-4)) });
  const deal = (who, name, address, town, closing, due) => { const c = add('customers', { name, phone: phone('704'), email: `${name.replace(' ', '.')}@example.com`.toLowerCase(), realtor_user_id: who.user_id }); return { c, p: place(c, address, town, { realtor_user_id: who.user_id, client_side: 'buyer', closing_date: day(closing), repair_deadline: day(due) }) }; };
  const deals = [deal(realtor, 'Nina Prescott', '61 Sample Bluff Dr', TOWNS[0], 24, 13), deal(realtor, 'Sam Whitlow', '330 Sample Fern Ct', TOWNS[3], 31, 20), deal(realtor, 'Ivy Coleman', '9 Sample Willow Bend', TOWNS[6], 9, 3), deal(other, 'Drew Hanley', '118 Sample Station Rd', TOWNS[7], 38, 26)];
  homes.push(...deals);
  const done = job('list', n + 2, 'scheduled', { on: wd(3), start: at(wd(3), '08:00'), who: crew[0], estOn: day(-5), source: 'realtor portal', row: { realtor_user_id: realtor.user_id, client_role: 'realtor_client' } });
  const item = (title, location, trade, priority, hrs, materials, more = {}) => ({ title, location, trade, priority, labor_hours: hrs, materials, description: more.d || `The inspector noted this during the visit.`, scope_of_work: more.s || `${title}. Test, clean up and take a finished photo.`, priority_reason: { 1: 'Safety hazard', 2: 'Can cause damage soon', 3: 'Needs repair before closing', 4: 'Wear and upkeep', 5: 'Cosmetic' }[priority], code_refs: [], price_low: Math.round((hrs * 85 + materials.reduce((t, m) => t + m.qty * m.unit_cost * 1.2, 0)) * 0.9), price_high: Math.round((hrs * 85 + materials.reduce((t, m) => t + m.qty * m.unit_cost * 1.2, 0)) * 1.25), licensed_trade_required: !!more.lic, permit_likely: !!more.permit, include: !more.lic && priority < 5, source_page: more.page || 12, notes: more.n || null });
  const work = [item('Add missing GFCI protection at the kitchen counter', 'Kitchen', 'Electrical', 1, 1.5, [{ item: 'GFCI outlet', qty: 2, unit_cost: 24 }], { page: 18, d: 'Two outlets near the sink did not trip when tested.' }), item('Secure the loose deck railing', 'Back deck', 'Carpentry', 1, 3, [{ item: 'Structural screws, box', qty: 1, unit_cost: 32 }, { item: '4x4 post', qty: 2, unit_cost: 19 }], { page: 9 }),
    item('Replace the double-tapped breaker', 'Garage panel', 'Electrical', 2, 1.5, [], { lic: true, page: 21, n: 'Panel work goes to our licensed electrician.' }), item('Repair the leaking trap under the hall sink', 'Hall bath', 'Plumbing', 2, 1, [{ item: 'P-trap kit', qty: 1, unit_cost: 14 }], { page: 24 }), item('Extend two downspouts away from the foundation', 'Exterior', 'Outdoor', 3, 1, [{ item: 'Downspout extension', qty: 2, unit_cost: 18 }], { page: 7 }),
    item('Replace four damaged window screens', 'Upstairs', 'Doors / windows', 4, 2, [{ item: 'Screen kit', qty: 4, unit_cost: 16 }], { page: 30 }), item('Caulk the tub and shower surround', 'Primary bath', 'Plumbing', 3, 1.5, [{ item: 'Silicone caulk', qty: 2, unit_cost: 9 }], { page: 26 }), item('Touch up paint in the hallway', 'Hallway', 'Painting', 5, 2, [{ item: 'Interior paint, quart', qty: 1, unit_cost: 22 }], { page: 33 })];
  const inspection = (d, status, hrs, more = {}) => { const doc = add('documents', { property_id: d.p.id, kind: 'inspection', storage_path: 'demo/paper-Home inspection report.svg', filename: 'Inspection report.pdf', mime: 'image/svg+xml', size_bytes: 4200000, created_at: ago(hrs) }); return add('inspections', { property_id: d.p.id, requested_by: d.p.realtor_user_id, report_document_id: doc.id, status, notes: 'Buyer wants the safety items done before closing.', created_at: ago(hrs), ...more }); };
  const ai = { ai_summary: 'Eight repairs found in the report. Two are safety items to handle first, one needs a licensed electrician, and the rest are normal upkeep for a home this age.', ai_items: { items: work, not_covered: ['Roof near the end of its life: get a roofer to look', 'Radon test was not done'], scope_summary: 'Safety items first, then water, then upkeep.', legal_notes: [], state: 'SC' } };
  inspection(deals[0], 'ready', 5, ai); inspection(deals[1], 'uploaded', 0.4); inspection(deals[3], 'ready', 26, structuredClone(ai)); inspection(deals[2], 'converted', 130, { ...structuredClone(ai), request_id: done.r.id, estimate_id: done.est.id });

  x.homes = homes;
  Object.assign(x, { links: {
    track: `#/track/${sign.r.track_token}`, estimate: `#/e/${sign.est.token}`, invoice: `#/i/${bill.inv.token}`, coming: `#/track/${nate.r.track_token}`, tenant: `#/t/${rentals[0].tenant_token}`,
    price: `#/s/${asked.asg.token}`, sub: `#/sub/${decks.portal_token}`, order: `#/w/${ahead[9].job.token}`, crewOrder: `#/w/${nate.job.token}`, invite: `#/subjoin/${db.all('sub_invites')[1].token}`,
  } });
  db.links = x.links;
  return { homeowner, landlord, realtor };
}
