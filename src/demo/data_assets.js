// Trucks, equipment and big tools: what they cost, who has them, what is due, and miles driven.
import { at } from './when.js';

const ASSETS = [  // kind, name, category, make, model, year, bought days ago, cost, years, meter, reading, day rate, picture
  ['vehicle', 'Truck 1', 'Pickup', 'Ford', 'F-150', 2022, 1180, 41200, 5, 'miles', 58420, 65, 'truck'], ['vehicle', 'Truck 2', 'Pickup', 'Chevrolet', 'Silverado 1500', 2021, 1420, 38600, 5, 'miles', 71255, 65, 'truck'],
  ['vehicle', 'Van 1', 'Cargo van', 'Ford', 'Transit 250', 2023, 820, 46900, 5, 'miles', 39880, 75, 'truck'], ['vehicle', 'Van 2', 'Cargo van', 'Ram', 'ProMaster 2500', 2023, 640, 45100, 5, 'miles', 28110, 75, 'truck'], ['vehicle', 'Box truck', 'Box truck', 'Isuzu', 'NPR', 2020, 990, 52400, 7, 'miles', 88760, 140, 'truck'],
  ['equipment', 'Skid steer', 'Earthmoving', 'Bobcat', 'S70', 2021, 760, 34800, 7, 'hours', 1240, 285, 'machine'], ['equipment', 'Scissor lift 19 ft', 'Lift', 'Genie', 'GS-1930', 2022, 700, 14900, 7, 'hours', 410, 165, 'machine'], ['equipment', 'Scissor lift 26 ft', 'Lift', 'Skyjack', 'SJ3226', 2022, 505, 17600, 7, 'hours', 288, 190, 'machine'],
  ['equipment', 'Enclosed trailer', 'Trailer', 'Haulmark', 'Passport 7x14', 2022, 900, 8900, 7, 'none', null, 45, 'truck'], ['equipment', 'Towable generator', 'Power', 'Generac', 'Mobile 20 kW', 2023, 420, 19800, 7, 'hours', 655, 120, 'machine'], ['equipment', 'Air compressor', 'Compressor', 'Ingersoll Rand', 'P185', 2021, 1010, 15200, 7, 'hours', 902, 110, 'machine'],
  ['tool', 'Table saw', 'Saw', 'SawStop', 'Jobsite Pro', 2023, 610, 1650, 5, 'none', null, 25, 'tool'], ['tool', 'Miter saw', 'Saw', 'DeWalt', 'DWS780', 2022, 880, 600, 5, 'none', null, 15, 'tool'], ['tool', 'Rotary laser level', 'Laser', 'Spectra', 'LL300N', 2023, 540, 1190, 5, 'none', null, 35, 'tool'],
  ['tool', 'Airless paint sprayer', 'Sprayer', 'Graco', 'Ultra 395', 2022, 720, 1480, 5, 'none', null, 60, 'tool'], ['tool', 'Drain machine', 'Plumbing', 'Ridgid', 'K-400', 2021, 1100, 780, 5, 'none', null, 45, 'tool'], ['tool', 'Pipe press tool', 'Plumbing', 'Milwaukee', 'M18 Force Logic', 2023, 380, 2950, 5, 'none', null, 55, 'tool'],
  ['tool', 'Demo hammer', 'Demolition', 'Bosch', '11335K', 2021, 1300, 960, 5, 'none', null, 45, 'tool'],
];

