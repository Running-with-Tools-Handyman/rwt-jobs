-- Payroll: hours, pay runs and pay stubs for employees, under HR. Run after the HR migrations.
-- The app works out gross pay, overtime and ESTIMATED withholding. It does not move money or file taxes:
-- a payroll service or accountant still pays people, deposits taxes and files the returns.
-- Everything here is private to HR admins (is_hr_admin()), like the rest of HR. Employees can only see
-- their own approved pay stubs, through my_pay_stubs().

-- ---------- withholding setup on each employee (from their W-4 and SC W-4 / NC-4) ----------
alter table public.employees
  add column if not exists w4_filing_status text not null default 'single',
  add column if not exists w4_step2 boolean not null default false,          -- Step 2 box (two jobs)
  add column if not exists w4_dependents numeric(10, 2) not null default 0,  -- Step 3 total
  add column if not exists w4_other_income numeric(12, 2) not null default 0, -- Step 4(a)
  add column if not exists w4_deductions numeric(12, 2) not null default 0,   -- Step 4(b)
  add column if not exists w4_extra numeric(10, 2) not null default 0,        -- Step 4(c), per paycheck
  add column if not exists fed_exempt boolean not null default false,
  add column if not exists withholding_state text not null default 'SC',
  add column if not exists state_allowances integer not null default 0,
  add column if not exists state_extra numeric(10, 2) not null default 0,     -- extra state withholding per paycheck
  add column if not exists state_exempt boolean not null default false;
alter table public.employees drop constraint if exists employees_w4_filing_status_check;
alter table public.employees add constraint employees_w4_filing_status_check
  check (w4_filing_status in ('single', 'married', 'head'));
alter table public.employees drop constraint if exists employees_withholding_state_check;
alter table public.employees add constraint employees_withholding_state_check
  check (withholding_state in ('SC', 'NC'));
alter table public.employees drop constraint if exists employees_state_allowances_check;
alter table public.employees add constraint employees_state_allowances_check
  check (state_allowances between 0 and 30);
update public.employees set withholding_state = 'NC' where work_state = 'NC' and withholding_state = 'SC';

-- ---------- company payroll settings (one row) ----------
create table if not exists public.payroll_settings (
  id integer primary key default 1 check (id = 1),
  workweek_starts integer not null default 1 check (workweek_starts between 0 and 6), -- 0 Sunday, 1 Monday
  sc_sui_rate numeric(6, 3) not null default 1.06,   -- percent, from your SC DEW rate notice
  nc_sui_rate numeric(6, 3) not null default 1.00,   -- percent, from your NC DES rate notice
  payroll_service text,                              -- who actually runs payroll (Gusto, accountant...)
  updated_at timestamptz not null default now()
);
insert into public.payroll_settings (id) values (1) on conflict (id) do nothing;
alter table public.payroll_settings enable row level security;
drop policy if exists hr_admin_all on public.payroll_settings;
create policy hr_admin_all on public.payroll_settings for all to authenticated
  using (public.is_hr_admin()) with check (public.is_hr_admin());

-- ---------- hours ----------
create table if not exists public.time_entries (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees (id) on delete cascade,
  work_date date not null,
  hours numeric(5, 2) not null check (hours > 0 and hours <= 24),
  request_id uuid references public.requests (id) on delete set null,  -- the job, when known
  note text,
  source text not null default 'manual' check (source in ('manual', 'daily_report')),
  source_ref text,             -- daily report id + crew id, so pulling hours twice doesn't double them
  created_at timestamptz not null default now()
);
create index if not exists time_entries_emp_date on public.time_entries (employee_id, work_date);
create unique index if not exists time_entries_source_ref on public.time_entries (source_ref);  -- nulls don't clash
alter table public.time_entries enable row level security;
drop policy if exists hr_admin_all on public.time_entries;
create policy hr_admin_all on public.time_entries for all to authenticated
  using (public.is_hr_admin()) with check (public.is_hr_admin());

