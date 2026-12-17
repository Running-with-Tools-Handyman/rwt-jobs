-- Medium fixes from the Dec 16, 2026 audit (payroll, time clock, review requests).

-- Pay runs belong to one pay schedule, so a twice-a-month run doesn't pull in weekly people.
alter table public.pay_runs add column if not exists pay_schedule text
  check (pay_schedule is null or pay_schedule in ('weekly', 'biweekly', 'semimonthly', 'monthly'));

-- Optional unpaid lunch taken off clocked shifts longer than 6 hours (0 = off).
alter table public.payroll_settings add column if not exists auto_lunch_minutes int not null default 0
  check (auto_lunch_minutes between 0 and 120);
insert into public.payroll_settings (id) values (1) on conflict (id) do nothing;

create or replace function public.punch_to_entry() returns trigger language plpgsql
  security definer set search_path = public as $$
declare h numeric; lunch numeric := coalesce((select auto_lunch_minutes from public.payroll_settings where id = 1), 0) / 60.0;
begin
  delete from public.time_entries where source_ref = 'punch:' || coalesce(old.id, new.id)::text;
  if tg_op <> 'DELETE' and new.clock_out is not null then
    h := extract(epoch from new.clock_out - new.clock_in) / 3600;
    if h > 6 then h := h - lunch; end if;
    insert into public.time_entries (employee_id, work_date, hours, request_id, note, source, source_ref)
    values (new.employee_id, (new.clock_in at time zone 'America/New_York')::date,
            least(24, greatest(0.01, round(h::numeric, 2))),
            new.request_id,
            concat_ws(' · ', new.note, case when extract(epoch from new.clock_out - new.clock_in) / 3600 > 6 and lunch > 0 then 'unpaid lunch taken off' end),
            'clock', 'punch:' || new.id::text);
  end if;
  return coalesce(new, old);
end $$;

-- Forgotten clock-outs: email the office once when a punch has been open 10 hours.
-- notify kind long_shift (one email per punch: customer_notifications is unique on request/kind/ref).
create or replace function public.alert_long_shifts() returns int language plpgsql
  security definer set search_path = public as $$
declare p record; n int := 0;
begin
  for p in select id, request_id from public.time_punches
           where clock_out is null and clock_in < now() - interval '10 hours' and request_id is not null loop
    perform public.notify_customer(p.request_id, 'long_shift', p.id::text);
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.alert_long_shifts() from public, anon, authenticated;
select cron.unschedule('long-shift-alerts') where exists (select 1 from cron.job where jobname = 'long-shift-alerts');
select cron.schedule('long-shift-alerts', '*/30 * * * *', 'select public.alert_long_shifts()');

-- Review requests: queue them for customers with an email OR a phone (they go out by email now).
create or replace function public.queue_review_request() returns trigger language plpgsql
  security definer set search_path = public as $$
declare s public.settings; c public.customers;
begin
  if new.status in ('completed','paid') and (old.status is null or old.status not in ('completed','paid','closed')) then
    select * into s from public.settings where id = 1;
    if coalesce(s.review_requests_on, true) then
      select * into c from public.customers where id = new.customer_id;
      if c.id is not null and (coalesce(c.phone, '') <> '' or coalesce(c.email, '') <> '') then
        insert into public.review_requests (request_id, customer_id, name, phone, ok_to_text, due_at)
        values (new.id, c.id, c.name, coalesce(c.phone, ''), c.ok_to_text, now() + make_interval(hours => coalesce(s.review_delay_hours, 24)))
        on conflict (request_id) do nothing;
      end if;
    end if;
  end if;
  return new;
end $$;
