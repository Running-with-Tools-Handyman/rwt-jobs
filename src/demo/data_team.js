// The team: office, handyman crew and the commercial trades, with their papers, trainings, hours and pay.
import { addDays, at, monday, weekday } from './when.js';
import { computeStub, periodFor } from '../payroll_calc.js';
import { signature } from './pictures.js';
import { after } from './rpc.js';

export const trainingId = (sort) => `7a100000-0000-4000-a000-${String(sort).padStart(8, '0')}0000`;
export const TRADE_CREWS = [   // trade, people, crews, job title, lead pay, starting pay, share of a contract, work
  ['Framing', 8, 4, 'Framer', 34, 22, 22, 'Walls and ceilings'], ['Plumbing', 10, 5, 'Plumber', 42, 27, 18, 'Rough-in and fixtures'], ['Electrical', 8, 4, 'Electrician', 44, 28, 20, 'Rough-in and trim'],
  ['HVAC', 6, 3, 'HVAC technician', 41, 27, 17, 'Ductwork and units'], ['Drywall', 9, 4, 'Drywall installer', 32, 21, 9, 'Hang and finish'], ['Painting', 9, 4, 'Painter', 30, 20, 6, 'Prime and two coats'],
];
const FIRST = 'Marcus Luis Derek Andre Tyler Carlos Kevin Jamal Brian Miguel Travis Hector Sean Dante Corey Javier Wade Omar Trevor Isaac Nolan Rafael Grant Darnell Eli Victor Shane Mateo Clint Reggie Alicia Joel Preston Hugo Tasha Dale Felipe Kendra Ross Emilio Curtis Bianca Leon Garrett Rosa Malik Theo Diego Holly Simon'.split(' ');
const LAST = 'Bennett Ortega Whitlock Pruitt Navarro Holloway Gaines Mercado Sutter Dillard Fuentes Kessler Rankin Beltran Mabry Oakes Trujillo Landry Vickers Solis Hargrove Pennington Cano Stroud Mayfield Quintero Beasley Lockhart Zamora Crowder Ivey Montoya Tatum Rhyne Escobar Weddington Farris Delgado Honeycutt Rosales Teague Marquez Bratton Yarbrough Camacho Dupree Hollis Paredes Lattimore Voss'.split(' ');
const CREW = [   // the handyman side
  ['Nate', 'Bell', 'Lead technician', 31], ['Tina', 'Alvarez', 'Handyman technician', 26], ['Ray', 'Coleman', 'Carpenter', 29], ['Josh', 'Whitfield', 'Painter', 24], ['Devin', 'Simmons', 'Handyman technician', 25], ['Kayla', 'Norris', 'Apprentice', 18],
];
const STREETS = ['Sample Oak Ave', 'Sample Mill Rd', 'Sample Harbor Dr', 'Sample Church St', 'Sample Ridge Ln'];

