-- Safety trainings: required videos, Spanish, and records that hold up to OSHA (owner approved Dec 28, 2026).
-- Run after 20261216_hr_training_videos.sql and 20261217_test_integrity.sql, then run 20261228_training_catalog_v3_*.sql.
--
-- 1. Required videos: the test stays locked until every one is watched.
-- 2. Spanish: every lesson, question and answer can carry a Spanish version. The worker picks the language, and
--    each test attempt records the language it was taken in (OSHA: training must be in a language they understand).
-- 3. Questions to a trainer: online training alone is not enough for OSHA; workers must be able to ask a qualified
--    trainer. training_asks holds their questions and the office's answers.
-- 4. Hands-on: safety_trainings.practical is what the trainer must watch the worker do. The sign-off keeps the list,
--    the trainer's name, signature and date, for employees and subs.
-- 5. training_certificate(): the record to show on a jobsite: who, what, when, score, language, trainer.
--
-- Tests keep the rules from 20261217_test_integrity.sql: shuffled answers, a 1-hour wait after a failed try, and the
-- right answers only shown after passing.

-- ---------------------------------------------------------------- tables
alter table public.safety_trainings drop constraint if exists safety_trainings_category_check;
alter table public.safety_trainings add constraint safety_trainings_category_check
  check (category in ('core', 'commercial', 'equipment', 'trade'));
alter table public.safety_trainings
  add column if not exists title_es text,
  add column if not exists description_es text,
  add column if not exists lesson_es text,
  add column if not exists practical jsonb not null default '[]'::jsonb;   -- ["what the trainer must watch them do", ...]

alter table public.training_questions
  add column if not exists question_es text,
  add column if not exists choices_es text[],       -- same order as choices
  add column if not exists explain_es text;
alter table public.training_questions drop constraint if exists training_questions_es_shape;
alter table public.training_questions add constraint training_questions_es_shape
  check (choices_es is null or array_length(choices_es, 1) = array_length(choices, 1));

alter table public.employees add column if not exists training_lang text not null default 'en' check (training_lang in ('en', 'es'));
alter table public.subcontractors add column if not exists training_lang text not null default 'en' check (training_lang in ('en', 'es'));

alter table public.training_attempts
  add column if not exists lang text not null default 'en',
  add column if not exists acknowledged boolean not null default false;  -- "I understood it and could ask questions"
alter table public.sub_training_attempts
  add column if not exists lang text not null default 'en',
  add column if not exists acknowledged boolean not null default false;

alter table public.training_records add column if not exists practical_done jsonb;   -- the checklist as signed
alter table public.sub_training_records
  add column if not exists practical_done jsonb,
  add column if not exists signoff_name text,
  add column if not exists signoff_png text;
alter table public.sub_training_records drop constraint if exists sub_training_records_sig_size;
alter table public.sub_training_records add constraint sub_training_records_sig_size
  check (signoff_png is null or (signoff_png like 'data:image/png;base64,%' and length(signoff_png) < 400000));

create table if not exists public.training_asks (
  id uuid primary key default gen_random_uuid(),
  record_id uuid references public.training_records (id) on delete cascade,
  sub_record_id uuid references public.sub_training_records (id) on delete cascade,
  employee_id uuid references public.employees (id) on delete cascade,
  sub_id uuid references public.subcontractors (id) on delete cascade,
  training_id uuid not null references public.safety_trainings (id) on delete cascade,
  question text not null check (length(question) between 1 and 2000),
  lang text not null default 'en',
  asked_at timestamptz not null default now(),
  answer text,
  answered_by text,
  answered_at timestamptz,
  check ((record_id is null) <> (sub_record_id is null))
);
create index if not exists training_asks_record_idx on public.training_asks (record_id);
create index if not exists training_asks_sub_record_idx on public.training_asks (sub_record_id);
alter table public.training_asks enable row level security;
drop policy if exists hr_admin_all on public.training_asks;
create policy hr_admin_all on public.training_asks for all to authenticated
  using (case when record_id is not null then public.is_hr_admin() else public.is_admin() end)
  with check (case when record_id is not null then public.is_hr_admin() else public.is_admin() end);

