-- Site reports: one row per report written in the office app's Reports tab.
-- The owner fills in `content` from the form. The builder workflow (.github/workflows/reports.yml)
-- turns it into a PDF and a ZIP and records them in `output`.

create table public.site_reports (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),   -- when the content last changed (see the trigger)
  content jsonb not null default '{}'::jsonb,       -- the form: job, notes, photo ids
  status text not null default 'draft' check (status in ('draft', 'queued', 'building', 'ready', 'error')),
  build_id uuid,                                    -- the build this row is waiting for
  build_requested_at timestamptz,
  build_error text,                                 -- why the last build failed, in words for the owner
  output jsonb                                      -- the last finished build: paths, file names, page count
);

create index site_reports_queued_idx on public.site_reports (build_requested_at) where status = 'queued';

-- The owner only, the same rule as the other office tables.
alter table public.site_reports enable row level security;
create policy admin_all on public.site_reports
  for all to authenticated using (is_admin()) with check (is_admin());

-- The app compares `updated_at` with the time a build was asked for, to say when a PDF is older than
-- the text. Both are stamped here, by the database's clock, so a phone with a wrong clock cannot make
-- a fresh PDF look out of date: `updated_at` moves only when the content changes, and
-- `build_requested_at` is set to now whenever a build is asked for.
create function public.site_reports_touch() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.content is distinct from old.content then
    new.updated_at := now();
  else
    new.updated_at := old.updated_at;
  end if;
  if new.build_requested_at is not null and new.build_requested_at is distinct from old.build_requested_at then
    new.build_requested_at := now();
  end if;
  return new;
end;
$$;

create trigger site_reports_touch before update on public.site_reports
  for each row execute function public.site_reports_touch();

-- Report photos and finished files: <report id>/<photo id>.jpg and <report id>/out/<build id>/...
-- A bucket of its own, private, and the owner only. The builder workflow never signs in: it gets
-- short-lived links from the "reports" edge function.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('reports', 'reports', false, 52428800, array['image/jpeg', 'application/pdf', 'application/zip'])
on conflict (id) do nothing;

create policy reports_admin_all on storage.objects
  for all to authenticated
  using (bucket_id = 'reports' and is_admin())
  with check (bucket_id = 'reports' and is_admin());
