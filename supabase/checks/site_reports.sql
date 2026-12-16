-- Run once after applying supabase/migrations/20261216_site_reports.sql, as the database owner.
-- It adds two probe rows, looks at them as three kinds of visitor, and rolls everything back, so
-- nothing is left behind. Any line that starts with FAIL stops it; the last line is the all-clear.

begin;

insert into public.site_reports (id) values ('00000000-0000-4000-8000-00000000c0de');
insert into storage.objects (bucket_id, name) values ('reports', '00000000-0000-4000-8000-00000000c0de/probe.jpg');

-- 1. A visitor who is not signed in sees nothing and can add nothing.
set local role anon;
do $$
begin
  if exists (select 1 from public.site_reports) then
    raise exception 'FAIL: a visitor who is not signed in can read reports';
  end if;
  if exists (select 1 from storage.objects where bucket_id = 'reports') then
    raise exception 'FAIL: a visitor who is not signed in can see report files';
  end if;
  begin
    insert into public.site_reports default values;
    raise exception 'FAIL: a visitor who is not signed in can add a report';
  exception when insufficient_privilege then null;
  end;
end;
$$;
reset role;

-- 2. Someone signed in who is not the owner (a homeowner or a realtor) is treated the same way.
select set_config('request.jwt.claims', '{"role": "authenticated", "email": "not-the-owner@example.com"}', true);
set local role authenticated;
do $$
begin
  if exists (select 1 from public.site_reports) then
    raise exception 'FAIL: a signed-in visitor who is not the owner can read reports';
  end if;
  if exists (select 1 from storage.objects where bucket_id = 'reports') then
    raise exception 'FAIL: a signed-in visitor who is not the owner can see report files';
  end if;
  begin
    insert into public.site_reports default values;
    raise exception 'FAIL: a signed-in visitor who is not the owner can add a report';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into storage.objects (bucket_id, name) values ('reports', '00000000-0000-4000-8000-00000000beef/probe.jpg');
    raise exception 'FAIL: a signed-in visitor who is not the owner can add a report file';
  exception when insufficient_privilege then null;
  end;
end;
$$;
reset role;

-- 3. The owner can read and write both, and the two timestamps come from the database.
select set_config('request.jwt.claims',
  json_build_object('role', 'authenticated', 'email', (select email from public.admin_emails limit 1))::text, true);
set local role authenticated;
do $$
declare
  probe public.site_reports;
begin
  if not exists (select 1 from public.site_reports where id = '00000000-0000-4000-8000-00000000c0de') then
    raise exception 'FAIL: the owner cannot read reports';
  end if;
  if not exists (select 1 from storage.objects where bucket_id = 'reports') then
    raise exception 'FAIL: the owner cannot see report files';
  end if;
  insert into public.site_reports default values;

  update public.site_reports set updated_at = '2000-01-01', build_requested_at = '2000-01-01', status = 'queued'
    where id = '00000000-0000-4000-8000-00000000c0de' returning * into probe;
  if probe.updated_at < '2020-01-01' then
    raise exception 'FAIL: updated_at can be set by hand';
  end if;
  if probe.build_requested_at < '2020-01-01' then
    raise exception 'FAIL: build_requested_at was not stamped by the database';
  end if;
  begin
    update public.site_reports set status = 'finished' where id = '00000000-0000-4000-8000-00000000c0de';
    raise exception 'FAIL: a status outside the five is accepted';
  exception when check_violation then null;
  end;
end;
$$;
reset role;

rollback;
select 'OK: reports and report files are owner-only, and the timestamps come from the database' as result;