-- ---------------------------------------------------------------- required videos
create or replace function public.youtube_id(p_url text)
returns text language sql immutable set search_path = public as $$
  select substring(p_url from '(?:youtube(?:-nocookie)?\.com/(?:watch\?(?:.*&)?v=|embed/|shorts/)|youtu\.be/)([A-Za-z0-9_-]{11})')
$$;

-- A training's videos in link order: the English YouTube id, and the official Spanish version's id when there is one.
create or replace function public.training_videos(p_links jsonb)
returns table (n bigint, en text, es text) language sql immutable set search_path = public as $$
  select x.n, public.youtube_id(x.l ->> 'url'), public.youtube_id(x.l -> 'es' ->> 'url')
  from jsonb_array_elements(case when jsonb_typeof(p_links) = 'array' then p_links else '[]'::jsonb end) with ordinality as x(l, n)
  where x.l ->> 'kind' = 'video' and public.youtube_id(x.l ->> 'url') is not null
$$;

-- How many required videos are still unwatched on one record. Watching either language's version counts.
-- In Spanish, only videos with an official Spanish version are required; the Spanish lesson covers the rest.
create or replace function public.training_videos_left(p_record uuid, p_sub boolean, p_lang text)
returns integer language sql stable security definer set search_path = public as $$
  select count(*)::int
  from (select training_id from public.training_records where id = p_record and not p_sub
        union all select training_id from public.sub_training_records where id = p_record and p_sub) r
  join public.safety_trainings t on t.id = r.training_id
  cross join lateral public.training_videos(t.links) v
  where (p_lang <> 'es' or v.es is not null)
    and not exists (select 1 from public.training_video_views w
                    where (case when p_sub then w.sub_record_id else w.record_id end) = p_record
                      and w.video_id in (v.en, v.es) and (w.completed_at is not null or w.excused_by is not null))
$$;

-- Progress for every video of a training, both languages. The app shows the ones for the worker's language.
create or replace function public.training_video_progress(p_record uuid, p_sub boolean, p_links jsonb)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', w.video_id, 'duration', w.duration_sec, 'pieces', to_jsonb(w.pieces), 'pct', w.watched_pct,
           'done', (w.completed_at is not null or w.excused_by is not null),
           'excused', w.excused_by is not null, 'unplayable', w.unplayable)), '[]'::jsonb)
  from public.training_video_views w
  where (case when p_sub then w.sub_record_id else w.record_id end) = p_record
    and exists (select 1 from public.training_videos(p_links) v where w.video_id in (v.en, v.es))
$$;

-- Credit watching. p_pieces are the 10-second pieces just watched; they are credited no faster than real time.
create or replace function public.credit_training_video(p_record uuid, p_sub boolean, p_video text, p_duration integer, p_pieces integer[], p_unplayable boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  tid uuid; who uuid;
  w public.training_video_views;
  total int; allowed int; fresh int[]; merged int[]; pct int;
begin
  if p_sub then select training_id, sub_id into tid, who from public.sub_training_records where id = p_record;
  else select training_id, employee_id into tid, who from public.training_records where id = p_record; end if;
  if tid is null then raise exception 'That training is not assigned to you.'; end if;
  if not exists (select 1 from public.safety_trainings t, public.training_videos(t.links) v where t.id = tid and p_video in (v.en, v.es)) then
    raise exception 'That video is not part of this training.';
  end if;

  if p_sub then
    insert into public.training_video_views (sub_record_id, sub_id, training_id, video_id) values (p_record, who, tid, p_video)
    on conflict (sub_record_id, video_id) do nothing;
    select * into w from public.training_video_views where sub_record_id = p_record and video_id = p_video for update;
  else
    insert into public.training_video_views (record_id, employee_id, training_id, video_id) values (p_record, who, tid, p_video)
    on conflict (record_id, video_id) do nothing;
    select * into w from public.training_video_views where record_id = p_record and video_id = p_video for update;
  end if;

  if p_unplayable then
    update public.training_video_views set unplayable = true where id = w.id;
    return jsonb_build_object('video_id', p_video, 'pct', w.watched_pct, 'pieces', to_jsonb(w.pieces), 'done', w.completed_at is not null, 'unplayable', true);
  end if;

  -- the first real length wins, so it cannot be shortened later
  if w.duration_sec is null and p_duration between 20 and 36000 then
    update public.training_video_views set duration_sec = p_duration where id = w.id returning * into w;
  end if;
  if w.duration_sec is null then raise exception 'Video length unknown.'; end if;
  total := ceil(w.duration_sec / 10.0);

  select coalesce(array_agg(p order by p), '{}') into fresh from (
    select distinct p from unnest(coalesce(p_pieces, '{}')) p
    where p >= 0 and p < total and not (p = any (w.pieces))) s;
  allowed := 2 + floor(extract(epoch from (now() - coalesce(w.last_beat_at, w.first_seen_at))) / 10.0)::int;
  fresh := fresh[1:allowed];
  select coalesce(array_agg(distinct p order by p), '{}') into merged from unnest(w.pieces || fresh) p;
  pct := least(100, round(100.0 * coalesce(array_length(merged, 1), 0) / total));

  update public.training_video_views set pieces = merged, watched_pct = pct, last_beat_at = now(), unplayable = false,
    completed_at = coalesce(completed_at, case when pct >= 90 then now() end)
  where id = w.id returning * into w;
  return jsonb_build_object('video_id', p_video, 'pct', w.watched_pct, 'pieces', to_jsonb(w.pieces), 'done', w.completed_at is not null);
end $$;

create or replace function public.log_training_video(p_record uuid, p_video text, p_duration integer, p_pieces integer[], p_unplayable boolean default false)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.training_records where id = p_record and employee_id = public.my_employee_id()) then
    raise exception 'That training is not assigned to you.';
  end if;
  return public.credit_training_video(p_record, false, p_video, p_duration, p_pieces, p_unplayable);
