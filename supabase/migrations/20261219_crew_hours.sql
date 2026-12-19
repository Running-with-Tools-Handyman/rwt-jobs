-- Crew hours (ideas borrowed from Workyard, Dec 19 2026):
--   1. Far-from-job check: each clock-in and clock-out saves how far the phone was from the job, and a
--      clock-in farther than payroll_settings.geofence_feet (default 500 ft, 0 = off) needs a reason.
--   2. Crew daily reports: at clock-out a crew member can file what got done, problems, next steps and
--      photos for their project (rpc crew_daily_report, photos under "<request id>/photo-crew-…").
--   3. Hours review: time_punches.reviewed_at marks a shift the office has looked at.
--   4. Weekly sign-off: each worker confirms (or questions) a week's hours (hours_signoffs).
--   5. Time-off requests: workers ask, the office approves or denies (time_off_requests); approved paid
--      hours fill PTO on the pay run.
-- Run after 20261217_audit_medium.sql.

-- ---------- 1. far-from-job check ----------
alter table public.payroll_settings add column if not exists geofence_feet int not null default 500
  check (geofence_feet between 0 and 5280);
insert into public.payroll_settings (id) values (1) on conflict (id) do nothing;

alter table public.time_punches add column if not exists in_feet int;
alter table public.time_punches add column if not exists out_feet int;
alter table public.time_punches add column if not exists far_reason text;
alter table public.time_punches add column if not exists reviewed_at timestamptz;

-- Straight-line feet between two points (null if either is missing).
create or replace function public.feet_between(a_lat numeric, a_lng numeric, b_lat numeric, b_lng numeric)
returns int language sql immutable as $$
  select case when a_lat is null or a_lng is null or b_lat is null or b_lng is null then null else
    round(2 * 20902464 * asin(sqrt(
      power(sin(radians((b_lat - a_lat)::float8) / 2), 2)
      + cos(radians(a_lat::float8)) * cos(radians(b_lat::float8)) * power(sin(radians((b_lng - a_lng)::float8) / 2), 2))))::int end $$;

-- Feet from a project's spot (the customer's pin, else the address's map point).
create or replace function public.feet_from_job(p_request uuid, p_lat numeric, p_lng numeric)
returns int language sql stable security definer set search_path = public as $$
  select public.feet_between(p_lat, p_lng, coalesce(p.pin_lat, p.lat), coalesce(p.pin_lng, p.lng))
  from public.requests r left join public.properties p on p.id = r.property_id where r.id = p_request $$;

