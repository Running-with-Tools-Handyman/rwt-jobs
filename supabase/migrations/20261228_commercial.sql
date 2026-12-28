-- Commercial side of the office app (#/commercial): large contracting projects kept apart from handyman jobs.
-- REVIEW BEFORE APPLYING. Paste into Supabase -> SQL Editor (project RWT Jobs) and run once. Safe to run twice.
--
-- A commercial project is still a row in requests, so photos, change orders, daily reports, receipts, crew and the
-- time clock keep working. A row in commercial_projects is what puts it on the Commercial side.
--
-- Who can see what
--   * Every table here is office-only (is_admin()), like requests and jobs.
--   * Employees on a project's crew can read two things about it through my_commercial_project(): the CURRENT plans
--     (never replaced ones) and the department schedule. No money, contracts or paperwork.
-- Nothing here changes or removes existing data. The only existing tables touched get new optional columns:
-- project_documents (plan versions), project_receipts and project_crew (trade, for budget vs. actual).

create table if not exists public.commercial_projects (
  request_id uuid primary key references public.requests(id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  starts_on date,
  ends_on date,
  retainage_pct numeric(5, 2) not null default 10 check (retainage_pct between 0 and 100),
  created_at timestamptz not null default now(),
  check (ends_on is null or starts_on is null or ends_on >= starts_on)
);

-- ---------- bids ----------
create table if not exists public.commercial_bids (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0),
  client text, contact_name text, phone text, email text,
  address text, town text, state text, zip text,
  walk_on date, due_on date,
  amount numeric(14, 2),
  status text not null default 'bidding' check (status in ('bidding', 'submitted', 'won', 'lost', 'passed')),
  submitted_on date, decided_on date,
  notes text,
  files jsonb not null default '[]',
  request_id uuid references public.requests(id) on delete set null,   -- the project it became
  created_at timestamptz not null default now()
);

-- ---------- department (trade) schedule ----------
create table if not exists public.trade_schedule (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.requests(id) on delete cascade,
  trade text not null,
  task text,
  sub_id uuid references public.subcontractors(id) on delete set null,
  employee_ids uuid[] not null default '{}',
  who text,                                 -- names, kept so it still reads right if someone is removed
  starts_on date not null,
  ends_on date not null,
  status text not null default 'planned' check (status in ('planned', 'working', 'done')),
  after_id uuid references public.trade_schedule(id) on delete set null,   -- can't start until this one is finished
  note text,
  created_at timestamptz not null default now(),
  check (ends_on >= starts_on),
  check (after_id is null or after_id <> id)
);
create index if not exists trade_schedule_request on public.trade_schedule(request_id, starts_on);
create index if not exists trade_schedule_dates on public.trade_schedule(starts_on, ends_on);

-- ---------- money ----------
create table if not exists public.trade_budgets (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.requests(id) on delete cascade,
  trade text not null,
  amount numeric(14, 2) not null default 0,
  created_at timestamptz not null default now(),
  unique (request_id, trade)
);
alter table public.project_receipts add column if not exists trade text;
alter table public.project_crew add column if not exists trade text;

-- Schedule of values: the contract broken into lines that get billed by percent complete.
create table if not exists public.sov_items (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.requests(id) on delete cascade,
  description text not null,
  amount numeric(14, 2) not null default 0,
  sort integer not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists sov_items_request on public.sov_items(request_id, sort);

-- Pay applications. lines is a copy of the schedule of values with the percent done to date, so an old bill never changes.
create table if not exists public.pay_apps (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.requests(id) on delete cascade,
  number integer not null,
  period_to date not null,
  retainage_pct numeric(5, 2) not null default 10 check (retainage_pct between 0 and 100),
  lines jsonb not null default '[]',        -- [{ id, description, amount, pct }]
  completed numeric(14, 2) not null default 0,   -- work done to date
  retainage numeric(14, 2) not null default 0,   -- held back to date
  previous numeric(14, 2) not null default 0,    -- billed on earlier applications
  due numeric(14, 2) not null default 0,         -- completed - retainage - previous
  status text not null default 'draft' check (status in ('draft', 'sent', 'paid')),
  sent_on date, paid_on date, paid_amount numeric(14, 2), paid_how text,
  created_at timestamptz not null default now(),
  unique (request_id, number)
);

-- ---------- sub contracts, payments and lien waivers ----------
create table if not exists public.sub_contracts (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.requests(id) on delete cascade,
  sub_id uuid references public.subcontractors(id) on delete set null,
  sub_name text not null,
  trade text not null,
  amount numeric(14, 2) not null default 0,
  retainage_pct numeric(5, 2) not null default 10 check (retainage_pct between 0 and 100),
  scope text,
  status text not null default 'draft' check (status in ('draft', 'sent', 'signed', 'finished', 'cancelled')),
  signed_on date,
  files jsonb not null default '[]',
  created_at timestamptz not null default now()
);
create index if not exists sub_contracts_request on public.sub_contracts(request_id);

create table if not exists public.sub_payments (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.requests(id) on delete cascade,
  contract_id uuid not null references public.sub_contracts(id) on delete cascade,
  paid_on date not null default current_date,
  amount numeric(14, 2) not null check (amount > 0),
  waiver_type text not null default 'partial' check (waiver_type in ('partial', 'final')),
  waiver_on date,                            -- the day the signed lien waiver came in; empty = still missing
  files jsonb not null default '[]',         -- the signed waiver
  note text,
  created_at timestamptz not null default now()
);
create index if not exists sub_payments_request on public.sub_payments(request_id);
create index if not exists sub_payments_contract on public.sub_payments(contract_id);

-- ---------- paperwork and field records ----------
create table if not exists public.project_permits (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.requests(id) on delete cascade,
  name text not null, permit_no text, authority text,
  status text not null default 'needed' check (status in ('needed', 'applied', 'issued', 'closed')),
  applied_on date, issued_on date, expires_on date,
  fee numeric(12, 2), note text,
  files jsonb not null default '[]',
  created_at timestamptz not null default now()
);
create table if not exists public.city_inspections (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.requests(id) on delete cascade,
  name text not null, trade text,
  inspect_on date, inspector text,
  status text not null default 'to_schedule' check (status in ('to_schedule', 'scheduled', 'passed', 'failed')),
  note text,
  files jsonb not null default '[]',
  created_at timestamptz not null default now()
);
create table if not exists public.rfis (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.requests(id) on delete cascade,
  number integer not null default 1,
  subject text not null, question text, asked_to text,
  asked_on date default current_date, due_on date,
  answer text, answered_on date,
  status text not null default 'open' check (status in ('open', 'answered', 'closed')),
  files jsonb not null default '[]',
  created_at timestamptz not null default now()
);
create table if not exists public.submittals (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.requests(id) on delete cascade,
  number integer not null default 1,
  title text not null, trade text, sent_to text,
  sent_on date, due_on date, returned_on date,
  status text not null default 'to_send' check (status in ('to_send', 'sent', 'approved', 'approved_noted', 'revise', 'rejected')),
  note text,
  files jsonb not null default '[]',
  created_at timestamptz not null default now()
);
create table if not exists public.safety_log (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.requests(id) on delete cascade,
  kind text not null default 'toolbox' check (kind in ('toolbox', 'incident', 'near_miss', 'walk')),
  happened_on date not null default current_date,
  title text not null, details text, people text, action_taken text,
  files jsonb not null default '[]',
  created_at timestamptz not null default now()
);
create table if not exists public.punch_items (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.requests(id) on delete cascade,
  item text not null, location text, trade text, who text, due_on date,
  status text not null default 'open' check (status in ('open', 'fixed', 'accepted')),
  note text,
  files jsonb not null default '[]',
  created_at timestamptz not null default now()
);
create table if not exists public.closeout_items (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.requests(id) on delete cascade,
  title text not null,
  status text not null default 'needed' check (status in ('needed', 'received', 'given')),
  expires_on date, note text,                -- expires_on: when a warranty runs out
  files jsonb not null default '[]',
  created_at timestamptz not null default now()
);
create table if not exists public.project_contacts (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.requests(id) on delete cascade,
  role text not null, name text not null, company text, phone text, email text, note text,
  created_at timestamptz not null default now()
);

-- ---------- plan versions ----------
alter table public.project_documents add column if not exists plan_set uuid;          -- same for every version of one set
alter table public.project_documents add column if not exists version integer not null default 1;
alter table public.project_documents add column if not exists issued_on date;
alter table public.project_documents add column if not exists is_current boolean not null default true;

-- ---------- office-only on every new table ----------
do $$ declare t text; begin
  foreach t in array array['commercial_projects', 'commercial_bids', 'trade_schedule', 'trade_budgets', 'sov_items', 'pay_apps', 'sub_contracts',
    'sub_payments', 'project_permits', 'city_inspections', 'rfis', 'submittals', 'safety_log', 'punch_items', 'closeout_items', 'project_contacts'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists admin_all on public.%I', t);
    execute format('create policy admin_all on public.%I for all to authenticated using (public.is_admin()) with check (public.is_admin())', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    if t not in ('commercial_projects', 'commercial_bids', 'trade_schedule', 'trade_budgets', 'sov_items', 'pay_apps', 'sub_contracts', 'sub_payments') then
      execute format('create index if not exists %I on public.%I (request_id)', t || '_request', t);
    end if;
  end loop;
end $$;

-- ---------- employees: current plans and the department schedule for a project they are on ----------
create or replace function public.my_commercial_project(p_request uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare eid uuid := public.my_employee_id();
begin
  if eid is null or not public.on_my_crew(p_request) then return null; end if;
  return (
    select jsonb_build_object('name', cp.name,
      'plans', coalesce((select jsonb_agg(jsonb_build_object('name', d.name, 'version', d.version, 'issued_on', d.issued_on,
                 'path', d.storage_path, 'added', d.created_at) order by d.name)
               from public.project_documents d where d.request_id = p_request and d.kind = 'plans' and d.is_current), '[]'::jsonb),
      'trades', coalesce((select jsonb_agg(jsonb_build_object('trade', s.trade, 'task', s.task, 'who', s.who, 'starts_on', s.starts_on,
                  'ends_on', s.ends_on, 'status', s.status, 'me', eid = any (s.employee_ids)) order by s.starts_on, s.ends_on)
                from public.trade_schedule s where s.request_id = p_request and s.ends_on >= current_date - 7), '[]'::jsonb))
    from public.commercial_projects cp where cp.request_id = p_request);
end $$;
revoke all on function public.my_commercial_project(uuid) from public, anon;
grant execute on function public.my_commercial_project(uuid) to authenticated;

create or replace function public.crew_can_read_plan(p_path text) returns boolean language sql stable
  security definer set search_path = public as $$
  select exists (select 1 from public.project_documents d join public.commercial_projects cp on cp.request_id = d.request_id
                 where d.storage_path = p_path and d.kind = 'plans' and d.is_current and public.on_my_crew(d.request_id)) $$;
revoke all on function public.crew_can_read_plan(text) from public, anon;
grant execute on function public.crew_can_read_plan(text) to authenticated;

drop policy if exists project_plans_crew_read on storage.objects;
create policy project_plans_crew_read on storage.objects for select to authenticated
  using (bucket_id = 'project' and split_part(name, '/', 2) like 'doc-%' and public.crew_can_read_plan(name));

notify pgrst, 'reload schema';