export function fillAssets(x) {
  const { add, day, crew, trades, int } = x;
  const drivers = [crew[0], crew[1], crew[2], trades[2].crews[0][0], null];
  x.assets = ASSETS.map(([kind, name, category, make, model, year, ago, cost, life, meter, reading, rate, pic], i) => add('assets', {
    kind, name, asset_tag: `${kind[0].toUpperCase()}-${String(i + 1).padStart(3, '0')}`, category, make, model, year, serial_no: `SAMPLE-${7000 + i * 37}`, purchased_on: day(-ago), purchase_cost: cost, useful_life_years: life, salvage_value: Math.round(cost * 0.15), vendor: kind === 'vehicle' ? 'Sample Motors' : 'Sample Equipment Co.', day_rate: rate,
    meter, meter_reading: reading, meter_read_on: day(-2), home_location: kind === 'tool' ? 'Tool room' : 'Shop yard', photo_path: `demo/${pic}-${i}.svg`, created_at: at(day(-ago)), assigned_employee_id: kind === 'vehicle' ? drivers[i]?.id ?? null : null,
    ...(kind === 'vehicle' ? { plate: `SAM ${101 + i * 13}`, plate_state: i === 3 ? 'NC' : 'SC', fuel_type: i === 4 ? 'Diesel' : 'Gas', registration_expires: day([141, 19, 230, 88, -4][i]), insurance_company: 'Sample Mutual', insurance_policy: 'CA-000123', insurance_expires: day(164), financed: i === 2, loan_note: i === 2 ? '$612 a month, 22 payments left' : null } : {}),
    ...(kind === 'equipment' && /lift/.test(name) ? { inspection_expires: day(i === 6 ? 12 : 170) } : {}), warranty_expires: ago < 420 ? day(200) : null,
    condition: i === 17 ? 'fair' : 'good', status: i === 10 ? 'in_shop' : 'in_service',
  }));
  const [t1, t2, v1, v2, box, skid, lift, lift2, , gen, comp] = x.assets;
  const remind = (a, title, months, every, ago, doneAt) => add('asset_reminders', { asset_id: a.id, title, every_months: months, every_meter: every, last_done_on: day(-ago), last_done_meter: doneAt, created_at: a.created_at });
  for (const [a, back] of [[t1, 4100], [t2, 5230], [v1, 1900], [v2, 3300], [box, 2600]]) {
    const oil = remind(a, 'Oil change', 6, 5000, 40 + back / 30, a.meter_reading - back);
    remind(a, 'Rotate tires', 12, 7500, 150, a.meter_reading - back);
    for (let k = 0; k < 4; k++) add('asset_service', { asset_id: a.id, reminder_id: oil.id, done_on: day(-Math.round(40 + back / 30) - k * 95), kind: 'maintenance', description: 'Oil and filter change', cost: 78 + k * 4, vendor: 'Sample Quick Lube', meter: a.meter_reading - back - k * 5000, created_at: at(day(-40 - k * 95)) });
  }
  for (const [a, title, ago, cost, kind] of [[t2, 'New front brakes', 66, 486, 'repair'], [box, 'Two rear tires', 118, 742, 'repair'], [skid, 'Hydraulic hose replaced', 31, 318, 'repair'], [comp, 'Pressure valve, waiting on the part', 5, 265, 'repair'], [lift, 'Yearly lift inspection', 353, 195, 'inspection'], [lift2, 'Yearly lift inspection', 195, 195, 'inspection'], [v1, 'Wiper motor', 210, 164, 'repair'], [gen, 'Load test', 90, 140, 'inspection']])
    add('asset_service', { asset_id: a.id, done_on: day(-ago), kind, description: title, cost, vendor: 'Sample Fleet Service', created_at: at(day(-ago)) });
  remind(skid, 'Grease and hydraulic check', null, 100, 25, 1150); remind(gen, 'Oil and filter', 12, 250, 120, 480);
  for (const a of x.assets.slice(0, 5)) for (const [kind, name] of [['registration', 'Registration'], ['insurance', 'Insurance card']]) add('asset_files', { asset_id: a.id, kind, name, storage_path: `demo/paper-${name}.svg` });
  const cars = [[crew[3], 2018, 'Toyota', 'Tacoma', 'Silver'], [crew[4], 2016, 'Honda', 'CR-V', 'Blue'], [trades[5].crews[0][0], 2019, 'Nissan', 'Frontier', 'White'], [trades[3].crews[1][0], 2017, 'Ford', 'Ranger', 'Red']]
    .map(([e, year, make, model, color], i) => ({ e, car: add('employee_vehicles', { employee_id: e.id, year, make, model, color, plate: `DEM ${210 + i * 17}`, plate_state: 'SC', insurance_company: 'Sample Auto', insurance_policy: `PA-${1000 + i}`, insurance_expires: day(i === 1 ? 14 : 120 + i * 40) }) }));
  x.cars = cars;
  x.logMiles = (jobs) => {      // called once the jobs exist
    for (let n = 0; n < 34; n++) {
      const { e, car } = cars[n % 4], ago = n * 3 + 1, miles = int(9, 46), r = jobs[n % jobs.length], open = ago < 8;
      add('mileage_logs', { employee_id: e.id, who: `${e.first_name} ${e.last_name}`, vehicle_id: car.id, request_id: r.id, trip_date: day(-ago), from_place: 'Shop', to_place: x.db.get('properties', r.property_id).town, purpose: ['Job visit', 'Material pickup', 'Second trip for parts'][n % 3], round_trip: true, miles, rate: 0.725, amount: Math.round(miles * 72.5) / 100, status: open ? 'submitted' : 'approved', decided_at: open ? null : at(day(-ago + 1)), created_at: at(day(-ago), '17:10') });
    }
  };
  x.checkOut = (name, r, e, ago, days, back) => { const a = x.assets.find((y) => y.name === name); return add('asset_checkouts', { asset_id: a.id, employee_id: e.id, who: `${e.first_name} ${e.last_name}`, request_id: r.id, out_on: day(-ago), due_back: day(-ago + days), returned_on: back ? day(-ago + days) : null, out_condition: 'good', return_condition: back ? 'good' : null, created_at: at(day(-ago)) }); };
}
