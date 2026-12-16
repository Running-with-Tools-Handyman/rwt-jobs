-- Safety training lessons, OSHA links and tests. Run after 20261215_hr.sql and 20261215_hr_employee_login.sql.
-- Employees take a test in the app; the database grades it, so the right answers never reach
-- their phone before they submit. Every attempt and score is kept on file.

alter table public.safety_trainings
  add column if not exists category text not null default 'core' check (category in ('core', 'equipment', 'trade')),
  add column if not exists osha_ref text,
  add column if not exists lesson text,
  add column if not exists links jsonb not null default '[]'::jsonb,   -- [{title, url, kind: 'video' | 'read'}]
  add column if not exists pass_pct integer not null default 80 check (pass_pct between 1 and 100),
  add column if not exists hands_on boolean not null default false,    -- needs a supervisor's hands-on sign-off too
  add column if not exists updated_at timestamptz not null default now();

alter table public.training_records
  add column if not exists test_passed_on date,
  add column if not exists best_score integer;

create table if not exists public.training_questions (
  id uuid primary key default gen_random_uuid(),
  training_id uuid not null references public.safety_trainings (id) on delete cascade,
  sort integer not null default 0,
  question text not null,
  choices text[] not null check (array_length(choices, 1) between 2 and 6),
  answer integer not null check (answer >= 0),      -- index into choices, from 0
  explain text
);
create index if not exists training_questions_training_idx on public.training_questions (training_id);
alter table public.training_questions enable row level security;
drop policy if exists hr_admin_all on public.training_questions;
create policy hr_admin_all on public.training_questions for all to authenticated
  using (public.is_hr_admin()) with check (public.is_hr_admin());

create table if not exists public.training_attempts (
  id uuid primary key default gen_random_uuid(),
  record_id uuid references public.training_records (id) on delete cascade,
  employee_id uuid not null references public.employees (id) on delete cascade,
  training_id uuid not null references public.safety_trainings (id) on delete cascade,
  correct integer not null,
  total integer not null,
  score integer not null,
  passed boolean not null,
  answers jsonb not null,
  taken_at timestamptz not null default now()
);
create index if not exists training_attempts_employee_idx on public.training_attempts (employee_id);
create index if not exists training_attempts_record_idx on public.training_attempts (record_id);
alter table public.training_attempts enable row level security;
drop policy if exists hr_admin_all on public.training_attempts;
create policy hr_admin_all on public.training_attempts for all to authenticated
  using (public.is_hr_admin()) with check (public.is_hr_admin());

-- The signed-in employee's own file id (null if none).
create or replace function public.my_employee_id()
returns uuid language sql stable security definer set search_path = public as $$
  select id from public.employees
  where lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
    and coalesce(auth.jwt() ->> 'email', '') <> '' and status <> 'terminated'
  limit 1;
$$;
revoke all on function public.my_employee_id() from public, anon, authenticated;

-- Everything an employee may see about themselves (replaces the first version).
create or replace function public.my_hr()
returns jsonb language sql stable security definer set search_path = public as $$
  with me as (select * from public.employees where id = public.my_employee_id())
  select case when not exists (select 1 from me) then null else jsonb_build_object(
    'employee', (select jsonb_build_object('first_name', first_name, 'preferred_name', preferred_name, 'last_name', last_name,
                                           'job_title', job_title, 'handbook_signed_on', handbook_signed_on) from me),
    'handbook', coalesce((select jsonb_agg(jsonb_build_object('title', title, 'body', body) order by sort)
                          from public.handbook_sections), '[]'::jsonb),
    'handbook_updated', (select max(updated_at) from public.handbook_sections),
    'trainings', coalesce((select jsonb_agg(jsonb_build_object(
                             'record_id', r.id, 'title', t.title, 'description', t.description, 'topics', t.topics,
                             'category', t.category, 'osha_ref', t.osha_ref, 'lesson', t.lesson, 'links', t.links,
                             'hands_on', t.hands_on, 'pass_pct', t.pass_pct,
                             'questions', (select count(*) from public.training_questions q where q.training_id = t.id),
                             'test_passed_on', r.test_passed_on, 'best_score', r.best_score,
                             'due_on', r.due_on, 'completed_on', r.completed_on, 'expires_on', r.expires_on)
                           order by r.completed_on nulls first, r.due_on)
                           from public.training_records r join public.safety_trainings t on t.id = r.training_id
                           where r.employee_id = (select id from me)), '[]'::jsonb)
  ) end;
