-- Subcontractor onboarding packet: the office sends a sub a private link (no login). The sub fills in
-- their business, W-9, license, insurance and payment details, uploads papers (W-9, certificate of
-- insurance, license, workers' comp), and signs an independent contractor acknowledgment.
-- The link works for 30 days, and the sub can come back and fix things until then.
-- Office side stays office-only (is_admin()). The link holder only reaches their own sub record.

alter table public.subcontractors
  add column if not exists business_type text,
  add column if not exists ein_last4 text,
  add column if not exists website text,
  add column if not exists years_in_business integer,
  add column if not exists nc_license text,
  add column if not exists license_expires date,
  add column if not exists has_gl_insurance boolean,
  add column if not exists insurance_carrier text,
  add column if not exists insurance_policy text,
  add column if not exists has_workers_comp text,     -- 'yes' | 'exempt' | 'no'
  add column if not exists wc_expires date,
  add column if not exists payment_method text,
  add column if not exists payment_note text,
  add column if not exists emergency_name text,
  add column if not exists emergency_phone text,
  add column if not exists agreement_signer text,
  add column if not exists agreement_sig_png text,
  add column if not exists agreement_signed_on date,
  add column if not exists onboarding_status text,    -- null (added by hand) | 'sent' | 'submitted' | 'approved'
  add column if not exists onboarded_at timestamptz;
alter table public.subcontractors drop constraint if exists subcontractors_onboarding_checks;
alter table public.subcontractors add constraint subcontractors_onboarding_checks check (
  (ein_last4 is null or ein_last4 ~ '^[0-9]{4}$')
  and (has_workers_comp is null or has_workers_comp in ('yes', 'exempt', 'no'))
  and (onboarding_status is null or onboarding_status in ('sent', 'submitted', 'approved'))
  and (agreement_sig_png is null or length(agreement_sig_png) < 400000));

create table if not exists public.sub_invites (
  token text primary key default encode(extensions.gen_random_bytes(24), 'hex'),
  sub_id uuid not null references public.subcontractors (id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '30 days',
  submitted_at timestamptz
);
create index if not exists sub_invites_sub on public.sub_invites (sub_id);
alter table public.sub_invites enable row level security;
drop policy if exists admin_all on public.sub_invites;
create policy admin_all on public.sub_invites for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create table if not exists public.sub_documents (
  id uuid primary key default gen_random_uuid(),
  sub_id uuid not null references public.subcontractors (id) on delete cascade,
  kind text not null check (kind in ('w9', 'coi', 'wc', 'wc_exemption', 'license', 'id', 'other')),
  file_path text not null,
  expires_on date,
  created_at timestamptz not null default now()
);
create index if not exists sub_documents_sub on public.sub_documents (sub_id);
alter table public.sub_documents enable row level security;
drop policy if exists admin_all on public.sub_documents;
create policy admin_all on public.sub_documents for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- Which sub a link belongs to, if it still works.
create or replace function public.sub_invite_sub(p_token text)
returns uuid language sql stable security definer set search_path = public as $$
  select i.sub_id from public.sub_invites i join public.subcontractors s on s.id = i.sub_id
  where i.token = p_token and i.expires_at > now() and s.removed_at is null;
$$;
revoke all on function public.sub_invite_sub(text) from public;
grant execute on function public.sub_invite_sub(text) to anon, authenticated;

-- ---------- private file storage: bucket "subs", one folder per link ----------
insert into storage.buckets (id, name, public) values ('subs', 'subs', false) on conflict (id) do nothing;
drop policy if exists subs_files_office on storage.objects;
create policy subs_files_office on storage.objects for all to authenticated
  using (bucket_id = 'subs' and public.is_admin()) with check (bucket_id = 'subs' and public.is_admin());
drop policy if exists subs_files_by_link on storage.objects;
create policy subs_files_by_link on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'subs' and public.sub_invite_sub((storage.foldername(name))[1]) is not null);

-- ---------- what the link can do ----------
create or replace function public.sub_invite_info(p_token text)
returns jsonb language sql stable security definer set search_path = public as $$
  select case when i.token is null then jsonb_build_object('ok', false, 'reason', 'This link is not valid.')
    when i.expires_at < now() or s.removed_at is not null then jsonb_build_object('ok', false, 'reason', 'This link has expired. Ask the office for a new one.')
    else jsonb_build_object('ok', true, 'submitted', i.submitted_at is not null,
      'sub', jsonb_build_object('name', s.name, 'company', s.company, 'phone', s.phone, 'email', s.email, 'trades', s.trades,
        'home_address', s.home_address, 'sc_registration', s.sc_registration, 'insurance_expires', s.insurance_expires,
        'business_type', s.business_type, 'ein_last4', s.ein_last4, 'website', s.website, 'years_in_business', s.years_in_business,
        'nc_license', s.nc_license, 'license_expires', s.license_expires, 'has_gl_insurance', s.has_gl_insurance,
        'insurance_carrier', s.insurance_carrier, 'insurance_policy', s.insurance_policy, 'has_workers_comp', s.has_workers_comp,
        'wc_expires', s.wc_expires, 'payment_method', s.payment_method, 'payment_note', s.payment_note,
        'emergency_name', s.emergency_name, 'emergency_phone', s.emergency_phone, 'agreement_signed_on', s.agreement_signed_on),
      'docs', coalesce((select jsonb_agg(jsonb_build_object('kind', d.kind, 'created_at', d.created_at) order by d.created_at)
                        from public.sub_documents d where d.sub_id = s.id), '[]'::jsonb)) end
  from (select 1) one
  left join public.sub_invites i on i.token = p_token
  left join public.subcontractors s on s.id = i.sub_id;
$$;

create or replace function public.sub_save_onboarding(p_token text, p jsonb, p_signer text, p_sig text)
returns text language plpgsql security definer set search_path = public as $$
declare sid uuid := public.sub_invite_sub(p_token);
  t text := nullif(trim(coalesce(p ->> 'ein_last4', '')), '');
begin
  if sid is null then raise exception 'This link has expired. Ask the office for a new one.'; end if;
  if nullif(trim(coalesce(p ->> 'name', '')), '') is null then raise exception 'Please fill in your name.'; end if;
  if nullif(trim(coalesce(p_signer, '')), '') is null or coalesce(p_sig, '') not like 'data:image/png;base64,%' then
    raise exception 'Print your name and sign in the box.';
  end if;
  if t is not null and t !~ '^[0-9]{4}$' then raise exception 'Tax ID: only the last 4 digits.'; end if;
  update public.subcontractors set
    name = trim(p ->> 'name'),
    company = nullif(trim(coalesce(p ->> 'company', '')), ''),
    phone = nullif(trim(coalesce(p ->> 'phone', '')), ''),
    email = nullif(lower(trim(coalesce(p ->> 'email', ''))), ''),
    trades = nullif(trim(coalesce(p ->> 'trades', '')), ''),
    home_address = nullif(trim(coalesce(p ->> 'home_address', '')), ''),
    home_lat = case when home_address is distinct from nullif(trim(coalesce(p ->> 'home_address', '')), '') then null else home_lat end,
    home_lng = case when home_address is distinct from nullif(trim(coalesce(p ->> 'home_address', '')), '') then null else home_lng end,
    business_type = nullif(p ->> 'business_type', ''),
    ein_last4 = t,
    website = nullif(trim(coalesce(p ->> 'website', '')), ''),
    years_in_business = nullif(p ->> 'years_in_business', '')::integer,
    sc_registration = nullif(trim(coalesce(p ->> 'sc_registration', '')), ''),
    nc_license = nullif(trim(coalesce(p ->> 'nc_license', '')), ''),
    license_expires = nullif(p ->> 'license_expires', '')::date,
    has_gl_insurance = (p ->> 'has_gl_insurance')::boolean,
    insurance_carrier = nullif(trim(coalesce(p ->> 'insurance_carrier', '')), ''),
    insurance_policy = nullif(trim(coalesce(p ->> 'insurance_policy', '')), ''),
    insurance_expires = case when (p ->> 'has_gl_insurance')::boolean then nullif(p ->> 'insurance_expires', '')::date else null end,
    has_workers_comp = nullif(p ->> 'has_workers_comp', ''),
    wc_expires = nullif(p ->> 'wc_expires', '')::date,
    payment_method = nullif(p ->> 'payment_method', ''),
    payment_note = nullif(trim(coalesce(p ->> 'payment_note', '')), ''),
    emergency_name = nullif(trim(coalesce(p ->> 'emergency_name', '')), ''),
    emergency_phone = nullif(trim(coalesce(p ->> 'emergency_phone', '')), ''),
    agreement_signer = trim(p_signer), agreement_sig_png = p_sig,
    agreement_signed_on = (now() at time zone 'America/New_York')::date,
    onboarding_status = case when onboarding_status = 'approved' then 'approved' else 'submitted' end
  where id = sid;
  update public.sub_invites set submitted_at = now() where token = p_token;
  return 'saved';
end $$;

create or replace function public.sub_add_document(p_token text, p_kind text, p_path text, p_expires date default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare sid uuid := public.sub_invite_sub(p_token); new_id uuid;
begin
  if sid is null then raise exception 'This link has expired. Ask the office for a new one.'; end if;
  if p_path is null or p_path not like p_token || '/%' then raise exception 'That file is not in your folder.'; end if;
  insert into public.sub_documents (sub_id, kind, file_path, expires_on) values (sid, p_kind, p_path, p_expires) returning id into new_id;
  return new_id;
end $$;

revoke all on function public.sub_invite_info(text) from public;
revoke all on function public.sub_save_onboarding(text, jsonb, text, text) from public;
revoke all on function public.sub_add_document(text, text, text, date) from public;
grant execute on function public.sub_invite_info(text) to anon, authenticated;
grant execute on function public.sub_save_onboarding(text, jsonb, text, text) to anon, authenticated;
grant execute on function public.sub_add_document(text, text, text, date) to anon, authenticated;