end $$;

create or replace function public.sub_log_training_video(p_token text, p_record uuid, p_video text, p_duration integer, p_pieces integer[], p_unplayable boolean default false)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.sub_training_records where id = p_record and sub_id = public.sub_by_portal(p_token)) then
    raise exception 'That training is not assigned to you.';
  end if;
  return public.credit_training_video(p_record, true, p_video, p_duration, p_pieces, p_unplayable);
end $$;

-- ---------------------------------------------------------------- what the worker's page gets
create or replace function public.training_asks_json(p_record uuid, p_sub boolean)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('question', question, 'asked_at', asked_at, 'answer', answer,
                                               'answered_by', answered_by, 'answered_at', answered_at) order by asked_at), '[]'::jsonb)
  from public.training_asks where (case when p_sub then sub_record_id else record_id end) = p_record
$$;

create or replace function public.my_hr()
returns jsonb language sql stable security definer set search_path = public as $$
  with me as (select * from public.employees where id = public.my_employee_id())
  select case when not exists (select 1 from me) then null else jsonb_build_object(
    'employee', (select jsonb_build_object('first_name', first_name, 'preferred_name', preferred_name, 'last_name', last_name,
                                           'job_title', job_title, 'handbook_signed_on', handbook_signed_on) from me),
    'lang', (select training_lang from me),
    'handbook', coalesce((select jsonb_agg(jsonb_build_object('title', title, 'body', body) order by sort)
                          from public.handbook_sections), '[]'::jsonb),
    'handbook_updated', (select max(updated_at) from public.handbook_sections),
    'trainings', coalesce((select jsonb_agg(jsonb_build_object(
                             'record_id', r.id, 'title', t.title, 'description', t.description, 'topics', t.topics,
                             'title_es', t.title_es, 'description_es', t.description_es, 'lesson_es', t.lesson_es,
                             'category', t.category, 'osha_ref', t.osha_ref, 'lesson', t.lesson, 'links', t.links,
                             'hands_on', t.hands_on, 'pass_pct', t.pass_pct,
                             'questions', (select count(*) from public.training_questions q where q.training_id = t.id),
                             'videos', public.training_video_progress(r.id, false, t.links),
                             'asks', public.training_asks_json(r.id, false),
                             'test_passed_on', r.test_passed_on, 'best_score', r.best_score,
                             'due_on', r.due_on, 'completed_on', r.completed_on, 'expires_on', r.expires_on)
                           order by r.completed_on nulls first, r.due_on, t.sort)
                           from public.training_records r join public.safety_trainings t on t.id = r.training_id
                           where r.employee_id = (select id from me)), '[]'::jsonb)
  ) end;
