-- New request: homeowner vs commercial property, and the kind of commercial property.
-- Safe to run more than once. Old requests keep NULL (shown as "—" on the job).
alter table public.requests add column if not exists property_kind text;
alter table public.requests add column if not exists commercial_type text;

do $$ begin
  alter table public.requests add constraint requests_property_kind_check
    check (property_kind is null or property_kind in ('homeowner', 'commercial'));
exception when duplicate_object then null; end $$;

notify pgrst, 'reload schema';
