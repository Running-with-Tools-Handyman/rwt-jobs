-- Who the client is on a job (tailors the agreement), and an editable commercial agreement.
-- Safe to run more than once. Old jobs keep NULL; the app works the role out from the job.
alter table public.requests add column if not exists client_role text;
do $$ begin
  alter table public.requests add constraint requests_client_role_check check (client_role is null or client_role in
    ('homeowner', 'landlord', 'realtor_client', 'building_owner', 'business_tenant', 'property_manager'));
exception when duplicate_object then null; end $$;

alter table public.settings add column if not exists commercial_agreement_text text;

notify pgrst, 'reload schema';
