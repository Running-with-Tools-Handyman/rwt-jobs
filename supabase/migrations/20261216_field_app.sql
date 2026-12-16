-- Field app for employees: "My jobs" (only the projects they are on), an "On my way" button that
-- emails the owner and the customer an arrival time, and a clock-in rule: on a day a job is scheduled,
-- the employee taps "On my way" for it before they can clock in to it.
-- Location is saved only at the moment they tap "On my way" or clock in/out, and only the office can see it.
-- Run after 20261216_project_dashboard.sql and 20261216_time_clock.sql.

create table if not exists public.on_my_way (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees (id) on delete cascade,
  request_id uuid not null references public.requests (id) on delete cascade,
  job_id uuid references public.jobs (id) on delete set null,
  sent_at timestamptz not null default now(),
  eta_minutes integer not null check (eta_minutes between 1 and 240),
  eta_at timestamptz not null,
  lat numeric(9, 6), lng numeric(9, 6),
  arrived_at timestamptz
);
create index if not exists on_my_way_emp on public.on_my_way (employee_id, sent_at desc);
create index if not exists on_my_way_req on public.on_my_way (request_id, sent_at desc);
alter table public.on_my_way enable row level security;
drop policy if exists admin_all on public.on_my_way;
create policy admin_all on public.on_my_way for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- Today in Eastern time (the business's day).
create or replace function public.rwt_today() returns date language sql stable as $$
  select (now() at time zone 'America/New_York')::date $$;

-- The job (visit) for a project that is on the schedule for today, if any.
create or replace function public.job_today(p_request uuid) returns uuid language sql stable
  security definer set search_path = public as $$
  select j.id from public.jobs j
  where j.request_id = p_request and j.status in ('scheduled', 'in_progress') and j.scheduled_start is not null
    and (j.scheduled_start at time zone 'America/New_York')::date <= public.rwt_today()
    and (coalesce(j.scheduled_end, j.scheduled_start) at time zone 'America/New_York')::date >= public.rwt_today()
  order by j.scheduled_start limit 1 $$;

-- ---------- employee side ----------
-- The projects this employee is on, with where to go and who to ask for. Nobody else's jobs.
create or replace function public.my_jobs()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare eid uuid := public.my_employee_id();
begin
  if eid is null then return null; end if;
  return coalesce((
    select jsonb_agg(x order by x->>'starts' nulls last, (x->>'number')::int desc) from (
      select jsonb_build_object(
        'id', r.id, 'number', r.number, 'status', r.status, 'role', c.role,
        'work', r.work_types, 'description', r.description,
        'address', p.address, 'town', p.town, 'state', p.state, 'zip', p.zip,
        'lat', coalesce(p.pin_lat, p.lat), 'lng', coalesce(p.pin_lng, p.lng),
        'pin_note', p.pin_note, 'access_notes', p.access_notes,
        'customer', cu.name, 'phone', cu.phone,
        'job_id', j.id, 'starts', j.scheduled_start, 'ends', j.scheduled_end, 'instructions', j.instructions,
        'today', public.job_today(r.id) is not null,
        'omw', (select jsonb_build_object('id', o.id, 'sent_at', o.sent_at, 'eta_at', o.eta_at, 'eta_minutes', o.eta_minutes)
                from public.on_my_way o
                where o.employee_id = eid and o.request_id = r.id
                  and (o.sent_at at time zone 'America/New_York')::date = public.rwt_today()
                order by o.sent_at desc limit 1)) as x
      from public.project_crew c
      join public.requests r on r.id = c.request_id
      left join public.properties p on p.id = r.property_id
      left join public.customers cu on cu.id = r.customer_id
      left join lateral (
        select * from public.jobs j where j.request_id = r.id and j.status in ('scheduled', 'in_progress')
        order by (j.scheduled_end < now()), j.scheduled_start limit 1) j on true
      where c.employee_id = eid and r.status in ('approved', 'scheduled', 'in_progress')
    ) t), '[]'::jsonb);
end $$;

-- "On my way": saves the time and place, then emails the customer and the owner (notify function).
create or replace function public.on_my_way(p_request uuid, p_eta_minutes integer, p_lat numeric default null, p_lng numeric default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  eid uuid := public.my_employee_id(); row public.on_my_way; who text;
begin
  if eid is null then raise exception 'No employee file uses this sign-in. Ask the office.'; end if;
  if not exists (select 1 from public.project_crew c join public.requests r on r.id = c.request_id
                 where c.employee_id = eid and c.request_id = p_request and r.status in ('approved', 'scheduled', 'in_progress')) then
    raise exception 'You are not on this job. Ask the office to add you.';
  end if;
  if p_eta_minutes is null or p_eta_minutes < 1 or p_eta_minutes > 240 then raise exception 'Pick how many minutes until you get there.'; end if;
  if exists (select 1 from public.on_my_way where employee_id = eid and request_id = p_request and sent_at > now() - interval '3 minutes') then
    raise exception 'You just sent this. Wait a few minutes before sending a new time.';
  end if;
  insert into public.on_my_way (employee_id, request_id, job_id, eta_minutes, eta_at, lat, lng)
  values (eid, p_request, public.job_today(p_request), p_eta_minutes, now() + make_interval(mins => p_eta_minutes), p_lat, p_lng)
  returning * into row;
  select coalesce(preferred_name, first_name) || ' ' || last_name into who from public.employees where id = eid;
  insert into public.activity (request_id, actor, event, detail)
  values (p_request, 'employee', 'On my way',
          who || ' · arriving about ' || to_char(row.eta_at at time zone 'America/New_York', 'FMHH12:MI AM'));
  perform public.notify_customer(p_request, 'omw_customer', row.id::text);
  perform public.notify_customer(p_request, 'omw_owner', row.id::text);
  return jsonb_build_object('id', row.id, 'sent_at', row.sent_at, 'eta_at', row.eta_at, 'eta_minutes', row.eta_minutes);
end $$;

-- Clock in: same as before, plus the "On my way first" rule for a job scheduled for today.
create or replace function public.clock_in(p_request uuid default null, p_lat numeric default null, p_lng numeric default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare eid uuid := public.my_employee_id(); row public.time_punches;
begin
  if eid is null then raise exception 'No employee file uses this sign-in. Ask the office.'; end if;
  if exists (select 1 from public.time_punches where employee_id = eid and clock_out is null) then
    raise exception 'You are already clocked in.';
  end if;
  if p_request is not null and public.job_today(p_request) is not null
     and exists (select 1 from public.project_crew where employee_id = eid and request_id = p_request)
     and not exists (select 1 from public.on_my_way where employee_id = eid and request_id = p_request
                     and (sent_at at time zone 'America/New_York')::date = public.rwt_today()) then
    raise exception 'Tap "On my way" for this job first. It lets the office and the customer know you are coming.';
  end if;
  insert into public.time_punches (employee_id, request_id, in_lat, in_lng)
  values (eid, p_request, p_lat, p_lng) returning * into row;
  if p_request is not null then
    update public.on_my_way set arrived_at = now()
    where id = (select id from public.on_my_way where employee_id = eid and request_id = p_request and arrived_at is null
                  and (sent_at at time zone 'America/New_York')::date = public.rwt_today() order by sent_at desc limit 1);
  end if;
  return to_jsonb(row);
end $$;

revoke all on function public.my_jobs() from public, anon;
revoke all on function public.on_my_way(uuid, integer, numeric, numeric) from public, anon;
revoke all on function public.job_today(uuid) from public, anon;
grant execute on function public.my_jobs() to authenticated;
grant execute on function public.on_my_way(uuid, integer, numeric, numeric) to authenticated;
grant execute on function public.job_today(uuid) to authenticated;
