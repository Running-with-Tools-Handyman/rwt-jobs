-- Report a bug (office users only).
--   * bug_reports: one row per report, sent from the "Report a bug" button on office screens.
--   * Screenshots go in a new PRIVATE storage bucket "bugs" (<report id>.png). No public address.
--   * Right after a report is saved, the bug-report edge function emails it to the business
--     email (settings.business_email) with the screenshot attached.
--   * Every evening at 9 PM Eastern the same function emails a list of the day's bugs and the
--     ones still waiting, with a link to Claude to approve the fix plans.
--   * Claude reads new rows, writes claude_plan and sets status 'planned'. The owner approves in
--     Claude or with the Approve button on #/bugs (status 'approved'); only then is a fix made.
-- Needs the pg_net and pg_cron extensions (both already on) and the cron_key in app_secrets
-- (already there for review-requests). Safe to run more than once.

create sequence if not exists public.bug_reports_number_seq;

create table if not exists public.bug_reports (
  id uuid primary key default gen_random_uuid(),
  number int not null unique default nextval('public.bug_reports_number_seq'),
  created_at timestamptz not null default now(),
  reported_by uuid default auth.uid() references auth.users(id) on delete set null,
  reporter_email text,
  description text not null check (length(trim(description)) > 0),
  page_url text,
  page_title text,
  screenshot_path text,              -- in the private "bugs" bucket
  browser text,                      -- e.g. "Chrome on Windows"
  user_agent text,
  viewport text,                     -- e.g. "1280x800 @2x"
  errors jsonb not null default '[]'::jsonb,   -- last errors the page hit before the report
  seen_at timestamptz,               -- when the button was pressed
  status text not null default 'new'
    check (status in ('new', 'planned', 'approved', 'fixing', 'fixed', 'closed')),
  claude_plan text,                  -- Claude's audit and fix plan
  planned_at timestamptz,
  approved_at timestamptz,
  fix_pr text,                       -- link to the pull request with the fix
  emailed_at timestamptz,            -- the instant email went out
  email_detail text,
  updated_at timestamptz not null default now()
);
alter sequence public.bug_reports_number_seq owned by public.bug_reports.number;
create index if not exists bug_reports_created_idx on public.bug_reports (created_at desc);
create index if not exists bug_reports_status_idx on public.bug_reports (status);

alter table public.bug_reports enable row level security;
drop policy if exists bug_reports_admin on public.bug_reports;
create policy bug_reports_admin on public.bug_reports for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create or replace function public.bug_reports_touch() returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  if new.status = 'planned' and old.status is distinct from 'planned' and new.planned_at is null then new.planned_at := now(); end if;
  if new.status = 'approved' and old.status is distinct from 'approved' and new.approved_at is null then new.approved_at := now(); end if;
  return new;
end $$;
drop trigger if exists bug_reports_touch on public.bug_reports;
create trigger bug_reports_touch before update on public.bug_reports
  for each row execute function public.bug_reports_touch();

-- ---------- private screenshot bucket ----------
insert into storage.buckets (id, name, public) values ('bugs', 'bugs', false)
  on conflict (id) do update set public = false;
drop policy if exists bugs_files_read on storage.objects;
create policy bugs_files_read on storage.objects for select to authenticated
  using (bucket_id = 'bugs' and public.is_admin());
drop policy if exists bugs_files_insert on storage.objects;
create policy bugs_files_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'bugs' and public.is_admin());

-- ---------- email the owner the moment a bug comes in ----------
create or replace function public.bug_reports_alert() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform net.http_post(
    url := 'https://egjkkbgirefvpqealihs.supabase.co/functions/v1/bug-report',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-cron-key', (select value from public.app_secrets where name = 'cron_key')),
    body := jsonb_build_object('kind', 'new', 'id', new.id)
  );
  return new;
exception when others then
  return new;   -- never lose a bug report because the email could not be queued
end $$;
drop trigger if exists bug_reports_alert on public.bug_reports;
create trigger bug_reports_alert after insert on public.bug_reports
  for each row execute function public.bug_reports_alert();

-- ---------- end-of-day list ----------
-- Runs at 01:00 and 02:00 UTC; the function only sends at 9 PM New York time, so it is right
-- in both summer and winter time.
do $$ begin
  perform cron.unschedule('bug-report-eod');
exception when others then null; end $$;
select cron.schedule('bug-report-eod', '0 1,2 * * *', $cron$
  select net.http_post(
    url := 'https://egjkkbgirefvpqealihs.supabase.co/functions/v1/bug-report',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-key', (select value from public.app_secrets where name = 'cron_key')),
    body := '{"kind":"eod"}'::jsonb
  );
$cron$);

notify pgrst, 'reload schema';
