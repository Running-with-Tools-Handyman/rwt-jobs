-- Employee login: an employee signs in with the email on their employee file and sees
-- the handbook and their own safety trainings, and can sign the handbook in the app.
-- Run after 20261215_hr.sql. Employees can NOT read any HR table directly; they only get
-- what these two functions hand back, for their own file only.

-- Everything an employee may see about themselves.
create or replace function public.my_hr()
returns jsonb language sql stable security definer set search_path = public as $$
  with me as (
    select * from public.employees
    where lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
      and coalesce(auth.jwt() ->> 'email', '') <> ''
      and status <> 'terminated'
    limit 1
  )
  select case when not exists (select 1 from me) then null else jsonb_build_object(
    'employee', (select jsonb_build_object('first_name', first_name, 'preferred_name', preferred_name, 'last_name', last_name,
                                           'job_title', job_title, 'handbook_signed_on', handbook_signed_on) from me),
    'handbook', coalesce((select jsonb_agg(jsonb_build_object('title', title, 'body', body) order by sort)
                          from public.handbook_sections), '[]'::jsonb),
    'handbook_updated', (select max(updated_at) from public.handbook_sections),
    'trainings', coalesce((select jsonb_agg(jsonb_build_object(
                             'title', t.title, 'description', t.description, 'topics', t.topics,
                             'due_on', r.due_on, 'completed_on', r.completed_on, 'expires_on', r.expires_on)
                           order by r.completed_on nulls first, r.due_on)
                           from public.training_records r join public.safety_trainings t on t.id = r.training_id
                           where r.employee_id = (select id from me)), '[]'::jsonb)
  ) end;
$$;
revoke all on function public.my_hr() from public, anon;
grant execute on function public.my_hr() to authenticated;

-- "I have read the handbook" button. Records the date on their file and adds a paper record
-- saying who signed, when and with which sign-in email.
create or replace function public.sign_handbook()
returns date language plpgsql security definer set search_path = public as $$
declare
  em text := lower(coalesce(auth.jwt() ->> 'email', ''));
  eid uuid;
begin
  if em = '' then raise exception 'Please sign in first.'; end if;
  select id into eid from public.employees where lower(email) = em and status <> 'terminated' limit 1;
  if eid is null then raise exception 'No employee file uses this email. Ask the office.'; end if;
  update public.employees set handbook_signed_on = current_date where id = eid;
  insert into public.employee_documents (employee_id, kind, title, signed_on, notes)
  values (eid, 'handbook_ack', 'Signed in the app', current_date,
          'Acknowledged the handbook (last changed ' || coalesce(to_char((select max(updated_at) from public.handbook_sections), 'Mon DD, YYYY'), 'n/a')
          || ') by signing in as ' || em || ' at ' || to_char(now() at time zone 'America/New_York', 'Mon DD, YYYY HH12:MI AM') || ' Eastern.');
  return current_date;
end;
$$;
revoke all on function public.sign_handbook() from public, anon;
grant execute on function public.sign_handbook() to authenticated;
