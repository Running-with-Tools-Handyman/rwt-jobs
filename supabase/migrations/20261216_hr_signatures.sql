-- Drawn signatures (mouse on a computer, finger on a phone) with a printed name and date.
-- Run after 20261216_hr_onboarding.sql.
-- Employees sign the handbook acknowledgment and their info form; a supervisor signs off hands-on trainings.

alter table public.employee_documents
  add column if not exists signer_name text,
  add column if not exists signature_png text;
alter table public.training_records
  add column if not exists signoff_name text,
  add column if not exists signoff_png text;

alter table public.employee_documents drop constraint if exists employee_documents_sig_size;
alter table public.employee_documents add constraint employee_documents_sig_size
  check (signature_png is null or (signature_png like 'data:image/png;base64,%' and length(signature_png) < 400000));
alter table public.training_records drop constraint if exists training_records_sig_size;
alter table public.training_records add constraint training_records_sig_size
  check (signoff_png is null or (signoff_png like 'data:image/png;base64,%' and length(signoff_png) < 400000));

-- The employee signs something of their own: the handbook acknowledgment or their info form.
create or replace function public.sign_my_paper(p_kind text, p_name text, p_sig text)
returns date language plpgsql security definer set search_path = public as $$
declare
  eid uuid := public.my_employee_id();
  em text := lower(coalesce(auth.jwt() ->> 'email', ''));
  what text;
begin
  if eid is null then raise exception 'No employee file uses this email. Ask the office.'; end if;
  if p_kind not in ('handbook_ack', 'info_cert') then raise exception 'Unknown paper.'; end if;
  if length(trim(coalesce(p_name, ''))) < 3 then raise exception 'Please print your full name.'; end if;
  if p_sig is null or p_sig not like 'data:image/png;base64,%' or length(p_sig) < 200 then raise exception 'Please sign in the box.'; end if;
  if p_kind = 'handbook_ack' then
    update public.employees set handbook_signed_on = (now() at time zone 'America/New_York')::date where id = eid;
    what := 'Acknowledged receiving and reading the handbook (last changed '
      || coalesce(to_char((select max(updated_at) from public.handbook_sections), 'Mon DD, YYYY'), 'n/a') || ')';
  else
    what := 'Certified that the information they entered is true and complete';
  end if;
  insert into public.employee_documents (employee_id, kind, title, signed_on, notes, signer_name, signature_png)
  values (eid, p_kind, 'Signed in the app', (now() at time zone 'America/New_York')::date,
          what || '. Signed as ' || trim(p_name) || ', logged in as ' || em || ', '
          || to_char(now() at time zone 'America/New_York', 'Mon DD, YYYY HH12:MI AM') || ' Eastern.',
          trim(p_name), p_sig);
  return (now() at time zone 'America/New_York')::date;
end;
$$;
revoke all on function public.sign_my_paper(text, text, text) from public, anon;
grant execute on function public.sign_my_paper(text, text, text) to authenticated;

-- The old one-click sign_handbook() is no longer used by the app; it is left in place so the
-- version of the app that is live while this runs keeps working. Safe to drop later.
