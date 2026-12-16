-- Time clock: employees clock in and out from their phone on their HR page. Each finished punch becomes
-- hours on the payroll timesheet (time_entries, source 'clock'). The office can fix or delete punches.
-- Location is saved only at the moment of clocking in or out, and only if the phone allows it.
-- Run after 20261216_payroll.sql (and 20261216_project_dashboard.sql, for picking the job).

alter table public.time_entries drop constraint if exists time_entries_source_check;
alter table public.time_entries add constraint time_entries_source_check
  check (source in ('manual', 'daily_report', 'clock'));

create table if not exists public.time_punches (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees (id) on delete cascade,
  clock_in timestamptz not null default now(),
  clock_out timestamptz,
  request_id uuid references public.requests (id) on delete set null,
  in_lat numeric(9, 6), in_lng numeric(9, 6),
  out_lat numeric(9, 6), out_lng numeric(9, 6),
  note text,
  edited_by_office boolean not null default false,
  created_at timestamptz not null default now(),
  check (clock_out is null or clock_out > clock_in)
);
create index if not exists time_punches_emp on public.time_punches (employee_id, clock_in desc);
create unique index if not exists time_punches_one_open on public.time_punches (employee_id) where clock_out is null;
alter table public.time_punches enable row level security;
drop policy if exists hr_admin_all on public.time_punches;
create policy hr_admin_all on public.time_punches for all to authenticated
  using (public.is_hr_admin()) with check (public.is_hr_admin());

-- Keep the timesheet in step with punches: one time entry per finished punch, dated by the
-- clock-in day in Eastern time.
create or replace function public.punch_to_entry() returns trigger language plpgsql
  security definer set search_path = public as $$
begin
  delete from public.time_entries where source_ref = 'punch:' || coalesce(old.id, new.id)::text;
  if tg_op <> 'DELETE' and new.clock_out is not null then
    insert into public.time_entries (employee_id, work_date, hours, request_id, note, source, source_ref)
    values (new.employee_id, (new.clock_in at time zone 'America/New_York')::date,
            least(24, greatest(0.01, round((extract(epoch from new.clock_out - new.clock_in) / 3600)::numeric, 2))),
            new.request_id, new.note, 'clock', 'punch:' || new.id::text);
  end if;
  return coalesce(new, old);
end $$;
drop trigger if exists punch_to_entry on public.time_punches;
create trigger punch_to_entry after insert or update or delete on public.time_punches
  for each row execute function public.punch_to_entry();

-- ---------- employee side ----------
-- Their open punch, this week's punches, and the jobs they're on (to pick from when clocking in).
create or replace function public.my_clock()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  eid uuid := public.my_employee_id();
  wk date := (now() at time zone 'America/New_York')::date
             - ((extract(isodow from (now() at time zone 'America/New_York')))::int - 1);
  jobs jsonb := '[]'::jsonb;
begin
  if eid is null then return null; end if;
  if to_regclass('public.project_crew') is not null then
    execute $q$
      select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'label',
               '#' || r.number || coalesce(' · ' || p.address, '')) order by r.number desc), '[]'::jsonb)
      from public.project_crew c join public.requests r on r.id = c.request_id
      left join public.properties p on p.id = r.property_id
      where c.employee_id = $1 and r.status in ('approved', 'scheduled', 'in_progress')$q$
    into jobs using eid;
  end if;
  return jsonb_build_object(
    'open', (select to_jsonb(t) from public.time_punches t where t.employee_id = eid and t.clock_out is null limit 1),
    'week', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'clock_in', t.clock_in, 'clock_out', t.clock_out,
                       'request_id', t.request_id) order by t.clock_in desc)
                      from public.time_punches t
                      where t.employee_id = eid and (t.clock_in at time zone 'America/New_York')::date >= wk), '[]'::jsonb),
    'jobs', jobs);
end $$;

create or replace function public.clock_in(p_request uuid default null, p_lat numeric default null, p_lng numeric default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare eid uuid := public.my_employee_id(); row public.time_punches;
begin
  if eid is null then raise exception 'No employee file uses this sign-in. Ask the office.'; end if;
  if exists (select 1 from public.time_punches where employee_id = eid and clock_out is null) then
    raise exception 'You are already clocked in.';
  end if;
  insert into public.time_punches (employee_id, request_id, in_lat, in_lng)
  values (eid, p_request, p_lat, p_lng) returning * into row;
  return to_jsonb(row);
end $$;

create or replace function public.clock_out(p_lat numeric default null, p_lng numeric default null, p_note text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare eid uuid := public.my_employee_id(); row public.time_punches;
begin
  if eid is null then raise exception 'No employee file uses this sign-in. Ask the office.'; end if;
  update public.time_punches set clock_out = greatest(now(), clock_in + interval '1 minute'), out_lat = p_lat, out_lng = p_lng,
         note = nullif(trim(coalesce(p_note, '')), '')
  where employee_id = eid and clock_out is null returning * into row;
  if row.id is null then raise exception 'You are not clocked in.'; end if;
  return to_jsonb(row);
end $$;

revoke all on function public.my_clock() from public, anon;
revoke all on function public.clock_in(uuid, numeric, numeric) from public, anon;
revoke all on function public.clock_out(numeric, numeric, text) from public, anon;
revoke all on function public.punch_to_entry() from public, anon, authenticated;
grant execute on function public.my_clock() to authenticated;
grant execute on function public.clock_in(uuid, numeric, numeric) to authenticated;
grant execute on function public.clock_out(numeric, numeric, text) to authenticated;
