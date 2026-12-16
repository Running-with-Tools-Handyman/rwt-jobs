-- Safety trainings for subcontractors. The office assigns the same trainings employees get (one at a time
-- or in bulk). Subs have no login: they open the trainings from their job board link (#/subtrain/<portal token>),
-- read the lesson, watch the OSHA videos and take the test. The database grades it, like for employees.
-- Run after 20261216_hr_tests.sql.

create table if not exists public.sub_training_records (
  id uuid primary key default gen_random_uuid(),
  sub_id uuid not null references public.subcontractors (id) on delete cascade,
  training_id uuid not null references public.safety_trainings (id) on delete cascade,
  assigned_on date not null default current_date,
  due_on date,
  completed_on date,
  expires_on date,
  trainer text,
  test_passed_on date,
  best_score integer,
  notes text,
  created_at timestamptz not null default now()
);
create index if not exists sub_training_records_sub on public.sub_training_records (sub_id);
alter table public.sub_training_records enable row level security;
drop policy if exists admin_all on public.sub_training_records;
create policy admin_all on public.sub_training_records for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create table if not exists public.sub_training_attempts (
  id uuid primary key default gen_random_uuid(),
  record_id uuid references public.sub_training_records (id) on delete cascade,
  sub_id uuid not null references public.subcontractors (id) on delete cascade,
  training_id uuid not null references public.safety_trainings (id) on delete cascade,
  correct integer not null, total integer not null, score integer not null, passed boolean not null,
  answers jsonb not null,
  taken_at timestamptz not null default now()
);
create index if not exists sub_training_attempts_record on public.sub_training_attempts (record_id);
alter table public.sub_training_attempts enable row level security;
drop policy if exists admin_all on public.sub_training_attempts;
create policy admin_all on public.sub_training_attempts for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- The sub a job board link belongs to (active subs only).
create or replace function public.sub_by_portal(p_token text)
returns uuid language sql stable security definer set search_path = public as $$
  select id from public.subcontractors
  where portal_token = p_token and coalesce(p_token, '') <> '' and active and removed_at is null;
$$;
revoke all on function public.sub_by_portal(text) from public, anon, authenticated;

create or replace function public.sub_trainings(p_token text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare sid uuid := public.sub_by_portal(p_token);
begin
  if sid is null then raise exception 'This link is not active. Ask the office for your job board link.'; end if;
  return jsonb_build_object(
    'name', (select name from public.subcontractors where id = sid),
    'trainings', coalesce((select jsonb_agg(jsonb_build_object(
        'record_id', r.id, 'title', t.title, 'description', t.description, 'category', t.category, 'osha_ref', t.osha_ref,
        'lesson', t.lesson, 'links', t.links, 'hands_on', t.hands_on, 'pass_pct', t.pass_pct,
        'questions', (select count(*) from public.training_questions q where q.training_id = t.id),
        'test_passed_on', r.test_passed_on, 'best_score', r.best_score,
        'due_on', r.due_on, 'completed_on', r.completed_on, 'expires_on', r.expires_on)
      order by r.completed_on nulls first, r.due_on)
      from public.sub_training_records r join public.safety_trainings t on t.id = r.training_id
      where r.sub_id = sid), '[]'::jsonb));
end $$;

create or replace function public.sub_test(p_token text, p_record uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare tid uuid;
begin
  select training_id into tid from public.sub_training_records where id = p_record and sub_id = public.sub_by_portal(p_token);
  if tid is null then raise exception 'That training is not assigned to you.'; end if;
  return (select jsonb_build_object('title', t.title, 'pass_pct', t.pass_pct,
    'questions', coalesce((select jsonb_agg(jsonb_build_object('id', q.id, 'question', q.question, 'choices', to_jsonb(q.choices)) order by q.sort)
                           from public.training_questions q where q.training_id = t.id), '[]'::jsonb))
    from public.safety_trainings t where t.id = tid);
end $$;

create or replace function public.sub_submit_test(p_token text, p_record uuid, p_answers jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  rec public.sub_training_records;
  t public.safety_trainings;
  n_total int; n_right int; pct int; ok boolean; review jsonb;
begin
  select * into rec from public.sub_training_records where id = p_record and sub_id = public.sub_by_portal(p_token);
  if rec.id is null then raise exception 'That training is not assigned to you.'; end if;
  select * into t from public.safety_trainings where id = rec.training_id;
  select count(*), count(*) filter (where (p_answers ->> q.id::text) ~ '^\d+$' and (p_answers ->> q.id::text)::int = q.answer)
    into n_total, n_right from public.training_questions q where q.training_id = t.id;
  if n_total = 0 then raise exception 'This training has no test yet.'; end if;
  pct := round(100.0 * n_right / n_total);
  ok := pct >= t.pass_pct;
  select coalesce(jsonb_agg(jsonb_build_object('question', q.question, 'right', q.choices[q.answer + 1], 'explain', q.explain) order by q.sort), '[]'::jsonb)
    into review from public.training_questions q
    where q.training_id = t.id and coalesce(p_answers ->> q.id::text, '') <> q.answer::text;
  insert into public.sub_training_attempts (record_id, sub_id, training_id, correct, total, score, passed, answers)
  values (rec.id, rec.sub_id, t.id, n_right, n_total, pct, ok, p_answers);
  update public.sub_training_records set best_score = greatest(coalesce(best_score, 0), pct) where id = rec.id;
  if ok then
    update public.sub_training_records set test_passed_on = current_date where id = rec.id;
    if not t.hands_on and rec.completed_on is null then
      update public.sub_training_records set completed_on = current_date,
        expires_on = case when t.renew_months is not null then (current_date + make_interval(months => t.renew_months))::date end,
        trainer = coalesce(trainer, 'Online lesson and test')
      where id = rec.id;
    end if;
  end if;
  return jsonb_build_object('score', pct, 'correct', n_right, 'total', n_total, 'passed', ok, 'pass_pct', t.pass_pct,
                            'hands_on', t.hands_on, 'missed', review);
end $$;

revoke all on function public.sub_trainings(text) from public;
revoke all on function public.sub_test(text, uuid) from public;
revoke all on function public.sub_submit_test(text, uuid, jsonb) from public;
grant execute on function public.sub_trainings(text) to anon, authenticated;
grant execute on function public.sub_test(text, uuid) to anon, authenticated;
grant execute on function public.sub_submit_test(text, uuid, jsonb) to anon, authenticated;
