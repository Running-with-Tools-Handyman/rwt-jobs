-- Field app, part 2: employees clock in only to a project they're assigned to, see their schedule day by day,
-- and open a project tracker for each of their projects (progress, visits, crew, materials, approved changes,
-- daily reports, photos). The tracker never shows money: no prices, costs, pay rates, receipts or invoices.
-- Run after 20261216_field_app.sql.

-- Is the signed-in employee on this project's crew, and is the project still open?
create or replace function public.on_my_crew(p_request uuid) returns boolean language sql stable
  security definer set search_path = public as $$
  select exists (select 1 from public.project_crew c join public.requests r on r.id = c.request_id
                 where c.employee_id = public.my_employee_id() and c.request_id = p_request
                   and r.status in ('approved', 'scheduled', 'in_progress')) $$;

-- Clock in: only to an assigned, open project. On a day it is scheduled, "On my way" comes first.
create or replace function public.clock_in(p_request uuid default null, p_lat numeric default null, p_lng numeric default null)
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
  insert into public.time_punches (employee_id, request_id, in_lat, in_lng)
  values (eid, p_request, p_lat, p_lng) returning * into row;
  update public.on_my_way set arrived_at = now()
  where id = (select id from public.on_my_way where employee_id = eid and request_id = p_request and arrived_at is null
                and (sent_at at time zone 'America/New_York')::date = public.rwt_today() order by sent_at desc limit 1);
  return to_jsonb(row);
end $$;

-- Their visits from today for p_days days (Eastern time), one row per scheduled visit on their projects.
create or replace function public.my_schedule(p_days integer default 7)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare eid uuid := public.my_employee_id(); d0 date := public.rwt_today(); d1 date;
begin
  if eid is null then return null; end if;
  d1 := d0 + greatest(1, least(coalesce(p_days, 7), 31)) - 1;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'job_id', j.id, 'request_id', r.id, 'number', r.number, 'status', j.status, 'work', r.work_types,
      'starts', j.scheduled_start, 'ends', j.scheduled_end, 'instructions', j.instructions,
      'address', p.address, 'town', p.town, 'state', p.state, 'zip', p.zip,
      'lat', coalesce(p.pin_lat, p.lat), 'lng', coalesce(p.pin_lng, p.lng), 'customer', cu.name)
      order by j.scheduled_start)
    from public.project_crew c
    join public.requests r on r.id = c.request_id
    join public.jobs j on j.request_id = r.id
    left join public.properties p on p.id = r.property_id
    left join public.customers cu on cu.id = r.customer_id
    where c.employee_id = eid and r.status in ('approved', 'scheduled', 'in_progress')
      and j.status in ('scheduled', 'in_progress') and j.scheduled_start is not null
      and (j.scheduled_start at time zone 'America/New_York')::date <= d1
      and (coalesce(j.scheduled_end, j.scheduled_start) at time zone 'America/New_York')::date >= d0), '[]'::jsonb);
end $$;

-- One project's tracker for a crew member. No money anywhere in it.
create or replace function public.my_project(p_request uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare eid uuid := public.my_employee_id();
begin
  if eid is null or not public.on_my_crew(p_request) then return null; end if;
  return (
    select jsonb_build_object(
      'id', r.id, 'number', r.number, 'status', r.status, 'progress_pct', coalesce(r.progress_pct, 0),
      'work', r.work_types, 'description', r.description,
      'address', p.address, 'town', p.town, 'state', p.state, 'zip', p.zip,
      'lat', coalesce(p.pin_lat, p.lat), 'lng', coalesce(p.pin_lng, p.lng),
      'pin_note', p.pin_note, 'access_notes', p.access_notes,
      'customer', cu.name, 'phone', cu.phone,
      'visits', coalesce((select jsonb_agg(jsonb_build_object('id', j.id, 'status', j.status, 'starts', j.scheduled_start,
                   'ends', j.scheduled_end, 'instructions', j.instructions) order by j.scheduled_start)
                 from public.jobs j where j.request_id = r.id and j.status <> 'cancelled'), '[]'::jsonb),
      'crew', coalesce((select jsonb_agg(jsonb_build_object('name', c.name, 'role', c.role, 'me', c.employee_id = eid,
                   'kind', case when c.sub_id is not null then 'sub' else 'employee' end) order by c.created_at)
                 from public.project_crew c where c.request_id = r.id), '[]'::jsonb),
      'materials', coalesce((select jsonb_agg(jsonb_build_object('item', m.item, 'qty', m.qty, 'unit', m.unit,
                   'status', m.status, 'supplier', m.supplier, 'note', m.note) order by m.sort, m.created_at)
                 from public.project_materials m where m.request_id = r.id and m.status <> 'returned'), '[]'::jsonb),
      'changes', coalesce((select jsonb_agg(jsonb_build_object('number', x.number, 'title', x.title,
                   'description', x.description, 'decided_at', x.decided_at) order by x.number)
                 from public.change_orders x where x.request_id = r.id and x.status = 'approved'), '[]'::jsonb),
      'reports', coalesce((select jsonb_agg(jsonb_build_object('date', d.report_date, 'weather', d.weather,
                   'work_done', d.work_done, 'issues', d.issues, 'next_steps', d.next_steps,
                   'progress_pct', d.progress_pct, 'written_by', d.written_by) order by d.report_date desc, d.created_at desc)
                 from (select * from public.daily_reports where request_id = r.id order by report_date desc, created_at desc limit 30) d), '[]'::jsonb),
      'photos', coalesce((select jsonb_agg(jsonb_build_object('path', ph.storage_path, 'caption', ph.caption,
                   'taken_on', ph.taken_on) order by ph.taken_on desc, ph.created_at desc)
                 from (select * from public.project_photos where request_id = r.id order by taken_on desc, created_at desc limit 60) ph), '[]'::jsonb))
    from public.requests r
    left join public.properties p on p.id = r.property_id
    left join public.customers cu on cu.id = r.customer_id
    where r.id = p_request);
end $$;

-- Crew members can open their project's progress photos (paths "<request id>/photo-…"), nothing else in the bucket.
drop policy if exists project_photos_crew_read on storage.objects;
create policy project_photos_crew_read on storage.objects for select to authenticated
  using (bucket_id = 'project' and split_part(name, '/', 2) like 'photo-%'
         and split_part(name, '/', 1) ~ '^[0-9a-f-]{36}$'
         and public.on_my_crew(split_part(name, '/', 1)::uuid));

revoke all on function public.on_my_crew(uuid) from public, anon;
revoke all on function public.my_schedule(integer) from public, anon;
revoke all on function public.my_project(uuid) from public, anon;
grant execute on function public.on_my_crew(uuid) to authenticated;
grant execute on function public.my_schedule(integer) to authenticated;
grant execute on function public.my_project(uuid) to authenticated;
