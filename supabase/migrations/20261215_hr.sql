-- HR tab: employee files, dashboard access, employee handbook, safety trainings.
-- REVIEW BEFORE APPLYING. Paste into Supabase -> SQL Editor (project RWT Jobs) and run once.
-- Safe to run twice: every statement checks whether its object already exists.
--
-- Who can see what
--   * HR data (employee files, pay, documents, training records) is readable ONLY by "HR admins":
--     office users whose email is also in hr_admin_emails. Giving an employee office access does
--     NOT give them HR access; that is a separate switch.
--   * The owner's email (today's only admin) is copied into hr_admin_emails below.
--   * HR files go in a new PRIVATE storage bucket "hr". Nothing in it has a public address;
--     the app opens files with short-lived signed links (5 minutes).
--   * Full Social Security numbers are not stored. Only the last 4 digits; the full number stays
--     on the W-4 / I-9 paper or PDF in the private bucket and in the payroll service.

-- ---------- who may see HR ----------
create table if not exists public.hr_admin_emails (
  email text primary key
);
alter table public.hr_admin_emails enable row level security;

create or replace function public.is_hr_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_admin() and exists (
    select 1 from public.hr_admin_emails h
    where lower(h.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;
revoke all on function public.is_hr_admin() from public, anon;
grant execute on function public.is_hr_admin() to authenticated;

drop policy if exists hr_admin_all on public.hr_admin_emails;
create policy hr_admin_all on public.hr_admin_emails for all to authenticated
  using (public.is_hr_admin()) with check (public.is_hr_admin());

-- Today's office admins (just the owner) become the first HR admins.
insert into public.hr_admin_emails (email)
select lower(email) from public.admin_emails
on conflict do nothing;

-- ---------- employee files ----------
create table if not exists public.employees (
  id uuid primary key default gen_random_uuid(),
  first_name text not null,
  last_name text not null,
  preferred_name text,
  email text,
  phone text,
  address text,
  birth_date date,
  ssn_last4 text check (ssn_last4 is null or ssn_last4 ~ '^[0-9]{4}$'),
  job_title text,
  employment_type text not null default 'full_time'
    check (employment_type in ('full_time', 'part_time', 'seasonal', 'temporary')),
  status text not null default 'active' check (status in ('active', 'on_leave', 'terminated')),
  hire_date date,
  end_date date,
  end_reason text,
  work_state text not null default 'SC' check (work_state in ('SC', 'NC', 'both')),
  pay_type text not null default 'hourly' check (pay_type in ('hourly', 'salary')),
  pay_rate numeric(10, 2),
  pay_schedule text default 'weekly' check (pay_schedule in ('weekly', 'biweekly', 'semimonthly', 'monthly')),
  overtime_exempt boolean not null default false,
  drivers_license_no text,
  drivers_license_state text,
  drivers_license_expires date,
  drives_company_vehicle boolean not null default false,
  emergency_name text,
  emergency_relation text,
  emergency_phone text,
  emergency_phone2 text,
  everify_case_no text,
  everify_done_on date,
  new_hire_reported_on date,
  handbook_signed_on date,
  dashboard_access text not null default 'none' check (dashboard_access in ('none', 'office', 'office_hr')),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.employees enable row level security;
drop policy if exists hr_admin_all on public.employees;
create policy hr_admin_all on public.employees for all to authenticated
  using (public.is_hr_admin()) with check (public.is_hr_admin());
create unique index if not exists employees_email_key on public.employees (lower(email)) where email is not null and email <> '';

-- Papers on file for each employee (W-4, I-9, licenses, certificates, write-ups...).
-- file_path points into the private "hr" bucket: <employee id>/<file name>.
create table if not exists public.employee_documents (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees (id) on delete cascade,
  kind text not null,
  title text,
  file_path text,
  signed_on date,
  expires_on date,
  notes text,
  created_at timestamptz not null default now()
);
create index if not exists employee_documents_employee_idx on public.employee_documents (employee_id);
alter table public.employee_documents enable row level security;
drop policy if exists hr_admin_all on public.employee_documents;
create policy hr_admin_all on public.employee_documents for all to authenticated
  using (public.is_hr_admin()) with check (public.is_hr_admin());

-- ---------- employee handbook ----------
create table if not exists public.handbook_sections (
  id uuid primary key default gen_random_uuid(),
  sort integer not null default 0,
  title text not null,
  body text not null default '',
  updated_at timestamptz not null default now()
);
alter table public.handbook_sections enable row level security;
drop policy if exists hr_admin_all on public.handbook_sections;
create policy hr_admin_all on public.handbook_sections for all to authenticated
  using (public.is_hr_admin()) with check (public.is_hr_admin());

-- ---------- safety trainings ----------
create table if not exists public.safety_trainings (
  id uuid primary key default gen_random_uuid(),
  sort integer not null default 0,
  title text not null,
  description text,
  topics text,
  renew_months integer,            -- null = once
  required_for_all boolean not null default true,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
alter table public.safety_trainings enable row level security;
drop policy if exists hr_admin_all on public.safety_trainings;
create policy hr_admin_all on public.safety_trainings for all to authenticated
  using (public.is_hr_admin()) with check (public.is_hr_admin());

create table if not exists public.training_records (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees (id) on delete cascade,
  training_id uuid not null references public.safety_trainings (id) on delete cascade,
  assigned_on date not null default current_date,
  due_on date,
  completed_on date,
  expires_on date,
  trainer text,
  file_path text,                  -- sign-in sheet or certificate, in the "hr" bucket
  notes text,
  created_at timestamptz not null default now()
);
create index if not exists training_records_employee_idx on public.training_records (employee_id);
create index if not exists training_records_training_idx on public.training_records (training_id);
alter table public.training_records enable row level security;
drop policy if exists hr_admin_all on public.training_records;
create policy hr_admin_all on public.training_records for all to authenticated
  using (public.is_hr_admin()) with check (public.is_hr_admin());

-- ---------- private file bucket ----------
insert into storage.buckets (id, name, public) values ('hr', 'hr', false)
on conflict (id) do update set public = false;

drop policy if exists hr_files_read on storage.objects;
create policy hr_files_read on storage.objects for select to authenticated
  using (bucket_id = 'hr' and public.is_hr_admin());
drop policy if exists hr_files_insert on storage.objects;
create policy hr_files_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'hr' and public.is_hr_admin());
drop policy if exists hr_files_update on storage.objects;
create policy hr_files_update on storage.objects for update to authenticated
  using (bucket_id = 'hr' and public.is_hr_admin());
drop policy if exists hr_files_delete on storage.objects;
create policy hr_files_delete on storage.objects for delete to authenticated
  using (bucket_id = 'hr' and public.is_hr_admin());

-- ---------- dashboard access switch ----------
-- Turns an employee's sign-in to the office dashboard on or off by adding/removing their email
-- in admin_emails (office) and hr_admin_emails (HR). They sign in with Google or an email link,
-- using the email on their employee file. Nobody can switch off their own access here.
create or replace function public.hr_set_access(eid uuid, level text)
returns text language plpgsql security definer set search_path = public as $$
declare
  e text;
  me text := lower(coalesce(auth.jwt() ->> 'email', ''));
begin
  if not public.is_hr_admin() then raise exception 'Only an HR admin can change dashboard access.'; end if;
  if level not in ('none', 'office', 'office_hr') then raise exception 'Unknown access level.'; end if;
  select lower(trim(email)) into e from public.employees where id = eid;
  if e is null or e = '' then raise exception 'Add an email to this employee file first. It is the email they sign in with.'; end if;
  if e = me and level <> 'office_hr' then raise exception 'You cannot turn off your own access.'; end if;

  if level in ('office', 'office_hr') then
    insert into public.admin_emails (email) select e
    where not exists (select 1 from public.admin_emails where lower(email) = e);
  else
    delete from public.admin_emails where lower(email) = e;
  end if;
  if level = 'office_hr' then
    insert into public.hr_admin_emails (email) values (e) on conflict do nothing;
  else
    delete from public.hr_admin_emails where lower(email) = e;
  end if;
  update public.employees set dashboard_access = level, updated_at = now() where id = eid;
  return level;
end;
$$;
revoke all on function public.hr_set_access(uuid, text) from public, anon;
grant execute on function public.hr_set_access(uuid, text) to authenticated;

-- When someone leaves, their sign-in is switched off with them.
create or replace function public.hr_employee_left()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'terminated' and coalesce(old.status, '') <> 'terminated' and coalesce(new.email, '') <> ''
     and lower(new.email) <> lower(coalesce(auth.jwt() ->> 'email', '')) then
    delete from public.admin_emails where lower(email) = lower(new.email);
    delete from public.hr_admin_emails where lower(email) = lower(new.email);
    new.dashboard_access := 'none';
  end if;
  new.updated_at := now();
  return new;
end;
$$;
revoke all on function public.hr_employee_left() from public, anon, authenticated;
drop trigger if exists hr_employee_left on public.employees;
create trigger hr_employee_left before update on public.employees
  for each row execute function public.hr_employee_left();

-- ---------- starter content (the owner edits all of this in the app) ----------
insert into public.safety_trainings (sort, title, description, topics, renew_months, required_for_all)
select * from (values
  (1, 'New hire safety orientation', 'First-day walk-through of how we work safely and what to do if someone gets hurt.', 'Reporting injuries the same day; first aid kit and extinguisher in each truck; stop-work authority; emergency numbers; drug and alcohol rules', null::int, true),
  (2, 'Ladders and fall protection', 'Picking, setting up and climbing ladders; working on roofs and decks.', 'OSHA 1926 Subpart X (ladders) and Subpart M (fall protection, 6 ft rule); 3 points of contact; 4-to-1 angle; inspect before use', 12, true),
  (3, 'Hazard communication (chemicals and SDS)', 'Reading labels and Safety Data Sheets for the products we use.', 'OSHA 1910.1200; GHS pictograms; where SDS binder lives; caulks, solvents, thinset, cleaners', 12, true),
  (4, 'Personal protective equipment', 'Picking and wearing the right eye, ear, hand, foot and breathing protection.', 'Safety glasses; hearing protection over 85 dB; gloves; dust masks vs respirators; boots', 12, true),
  (5, 'Power tools and hand tools', 'Safe use of saws, drills, nailers and grinders.', 'Guards stay on; unplug to change blades; nail gun sequential trigger; cord inspection; GFCI on every outdoor cord', 12, true),
  (6, 'Electrical safety', 'Staying clear of live circuits. Panel work and new circuits go to our licensed electrician.', 'Test before touch; breaker off and tagged; GFCI; overhead lines 10 ft rule; what we do and do not touch', 12, true),
  (7, 'Silica and dust', 'Cutting tile, concrete, stone and drywall without breathing the dust.', 'OSHA 1926.1153 Table 1; wet cutting; vacuum shrouds; clean-up with HEPA, never dry sweep', 12, true),
  (8, 'Lead-safe work practices (EPA RRP)', 'Required before disturbing paint in homes built before 1978.', 'EPA RRP certified renovator course (renew every 5 years); containment; cleaning verification. The company also needs EPA firm certification.', 60, false),
  (9, 'Heat and cold stress', 'Working safely in Carolina summers and in attics and crawlspaces.', 'Water, rest, shade; signs of heat exhaustion and heat stroke; attic time limits; buddy check', 12, true),
  (10, 'Driving and vehicle safety', 'For anyone driving a company or personal vehicle on the job.', 'No phone while driving; load securing; backing up; ladder racks; accident reporting', 12, false),
  (11, 'First aid, CPR and bloodborne pathogens', 'Basic response until help arrives.', 'Red Cross or AHA first aid/CPR card (renew every 2 years); cuts and blood clean-up', 24, false),
  (12, 'Fire extinguishers and hot work', 'Using an extinguisher; soldering, torches and grinders near wood.', 'PASS method; fire watch 30 minutes after hot work; keep an extinguisher within reach', 12, true)
) as t(sort, title, description, topics, renew_months, required_for_all)
where not exists (select 1 from public.safety_trainings);

insert into public.handbook_sections (sort, title, body)
select * from (values
  (1, 'Welcome', E'STARTER TEMPLATE: the owner needs to review and edit every section before giving this to employees.\n\nWelcome to Running With Tools Handyman. We fix homes around Lake Wylie and the Charlotte area, and we treat every home like it is our own. This handbook explains how we work, what we expect, and what you can expect from us.\n\nThis handbook is not a contract and does not change the at-will nature of your employment. We may update it; we will tell you when we do.'),
  (2, 'At-will employment and equal opportunity', E'Employment with Running With Tools is at will. You or the company may end it at any time, with or without cause or notice.\n\nWe hire, pay and promote without regard to race, color, religion, sex, pregnancy, sexual orientation, gender identity, national origin, age (40+), disability, genetic information, veteran status or any other status protected by federal, South Carolina or North Carolina law.'),
  (3, 'Hours, timekeeping and pay', E'[Owner: fill in] Normal hours are ______. Office closes at 9 pm on weekdays. Emergency calls may happen after hours; we will tell you ahead of time if you are on the call list.\n\nRecord all time worked, including drive time between jobs and time at the supply house. Never work off the clock. Hourly employees are paid overtime at 1.5x for hours over 40 in a work week.\n\nPayday is ______ (weekly / every other week). Pay is by direct deposit or check. Tell us right away if a paycheck looks wrong.'),
  (4, 'Conduct in homeowners'' homes', E'We work inside people''s homes. That trust is the business.\n\n- Wear the company shirt and keep it clean. Boot covers inside.\n- Be on time. If you will be late, call the office before the arrival window starts.\n- No smoking, vaping, cursing or music in or near the home.\n- Do not use the homeowner''s bathroom, kitchen or belongings without asking.\n- Photos are for the job file only. Never post a homeowner''s home, family or address online.\n- Leave the work area cleaner than you found it.\n- Call them "homeowners", not "customers".'),
  (5, 'Safety', E'Safety comes before speed. Every employee has stop-work authority: if something looks unsafe, stop and call the office.\n\n- Report every injury, however small, the same day.\n- Wear the PPE the task needs.\n- Panel work and new circuits go to our licensed electrician. Do not open a panel.\n- Complete the safety trainings assigned to you in the app before doing that kind of work.'),
  (6, 'Vehicles, tools and phones', E'[Owner: fill in] Company vehicle and tool rules, mileage reimbursement for personal vehicles, and who pays for lost or broken tools (South Carolina and North Carolina limit deductions from pay; get written consent first).\n\nNo phone use while driving.'),
  (7, 'Drug and alcohol policy', E'Do not come to work under the influence of alcohol, marijuana or any drug that impairs you. Tell your supervisor if a prescription may affect your ability to drive or use tools.\n\n[Owner: decide] Whether we test after accidents, for reasonable suspicion, or at hiring.'),
  (8, 'Time off and leave', E'[Owner: fill in] Paid holidays, vacation and sick time, how far ahead to ask, and how unused time is handled at separation.\n\nWe give jury duty and voting leave as state law requires, and military leave under USERRA.'),
  (9, 'Harassment and complaints', E'Harassment of coworkers, homeowners, subs or anyone else is not allowed. If something happens, tell the owner. If the problem is with the owner, [Owner: name a second contact]. You will not be punished for making a complaint in good faith.'),
  (10, 'Leaving the company', E'Please give two weeks'' notice if you can. Return keys, tools, shirts and any company property. Your final paycheck follows state law (South Carolina: within 48 hours or by the next regular payday, no more than 30 days; North Carolina: by the next regular payday).'),
  (11, 'Acknowledgment', E'I received the Running With Tools Handyman employee handbook. I understand I should read it, ask questions about anything unclear, and follow it. I understand it is not a contract and my employment is at will.\n\nEmployee signature: ____________________  Date: __________')
) as t(sort, title, body)
where not exists (select 1 from public.handbook_sections);
