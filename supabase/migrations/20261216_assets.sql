-- Assets: equipment, vehicles and big tools, with check-out (who has it / which job it's on),
-- service logs, maintenance reminders, photos and papers, and mileage logs (employee personal
-- vehicles for reimbursement, company vehicles for the odometer).
-- REVIEW BEFORE APPLYING. Paste into Supabase -> SQL Editor (project RWT Jobs) and run once.
-- Safe to run twice: every statement checks whether its object already exists.
--
-- Who can see what
--   * assets, asset_checkouts, asset_service, asset_reminders, asset_files: office only (is_admin()).
--   * employee_vehicles: the office, plus each employee for their OWN vehicles (my_employee_id()).
--   * mileage_logs: the office reads and approves everything. An employee can add their own trips
--     and change or delete them only while they are still waiting for approval. The rate and the
--     dollar amount are set by the database, so an employee cannot type in their own rate.
--   * asset_settings (the mileage rate): anyone signed in can read it; only the office can change it.
--   * Photos and papers go in a new PRIVATE storage bucket "assets" that only the office can use.
--   * my_assets(): an employee sees the company equipment and vehicles checked out to them.

-- ---------- settings (one row) ----------
create table if not exists public.asset_settings (
  id integer primary key default 1 check (id = 1),
  mileage_rate numeric(6, 3) not null default 0.725,   -- dollars per mile. IRS 2026 business rate: 72.5 cents
  mileage_rate_note text default 'IRS 2026 business rate',
  updated_at timestamptz not null default now()
);
insert into public.asset_settings (id) values (1) on conflict (id) do nothing;
alter table public.asset_settings enable row level security;
drop policy if exists read_all on public.asset_settings;
create policy read_all on public.asset_settings for select to authenticated using (true);
drop policy if exists admin_write on public.asset_settings;
create policy admin_write on public.asset_settings for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- ---------- the assets ----------
create table if not exists public.assets (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('equipment', 'vehicle', 'tool')),
  name text not null,                       -- e.g. "2019 F-250", "Kubota SVL65", "DeWalt table saw"
  asset_tag text,                           -- your own number painted or stickered on it
  category text,                            -- e.g. trailer, lift, compressor, saw, truck, van
  make text,
  model text,
  year integer,
  serial_no text,
  vin text,
  plate text,
  plate_state text,
  fuel_type text,
  status text not null default 'in_service' check (status in ('in_service', 'in_shop', 'out_of_service', 'lost', 'sold', 'retired')),
  condition text not null default 'good' check (condition in ('new', 'good', 'fair', 'poor', 'broken')),
  home_location text,                       -- where it lives when nobody has it (shop, trailer 2...)
  assigned_employee_id uuid references public.employees(id) on delete set null,   -- the truck or tool someone keeps
  purchased_on date,
  purchase_cost numeric(12, 2),
  vendor text,
  financed boolean not null default false,
  loan_note text,
  useful_life_years numeric(5, 2),          -- for straight-line depreciation
  salvage_value numeric(12, 2),
  day_rate numeric(10, 2),                  -- what a day on a job costs you, for job costing
  meter text not null default 'none' check (meter in ('none', 'miles', 'hours')),
  meter_reading numeric(12, 1),             -- odometer miles or hour meter
  meter_read_on date,
  registration_expires date,
  insurance_company text,
  insurance_policy text,
  insurance_expires date,
  inspection_expires date,
  warranty_expires date,
  sold_on date,
  sold_amount numeric(12, 2),
  notes text,
  photo_path text,                          -- main photo in the "assets" bucket
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists assets_kind on public.assets(kind, status);

-- ---------- who has it / which job it's on ----------
create table if not exists public.asset_checkouts (
  id uuid primary key default gen_random_uuid(),
  asset_id uuid not null references public.assets(id) on delete cascade,
  employee_id uuid references public.employees(id) on delete set null,
  who text,                                 -- name kept so history still reads right if the person is removed
  request_id uuid references public.requests(id) on delete set null,   -- the job it went to
  out_on date not null default current_date,
  due_back date,
  returned_on date,
  out_condition text check (out_condition is null or out_condition in ('new', 'good', 'fair', 'poor', 'broken')),
  return_condition text check (return_condition is null or return_condition in ('new', 'good', 'fair', 'poor', 'broken')),
  out_meter numeric(12, 1),
  return_meter numeric(12, 1),
  note text,
  created_at timestamptz not null default now()
);
create index if not exists asset_checkouts_asset on public.asset_checkouts(asset_id, out_on desc);
create index if not exists asset_checkouts_request on public.asset_checkouts(request_id);
create unique index if not exists asset_checkouts_one_open on public.asset_checkouts(asset_id) where returned_on is null;

-- ---------- maintenance reminders ----------
create table if not exists public.asset_reminders (
  id uuid primary key default gen_random_uuid(),
  asset_id uuid not null references public.assets(id) on delete cascade,
  title text not null,                      -- e.g. Oil change, Blade sharpening, DOT inspection
  every_months integer check (every_months is null or every_months > 0),
  every_meter numeric(12, 1) check (every_meter is null or every_meter > 0),   -- miles or hours, per the asset's meter
  last_done_on date,
  last_done_meter numeric(12, 1),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists asset_reminders_asset on public.asset_reminders(asset_id);

-- ---------- service and repair log ----------
create table if not exists public.asset_service (
  id uuid primary key default gen_random_uuid(),
  asset_id uuid not null references public.assets(id) on delete cascade,
  reminder_id uuid references public.asset_reminders(id) on delete set null,   -- the reminder this ticks off
  done_on date not null default current_date,
  kind text not null default 'maintenance' check (kind in ('maintenance', 'repair', 'inspection', 'registration', 'insurance', 'other')),
  description text not null,
  cost numeric(12, 2) not null default 0,
  vendor text,
  meter numeric(12, 1),
  receipt_path text,
  created_at timestamptz not null default now()
);
create index if not exists asset_service_asset on public.asset_service(asset_id, done_on desc);
create index if not exists asset_service_day on public.asset_service(done_on);

-- ---------- photos and papers (title, registration, manual, insurance card...) ----------
create table if not exists public.asset_files (
  id uuid primary key default gen_random_uuid(),
  asset_id uuid not null references public.assets(id) on delete cascade,
  kind text not null default 'photo' check (kind in ('photo', 'title', 'registration', 'insurance', 'manual', 'receipt', 'warranty', 'other')),
  storage_path text not null,
  name text,
  created_at timestamptz not null default now()
);
create index if not exists asset_files_asset on public.asset_files(asset_id);

do $$
declare t text;
begin
  foreach t in array array['assets', 'asset_checkouts', 'asset_reminders', 'asset_service', 'asset_files'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists admin_all on public.%I', t);
    execute format('create policy admin_all on public.%I for all to authenticated using (public.is_admin()) with check (public.is_admin())', t);
  end loop;
end $$;

-- A service entry with a meter reading moves the asset's meter forward and ticks off its reminder.
create or replace function public.asset_service_after()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.meter is not null then
    update public.assets set meter_reading = new.meter, meter_read_on = new.done_on, updated_at = now()
     where id = new.asset_id and (meter_reading is null or meter_reading < new.meter);
  end if;
  if new.reminder_id is not null then
    update public.asset_reminders set last_done_on = new.done_on, last_done_meter = coalesce(new.meter, last_done_meter)
     where id = new.reminder_id and (last_done_on is null or last_done_on <= new.done_on);
  end if;
  return new;
end $$;
drop trigger if exists asset_service_after on public.asset_service;
create trigger asset_service_after after insert on public.asset_service
  for each row execute function public.asset_service_after();

-- ---------- employees' own vehicles ----------
create table if not exists public.employee_vehicles (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees(id) on delete cascade,
  year integer,
  make text,
  model text,
  color text,
  plate text,
  plate_state text,
  insurance_company text,
  insurance_policy text,
  insurance_expires date,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists employee_vehicles_emp on public.employee_vehicles(employee_id);
alter table public.employee_vehicles enable row level security;
drop policy if exists admin_all on public.employee_vehicles;
create policy admin_all on public.employee_vehicles for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
drop policy if exists own_vehicles on public.employee_vehicles;
create policy own_vehicles on public.employee_vehicles for all to authenticated
  using (employee_id = public.my_employee_id()) with check (employee_id = public.my_employee_id());

-- ---------- mileage ----------
create table if not exists public.mileage_logs (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid references public.employees(id) on delete set null,
  who text,
  vehicle_id uuid references public.employee_vehicles(id) on delete set null,   -- their own car: reimbursed
  asset_id uuid references public.assets(id) on delete set null,                -- a company vehicle: not reimbursed
  request_id uuid references public.requests(id) on delete set null,            -- the job the trip was for
  trip_date date not null default current_date,
  from_place text,
  to_place text,
  purpose text,
  round_trip boolean not null default false,
  odometer_start numeric(12, 1),
  odometer_end numeric(12, 1),
  miles numeric(10, 1) not null check (miles > 0 and miles < 2000),
  rate numeric(6, 3),                       -- copied from asset_settings when the trip is logged
  amount numeric(12, 2),                    -- miles x rate; 0 for company vehicles
  status text not null default 'submitted' check (status in ('submitted', 'approved', 'rejected')),
  decided_at timestamptz,
  decided_note text,
  pay_stub_id uuid references public.pay_stubs(id) on delete set null,         -- the pay run that paid it back
  created_at timestamptz not null default now(),
  check (vehicle_id is null or asset_id is null)
);
create index if not exists mileage_logs_emp on public.mileage_logs(employee_id, trip_date desc);
create index if not exists mileage_logs_day on public.mileage_logs(trip_date);
create index if not exists mileage_logs_request on public.mileage_logs(request_id);

-- The database fills in the miles from the odometer, the rate and the amount, and keeps an
-- employee from approving their own trips or changing one that was already decided.
create or replace function public.mileage_logs_fill()
returns trigger language plpgsql security definer set search_path = public as $$
declare office boolean := public.is_admin();
begin
  if not office then
    if tg_op = 'UPDATE' and old.status <> 'submitted' then
      raise exception 'This trip was already approved or turned down, so it cannot be changed.';
    end if;
    new.status := 'submitted';
    new.decided_at := null;
    new.decided_note := null;
    new.pay_stub_id := case when tg_op = 'UPDATE' then old.pay_stub_id else null end;
    new.employee_id := public.my_employee_id();
    if new.employee_id is null then raise exception 'Only employees can log mileage.'; end if;
    if new.vehicle_id is not null and not exists (select 1 from public.employee_vehicles v where v.id = new.vehicle_id and v.employee_id = new.employee_id) then
      raise exception 'Pick one of your own vehicles.';
    end if;
    if new.asset_id is not null and not exists (
      select 1 from public.assets a
      left join public.asset_checkouts c on c.asset_id = a.id and c.returned_on is null
      where a.id = new.asset_id and a.kind = 'vehicle'
        and (a.assigned_employee_id = new.employee_id or c.employee_id = new.employee_id)) then
      raise exception 'That company vehicle is not checked out to you.';
    end if;
  end if;
  if new.odometer_start is not null and new.odometer_end is not null and new.odometer_end > new.odometer_start then
    new.miles := new.odometer_end - new.odometer_start;
  end if;
  if new.who is null and new.employee_id is not null then
    select coalesce(nullif(preferred_name, ''), first_name) || ' ' || last_name into new.who from public.employees where id = new.employee_id;
  end if;
  -- employees always get the rate in force when the trip was first logged; the office may change it
  if not office and tg_op = 'UPDATE' then new.rate := old.rate;
  elsif not office or new.rate is null then select mileage_rate into new.rate from public.asset_settings where id = 1;
  end if;
  new.amount := case when new.asset_id is not null then 0 else round(new.miles * coalesce(new.rate, 0), 2) end;
  return new;
end $$;
drop trigger if exists mileage_logs_fill on public.mileage_logs;
create trigger mileage_logs_fill before insert or update on public.mileage_logs
  for each row execute function public.mileage_logs_fill();

-- A trip in a company vehicle moves that vehicle's odometer forward.
create or replace function public.mileage_logs_meter()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.asset_id is not null and new.odometer_end is not null then
    update public.assets set meter_reading = new.odometer_end, meter_read_on = new.trip_date, updated_at = now()
     where id = new.asset_id and meter = 'miles' and (meter_reading is null or meter_reading < new.odometer_end);
  end if;
  return new;
end $$;
drop trigger if exists mileage_logs_meter on public.mileage_logs;
create trigger mileage_logs_meter after insert or update on public.mileage_logs
  for each row execute function public.mileage_logs_meter();

alter table public.mileage_logs enable row level security;
drop policy if exists admin_all on public.mileage_logs;
create policy admin_all on public.mileage_logs for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
drop policy if exists own_read on public.mileage_logs;
create policy own_read on public.mileage_logs for select to authenticated
  using (employee_id = public.my_employee_id());
drop policy if exists own_insert on public.mileage_logs;
create policy own_insert on public.mileage_logs for insert to authenticated
  with check (employee_id = public.my_employee_id() and status = 'submitted');
drop policy if exists own_update on public.mileage_logs;
create policy own_update on public.mileage_logs for update to authenticated
  using (employee_id = public.my_employee_id() and status = 'submitted')
  with check (employee_id = public.my_employee_id() and status = 'submitted');
drop policy if exists own_delete on public.mileage_logs;
create policy own_delete on public.mileage_logs for delete to authenticated
  using (employee_id = public.my_employee_id() and status = 'submitted');

-- ---------- what an employee has, and the company vehicles they may log trips in ----------
create or replace function public.my_assets()
returns table (id uuid, kind text, name text, asset_tag text, plate text, meter text, meter_reading numeric,
               out_on date, due_back date, job_number integer, assigned boolean)
language sql stable security definer set search_path = public as $$
  select a.id, a.kind, a.name, a.asset_tag, a.plate, a.meter, a.meter_reading,
         c.out_on, c.due_back, r.number, coalesce(a.assigned_employee_id = public.my_employee_id(), false)
  from public.assets a
  left join public.asset_checkouts c on c.asset_id = a.id and c.returned_on is null
  left join public.requests r on r.id = c.request_id
  where public.my_employee_id() is not null
    and a.status not in ('sold', 'retired')
    and (a.assigned_employee_id = public.my_employee_id() or c.employee_id = public.my_employee_id())
  order by a.kind, a.name;
$$;
revoke all on function public.my_assets() from public, anon;
grant execute on function public.my_assets() to authenticated;

-- ---------- storage for photos, papers and service receipts ----------
insert into storage.buckets (id, name, public)
values ('assets', 'assets', false)
on conflict (id) do nothing;

drop policy if exists asset_files_read on storage.objects;
create policy asset_files_read on storage.objects for select to authenticated
  using (bucket_id = 'assets' and public.is_admin());
drop policy if exists asset_files_insert on storage.objects;
create policy asset_files_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'assets' and public.is_admin());
drop policy if exists asset_files_update on storage.objects;
create policy asset_files_update on storage.objects for update to authenticated
  using (bucket_id = 'assets' and public.is_admin());
drop policy if exists asset_files_delete on storage.objects;
create policy asset_files_delete on storage.objects for delete to authenticated
  using (bucket_id = 'assets' and public.is_admin());