export function fillTeam(x) {
  const { add, day, of, phone } = x;
  const person = (first, last, title, rate, more = {}, k = 0) => {
    const nc = more.work_state === 'both' || more.work_state === 'NC';
    return add('employees', { first_name: first, last_name: last, email: `${first}.${last}@example.com`.toLowerCase(), phone: phone('704'), address: `${100 + k * 7} ${STREETS[k % 5]}, ${nc ? 'Charlotte, NC 28273' : 'Clover, SC 29710'}`,
      birth_date: `${1968 + (k * 7) % 34}-${String(1 + (k * 5) % 12).padStart(2, '0')}-${String(1 + (k * 11) % 27).padStart(2, '0')}`, ssn_last4: String(1000 + (k * 379) % 8999), job_title: title, hire_date: day(-430 - (k * 97) % 1300), work_state: 'SC', pay_type: 'hourly', pay_rate: rate, pay_schedule: 'biweekly',
      withholding_state: nc ? 'NC' : 'SC', w4_filing_status: of(['single', 'married', 'married', 'head']), w4_dependents: of([0, 0, 2000, 4000]), emergency_name: `${of(['Pat', 'Robin', 'Jamie', 'Chris', 'Morgan'])} ${last}`, emergency_relation: of(['Spouse', 'Parent', 'Sibling']), emergency_phone: phone('803'),
      drivers_license_state: nc ? 'NC' : 'SC', drivers_license_no: `S${10000000 + k * 7919}`, drivers_license_expires: day(200 + (k * 53) % 1500), handbook_signed_on: day(-200 - (k * 13) % 150), everify_case_no: `2026${100000 + k * 311}`, everify_done_on: day(-425 - (k * 97) % 1300), new_hire_reported_on: day(-420 - (k * 97) % 1300), onboarded_at: at(day(-428)), created_at: at(day(-430 - (k * 97) % 1300)), ...more });
  };
  const owner = person('Alex', 'Carter', 'Owner', 2600, { pay_type: 'salary', pay_rate: 98000, overtime_exempt: true, dashboard_access: 'office_hr', drives_company_vehicle: true, hire_date: day(-2200) }, 1);
  const manager = person('Dana', 'Whitaker', 'Office manager', 0, { pay_type: 'salary', pay_rate: 58000, overtime_exempt: true, dashboard_access: 'office_hr' }, 2);
  const estimator = person('Priya', 'Shah', 'Estimator', 0, { pay_type: 'salary', pay_rate: 71000, overtime_exempt: true, dashboard_access: 'office', work_state: 'both' }, 3);
  x.crew = CREW.map(([f, l, t, r], i) => person(f, l, t, r, { drives_company_vehicle: i < 4 }, 4 + i));
  x.crew[5].training_lang = 'en';
  let k = 0;
  x.trades = TRADE_CREWS.map(([trade, size, crews, title, lead, start]) => ({ trade, crews: Array.from({ length: crews }, () => []), size, title }));
  TRADE_CREWS.forEach(([, size, crews, title, lead, start], t) => {
    for (let i = 0; i < size; i++) {
      const boss = i < crews, one = title === 'HVAC technician' ? title : title.toLowerCase();
      const e = person(FIRST[k], LAST[k], boss ? `Lead ${one}` : title, boss ? lead : start + (k * 3) % 7, { work_state: 'both', drives_company_vehicle: boss, training_lang: k % 9 === 5 ? 'es' : 'en' }, 12 + k);
      x.trades[t].crews[i % crews].push(e); k++;
    }
  });
  const leave = x.trades[4].crews[0][2] || x.trades[4].crews[0][1];
  leave.status = 'on_leave'; leave.notes = 'Out for knee surgery. Expected back next month.';
  const gone = person('Cody', 'Blanton', 'Handyman technician', 23, { status: 'terminated', end_date: day(-61), end_reason: 'Moved out of state', dashboard_access: 'none' }, 70);
  person('Owen', 'Marsh', 'Handyman technician', 25, { status: 'candidate', hire_date: day(9), handbook_signed_on: null, onboarded_at: null, everify_case_no: null, everify_done_on: null, new_hire_reported_on: null, ssn_last4: null, birth_date: null, notes: 'Second interview went well. Starts after the holidays.' }, 71);
  const fresh = person('Lena', 'Ortiz', 'Apprentice', 18, { hire_date: day(-6), handbook_signed_on: null, new_hire_reported_on: null, created_at: at(day(-12)) }, 72);
  add('employee_invites', { employee_id: fresh.id, token: 'a1'.repeat(24), created_at: at(day(-12)) });
  x.fresh = fresh;
  const team = x.team = x.db.all('employees').filter((e) => ['active', 'on_leave'].includes(e.status));
  x.working = team.filter((e) => e.status === 'active');

  for (const e of [owner, manager, estimator]) add('admin_emails', { email: e.email });
  for (const e of [owner, manager]) add('hr_admin_emails', { email: e.email });
  x.working.filter((e, i) => i < 9 || i % 3).forEach((e, i) => add('demo_logins', { email: e.email, provider: i % 2 ? 'google' : 'email', created_at: at(day(-300 + i * 3)), last_sign_in_at: at(day(-(i % 6)), `${String(6 + (i % 3)).padStart(2, '0')}:${String((i * 7) % 60).padStart(2, '0')}`) }));

  // papers
  for (const [i, e] of [...team, gone].entries()) {
    if (e === fresh) { for (const kind of ['w4', 'dl_front']) add('employee_documents', { employee_id: e.id, kind, file_path: `demo/paper-${kind === 'w4' ? 'Form W-4' : "Driver's license"}.svg`, signed_on: day(-6) }); continue; }
    const papers = [['w4', 'Form W-4'], ['state_w4', 'State withholding form'], ['i9', 'Form I-9'], ['everify', 'E-Verify confirmation'], ['handbook_ack', 'Handbook acknowledgment'], ['direct_deposit', 'Direct deposit form'], ...(e.drives_company_vehicle ? [['drivers_license', "Driver's license copy"]] : [])];
    for (const [kind, title] of papers) {
      if (i % 19 === 7 && kind === 'state_w4') continue;
      add('employee_documents', { employee_id: e.id, kind, title: kind === 'handbook_ack' ? 'Signed in the app' : null, file_path: kind === 'handbook_ack' ? null : `demo/paper-${title}.svg`, signed_on: e.hire_date > day(-430) ? e.hire_date : day(-400 + i),
        expires_on: kind === 'drivers_license' ? (i === 5 ? day(18) : e.drivers_license_expires) : null, ...(kind === 'handbook_ack' && i < 12 ? { signer_name: `${e.first_name} ${e.last_name}`, signature_png: signature(`${e.first_name} ${e.last_name}`) } : {}) });
    }
  }

  // trainings: everyone has the first eight, some finished a while ago, some due now
  for (const [i, e] of team.entries()) {
    for (let s = 1; s <= 8; s++) {
      const done = e === fresh ? s < 2 : e === x.crew[0] ? s < 6 : !((i + s) % 11 === 0 || (s === 8 && i % 4 === 1)), on = day(-30 - ((i * 17 + s * 29) % 300)), score = of([80, 90, 90, 100, 100]);
      const r = add('training_records', { employee_id: e.id, training_id: trainingId(s), assigned_on: done ? addDays(on, -10) : day(-14), due_on: done ? addDays(on, 4) : day(s === 8 ? 12 : i % 5 === 2 ? -3 : 7), created_at: at(done ? addDays(on, -10) : day(-14)),
        ...(done ? { completed_on: on, expires_on: addDays(on, 365), test_passed_on: on, best_score: score, trainer: 'Alex Carter', signoff_name: 'Alex Carter', signoff_png: signature('Alex Carter') } : {}) });
      if (done) add('training_attempts', { record_id: r.id, employee_id: e.id, training_id: r.training_id, correct: score / 10, total: 10, score, passed: true, answers: {}, taken_at: at(on, '15:10'), lang: e.training_lang, acknowledged: true });
    }
  }
  const asks = x.db.where('training_records', { employee_id: x.crew[1].id });
  add('training_asks', { record_id: asks[1].id, employee_id: x.crew[1].id, training_id: asks[1].training_id, question: 'Do I need to tie off on a one-story porch roof?', asked_at: at(day(-1), '16:40') });
  add('training_asks', { record_id: asks[2].id, employee_id: x.crew[1].id, training_id: asks[2].training_id, question: 'Who do I call if the ladder on the truck is damaged?', asked_at: at(day(-9), '12:05'), answer: 'Tag it, leave it on the truck and call the office. We will bring you another one the same day.', answered_by: 'Dana Whitaker', answered_at: at(day(-9), '13:20') });

  // time off
  const off = (e, a, b, kind, hours, status, note) => add('time_off_requests', { employee_id: e.id, starts: day(a), ends: day(b), kind, hours, status, note, created_at: at(day(Math.min(a - 14, -2))), decided_at: status === 'pending' ? null : at(day(Math.min(a - 12, -1))) });
  off(x.crew[0], 24, 28, 'vacation', 40, 'pending', 'Family trip'); off(x.crew[2], 9, 10, 'personal', 16, 'approved', 'Moving house'); off(x.trades[1].crews[0][0], 16, 20, 'vacation', 40, 'pending', 'Beach week');
  off(x.trades[2].crews[1][0], 3, 3, 'sick', 8, 'approved', 'Doctor visit'); off(x.crew[0], -70, -69, 'vacation', 16, 'approved', null); off(x.trades[0].crews[2][1], -20, -20, 'unpaid', 0, 'approved', 'Car trouble');
  off(leave, -21, 20, 'unpaid', 0, 'approved', 'Knee surgery');

  // the handbook
  const book = [['Welcome', 'Welcome to Running With Tools. We fix homes and build out commercial spaces, and we treat every customer like a neighbor.'], ['Hours, timekeeping and pay', 'Normal hours are 7:30 AM to 4:00 PM, Monday to Friday.\n\n- Tap "On my way" before you drive, then clock in at the job.\n- Overtime is paid after 40 hours in a week.\n- Pay day is every other Friday.'],
    ["Conduct in customers' homes", '- Wear the company shirt. Boot covers inside.\n- Call ahead if you will be more than 10 minutes late.\n- Take a photo before you start and after you finish.\n- Leave the place cleaner than you found it.'], ['Safety', 'Safety comes before speed. Anyone can stop a job that looks unsafe.\n\n- Report every injury the same day.\n- Hard hat, eye protection and boots on every commercial site.'],
    ['Vehicles, tools and phones', '- Company trucks go home with their assigned driver only.\n- No phone in your hand while driving.\n- Check big tools in and out under Assets.'], ['Time off and leave', 'Ask for vacation at least two weeks ahead, in the app. Full-time employees earn 80 hours a year.'], ['Acknowledgment', 'I received this handbook, I will read it, and I will ask about anything that is not clear.']];
  book.forEach(([title, body], i) => add('handbook_sections', { sort: i + 1, title, body, updated_at: at(day(-240)) }));

  const me = (e) => ({ email: e.email, name: `${e.first_name} ${e.last_name}`, user_id: x.db.uuid() });
  return { owner: me(owner), crew: me(x.crew[0]) };
}