$$;
revoke all on function public.my_hr() from public, anon;
grant execute on function public.my_hr() to authenticated;

-- The test for one of my assigned trainings, WITHOUT the answers. Choices come back in their stored order;
-- the app shuffles nothing, so the owner's printed copy matches.
create or replace function public.my_test(p_record uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  tid uuid;
begin
  select training_id into tid from public.training_records where id = p_record and employee_id = public.my_employee_id();
  if tid is null then raise exception 'That training is not assigned to you.'; end if;
  return (select jsonb_build_object(
    'title', t.title, 'pass_pct', t.pass_pct,
    'questions', coalesce((select jsonb_agg(jsonb_build_object('id', q.id, 'question', q.question, 'choices', to_jsonb(q.choices)) order by q.sort)
                           from public.training_questions q where q.training_id = t.id), '[]'::jsonb))
    from public.safety_trainings t where t.id = tid);
end;
$$;
revoke all on function public.my_test(uuid) from public, anon;
grant execute on function public.my_test(uuid) to authenticated;

-- Grade a test. p_answers is {"<question id>": <choice index>, ...}. Saves the attempt and, on a pass,
-- marks the training done (or "test passed, waiting for hands-on sign-off" when it needs one).
create or replace function public.submit_test(p_record uuid, p_answers jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  rec public.training_records;
  t public.safety_trainings;
  n_total int; n_right int; pct int; ok boolean;
  review jsonb;
begin
  select * into rec from public.training_records where id = p_record and employee_id = public.my_employee_id();
  if rec.id is null then raise exception 'That training is not assigned to you.'; end if;
  select * into t from public.safety_trainings where id = rec.training_id;
  select count(*), count(*) filter (where (p_answers ->> q.id::text) ~ '^\d+$' and (p_answers ->> q.id::text)::int = q.answer)
    into n_total, n_right from public.training_questions q where q.training_id = t.id;
  if n_total = 0 then raise exception 'This training has no test yet.'; end if;
  pct := round(100.0 * n_right / n_total);
  ok := pct >= t.pass_pct;
  -- what they got wrong, with the right answer, so the test teaches
  select coalesce(jsonb_agg(jsonb_build_object('question', q.question, 'right', q.choices[q.answer + 1], 'explain', q.explain) order by q.sort), '[]'::jsonb)
    into review from public.training_questions q
    where q.training_id = t.id and coalesce(p_answers ->> q.id::text, '') <> q.answer::text;
  insert into public.training_attempts (record_id, employee_id, training_id, correct, total, score, passed, answers)
  values (rec.id, rec.employee_id, t.id, n_right, n_total, pct, ok, p_answers);
  update public.training_records set best_score = greatest(coalesce(best_score, 0), pct) where id = rec.id;
  if ok then
    update public.training_records set test_passed_on = current_date where id = rec.id;
    if not t.hands_on and rec.completed_on is null then
      update public.training_records set completed_on = current_date,
        expires_on = case when t.renew_months is not null then (current_date + make_interval(months => t.renew_months))::date end,
        trainer = coalesce(trainer, 'Online lesson and test')
      where id = rec.id;
    end if;
  end if;
  return jsonb_build_object('score', pct, 'correct', n_right, 'total', n_total, 'passed', ok, 'pass_pct', t.pass_pct,
                            'hands_on', t.hands_on, 'missed', review);
end;
$$;
revoke all on function public.submit_test(uuid, jsonb) from public, anon;
grant execute on function public.submit_test(uuid, jsonb) to authenticated;
