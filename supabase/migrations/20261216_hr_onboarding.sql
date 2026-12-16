-- Onboarding links: the owner sends a new (prospective) or current employee a private link. They sign in
-- with their personal email (Google, an emailed link, or a password), which ties that login to their
-- employee file, then fill in their own details and upload photos of their driver's license and ID.
-- Run after 20261216_hr_tests.sql.

alter table public.employees drop constraint if exists employees_status_check;
alter table public.employees add constraint employees_status_check
  check (status in ('candidate', 'active', 'on_leave', 'terminated'));
alter table public.employees add column if not exists onboarded_at timestamptz;

create table if not exists public.employee_invites (
  token text primary key default encode(extensions.gen_random_bytes(24), 'hex'),
  employee_id uuid not null references public.employees (id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '14 days',
  used_at timestamptz,
  used_by_email text
);
create index if not exists employee_invites_employee_idx on public.employee_invites (employee_id);
alter table public.employee_invites enable row level security;
drop policy if exists hr_admin_all on public.employee_invites;
create policy hr_admin_all on public.employee_invites for all to authenticated
  using (public.is_hr_admin()) with check (public.is_hr_admin());

-- What the link shows before anyone signs in: just a first name and whether it still works.
create or replace function public.invite_info(p_token text)
returns jsonb language sql stable security definer set search_path = public as $$
  select case when i.token is null then jsonb_build_object('ok', false, 'reason', 'This link is not valid.')
    when i.used_at is not null then jsonb_build_object('ok', false, 'used', true, 'reason', 'This link was already used. Sign in with the email you used before.')
    when i.expires_at < now() then jsonb_build_object('ok', false, 'reason', 'This link has expired. Ask the office for a new one.')
    else jsonb_build_object('ok', true, 'first_name', coalesce(e.preferred_name, e.first_name)) end
  from (select 1) one
  left join public.employee_invites i on i.token = p_token
  left join public.employees e on e.id = i.employee_id;
$$;
revoke all on function public.invite_info(text) from public;
grant execute on function public.invite_info(text) to anon, authenticated;

-- Ties the signed-in login (its email) to the employee file the link was made for.
create or replace function public.claim_invite(p_token text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  em text := lower(coalesce(auth.jwt() ->> 'email', ''));
  inv public.employee_invites;
  cur text;
begin
  if em = '' then raise exception 'Please sign in first.'; end if;
  select * into inv from public.employee_invites where token = p_token for update;
  if inv.token is null then raise exception 'This link is not valid.'; end if;
  if inv.used_at is not null then
    if lower(coalesce(inv.used_by_email, '')) = em then return inv.employee_id; end if;
    raise exception 'This link was already used with a different email.';
  end if;
  if inv.expires_at < now() then raise exception 'This link has expired. Ask the office for a new one.'; end if;
  select lower(coalesce(email, '')) into cur from public.employees where id = inv.employee_id;
  if cur <> '' and cur <> em then
    raise exception 'This link is for a different email. Sign in with the email the office has for you, or ask them to clear it.';
  end if;
  if exists (select 1 from public.employees where lower(email) = em and id <> inv.employee_id) then
    raise exception 'That email is already on another employee file. Ask the office.';
  end if;
  update public.employees set email = em where id = inv.employee_id;
  update public.employee_invites set used_at = now(), used_by_email = em where token = p_token;
  return inv.employee_id;
end;
$$;
revoke all on function public.claim_invite(text) from public, anon;
grant execute on function public.claim_invite(text) to authenticated;

-- The fields an employee may see and fill in about themselves (never pay, status or access).
create or replace function public.my_onboarding()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', e.id, 'first_name', e.first_name, 'last_name', e.last_name, 'preferred_name', e.preferred_name,
    'email', e.email, 'phone', e.phone, 'address', e.address, 'birth_date', e.birth_date, 'ssn_last4', e.ssn_last4,
    'emergency_name', e.emergency_name, 'emergency_relation', e.emergency_relation,
    'emergency_phone', e.emergency_phone, 'emergency_phone2', e.emergency_phone2,
    'drivers_license_no', e.drivers_license_no, 'drivers_license_state', e.drivers_license_state,
    'drivers_license_expires', e.drivers_license_expires, 'onboarded_at', e.onboarded_at,
    'uploads', coalesce((select jsonb_agg(jsonb_build_object('kind', d.kind, 'created_at', d.created_at) order by d.created_at)
                         from public.employee_documents d where d.employee_id = e.id and d.kind in
                         ('dl_front', 'dl_back', 'id_front', 'id_back', 'w4', 'state_w4', 'direct_deposit')), '[]'::jsonb))
  from public.employees e where e.id = public.my_employee_id();
$$;
revoke all on function public.my_onboarding() from public, anon;
grant execute on function public.my_onboarding() to authenticated;

create or replace function public.save_my_onboarding(d jsonb)
returns timestamptz language plpgsql security definer set search_path = public as $$
declare
  eid uuid := public.my_employee_id();
  t text;
begin
  if eid is null then raise exception 'No employee file is tied to this login.'; end if;
  t := nullif(trim(d ->> 'ssn_last4'), '');
  if t is not null and t !~ '^[0-9]{4}$' then raise exception 'Social Security: only the last 4 digits.'; end if;
  update public.employees set
    first_name = coalesce(nullif(trim(d ->> 'first_name'), ''), first_name),
    last_name = coalesce(nullif(trim(d ->> 'last_name'), ''), last_name),
    preferred_name = nullif(trim(d ->> 'preferred_name'), ''),
    phone = nullif(trim(d ->> 'phone'), ''),
    address = nullif(trim(d ->> 'address'), ''),
    birth_date = nullif(d ->> 'birth_date', '')::date,
    ssn_last4 = t,
    emergency_name = nullif(trim(d ->> 'emergency_name'), ''),
    emergency_relation = nullif(trim(d ->> 'emergency_relation'), ''),
    emergency_phone = nullif(trim(d ->> 'emergency_phone'), ''),
    emergency_phone2 = nullif(trim(d ->> 'emergency_phone2'), ''),
    drivers_license_no = nullif(trim(d ->> 'drivers_license_no'), ''),
    drivers_license_state = nullif(upper(trim(d ->> 'drivers_license_state')), ''),
    drivers_license_expires = nullif(d ->> 'drivers_license_expires', '')::date,
    onboarded_at = now()
  where id = eid;
  return now();
end;
$$;
revoke all on function public.save_my_onboarding(jsonb) from public, anon;
grant execute on function public.save_my_onboarding(jsonb) to authenticated;

-- An employee records a file they just uploaded into their own folder of the private bucket.
create or replace function public.add_my_document(p_kind text, p_path text)
returns void language plpgsql security definer set search_path = public as $$
declare
  eid uuid := public.my_employee_id();
begin
  if eid is null then raise exception 'No employee file is tied to this login.'; end if;
  if p_kind not in ('dl_front', 'dl_back', 'id_front', 'id_back', 'w4', 'state_w4', 'direct_deposit') then raise exception 'Unknown paper.'; end if;
  if split_part(p_path, '/', 1) <> eid::text then raise exception 'Wrong folder.'; end if;
  insert into public.employee_documents (employee_id, kind, title, file_path, signed_on, notes)
  values (eid, p_kind, 'Uploaded by the employee', p_path, current_date, 'Uploaded from their own sign-in');
end;
$$;
revoke all on function public.add_my_document(text, text) from public, anon;
grant execute on function public.add_my_document(text, text) to authenticated;

-- Employees may ADD files to their own folder only. They cannot list, open, change or delete any file.
drop policy if exists hr_files_self_insert on storage.objects;
create policy hr_files_self_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'hr' and public.my_employee_id() is not null
              and split_part(name, '/', 1) = public.my_employee_id()::text);
grant execute on function public.my_employee_id() to authenticated;