$$;

create or replace function public.sub_trainings(p_token text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare sid uuid := public.sub_by_portal(p_token);
begin
  if sid is null then raise exception 'This link is not active. Ask the office for your job board link.'; end if;
  return jsonb_build_object(
    'name', (select name from public.subcontractors where id = sid),
    'lang', (select training_lang from public.subcontractors where id = sid),
    'trainings', coalesce((select jsonb_agg(jsonb_build_object(
        'record_id', r.id, 'title', t.title, 'description', t.description, 'category', t.category, 'osha_ref', t.osha_ref,
        'title_es', t.title_es, 'description_es', t.description_es, 'lesson_es', t.lesson_es,
        'lesson', t.lesson, 'links', t.links, 'hands_on', t.hands_on, 'pass_pct', t.pass_pct,
        'questions', (select count(*) from public.training_questions q where q.training_id = t.id),
        'videos', public.training_video_progress(r.id, true, t.links),
        'asks', public.training_asks_json(r.id, true),
        'test_passed_on', r.test_passed_on, 'best_score', r.best_score,
        'due_on', r.due_on, 'completed_on', r.completed_on, 'expires_on', r.expires_on)
      order by r.completed_on nulls first, r.due_on, t.sort)
      from public.sub_training_records r join public.safety_trainings t on t.id = r.training_id
      where r.sub_id = sid), '[]'::jsonb));
end $$;

create or replace function public.set_my_training_lang(p_lang text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_lang not in ('en', 'es') then raise exception 'Pick English or Spanish.'; end if;
  update public.employees set training_lang = p_lang where id = public.my_employee_id();
end $$;
create or replace function public.sub_set_training_lang(p_token text, p_lang text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_lang not in ('en', 'es') then raise exception 'Pick English or Spanish.'; end if;
  update public.subcontractors set training_lang = p_lang where id = public.sub_by_portal(p_token);
end $$;

-- ---------------------------------------------------------------- the test (employees and subs share these two)
drop function if exists public.test_wait_message(timestamptz);
create or replace function public.test_wait_message(p_at timestamptz, p_lang text)
returns text language sql stable set search_path = public as $$
  select case when p_lang = 'es'
    then 'Puede volver a tomar este examen a las ' || to_char(p_at at time zone 'America/New_York', 'FMHH12:MI AM') || '. Mientras tanto, repase la lección.'
    else 'You can try this test again at ' || to_char(p_at at time zone 'America/New_York', 'FMHH12:MI AM') || '. Review the lesson until then.' end
$$;

-- Shuffled answers as {i, t}: i is the answer's real position (what gets graded), t its text.
-- A question without a Spanish version comes back in English.
drop function if exists public.test_questions_shuffled(uuid);
create or replace function public.test_questions_shuffled(p_training uuid, p_lang text)
returns jsonb language sql volatile set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', q.id,
           'question', case when s.es then q.question_es else q.question end,
           'choices', (select jsonb_agg(jsonb_build_object('i', c.n - 1, 't', c.txt) order by random())
                       from unnest(case when s.es then q.choices_es else q.choices end) with ordinality as c(txt, n))) order by q.sort), '[]'::jsonb)
  from public.training_questions q
  cross join lateral (select p_lang = 'es' and q.question_es is not null and q.choices_es is not null as es) s
  where q.training_id = p_training
$$;

-- Raises unless this record's test may be taken now (videos watched, wait over).
create or replace function public.check_test_open(p_record uuid, p_sub boolean, p_lang text)
returns void language plpgsql volatile security definer set search_path = public as $$
declare wait_at timestamptz;
begin
  if public.training_videos_left(p_record, p_sub, p_lang) > 0 then
    raise exception '%', case when p_lang = 'es' then 'Primero vea todos los videos de esta capacitación.' else 'Watch every video for this training first.' end;
  end if;
  if p_sub then
    select public.test_retry_at(max(taken_at)) into wait_at from public.sub_training_attempts
     where record_id = p_record and not passed
       and taken_at > coalesce((select max(taken_at) from public.sub_training_attempts where record_id = p_record and passed), '-infinity');
  else
    select public.test_retry_at(max(taken_at)) into wait_at from public.training_attempts
     where record_id = p_record and not passed
       and taken_at > coalesce((select max(taken_at) from public.training_attempts where record_id = p_record and passed), '-infinity');
  end if;
  if wait_at is not null then raise exception '%', public.test_wait_message(wait_at, p_lang); end if;
