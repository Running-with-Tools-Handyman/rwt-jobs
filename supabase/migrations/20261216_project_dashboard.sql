-- Project dashboard: crew (employees and subs on a project), materials, change orders,
-- daily reports, receipts, progress photos, progress percentage and a contract amount.
-- REVIEW BEFORE APPLYING. Paste into Supabase -> SQL Editor (project RWT Jobs) and run once.
-- Safe to run twice: every statement checks whether its object already exists.
--
-- Who can see what
--   * Every new table is office-only (is_admin()), like requests and jobs. Homeowners, subs and
--     employees cannot read any of it.
--   * Receipts and progress photos go in a new PRIVATE storage bucket "project" that only the
--     office can read or write, so a homeowner can never list receipts under their property.
--   * Office users who are not HR admins still need to pick employees for a crew. crew_options()
--     hands them names and job titles only; pay rates come back only for HR admins.

-- ---------- on the job itself ----------
alter table public.requests add column if not exists progress_pct integer not null default 0;
alter table public.requests add column if not exists contract_amount numeric(12, 2);
do $$ begin
  alter table public.requests add constraint requests_progress_pct_range check (progress_pct between 0 and 100);
exception when duplicate_object then null; end $$;

-- ---------- who is assigned ----------
create table if not exists public.project_crew (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.requests(id) on delete cascade,
  employee_id uuid references public.employees(id) on delete set null,
  sub_id uuid references public.subcontractors(id) on delete set null,
  name text not null,                      -- kept so the crew list still reads right if the person is removed
  role text,                               -- e.g. Lead, Helper, Electrician
  hourly_cost numeric(10, 2),              -- employees: what an hour costs you (for project financials)
  agreed_amount numeric(12, 2),            -- subs: what you agreed to pay them for this project
  note text,
  created_at timestamptz not null default now(),
  check ((employee_id is not null)::int + (sub_id is not null)::int <= 1)
);
create index if not exists project_crew_request on public.project_crew(request_id);
create unique index if not exists project_crew_one_employee on public.project_crew(request_id, employee_id) where employee_id is not null;
create unique index if not exists project_crew_one_sub on public.project_crew(request_id, sub_id) where sub_id is not null;

-- ---------- materials ----------
create table if not exists public.project_materials (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.requests(id) on delete cascade,
  item text not null,
  qty numeric(10, 2) not null default 1,
  unit text,
  unit_cost numeric(10, 2),
  supplier text,
  status text not null default 'needed' check (status in ('needed', 'ordered', 'on_site', 'installed', 'returned')),
  note text,
  sort integer not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists project_materials_request on public.project_materials(request_id);

-- ---------- change orders ----------
create table if not exists public.change_orders (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.requests(id) on delete cascade,
  number integer not null default 1,
  title text not null,
  description text,
  amount numeric(12, 2) not null default 0,   -- negative for a credit
  status text not null default 'pending' check (status in ('pending', 'approved', 'declined')),
  approved_by text,                          -- how the client said yes: text, phone call, in person, signed
  decided_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists change_orders_request on public.change_orders(request_id);

-- ---------- daily reports ----------
create table if not exists public.daily_reports (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.requests(id) on delete cascade,
  report_date date not null default current_date,
  hours jsonb not null default '[]'::jsonb,  -- [{ "crew_id": uuid, "name": text, "hours": number }]
  weather text,
  work_done text,
  issues text,
  next_steps text,
  progress_pct integer check (progress_pct is null or progress_pct between 0 and 100),
  written_by text,
  created_at timestamptz not null default now()
);
create index if not exists daily_reports_request on public.daily_reports(request_id, report_date desc);

-- ---------- receipts ----------
create table if not exists public.project_receipts (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.requests(id) on delete cascade,
  vendor text not null,
  amount numeric(12, 2) not null,
  purchased_on date not null default current_date,
  category text not null default 'materials' check (category in ('materials', 'tools', 'equipment rental', 'permit', 'dump fees', 'fuel', 'other')),
  paid_by text,
  note text,
  storage_path text,                         -- photo of the receipt in the "project" bucket
  created_at timestamptz not null default now()
);
create index if not exists project_receipts_request on public.project_receipts(request_id);

-- ---------- progress photos ----------
create table if not exists public.project_photos (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.requests(id) on delete cascade,
  storage_path text not null,
  caption text,
  taken_on date not null default current_date,
  created_at timestamptz not null default now()
);
create index if not exists project_photos_request on public.project_photos(request_id);

-- ---------- office-only access ----------
do $$
declare t text;
begin
  foreach t in array array['project_crew', 'project_materials', 'change_orders', 'daily_reports', 'project_receipts', 'project_photos'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists admin_all on public.%I', t);
    execute format('create policy admin_all on public.%I for all to authenticated using (public.is_admin()) with check (public.is_admin())', t);
  end loop;
end $$;

insert into storage.buckets (id, name, public)
values ('project', 'project', false)
on conflict (id) do nothing;

drop policy if exists project_files_read on storage.objects;
create policy project_files_read on storage.objects for select to authenticated
  using (bucket_id = 'project' and public.is_admin());
drop policy if exists project_files_insert on storage.objects;
create policy project_files_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'project' and public.is_admin());
drop policy if exists project_files_update on storage.objects;
create policy project_files_update on storage.objects for update to authenticated
  using (bucket_id = 'project' and public.is_admin());
drop policy if exists project_files_delete on storage.objects;
create policy project_files_delete on storage.objects for delete to authenticated
  using (bucket_id = 'project' and public.is_admin());

-- ---------- employees the office can put on a crew ----------
-- Names and titles for any office user; pay rate only for HR admins (it is HR data).
create or replace function public.crew_options()
returns table (id uuid, name text, job_title text, phone text, pay_rate numeric, pay_type text)
language sql stable security definer set search_path = public as $$
  select e.id,
         coalesce(nullif(e.preferred_name, ''), e.first_name) || ' ' || e.last_name,
         e.job_title,
         e.phone,
         case when public.is_hr_admin() then e.pay_rate end,
         case when public.is_hr_admin() then e.pay_type end
  from public.employees e
  where public.is_admin() and e.status in ('active', 'on_leave')
  order by e.first_name, e.last_name;
$$;
revoke all on function public.crew_options() from public, anon;
grant execute on function public.crew_options() to authenticated;
