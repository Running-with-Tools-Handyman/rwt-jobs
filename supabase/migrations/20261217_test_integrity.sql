-- Safety tests that can't be passed by guessing twice (audit Dec 16, 2026, H4).
-- 1. A failed attempt no longer shows the right answers, only which questions were missed.
--    Right answers and explanations show once the test is passed.
-- 2. After a failed attempt, the next try opens 1 hour later.
-- 3. Answer choices come back in a shuffled order each time, as {i, t}: i is the choice's real
--    position (what gets graded), t is its text. The app sends back i.
-- Employee side (my_test, submit_test) and sub side (sub_test, sub_submit_test) work the same way.
-- Note: PR #32 also redefines submit_test and sub_submit_test. Rebase it on this before it merges.

create or replace function public.test_retry_at(p_last_failed timestamptz)
returns timestamptz language sql immutable set search_path = public as $$
  select case when p_last_failed is null then null
              when p_last_failed + interval '1 hour' > now() then p_last_failed + interval '1 hour' end
$$;

create or replace function public.test_wait_message(p_at timestamptz)
returns text language sql stable set search_path = public as $$
  select 'You can try this test again at ' || to_char(p_at at time zone 'America/New_York', 'FMHH12:MI AM')
         || '. Review the lesson until then.'
$$;

-- shuffled choices for one training's questions
create or replace function public.test_questions_shuffled(p_training uuid)
returns jsonb language sql volatile set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', q.id, 'question', q.question,
           'choices', (select jsonb_agg(jsonb_build_object('i', c.n - 1, 't', c.txt) order by random())
                       from unnest(q.choices) with ordinality as c(txt, n))) order by q.sort), '[]'::jsonb)
  from public.training_questions q where q.training_id = p_training
$$;

create or replace function public.my_test(p_record uuid)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare rec public.training_records; wait_at timestamptz;
begin
  select * into rec from public.training_records where id = p_record and employee_id = public.my_employee_id();
  if rec.id is null then raise exception 'That training is not assigned to you.'; end if;
  select public.test_retry_at(max(taken_at)) into wait_at from public.training_attempts
   where record_id = rec.id and not passed
     and taken_at > coalesce((select max(taken_at) from public.training_attempts where record_id = rec.id and passed), '-infinity');
  if wait_at is not null then raise exception '%', public.test_wait_message(wait_at); end if;
  return (select jsonb_build_object('title', t.title, 'pass_pct', t.pass_pct, 'questions', public.test_questions_shuffled(t.id))
          from public.safety_trainings t where t.id = rec.training_id);
end $$;

create or replace function public.sub_test(p_token text, p_record uuid)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare rec public.sub_training_records; wait_at timestamptz;
begin
  select * into rec from public.sub_training_records where id = p_record and sub_id = public.sub_by_portal(p_token);
  if rec.id is null then raise exception 'That training is not assigned to you.'; end if;
  select public.test_retry_at(max(taken_at)) into wait_at from public.sub_training_attempts
   where record_id = rec.id and not passed
     and taken_at > coalesce((select max(taken_at) from public.sub_training_attempts where record_id = rec.id and passed), '-infinity');
  if wait_at is not null then raise exception '%', public.test_wait_message(wait_at); end if;
  return (select jsonb_build_object('title', t.title, 'pass_pct', t.pass_pct, 'questions', public.test_questions_shuffled(t.id))
          from public.safety_trainings t where t.id = rec.training_id);
end $$;

create or replace function public.submit_test(p_record uuid, p_answers jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  rec public.training_records; t public.safety_trainings;
  n_total int; n_right int; pct int; ok boolean; review jsonb; wait_at timestamptz;
begin
  select * into rec from public.training_records where id = p_record and employee_id = public.my_employee_id();
  if rec.id is null then raise exception 'That training is not assigned to you.'; end if;
  select public.test_retry_at(max(taken_at)) into wait_at from public.training_attempts
   where record_id = rec.id and not passed
     and taken_at > coalesce((select max(taken_at) from public.training_attempts where record_id = rec.id and passed), '-infinity');
  if wait_at is not null then raise exception '%', public.test_wait_message(wait_at); end if;
  select * into t from public.safety_trainings where id = rec.training_id;
  select count(*), count(*) filter (where (p_answers ->> q.id::text) ~ '^\d+$' and (p_answers ->> q.id::text)::int = q.answer)
    into n_total, n_right from public.training_questions q where q.training_id = t.id;
  if n_total = 0 then raise exception 'This training has no test yet.'; end if;
  pct := round(100.0 * n_right / n_total);
  ok := pct >= t.pass_pct;
  -- passed: show the right answers to what they missed; failed: only which questions were missed
  select coalesce(jsonb_agg(case when ok then jsonb_build_object('question', q.question, 'right', q.choices[q.answer + 1], 'explain', q.explain)
                                 else jsonb_build_object('question', q.question) end order by q.sort), '[]'::jsonb)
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
                            'hands_on', t.hands_on, 'missed', review,
                            'retry_at', case when ok then null else now() + interval '1 hour' end);
end $$;

create or replace function public.sub_submit_test(p_token text, p_record uuid, p_answers jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  rec public.sub_training_records; t public.safety_trainings;
  n_total int; n_right int; pct int; ok boolean; review jsonb; wait_at timestamptz;
begin
  select * into rec from public.sub_training_records where id = p_record and sub_id = public.sub_by_portal(p_token);
  if rec.id is null then raise exception 'That training is not assigned to you.'; end if;
  select public.test_retry_at(max(taken_at)) into wait_at from public.sub_training_attempts
   where record_id = rec.id and not passed
     and taken_at > coalesce((select max(taken_at) from public.sub_training_attempts where record_id = rec.id and passed), '-infinity');
  if wait_at is not null then raise exception '%', public.test_wait_message(wait_at); end if;
  select * into t from public.safety_trainings where id = rec.training_id;
  select count(*), count(*) filter (where (p_answers ->> q.id::text) ~ '^\d+$' and (p_answers ->> q.id::text)::int = q.answer)
    into n_total, n_right from public.training_questions q where q.training_id = t.id;
  if n_total = 0 then raise exception 'This training has no test yet.'; end if;
  pct := round(100.0 * n_right / n_total);
  ok := pct >= t.pass_pct;
  select coalesce(jsonb_agg(case when ok then jsonb_build_object('question', q.question, 'right', q.choices[q.answer + 1], 'explain', q.explain)
                                 else jsonb_build_object('question', q.question) end order by q.sort), '[]'::jsonb)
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
                            'hands_on', t.hands_on, 'missed', review,
                            'retry_at', case when ok then null else now() + interval '1 hour' end);
end $$;

revoke all on function public.test_retry_at(timestamptz) from public, anon, authenticated;
revoke all on function public.test_wait_message(timestamptz) from public, anon, authenticated;
revoke all on function public.test_questions_shuffled(uuid) from public, anon, authenticated;
revoke all on function public.my_test(uuid) from public, anon;
revoke all on function public.submit_test(uuid, jsonb) from public, anon;
grant execute on function public.my_test(uuid) to authenticated;
grant execute on function public.submit_test(uuid, jsonb) to authenticated;
revoke all on function public.sub_test(text, uuid) from public;
revoke all on function public.sub_submit_test(text, uuid, jsonb) from public;
grant execute on function public.sub_test(text, uuid) to anon, authenticated;
grant execute on function public.sub_submit_test(text, uuid, jsonb) to anon, authenticated;
