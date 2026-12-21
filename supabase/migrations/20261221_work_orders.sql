-- Work orders: one page for employees and subs, with its own tick-off task list and things to bring.
-- An employee can now be put on a visit (jobs.employee_id) and gets the work order by email like a sub does.
-- Run after 20261216_field_app_schedule.sql, and before deploying the portal and notify functions that use it.
-- Safe to run again.

alter table public.jobs add column if not exists employee_id uuid references public.employees (id) on delete set null;
alter table public.jobs add column if not exists tasks jsonb;   -- [{id, title, detail, qty, unit, done_at}], never a price; null = made before this
alter table public.jobs add column if not exists bring jsonb;   -- [{id, item, model, qty, loaded}]
create index if not exists jobs_employee on public.jobs (employee_id, scheduled_start) where employee_id is not null;
do $$ begin
  alter table public.jobs add constraint jobs_one_person check (employee_id is null or sub_id is null);
exception when duplicate_object then null; end $$;

-- A work order filled in but not sent yet (office only, requests already has admin-only rules).
alter table public.requests add column if not exists work_draft jsonb;

-- "On my way" from the work order page can also come from a sub or the owner, who have no employee file.
alter table public.on_my_way alter column employee_id drop not null;

-- Emails when a visit is put on the schedule, moved, handed to someone else, or finished.
create or replace function public.trg_notify_job() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'scheduled' and new.scheduled_start is not null
     and (tg_op = 'INSERT' or new.scheduled_start is distinct from old.scheduled_start) then
    perform notify_customer(new.request_id, 'scheduled', new.id::text || ':' || new.scheduled_start::text);
  end if;
  -- Work order to the sub: new job, new date, or a different sub
  if new.sub_id is not null and new.status = 'scheduled' and new.scheduled_start is not null
     and (tg_op = 'INSERT' or new.scheduled_start is distinct from old.scheduled_start or new.sub_id is distinct from old.sub_id) then
    perform notify_customer(new.request_id, 'sub_work_order', new.id::text || ':' || new.sub_id::text || ':' || new.scheduled_start::text);
  end if;
  -- The same for an employee
  if new.employee_id is not null and new.status = 'scheduled' and new.scheduled_start is not null
     and (tg_op = 'INSERT' or new.scheduled_start is distinct from old.scheduled_start or new.employee_id is distinct from old.employee_id) then
    perform notify_customer(new.request_id, 'crew_work_order', new.id::text || ':' || new.employee_id::text || ':' || new.scheduled_start::text);
  end if;
  -- "Your job is done" and the final invoice wait for the last visit
  if tg_op = 'UPDATE' and new.status = 'completed' and old.status is distinct from 'completed'
     and not exists (select 1 from jobs j where j.request_id = new.request_id and j.id <> new.id and j.status in ('scheduled', 'in_progress')) then
    perform notify_customer(new.request_id, 'complete', new.id::text);
    begin
      perform draft_final_invoice(new.request_id);
    exception when others then
      raise warning 'draft_final_invoice failed: %', sqlerrm;  -- never block marking a job complete
    end;
  end if;
  return new;
end $$;

-- My jobs and My schedule: the same as before, plus the link to the employee's own work order. A sub's work
-- order is left out because it shows the sub's pay.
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
        'work_order', case when j.sub_id is null and (j.employee_id is null or j.employee_id = eid) then j.token end,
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
        order by (j.scheduled_end < now()), (j.employee_id is distinct from eid), j.scheduled_start limit 1) j on true
      where c.employee_id = eid and r.status in ('approved', 'scheduled', 'in_progress')
    ) t), '[]'::jsonb);
end $$;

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
      'lat', coalesce(p.pin_lat, p.lat), 'lng', coalesce(p.pin_lng, p.lng), 'customer', cu.name,
      'work_order', case when j.sub_id is null and (j.employee_id is null or j.employee_id = eid) then j.token end)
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

revoke all on function public.trg_notify_job() from public, anon, authenticated;
revoke all on function public.my_jobs() from public, anon;
revoke all on function public.my_schedule(integer) from public, anon;
grant execute on function public.my_jobs() to authenticated;
grant execute on function public.my_schedule(integer) to authenticated;