end $$;

create or replace function public.open_training_test(p_record uuid, p_sub boolean, p_training uuid, p_lang text)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
begin
  perform public.check_test_open(p_record, p_sub, p_lang);
  return (select jsonb_build_object('title', case when p_lang = 'es' then coalesce(t.title_es, t.title) else t.title end,
                                    'pass_pct', t.pass_pct, 'lang', p_lang, 'questions', public.test_questions_shuffled(t.id, p_lang))
          from public.safety_trainings t where t.id = p_training);
end $$;

create or replace function public.grade_training_test(p_record uuid, p_sub boolean, p_person uuid, p_training uuid, p_lang text, p_answers jsonb, p_ack boolean)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  t public.safety_trainings;
  n_total int; n_right int; pct int; ok boolean; review jsonb; exp date;
begin
  perform public.check_test_open(p_record, p_sub, p_lang);
  if not coalesce(p_ack, false) then
    raise exception '%', case when p_lang = 'es' then 'Antes de enviar, marque la casilla que dice que entendió la capacitación.'
                              else 'Check the box that says you understood the training before you submit.' end;
  end if;
  select * into t from public.safety_trainings where id = p_training;
  select count(*), count(*) filter (where (p_answers ->> q.id::text) ~ '^\d{1,3}$' and (p_answers ->> q.id::text)::int = q.answer)
    into n_total, n_right from public.training_questions q where q.training_id = t.id;
  if n_total = 0 then raise exception 'This training has no test yet.'; end if;
  pct := floor(100.0 * n_right / n_total);   -- floor, so 79.5% never counts as an 80% pass
  ok := pct >= t.pass_pct;
  -- passed: show the right answers to what they missed; failed: only which questions were missed
  select coalesce(jsonb_agg(case when ok
             then jsonb_build_object('question', case when s.es then q.question_es else q.question end,
                                     'right', (case when s.es then q.choices_es else q.choices end)[q.answer + 1],
                                     'explain', case when s.es then coalesce(q.explain_es, q.explain) else q.explain end)
             else jsonb_build_object('question', case when s.es then q.question_es else q.question end) end order by q.sort), '[]'::jsonb)
    into review from public.training_questions q
    cross join lateral (select p_lang = 'es' and q.question_es is not null and q.choices_es is not null as es) s
    where q.training_id = t.id and coalesce(p_answers ->> q.id::text, '') <> q.answer::text;
  exp := case when t.renew_months is not null then (current_date + make_interval(months => t.renew_months))::date end;
  if p_sub then
    insert into public.sub_training_attempts (record_id, sub_id, training_id, correct, total, score, passed, answers, lang, acknowledged)
    values (p_record, p_person, t.id, n_right, n_total, pct, ok, p_answers, p_lang, true);
    update public.sub_training_records set best_score = greatest(coalesce(best_score, 0), pct),
      test_passed_on = case when ok then current_date else test_passed_on end where id = p_record;
    if ok and not t.hands_on then
      update public.sub_training_records set completed_on = current_date, expires_on = exp,
        trainer = coalesce(trainer, 'Online lesson and test') where id = p_record and completed_on is null;
    end if;
  else
    insert into public.training_attempts (record_id, employee_id, training_id, correct, total, score, passed, answers, lang, acknowledged)
    values (p_record, p_person, t.id, n_right, n_total, pct, ok, p_answers, p_lang, true);
    update public.training_records set best_score = greatest(coalesce(best_score, 0), pct),
      test_passed_on = case when ok then current_date else test_passed_on end where id = p_record;
    if ok and not t.hands_on then
      update public.training_records set completed_on = current_date, expires_on = exp,
        trainer = coalesce(trainer, 'Online lesson and test') where id = p_record and completed_on is null;
    end if;
  end if;
  return jsonb_build_object('score', pct, 'correct', n_right, 'total', n_total, 'passed', ok, 'pass_pct', t.pass_pct,
                            'hands_on', t.hands_on, 'missed', review,
                            'retry_at', case when ok then null else now() + interval '1 hour' end);
