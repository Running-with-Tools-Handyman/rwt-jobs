-- Email the owner (settings.business_email) about every new work request that
-- doesn't already email from the portal function (quote form + tenant link do).
-- Applied to project egjkkbgirefvpqealihs on Dec 10, 2026 as migration owner_alerts_portal_requests.
-- Undo: drop trigger requests_alert_owner on public.requests;
--       drop trigger inspections_alert_owner on public.inspections;

-- Requests made inside the signed-in portal (homeowner, landlord, realtor).
-- source is '<role> portal' (see create_portal_request). Office-entered requests are skipped.
create or replace function public.alert_owner_new_request() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(new.source, '') like '% portal' then
    perform public.notify_customer(new.id, 'owner_request', '');
  end if;
  return new;
end $$;

drop trigger if exists requests_alert_owner on public.requests;
create trigger requests_alert_owner after insert on public.requests
  for each row execute function public.alert_owner_new_request();

-- Realtor (or homeowner) inspection uploads for a repair estimate.
create or replace function public.alert_owner_new_inspection() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform net.http_post(
    url := 'https://egjkkbgirefvpqealihs.supabase.co/functions/v1/notify',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-key', (select value from app_secrets where name = 'cron_key')),
    body := jsonb_build_object('kind', 'owner_inspection', 'ref', new.id::text)
  );
  return new;
exception when others then
  raise warning 'alert_owner_new_inspection failed: %', sqlerrm;
  return new;
end $$;

drop trigger if exists inspections_alert_owner on public.inspections;
create trigger inspections_alert_owner after insert on public.inspections
  for each row execute function public.alert_owner_new_inspection();

revoke execute on function public.alert_owner_new_request() from public, anon, authenticated;
revoke execute on function public.alert_owner_new_inspection() from public, anon, authenticated;
