-- Required training videos, for employees and subs: the table. Run after 20261216_hr_tests.sql and 20261216_sub_trainings.sql.
-- The functions that use it are in 20261228_training_osha.sql (run that next).
--
-- Every YouTube video in a training's links is now REQUIRED: the employee watches it inside the app,
-- and the test will not open (and cannot be submitted) until every required video is watched.
--
-- How watching is counted: a video is split into 10-second pieces. The app reports a piece only after
-- the employee actually played it at normal speed (skipping ahead does not count), and the database
-- refuses to credit pieces faster than real time passes. A video counts as watched at 90% of its pieces.
-- Progress is kept per training record, so it survives closing the app, and a renewal (a new record)
-- means watching again. If a video will not play in the app (the owner removed it, or embedding is off),
-- the app marks it "won't play" and the office can excuse it from the employee's file.

create table if not exists public.training_video_views (
  id uuid primary key default gen_random_uuid(),
  record_id uuid references public.training_records (id) on delete cascade,          -- an employee's training
  sub_record_id uuid references public.sub_training_records (id) on delete cascade,  -- or a sub's training
  employee_id uuid references public.employees (id) on delete cascade,
  sub_id uuid references public.subcontractors (id) on delete cascade,
  training_id uuid not null references public.safety_trainings (id) on delete cascade,
  video_id text not null check (video_id ~ '^[A-Za-z0-9_-]{11}$'),   -- YouTube id
  duration_sec integer check (duration_sec between 1 and 36000),
  pieces integer[] not null default '{}',     -- 10-second pieces watched, by index from 0
  watched_pct integer not null default 0,
  completed_at timestamptz,
  unplayable boolean not null default false,  -- the app could not play it
  excused_by text,                            -- office person who excused a video that will not play
  first_seen_at timestamptz not null default now(),
  last_beat_at timestamptz,
  check ((record_id is null) <> (sub_record_id is null)),
  unique (record_id, video_id),
  unique (sub_record_id, video_id)
);
create index if not exists training_video_views_employee_idx on public.training_video_views (employee_id);
create index if not exists training_video_views_sub_idx on public.training_video_views (sub_id);
alter table public.training_video_views enable row level security;
-- HR admins see employees' viewing; office admins see subs' viewing (same split as the training records).
drop policy if exists hr_admin_all on public.training_video_views;
create policy hr_admin_all on public.training_video_views for all to authenticated
  using (case when record_id is not null then public.is_hr_admin() else public.is_admin() end)
  with check (case when record_id is not null then public.is_hr_admin() else public.is_admin() end);