-- Clock in: same rules as 20261216_field_app_schedule.sql, plus the distance from the job and the reason
-- given when the phone was farther than the limit.
drop function if exists public.clock_in(uuid, numeric, numeric);
create or replace function public.clock_in(p_request uuid default null, p_lat numeric default null, p_lng numeric default null,
                                           p_far_reason text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare eid uuid := public.my_employee_id(); row public.time_punches;
begin
  if eid is null then raise exception 'No employee file uses this sign-in. Ask the office.'; end if;
  if exists (select 1 from public.time_punches where employee_id = eid and clock_out is null) then
    raise exception 'You are already clocked in.';
  end if;
  if p_request is null then raise exception 'Pick the project you are working on. You can only clock in to a project you are assigned to.'; end if;
  if not public.on_my_crew(p_request) then
    raise exception 'You are not assigned to this project, so you cannot clock in to it. Ask the office to add you.';
  end if;
  if public.job_today(p_request) is not null
     and not exists (select 1 from public.on_my_way where employee_id = eid and request_id = p_request
                     and (sent_at at time zone 'America/New_York')::date = public.rwt_today()) then
    raise exception 'Tap "On my way" for this job first. It lets the office and the customer know you are coming.';
  end if;
  insert into public.time_punches (employee_id, request_id, in_lat, in_lng, in_feet, far_reason)
  values (eid, p_request, p_lat, p_lng, public.feet_from_job(p_request, p_lat, p_lng),
          nullif(trim(coalesce(p_far_reason, '')), ''))
  returning * into row;
  update public.on_my_way set arrived_at = now()
  where id = (select id from public.on_my_way where employee_id = eid and request_id = p_request and arrived_at is null
                and (sent_at at time zone 'America/New_York')::date = public.rwt_today() order by sent_at desc limit 1);
  return to_jsonb(row);
end $$;

create or replace function public.clock_out(p_lat numeric default null, p_lng numeric default null, p_note text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare eid uuid := public.my_employee_id(); row public.time_punches;
begin
  if eid is null then raise exception 'No employee file uses this sign-in. Ask the office.'; end if;
  update public.time_punches set clock_out = greatest(now(), clock_in + interval '1 minute'), out_lat = p_lat, out_lng = p_lng,
         out_feet = case when request_id is null then null else public.feet_from_job(request_id, p_lat, p_lng) end,
         note = nullif(trim(coalesce(p_note, '')), '')
  where employee_id = eid and clock_out is null returning * into row;
  if row.id is null then raise exception 'You are not clocked in.'; end if;
  return to_jsonb(row);
end $$;

-- The clock card needs the limit (and the job spots come with my_jobs).
create or replace function public.my_geofence_feet() returns int language sql stable security definer set search_path = public as $$
  select coalesce((select geofence_feet from public.payroll_settings where id = 1), 500) $$;

-- ---------- 2. crew daily reports ----------
alter table public.daily_reports add column if not exists employee_id uuid references public.employees (id) on delete set null;

-- A crew member's end-of-day report on their project. Hours are left off on purpose: the time clock
-- already counts them. p_photos = [{ "path": "<request id>/photo-crew-…", "caption": "…" }].
create or replace function public.crew_daily_report(p_request uuid, p_work_done text, p_issues text default null,
                                                    p_next_steps text default null, p_photos jsonb default '[]'::jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare eid uuid := public.my_employee_id(); who text; rid uuid; ph jsonb;
begin
  if eid is null then raise exception 'No employee file uses this sign-in. Ask the office.'; end if;
  if not public.on_my_crew(p_request) then raise exception 'You are not on this project''s crew.'; end if;
  if nullif(trim(coalesce(p_work_done, '')), '') is null and jsonb_array_length(coalesce(p_photos, '[]'::jsonb)) = 0 then
    raise exception 'Say what got done, or add a photo.';
  end if;
  select trim(coalesce(preferred_name, first_name) || ' ' || coalesce(last_name, '')) into who from public.employees where id = eid;
  insert into public.daily_reports (request_id, report_date, work_done, issues, next_steps, written_by, employee_id)
  values (p_request, public.rwt_today(), nullif(trim(coalesce(p_work_done, '')), ''), nullif(trim(coalesce(p_issues, '')), ''),
          nullif(trim(coalesce(p_next_steps, '')), ''), who, eid)
  returning id into rid;
  for ph in select * from jsonb_array_elements(coalesce(p_photos, '[]'::jsonb)) loop
    if (ph->>'path') like p_request::text || '/photo-crew-%' then
      insert into public.project_photos (request_id, storage_path, caption, taken_on)
      values (p_request, ph->>'path', nullif(trim(coalesce(ph->>'caption', '')), ''), public.rwt_today());
    end if;
  end loop;
  return rid;
end $$;

-- Crew members may add photos to their own open project, under "<request id>/photo-crew-…" only.
drop policy if exists project_photos_crew_insert on storage.objects;
create policy project_photos_crew_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'project' and split_part(name, '/', 2) like 'photo-crew-%'
              and split_part(name, '/', 1) ~ '^[0-9a-f-]{36}$'
              and public.on_my_crew(split_part(name, '/', 1)::uuid));

-- ---------- 4. weekly sign-off ----------
create table if not exists public.hours_signoffs (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees (id) on delete cascade,
  week_start date not null,
  hours numeric(6, 2) not null,           -- the total they saw when they signed
  agrees boolean not null default true,   -- false = "something's wrong", with a note
  note text,
  signed_at timestamptz not null default now(),
  unique (employee_id, week_start)
);
alter table public.hours_signoffs enable row level security;
drop policy if exists hr_admin_all on public.hours_signoffs;
create policy hr_admin_all on public.hours_signoffs for all to authenticated
  using (public.is_hr_admin()) with check (public.is_hr_admin());

-- First day of the workweek holding d (payroll_settings.workweek_starts: 0 = Sunday, 1 = Monday, ...).
create or replace function public.week_start_of(d date) returns date language sql stable security definer set search_path = public as $$
  select d - ((extract(dow from d)::int - coalesce((select workweek_starts from public.payroll_settings where id = 1), 1) + 7) % 7) $$;

-- One week of their hours, day by day, and whether they signed it. Default: last week.
create or replace function public.my_week_hours(p_week date default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare eid uuid := public.my_employee_id(); wk date;
begin
  if eid is null then return null; end if;
  wk := public.week_start_of(coalesce(p_week, public.rwt_today() - 7));
  return jsonb_build_object(
    'week_start', wk, 'week_end', wk + 6, 'this_week', public.week_start_of(public.rwt_today()),
    'days', coalesce((select jsonb_agg(jsonb_build_object('date', d.work_date, 'hours', d.hours, 'jobs', d.jobs) order by d.work_date)
              from (select t.work_date, round(sum(t.hours), 2) as hours,
                           array_remove(array_agg(distinct '#' || r.number::text), null) as jobs
                    from public.time_entries t left join public.requests r on r.id = t.request_id
                    where t.employee_id = eid and t.work_date between wk and wk + 6
                    group by t.work_date) d), '[]'::jsonb),
    'total', coalesce((select round(sum(hours), 2) from public.time_entries where employee_id = eid and work_date between wk and wk + 6), 0),
    'signoff', (select to_jsonb(s) from public.hours_signoffs s where s.employee_id = eid and s.week_start = wk));
end $$;

create or replace function public.sign_my_hours(p_week date, p_agree boolean default true, p_note text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare eid uuid := public.my_employee_id(); wk date; tot numeric; row public.hours_signoffs;
begin
  if eid is null then raise exception 'No employee file uses this sign-in. Ask the office.'; end if;
  wk := public.week_start_of(p_week);
  if wk > public.week_start_of(public.rwt_today()) then raise exception 'That week has not started yet.'; end if;
  if not coalesce(p_agree, true) and nullif(trim(coalesce(p_note, '')), '') is null then
    raise exception 'Tell the office what looks wrong.';
  end if;
  select coalesce(round(sum(hours), 2), 0) into tot from public.time_entries where employee_id = eid and work_date between wk and wk + 6;
  insert into public.hours_signoffs (employee_id, week_start, hours, agrees, note)
  values (eid, wk, tot, coalesce(p_agree, true), nullif(trim(coalesce(p_note, '')), ''))
  on conflict (employee_id, week_start) do update set hours = excluded.hours, agrees = excluded.agrees, note = excluded.note, signed_at = now()
  returning * into row;
  return to_jsonb(row);
end $$;

-- ---------- 5. time-off requests ----------
create table if not exists public.time_off_requests (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees (id) on delete cascade,
  starts date not null,
  ends date not null,
  kind text not null default 'vacation' check (kind in ('vacation', 'sick', 'personal', 'unpaid')),
  hours numeric(6, 2) not null default 0 check (hours between 0 and 400),   -- paid hours asked for (0 for unpaid)
  note text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'denied', 'cancelled')),
  decided_at timestamptz,
  decided_note text,
  created_at timestamptz not null default now(),
  check (ends >= starts),
  check (ends - starts <= 60)
);
create index if not exists time_off_requests_dates on public.time_off_requests (starts, ends);
alter table public.time_off_requests enable row level security;
drop policy if exists hr_admin_all on public.time_off_requests;
create policy hr_admin_all on public.time_off_requests for all to authenticated
  using (public.is_hr_admin()) with check (public.is_hr_admin());
-- The office schedule shows who is off.
drop policy if exists admin_read on public.time_off_requests;
create policy admin_read on public.time_off_requests for select to authenticated using (public.is_admin());

create or replace function public.my_time_off()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(to_jsonb(t) order by t.starts desc), '[]'::jsonb)
  from public.time_off_requests t
  where t.employee_id = public.my_employee_id() and t.ends >= public.rwt_today() - 365 $$;

create or replace function public.request_time_off(p_starts date, p_ends date, p_kind text default 'vacation',
                                                   p_hours numeric default 0, p_note text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare eid uuid := public.my_employee_id(); row public.time_off_requests;
begin
  if eid is null then raise exception 'No employee file uses this sign-in. Ask the office.'; end if;
  if p_starts is null or p_ends is null then raise exception 'Pick the first and last day off.'; end if;
  if p_ends < p_starts then raise exception 'The last day off has to be on or after the first.'; end if;
  if p_ends - p_starts > 60 then raise exception 'Ask for 60 days or less at a time. Talk to the office about longer leave.'; end if;
  if p_starts < public.rwt_today() - 14 then raise exception 'That is more than two weeks ago. Tell the office directly.'; end if;
  if p_kind not in ('vacation', 'sick', 'personal', 'unpaid') then raise exception 'Pick a kind of time off.'; end if;
  insert into public.time_off_requests (employee_id, starts, ends, kind, hours, note)
  values (eid, p_starts, p_ends, p_kind, case when p_kind = 'unpaid' then 0 else greatest(0, least(400, coalesce(p_hours, 0))) end,
          nullif(trim(coalesce(p_note, '')), ''))
  returning * into row;
  return to_jsonb(row);
end $$;

-- They can take back a request that is still pending, or an approved one that hasn't started.
create or replace function public.cancel_time_off(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.time_off_requests set status = 'cancelled', decided_at = now()
  where id = p_id and employee_id = public.my_employee_id()
    and (status = 'pending' or (status = 'approved' and starts > public.rwt_today()));
  if not found then raise exception 'That request can''t be cancelled now. Ask the office.'; end if;
end $$;

-- ---------- grants ----------
revoke all on function public.feet_between(numeric, numeric, numeric, numeric) from public, anon;
revoke all on function public.feet_from_job(uuid, numeric, numeric) from public, anon, authenticated;
revoke all on function public.clock_in(uuid, numeric, numeric, text) from public, anon;
revoke all on function public.clock_out(numeric, numeric, text) from public, anon;
revoke all on function public.my_geofence_feet() from public, anon;
revoke all on function public.crew_daily_report(uuid, text, text, text, jsonb) from public, anon;
revoke all on function public.week_start_of(date) from public, anon;
revoke all on function public.my_week_hours(date) from public, anon;
revoke all on function public.sign_my_hours(date, boolean, text) from public, anon;
revoke all on function public.my_time_off() from public, anon;
revoke all on function public.request_time_off(date, date, text, numeric, text) from public, anon;
revoke all on function public.cancel_time_off(uuid) from public, anon;
grant execute on function public.feet_between(numeric, numeric, numeric, numeric) to authenticated;
grant execute on function public.clock_in(uuid, numeric, numeric, text) to authenticated;
grant execute on function public.clock_out(numeric, numeric, text) to authenticated;
grant execute on function public.my_geofence_feet() to authenticated;
grant execute on function public.crew_daily_report(uuid, text, text, text, jsonb) to authenticated;
grant execute on function public.week_start_of(date) to authenticated;
grant execute on function public.my_week_hours(date) to authenticated;
grant execute on function public.sign_my_hours(date, boolean, text) to authenticated;
grant execute on function public.my_time_off() to authenticated;
grant execute on function public.request_time_off(date, date, text, numeric, text) to authenticated;
grant execute on function public.cancel_time_off(uuid) to authenticated;
