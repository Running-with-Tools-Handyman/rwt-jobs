-- Settings > Google: one Google account (the business Gmail) connected to the app, plus time off
-- on employee files. The "google" edge function does all the talking to Google.
--
--   google_settings  one row: which things to send to Google, and where they went (office can read
--                    and change the switches; is_admin()).
--   google_secret    the Google refresh token. Row-level security is on with NO policies, so only the
--                    server (service role) can read it. The browser never sees it.
--   google_links     what the app has put in Google (event, task or contact id per app item), so the
--                    hourly sync updates instead of making copies. Server only.
--   time_off         days off per employee (HR admins only). Approved time off goes on the team calendar.
--
-- Needs pg_net, pg_cron and the cron_key in app_secrets (all already set up for review-requests).

-- ---------- switches ----------
create table if not exists public.google_settings (
  id integer primary key default 1 check (id = 1),
  -- Calendar
  cal_jobs boolean not null default true,           -- scheduled jobs (RWT Jobs calendar)
  cal_crew_invites boolean not null default false,  -- invite the assigned employees to their jobs
  cal_visits boolean not null default true,         -- estimate visits (RWT Visits calendar)
  cal_birthdays boolean not null default true,      -- RWT Team calendar
  cal_anniversaries boolean not null default true,
  cal_time_off boolean not null default true,
  -- Tasks
  task_followups boolean not null default true,     -- new requests, unsigned estimates, past-due invoices
  task_materials boolean not null default true,     -- materials still needed per project
  task_hr boolean not null default true,            -- licenses, documents, trainings, onboarding
  task_equipment boolean not null default true,     -- vehicle and equipment service, sub insurance
  -- Contacts
  contacts_customers boolean not null default true,
  contacts_subs boolean not null default true,
  contacts_employees boolean not null default false,
  -- where things live in Google (filled in by the server)
  google_email text,
  connected_at timestamptz,
  scopes text,
  calendars jsonb not null default '{}'::jsonb,     -- {"jobs": "<calendar id>", "visits": ..., "team": ...}
  tasklists jsonb not null default '{}'::jsonb,     -- {"followups": "<list id>", ...}
  groups jsonb not null default '{}'::jsonb,        -- {"customers": "contactGroups/...", ...}
  last_sync_at timestamptz,
  last_sync_note text,
  last_error text,
  updated_at timestamptz not null default now()
);
insert into public.google_settings (id) values (1) on conflict do nothing;
alter table public.google_settings enable row level security;
drop policy if exists office_read on public.google_settings;
create policy office_read on public.google_settings for select to authenticated using (public.is_admin());
drop policy if exists office_update on public.google_settings;
create policy office_update on public.google_settings for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- The office may only flip the switches; what Google sent back is written by the server.
create or replace function public.google_settings_guard() returns trigger
language plpgsql as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    new.google_email := old.google_email; new.connected_at := old.connected_at; new.scopes := old.scopes;
    new.calendars := old.calendars; new.tasklists := old.tasklists; new.groups := old.groups;
    new.last_sync_at := old.last_sync_at; new.last_sync_note := old.last_sync_note; new.last_error := old.last_error;
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists google_settings_guard on public.google_settings;
create trigger google_settings_guard before update on public.google_settings
  for each row execute function public.google_settings_guard();

-- ---------- the token (server only) ----------
create table if not exists public.google_secret (
  id integer primary key default 1 check (id = 1),
  refresh_token text not null,
  updated_at timestamptz not null default now()
);
alter table public.google_secret enable row level security;   -- no policies on purpose

-- ---------- what is already in Google (server only) ----------
create table if not exists public.google_links (
  key text primary key,            -- e.g. job:<id>, bday:<employee id>:2027, task:est:<id>, contact:cust:<id>
  kind text not null check (kind in ('event', 'task', 'contact')),
  home text not null,              -- calendar id, task list id, or 'contacts'
  google_id text not null,
  hash text not null,              -- what was sent last time, so unchanged items are skipped
  updated_at timestamptz not null default now()
);
alter table public.google_links enable row level security;     -- no policies on purpose

-- ---------- time off ----------
create table if not exists public.time_off (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees (id) on delete cascade,
  start_date date not null,
  end_date date not null,
  kind text not null default 'vacation' check (kind in ('vacation', 'sick', 'personal', 'unpaid', 'holiday', 'other')),
  status text not null default 'approved' check (status in ('requested', 'approved', 'denied')),
  note text,
  created_at timestamptz not null default now(),
  check (end_date >= start_date)
);
create index if not exists time_off_employee_idx on public.time_off (employee_id);
alter table public.time_off enable row level security;
drop policy if exists hr_admin_all on public.time_off;
create policy hr_admin_all on public.time_off for all to authenticated
  using (public.is_hr_admin()) with check (public.is_hr_admin());

-- ---------- hourly sync ----------
do $$ begin
  perform cron.unschedule('google-sync-hourly');
exception when others then null; end $$;
select cron.schedule('google-sync-hourly', '23 * * * *', $cron$
  select net.http_post(
    url := 'https://egjkkbgirefvpqealihs.supabase.co/functions/v1/google',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-key', (select value from public.app_secrets where name = 'cron_key')),
    body := '{"action":"sync"}'::jsonb
  );
$cron$);