end $$;

create or replace function public.my_test(p_record uuid)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare rec public.training_records;
begin
  select * into rec from public.training_records where id = p_record and employee_id = public.my_employee_id();
  if rec.id is null then raise exception 'That training is not assigned to you.'; end if;
  return public.open_training_test(rec.id, false, rec.training_id, (select training_lang from public.employees where id = rec.employee_id));
end $$;

drop function if exists public.submit_test(uuid, jsonb);
create or replace function public.submit_test(p_record uuid, p_answers jsonb, p_ack boolean default false)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare rec public.training_records;
begin
  select * into rec from public.training_records where id = p_record and employee_id = public.my_employee_id() for update;
  if rec.id is null then raise exception 'That training is not assigned to you.'; end if;
  return public.grade_training_test(rec.id, false, rec.employee_id, rec.training_id,
                                    (select training_lang from public.employees where id = rec.employee_id), p_answers, p_ack);
end $$;

create or replace function public.sub_test(p_token text, p_record uuid)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare rec public.sub_training_records;
begin
  select * into rec from public.sub_training_records where id = p_record and sub_id = public.sub_by_portal(p_token);
  if rec.id is null then raise exception 'That training is not assigned to you.'; end if;
  return public.open_training_test(rec.id, true, rec.training_id, (select training_lang from public.subcontractors where id = rec.sub_id));
end $$;

drop function if exists public.sub_submit_test(text, uuid, jsonb);
create or replace function public.sub_submit_test(p_token text, p_record uuid, p_answers jsonb, p_ack boolean default false)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare rec public.sub_training_records;
begin
  select * into rec from public.sub_training_records where id = p_record and sub_id = public.sub_by_portal(p_token) for update;
  if rec.id is null then raise exception 'That training is not assigned to you.'; end if;
  return public.grade_training_test(rec.id, true, rec.sub_id, rec.training_id,
                                    (select training_lang from public.subcontractors where id = rec.sub_id), p_answers, p_ack);
end $$;

