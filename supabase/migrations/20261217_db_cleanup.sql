-- Database clean-up from the Dec 16, 2026 audit (Supabase security advisor warnings).

-- Fixed search_path on the 4 functions the advisor flagged.
alter function public.property_state_from_zip() set search_path = public;
alter function public.marketing_items_touch() set search_path = public;
alter function public.bug_reports_touch() set search_path = public;
alter function public.rwt_today() set search_path = public;

-- Trigger functions are only for triggers: nobody needs to call them over the API.
-- (Postgres checks EXECUTE when a trigger is created, not each time it fires.)
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.prorettype = 'trigger'::regtype loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.sig);
  end loop;
end $$;

-- customer_stage is only used inside other server functions; signed-in users don't need it directly.
revoke execute on function public.customer_stage(uuid) from public, anon, authenticated;
