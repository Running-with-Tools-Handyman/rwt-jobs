-- Project dashboard "Plans & docs" tab: plans, permits, contracts and spec sheets for a project.
-- Files go in the existing PRIVATE "project" bucket (office only, from 20261216_project_dashboard.sql).
-- Safe to run more than once.
create table if not exists public.project_documents (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.requests(id) on delete cascade,
  kind text not null default 'other' check (kind in ('plans', 'permit', 'contract', 'spec', 'other')),
  name text not null check (length(trim(name)) > 0),
  note text,
  storage_path text not null,       -- in the "project" bucket: <request id>/doc-<time>-<file>
  file_name text,
  mime_type text,
  size_bytes bigint,
  uploaded_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists project_documents_request on public.project_documents(request_id, created_at desc);

alter table public.project_documents enable row level security;
drop policy if exists admin_all on public.project_documents;
create policy admin_all on public.project_documents for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

notify pgrst, 'reload schema';