// Hours and pay runs. Runs after the jobs exist, so shifts can point at real jobs.
export function fillPayroll(x) {
  const { add, day, today, int, db, chance } = x;
  const now = db.now().getTime(), workday = ![0, 6].includes(weekday(today));
  const jobFor = {};                                    // who is on what, for the shifts
  for (const c of db.all('project_crew')) if (c.employee_id && ['scheduled', 'in_progress'].includes(db.get('requests', c.request_id).status)) (jobFor[c.employee_id] ||= []).push(c.request_id);
  const spot = (rid) => { const p = db.get('properties', db.get('requests', rid)?.property_id); return p ? [p.lat + 0.0002, p.lng - 0.0001] : [null, null]; };
  const hourly = x.working.filter((e) => e.pay_type === 'hourly');
  const week0 = monday(today);
  for (const [i, e] of hourly.entries()) {
    const jobs = jobFor[e.id] || [];
    for (let d = addDays(week0, -28); d < today; d = addDays(d, 1)) {
      if ([0, 6].includes(weekday(d)) || d < e.hire_date || (i + weekday(d) * 7) % 41 === 0) continue;
      const rid = jobs.length ? jobs[(weekday(d) + i) % jobs.length] : null, hrs = 8 + (i % 6 === 2 ? 0.75 : 0) + int(0, 2) / 4;
      if (d < addDays(week0, -7)) { add('time_entries', { employee_id: e.id, work_date: d, hours: hrs, request_id: rid, source: 'clock', created_at: at(d, '16:30') }); continue; }
      const long = i === 3 && weekday(d) === 3, far = i === 8 && weekday(d) === 2, [lat, lng] = spot(rid);
      const start = at(d, `07:${String(10 + int(0, 30)).padStart(2, '0')}`);
      const p = add('time_punches', { employee_id: e.id, request_id: rid, clock_in: start, clock_out: new Date(Date.parse(start) + (hrs + 0.5 + (long ? 3 : 0)) * 36e5).toISOString(), in_lat: lat && lat + (far ? 0.012 : 0), in_lng: lng, out_lat: lat, out_lng: lng, in_feet: far ? 4370 : int(20, 220), out_feet: int(20, 240),
        far_reason: far ? 'Picked up material on the way' : null, reviewed_at: long || far || d >= addDays(today, -2) ? null : at(addDays(d, 1), '08:30'), created_at: start });
      after(db, 'time_punches', 'insert', p, null);
    }
    const lastWeek = addDays(week0, -7), total = db.where('time_entries', { employee_id: e.id }).filter((t) => t.work_date >= lastWeek && t.work_date < week0).reduce((a, t) => a + t.hours, 0);
    if (total && i % 8 !== 5) add('hours_signoffs', { employee_id: e.id, week_start: lastWeek, hours: Math.round(total * 100) / 100, agrees: i !== 11, note: i === 11 ? 'Friday is short an hour. I stayed to finish the wall.' : null, signed_at: at(addDays(lastWeek, 4), '17:05') });
  }
  // right now: most of the crew is on the clock, two are driving. (On a weekend, only the handyman crew.)
  const started = Math.min(now - 40 * 6e4, Math.max(Date.parse(at(today, '07:32')), now - 7 * 36e5));
  const onNow = hourly.filter((e) => x.crew.includes(e) || (workday && x.onSite?.has(e.id)));
  for (const [i, e] of onNow.entries()) {
    const rid = x.todayJob?.[e.id] || (jobFor[e.id] || [])[0];
    if (!rid) continue;
    const [lat, lng] = spot(rid), job = db.where('jobs', { request_id: rid })[0];
    if (e === x.crew[0] || e === x.crew[1]) {           // these two are on the way
      if (e === x.crew[1]) add('on_my_way', { employee_id: e.id, request_id: rid, job_id: job?.id || null, eta_minutes: 20, sent_at: new Date(now - 6 * 6e4).toISOString(), eta_at: new Date(now + 14 * 6e4).toISOString(), lat: lat + 0.03, lng: lng + 0.02 });
      continue;
    }
    if (e === x.crew[5]) continue;
    const inAt = new Date(started + (i % 7) * 3 * 6e4).toISOString();
    if (job) add('on_my_way', { employee_id: e.id, request_id: rid, job_id: job.id, eta_minutes: 15, sent_at: new Date(Date.parse(inAt) - 16 * 6e4).toISOString(), eta_at: inAt, arrived_at: inAt, lat, lng });
    add('time_punches', { employee_id: e.id, request_id: rid, clock_in: inAt, in_lat: lat, in_lng: lng, in_feet: int(20, 200), created_at: inAt });
  }
  // two-week pay runs for the past year
  const ytd = {}, runs = [];
  for (let d = day(-364); ;) {
    const p = periodFor(d, 'biweekly');
    if (p.end >= today) break;
    runs.push(p); d = addDays(p.end, 1);
  }
  for (const [n, p] of runs.entries()) {
    const pay = addDays(p.end, 5), last = n === runs.length - 1, paid = pay <= today && !last;
    const run = add('pay_runs', { period_start: p.start, period_end: p.end, pay_date: pay, status: paid ? 'paid' : 'approved', created_at: at(addDays(p.end, 1)), approved_at: at(addDays(p.end, 2)), paid_at: paid ? at(pay) : null });
    for (const e of x.team) {
      if (e.hire_date > p.start || (e.status === 'on_leave' && p.end > day(-21))) continue;
      const key = e.id + pay.slice(0, 4);
      const overtime_hours = e.pay_type === 'hourly' && chance(0.3) ? int(1, 9) : 0;
      const stub = computeStub(e, { regular_hours: 80, overtime_hours, pto_hours: 0, bonus: pay.slice(5, 7) === '12' && pay.slice(8) < '15' ? 150 : 0, reimbursement: 0, other_deduction: 0 }, ytd[key] || 0, pay, { sc_sui_rate: 1.06, nc_sui_rate: 1 });
      ytd[key] = (ytd[key] || 0) + stub.gross;
      add('pay_stubs', { pay_run_id: run.id, employee_id: e.id, employee_name: `${e.first_name} ${e.last_name}`, ...stub, check_no: paid ? 'Direct deposit' : null, created_at: run.created_at });
    }
  }
}
