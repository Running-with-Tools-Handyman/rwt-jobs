-- Settings > Logins & access: one list of every email that can sign in or has access, for HR admins only.
-- Shows each email's sign-in (Google / email link / password, when made, last sign-in), office access,
-- HR access, employee app (their own trainings, handbook, pay stubs, time clock) and portal role.
-- HR admins can change dashboard access (No dashboard / Office / Office + HR) and block or unblock sign-in.
-- Run after 20261215_hr.sql.
--
-- Rules
--   * Only is_hr_admin() can read the list or change anything.
--   * Nobody can lower or block their own access here, so the owner can't lock themselves out.
--   * "Block sign-in" sets the login's banned_until (Supabase Auth refuses sign-in and token refresh)
--     and ends their open sessions. It also takes away office and HR access. Unblock lets them sign in
--     again with no dashboard access; give it back with the access buttons. Nothing is deleted.
--   * Subcontractors have no login (they use private links), so they are not in this list.

create or replace function public.access_list()
returns jsonb language plpgsql stable security definer set search_path = public, auth as $$
begin
  if not public.is_hr_admin() then raise exception 'Only an HR admin can see logins and access.'; end if;
  return coalesce((
    with emails as (
      select lower(trim(email)) e from auth.users where coalesce(email, '') <> ''
      union select lower(trim(email)) from public.admin_emails
      union select lower(trim(email)) from public.hr_admin_emails
      union select lower(trim(email)) from public.employees where coalesce(trim(email), '') <> ''
      union select lower(trim(email)) from public.profiles where coalesce(trim(email), '') <> ''
    )
    select jsonb_agg(jsonb_build_object(
      'email', x.e,
      'login', u.id is not null,
      'providers', coalesce(u.raw_app_meta_data -> 'providers', to_jsonb(array_remove(array[u.raw_app_meta_data ->> 'provider'], null))),
      'created_at', u.created_at,
      'last_sign_in_at', u.last_sign_in_at,
      'blocked', u.banned_until is not null and u.banned_until > now(),
      'office', exists (select 1 from public.admin_emails a where lower(a.email) = x.e),
      'hr', exists (select 1 from public.hr_admin_emails h where lower(h.email) = x.e),
      'employee', (select jsonb_build_object('id', m.id, 'name', trim(coalesce(nullif(m.preferred_name, ''), m.first_name) || ' ' || m.last_name),
                                             'status', m.status, 'job_title', m.job_title)
                   from public.employees m where lower(trim(m.email)) = x.e
                   order by (m.status = 'terminated'), m.created_at desc limit 1),
      'portal', (select jsonb_build_object('name', p.full_name, 'role', p.role, 'status', p.status)
                 from public.profiles p where lower(trim(p.email)) = x.e limit 1),
      'me', x.e = lower(coalesce(auth.jwt() ->> 'email', ''))
    ) order by (u.last_sign_in_at is null), u.last_sign_in_at desc, x.e)
    from emails x
    left join lateral (select * from auth.users au where lower(au.email) = x.e order by au.created_at limit 1) u on true
  ), '[]'::jsonb);
end $$;
revoke all on function public.access_list() from public, anon;
grant execute on function public.access_list() to authenticated;

create or replace function public.access_set(p_email text, p_level text)
returns text language plpgsql security definer set search_path = public as $$
declare
  e text := lower(trim(coalesce(p_email, '')));
  me text := lower(coalesce(auth.jwt() ->> 'email', ''));
begin
  if not public.is_hr_admin() then raise exception 'Only an HR admin can change dashboard access.'; end if;
  if p_level not in ('none', 'office', 'office_hr') then raise exception 'Unknown access level.'; end if;
  if e !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'That is not an email address.'; end if;
  if e = me and p_level <> 'office_hr' then raise exception 'You cannot turn off your own access.'; end if;
  if p_level <> 'none' and exists (select 1 from public.employees where lower(trim(email)) = e and status = 'terminated')
     and not exists (select 1 from public.employees where lower(trim(email)) = e and status <> 'terminated') then
    raise exception 'This is a former employee. Rehire them in HR first.';
  end if;
  if p_level <> 'none' and exists (select 1 from auth.users where lower(email) = e and banned_until > now()) then
    raise exception 'This sign-in is blocked. Unblock it first.';
  end if;

  if p_level in ('office', 'office_hr') then
    insert into public.admin_emails (email) select e where not exists (select 1 from public.admin_emails where lower(email) = e);
  else
    delete from public.admin_emails where lower(email) = e;
  end if;
  if p_level = 'office_hr' then
    insert into public.hr_admin_emails (email) select e where not exists (select 1 from public.hr_admin_emails where lower(email) = e);
  else
    delete from public.hr_admin_emails where lower(email) = e;
  end if;
  update public.employees set dashboard_access = p_level, updated_at = now()
  where lower(trim(email)) = e and status <> 'terminated';
  return p_level;
end $$;
revoke all on function public.access_set(text, text) from public, anon;
grant execute on function public.access_set(text, text) to authenticated;

create or replace function public.access_block(p_email text, p_block boolean)
returns text language plpgsql security definer set search_path = public, auth as $$
declare
  e text := lower(trim(coalesce(p_email, '')));
  me text := lower(coalesce(auth.jwt() ->> 'email', ''));
  uid uuid;
begin
  if not public.is_hr_admin() then raise exception 'Only an HR admin can block a sign-in.'; end if;
  if e = me then raise exception 'You cannot block your own sign-in.'; end if;
  select id into uid from auth.users where lower(email) = e order by created_at limit 1;
  if uid is null then raise exception 'This email has never signed in, so there is no sign-in to block. Turn its access off instead.'; end if;
  if p_block then
    update auth.users set banned_until = 'infinity' where id = uid;
    delete from auth.sessions where user_id = uid;
    delete from public.admin_emails where lower(email) = e;
    delete from public.hr_admin_emails where lower(email) = e;
    update public.employees set dashboard_access = 'none', updated_at = now() where lower(trim(email)) = e;
    return 'blocked';
  end if;
  update auth.users set banned_until = null where id = uid;
  return 'unblocked';
end $$;
revoke all on function public.access_block(text, boolean) from public, anon;
grant execute on function public.access_block(text, boolean) to authenticated;
