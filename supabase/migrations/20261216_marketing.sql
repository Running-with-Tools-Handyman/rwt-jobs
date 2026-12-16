-- Marketing tab (#/marketing): the owner's saved profile links, listing status, email templates,
-- SEO checklist and website notes. Office users only (is_admin()). Safe to run more than once.
-- The app ships the starting list (Google, Facebook, BBB, Angi, Yelp, Thumbtack, ...); a row is
-- only written here once the owner saves something, keyed by (section, key).
create table if not exists public.marketing_items (
  id uuid primary key default gen_random_uuid(),
  section text not null check (section in ('email', 'seo', 'website', 'links')),
  key text not null,
  title text not null,
  url text,
  status text,
  notes text,
  data jsonb not null default '{}'::jsonb,
  custom boolean not null default false,   -- added by the owner (can be deleted), not from the starting list
  sort int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (section, key)
);

alter table public.marketing_items enable row level security;

drop policy if exists marketing_items_office on public.marketing_items;
create policy marketing_items_office on public.marketing_items
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

create or replace function public.marketing_items_touch() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;
drop trigger if exists marketing_items_touch on public.marketing_items;
create trigger marketing_items_touch before update on public.marketing_items
  for each row execute function public.marketing_items_touch();

notify pgrst, 'reload schema';