-- ---------------------------------------------------------------- questions to the trainer
create or replace function public.ask_training(p_record uuid, p_question text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare rec public.training_records; ql text := left(btrim(coalesce(p_question, '')), 2000);
begin
  select * into rec from public.training_records where id = p_record and employee_id = public.my_employee_id();
  if rec.id is null then raise exception 'That training is not assigned to you.'; end if;
  if ql = '' then raise exception 'Type your question first.'; end if;
  if (select count(*) from public.training_asks where record_id = rec.id and answer is null) >= 10 then
    raise exception 'You have 10 questions waiting. Call the office for a quick answer.'; end if;
  insert into public.training_asks (record_id, employee_id, training_id, question, lang)
  values (rec.id, rec.employee_id, rec.training_id, ql, (select training_lang from public.employees where id = rec.employee_id));
  return public.training_asks_json(rec.id, false);
end $$;

create or replace function public.sub_ask_training(p_token text, p_record uuid, p_question text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare rec public.sub_training_records; ql text := left(btrim(coalesce(p_question, '')), 2000);
begin
  select * into rec from public.sub_training_records where id = p_record and sub_id = public.sub_by_portal(p_token);
  if rec.id is null then raise exception 'That training is not assigned to you.'; end if;
  if ql = '' then raise exception 'Type your question first.'; end if;
  if (select count(*) from public.training_asks where sub_record_id = rec.id and answer is null) >= 10 then
    raise exception 'You have 10 questions waiting. Call the office for a quick answer.'; end if;
  insert into public.training_asks (sub_record_id, sub_id, training_id, question, lang)
  values (rec.id, rec.sub_id, rec.training_id, ql, (select training_lang from public.subcontractors where id = rec.sub_id));
  return public.training_asks_json(rec.id, true);
end $$;

-- ---------------------------------------------------------------- the training record to show or print
create or replace function public.training_certificate(p_record uuid, p_sub boolean)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('sub', p_sub, 'name', x.name, 'company', x.company, 'title', t.title, 'title_es', t.title_es,
    'osha_ref', t.osha_ref, 'hands_on', t.hands_on, 'completed_on', x.completed_on, 'expires_on', x.expires_on,
    'trainer', x.trainer, 'signoff_name', x.signoff_name, 'signoff_png', x.signoff_png, 'practical_done', x.practical_done,
    'score', a.score, 'pass_pct', t.pass_pct, 'test_on', a.taken_at, 'lang', a.lang, 'acknowledged', a.acknowledged)
  from (select r.id, r.training_id, btrim(concat_ws(' ', e.first_name, e.last_name)) as name, null::text as company, r.completed_on, r.expires_on,
               r.trainer, r.signoff_name, r.signoff_png, r.practical_done
        from public.training_records r join public.employees e on e.id = r.employee_id where r.id = p_record and not p_sub
        union all
        select r.id, r.training_id, s.name, s.company, r.completed_on, r.expires_on, r.trainer, r.signoff_name, r.signoff_png, r.practical_done
        from public.sub_training_records r join public.subcontractors s on s.id = r.sub_id where r.id = p_record and p_sub) x
  join public.safety_trainings t on t.id = x.training_id
  left join lateral (
    select score, taken_at, lang, acknowledged from (
      select score, taken_at, lang, acknowledged from public.training_attempts where record_id = p_record and passed and not p_sub
      union all select score, taken_at, lang, acknowledged from public.sub_training_attempts where record_id = p_record and passed and p_sub) y
    order by taken_at desc limit 1) a on true
  where x.completed_on is not null
$$;

create or replace function public.my_training_certificate(p_record uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select public.training_certificate(r.id, false) from public.training_records r
  where r.id = p_record and r.employee_id = public.my_employee_id()
$$;
create or replace function public.sub_training_certificate(p_token text, p_record uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select public.training_certificate(r.id, true) from public.sub_training_records r
  where r.id = p_record and r.sub_id = public.sub_by_portal(p_token)
$$;
create or replace function public.office_training_certificate(p_record uuid, p_sub boolean)
returns jsonb language sql stable security definer set search_path = public as $$
  select case when (p_sub and public.is_admin()) or (not p_sub and public.is_hr_admin()) then public.training_certificate(p_record, p_sub) end
$$;

-- ---------------------------------------------------------------- who may call what
do $$
declare f text;
begin
  -- helpers: only the functions above call them
  foreach f in array array['youtube_id(text)', 'training_videos(jsonb)', 'training_videos_left(uuid, boolean, text)',
    'training_video_progress(uuid, boolean, jsonb)', 'credit_training_video(uuid, boolean, text, integer, integer[], boolean)',
    'training_asks_json(uuid, boolean)', 'test_wait_message(timestamptz, text)', 'test_questions_shuffled(uuid, text)',
    'check_test_open(uuid, boolean, text)', 'open_training_test(uuid, boolean, uuid, text)',
    'grade_training_test(uuid, boolean, uuid, uuid, text, jsonb, boolean)', 'training_certificate(uuid, boolean)'] loop
    execute 'revoke all on function public.' || f || ' from public, anon, authenticated';
  end loop;
  -- signed-in employees and the office
  foreach f in array array['log_training_video(uuid, text, integer, integer[], boolean)', 'my_hr()', 'set_my_training_lang(text)', 'my_test(uuid)',
    'submit_test(uuid, jsonb, boolean)', 'ask_training(uuid, text)', 'my_training_certificate(uuid)', 'office_training_certificate(uuid, boolean)'] loop
    execute 'revoke all on function public.' || f || ' from public, anon';
    execute 'grant execute on function public.' || f || ' to authenticated';
  end loop;
  -- subs open these from their job board link, with no login
  foreach f in array array['sub_log_training_video(text, uuid, text, integer, integer[], boolean)', 'sub_trainings(text)', 'sub_set_training_lang(text, text)',
    'sub_test(text, uuid)', 'sub_submit_test(text, uuid, jsonb, boolean)', 'sub_ask_training(text, uuid, text)', 'sub_training_certificate(text, uuid)'] loop
    execute 'revoke all on function public.' || f || ' from public';
    execute 'grant execute on function public.' || f || ' to anon, authenticated';
  end loop;
end $$;
