// Fills the demo's pretend database. Every person, address, phone number and price is made up (555 numbers and
// example.com emails), and every date is counted from today, so the demo always looks like a normal working day.
import { randomFrom } from './db.js';
import { addDays, at } from './when.js';
import { DEFAULT_AGREEMENT } from './agreement.js';
import { fillTeam, fillPayroll } from './data_team.js';
import { fillHome } from './data_home.js';
import { fillBig } from './data_big.js';
import { fillAssets } from './data_assets.js';
import { fillOffice } from './data_office.js';

export function fillDemo(db) {
  const rnd = randomFrom(4242), today = db.today();
  const x = {
    db, rnd, today, day: (n) => addDays(today, n), at,
    int: (a, b) => a + Math.floor(rnd() * (b - a + 1)), of: (list) => list[Math.floor(rnd() * list.length)], chance: (n) => rnd() < n,
    round: (n, to = 1) => Math.round(n / to) * to, add: (table, row) => db.insert(table, row),
    phone: (() => { let n = 100; return (area = '803') => { n = n >= 199 ? 100 : n + 1; return `(${area}) 555-0${n}`; }; })(),
  };
  Object.assign(db.tables, {
    settings: [{ id: 1, business_name: 'Running With Tools Handyman', business_phone: '(803) 555-0100', business_email: 'office@example.com', service_area: 'Lake Wylie, Clover, York, Belmont, Fort Mill, Rock Hill and Charlotte',
      default_markup_pct: 25, tax_rate_pct: 0, default_deposit_pct: 0, estimate_valid_days: 30, agreement_text: DEFAULT_AGREEMENT, commercial_agreement_text: null, payment_instructions: 'Pay by check, Zelle or cash. Card payments can be turned on in Settings.',
      app_url: '', maps_api_key: '', hourly_rate: 85, trip_charge: 45, min_charge: 145, material_markup_pct: 20, ai_pricing_notes: '', google_review_url: 'https://example.com/review', review_delay_hours: 24, review_requests_on: true, records_nc: false,
      shop_address: '100 Sample Shop Rd, Lake Wylie, SC 29710', shop_lat: 35.1085, shop_lng: -81.0725, drive_cost_per_mile: 0.7, bill_drive_time: false, labor_cost_hourly: 34 }],
    payroll_settings: [{ id: 1, workweek_starts: 1, sc_sui_rate: 1.06, nc_sui_rate: 1, payroll_service: '', geofence_feet: 500, auto_lunch_minutes: 30 }],
    asset_settings: [{ id: 1, mileage_rate: 0.725, mileage_rate_note: 'IRS 2026 business rate' }],
  });
  const people = fillTeam(x);
  fillAssets(x);
  Object.assign(people, fillHome(x));
  fillBig(x);
  fillPayroll(x);
  fillOffice(x);
  x.people = people;
  return people;
}