-- ---------- pay runs and stubs ----------
create table if not exists public.pay_runs (
  id uuid primary key default gen_random_uuid(),
  period_start date not null,
  period_end date not null,
  pay_date date not null,
  status text not null default 'draft' check (status in ('draft', 'approved', 'paid')),
  notes text,
  created_at timestamptz not null default now(),
  approved_at timestamptz,
  paid_at timestamptz,
  check (period_end >= period_start)
);
create index if not exists pay_runs_pay_date on public.pay_runs (pay_date desc);
alter table public.pay_runs enable row level security;
drop policy if exists hr_admin_all on public.pay_runs;
create policy hr_admin_all on public.pay_runs for all to authenticated
  using (public.is_hr_admin()) with check (public.is_hr_admin());

create table if not exists public.pay_stubs (
  id uuid primary key default gen_random_uuid(),
  pay_run_id uuid not null references public.pay_runs (id) on delete cascade,
  employee_id uuid references public.employees (id) on delete set null,
  employee_name text not null,       -- kept so old stubs still read right
  pay_type text not null,
  rate numeric(10, 2),
  regular_hours numeric(7, 2) not null default 0,
  overtime_hours numeric(7, 2) not null default 0,
  pto_hours numeric(7, 2) not null default 0,
  regular_pay numeric(12, 2) not null default 0,
  overtime_pay numeric(12, 2) not null default 0,
  pto_pay numeric(12, 2) not null default 0,
  bonus numeric(12, 2) not null default 0,
  gross numeric(12, 2) not null default 0,          -- taxable wages
  fed_withholding numeric(12, 2) not null default 0,
  social_security numeric(12, 2) not null default 0,
  medicare numeric(12, 2) not null default 0,
  state text,
  state_withholding numeric(12, 2) not null default 0,
  other_deduction numeric(12, 2) not null default 0,
  other_deduction_note text,
  reimbursement numeric(12, 2) not null default 0,  -- not taxed (mileage, tools, materials they bought)
  net_pay numeric(12, 2) not null default 0,
  employer_ss numeric(12, 2) not null default 0,
  employer_medicare numeric(12, 2) not null default 0,
  futa numeric(12, 2) not null default 0,
  suta numeric(12, 2) not null default 0,
  check_no text,
  notes text,
  created_at timestamptz not null default now(),
  unique (pay_run_id, employee_id)
);
create index if not exists pay_stubs_employee on public.pay_stubs (employee_id);
alter table public.pay_stubs enable row level security;
drop policy if exists hr_admin_all on public.pay_stubs;
create policy hr_admin_all on public.pay_stubs for all to authenticated
  using (public.is_hr_admin()) with check (public.is_hr_admin());

-- An approved or paid run can't be edited by accident: stubs stay as they were approved.
create or replace function public.pay_stubs_locked() returns trigger language plpgsql set search_path = public as $$
declare st text;
begin
  select status into st from public.pay_runs where id = coalesce(new.pay_run_id, old.pay_run_id);
  if st is not null and st <> 'draft' then
    if tg_op = 'UPDATE' and (to_jsonb(new) - 'check_no' - 'notes') = (to_jsonb(old) - 'check_no' - 'notes') then
      return new;   -- check numbers and notes can still be filled in after approval
    end if;
    raise exception 'This pay run is approved. Move it back to draft to change it.';
  end if;
  return coalesce(new, old);
end $$;
drop trigger if exists pay_stubs_locked on public.pay_stubs;
create trigger pay_stubs_locked before insert or update or delete on public.pay_stubs
  for each row execute function public.pay_stubs_locked();

create or replace function public.pay_runs_keep() returns trigger language plpgsql set search_path = public as $$
begin
  if old.status <> 'draft' then raise exception 'Only a draft pay run can be deleted.'; end if;
  return old;
end $$;
drop trigger if exists pay_runs_keep on public.pay_runs;
create trigger pay_runs_keep before delete on public.pay_runs for each row execute function public.pay_runs_keep();

-- ---------- employees see their own stubs ----------
create or replace function public.my_pay_stubs()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(to_jsonb(s) || jsonb_build_object('period_start', r.period_start,
      'period_end', r.period_end, 'pay_date', r.pay_date) order by r.pay_date desc), '[]'::jsonb)
  from public.pay_stubs s join public.pay_runs r on r.id = s.pay_run_id
  where s.employee_id = public.my_employee_id() and r.status in ('approved', 'paid');
$$;
revoke all on function public.my_pay_stubs() from public, anon;
grant execute on function public.my_pay_stubs() to authenticated;
