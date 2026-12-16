-- Required training videos, for employees and subs. Run after 20261216_hr_tests.sql and 20261216_sub_trainings.sql.
--
-- Every YouTube video in a training's links is now REQUIRED: the employee watches it inside the app,
-- and the test will not open (and cannot be submitted) until every required video is watched.
--
-- How watching is counted: a video is split into 10-second pieces. The app reports a piece only after
-- the employee actually played it at normal speed (skipping ahead does not count), and the database
-- refuses to credit pieces faster than real time passes. A video counts as watched at 90% of its pieces.
-- Progress is kept per training record, so it survives closing the app, and a renewal (a new record)
-- means watching again. If a video will not play in the app (the owner removed it, or embedding is off),
-- the app marks it "won't play" and the office can excuse it from the employee's file.

create table if not exists public.training_video_views (
  id uuid primary key default gen_random_uuid(),
  record_id uuid references public.training_records (id) on delete cascade,          -- an employee's training
  sub_record_id uuid references public.sub_training_records (id) on delete cascade,  -- or a sub's training
  employee_id uuid references public.employees (id) on delete cascade,
  sub_id uuid references public.subcontractors (id) on delete cascade,
  training_id uuid not null references public.safety_trainings (id) on delete cascade,
  video_id text not null check (video_id ~ '^[A-Za-z0-9_-]{11}$'),   -- YouTube id
  duration_sec integer check (duration_sec between 1 and 36000),
  pieces integer[] not null default '{}',     -- 10-second pieces watched, by index from 0
  watched_pct integer not null default 0,
  completed_at timestamptz,
  unplayable boolean not null default false,  -- the app could not play it
  excused_by text,                            -- office person who excused a video that will not play
  first_seen_at timestamptz not null default now(),
  last_beat_at timestamptz,
  check ((record_id is null) <> (sub_record_id is null)),
  unique (record_id, video_id),
  unique (sub_record_id, video_id)
);
create index if not exists training_video_views_employee_idx on public.training_video_views (employee_id);
create index if not exists training_video_views_sub_idx on public.training_video_views (sub_id);
alter table public.training_video_views enable row level security;
-- HR admins see employees' viewing; office admins see subs' viewing (same split as the training records).
drop policy if exists hr_admin_all on public.training_video_views;
create policy hr_admin_all on public.training_video_views for all to authenticated
  using (case when record_id is not null then public.is_hr_admin() else public.is_admin() end)
  with check (case when record_id is not null then public.is_hr_admin() else public.is_admin() end);

-- YouTube ids of a training's required videos, in link order.
create or replace function public.training_video_ids(p_links jsonb)
returns text[] language sql immutable set search_path = public as $$
  select coalesce(array_agg(v order by n), '{}') from (
    select n, substring(l ->> 'url' from '(?:youtube(?:-nocookie)?\.com/(?:watch\?(?:.*&)?v=|embed/|shorts/)|youtu\.be/)([A-Za-z0-9_-]{11})') v
    from jsonb_array_elements(case when jsonb_typeof(p_links) = 'array' then p_links else '[]'::jsonb end) with ordinality as x(l, n)
    where l ->> 'kind' = 'video') s
  where v is not null;
$$;

-- How many required videos are still unwatched on one training record (an employee's, or a sub's).
create or replace function public.training_videos_left(p_record uuid, p_sub boolean default false)
returns integer language sql stable security definer set search_path = public as $$
  select count(*)::int
  from (select training_id from public.training_records where id = p_record and not p_sub
        union all select training_id from public.sub_training_records where id = p_record and p_sub) r
  join public.safety_trainings t on t.id = r.training_id
  cross join lateral unnest(public.training_video_ids(t.links)) as v(id)
  where not exists (select 1 from public.training_video_views w
                    where (case when p_sub then w.sub_record_id else w.record_id end) = p_record
                      and w.video_id = v.id and (w.completed_at is not null or w.excused_by is not null));
$$;
revoke all on function public.training_videos_left(uuid, boolean) from public, anon, authenticated;

-- Watching progress for one video, given the training record it belongs to (already checked by the caller).
-- p_pieces are the 10-second pieces just watched; they are credited no faster than real time.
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
  if not (p_video = any (public.training_video_ids((select links from public.safety_trainings where id = tid)))) then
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
end;
$$;
revoke all on function public.credit_training_video(uuid, boolean, text, integer, integer[], boolean) from public, anon, authenticated;

-- An employee's app reports watching.
create or replace function public.log_training_video(p_record uuid, p_video text, p_duration integer, p_pieces integer[], p_unplayable boolean default false)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.training_records where id = p_record and employee_id = public.my_employee_id()) then
    raise exception 'That training is not assigned to you.';
  end if;
  return public.credit_training_video(p_record, false, p_video, p_duration, p_pieces, p_unplayable);
end;
$$;
revoke all on function public.log_training_video(uuid, text, integer, integer[], boolean) from public, anon;
grant execute on function public.log_training_video(uuid, text, integer, integer[], boolean) to authenticated;

-- A sub's training page (job board link, no login) reports watching.
create or replace function public.sub_log_training_video(p_token text, p_record uuid, p_video text, p_duration integer, p_pieces integer[], p_unplayable boolean default false)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.sub_training_records where id = p_record and sub_id = public.sub_by_portal(p_token)) then
    raise exception 'That training is not assigned to you.';
  end if;
  return public.credit_training_video(p_record, true, p_video, p_duration, p_pieces, p_unplayable);
end;
$$;
revoke all on function public.sub_log_training_video(text, uuid, text, integer, integer[], boolean) from public;
grant execute on function public.sub_log_training_video(text, uuid, text, integer, integer[], boolean) to anon, authenticated;

-- Each required video of a training record with its progress, for the employee's or sub's page.
create or replace function public.training_video_progress(p_record uuid, p_sub boolean, p_links jsonb)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', v.id, 'duration', w.duration_sec, 'pieces', coalesce(to_jsonb(w.pieces), '[]'::jsonb),
           'pct', coalesce(w.watched_pct, 0), 'done', (w.completed_at is not null or w.excused_by is not null),
           'excused', w.excused_by is not null, 'unplayable', coalesce(w.unplayable, false)) order by v.n), '[]'::jsonb)
  from unnest(public.training_video_ids(p_links)) with ordinality as v(id, n)
  left join public.training_video_views w
    on (case when p_sub then w.sub_record_id else w.record_id end) = p_record and w.video_id = v.id;
$$;
revoke all on function public.training_video_progress(uuid, boolean, jsonb) from public, anon, authenticated;

-- my_hr(): same as before, plus each training's required videos and how far along they are.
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
                             'videos', public.training_video_progress(r.id, false, t.links),
                             'test_passed_on', r.test_passed_on, 'best_score', r.best_score,
                             'due_on', r.due_on, 'completed_on', r.completed_on, 'expires_on', r.expires_on)
                           order by r.completed_on nulls first, r.due_on)
                           from public.training_records r join public.safety_trainings t on t.id = r.training_id
                           where r.employee_id = (select id from me)), '[]'::jsonb)
  ) end;
$$;
revoke all on function public.my_hr() from public, anon;
grant execute on function public.my_hr() to authenticated;

-- my_test(): same as before, but only once every required video is watched.
create or replace function public.my_test(p_record uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  tid uuid;
begin
  select training_id into tid from public.training_records where id = p_record and employee_id = public.my_employee_id();
  if tid is null then raise exception 'That training is not assigned to you.'; end if;
  if public.training_videos_left(p_record, false) > 0 then raise exception 'Watch every video for this training first.'; end if;
  return (select jsonb_build_object(
    'title', t.title, 'pass_pct', t.pass_pct,
    'questions', coalesce((select jsonb_agg(jsonb_build_object('id', q.id, 'question', q.question, 'choices', to_jsonb(q.choices)) order by q.sort)
                           from public.training_questions q where q.training_id = t.id), '[]'::jsonb))
    from public.safety_trainings t where t.id = tid);
end;
$$;
revoke all on function public.my_test(uuid) from public, anon;
grant execute on function public.my_test(uuid) to authenticated;

-- submit_test(): same as before, but refuses until every required video is watched.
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
  if public.training_videos_left(rec.id, false) > 0 then raise exception 'Watch every video for this training first.'; end if;
  select * into t from public.safety_trainings where id = rec.training_id;
  select count(*), count(*) filter (where (p_answers ->> q.id::text) ~ '^\d+$' and (p_answers ->> q.id::text)::int = q.answer)
    into n_total, n_right from public.training_questions q where q.training_id = t.id;
  if n_total = 0 then raise exception 'This training has no test yet.'; end if;
  pct := round(100.0 * n_right / n_total);
  ok := pct >= t.pass_pct;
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
        trainer = coalesce(trainer, 'Online lesson, videos and test')
      where id = rec.id;
    end if;
  end if;
  return jsonb_build_object('score', pct, 'correct', n_right, 'total', n_total, 'passed', ok, 'pass_pct', t.pass_pct,
                            'hands_on', t.hands_on, 'missed', review);
end;
$$;
revoke all on function public.submit_test(uuid, jsonb) from public, anon;
grant execute on function public.submit_test(uuid, jsonb) to authenticated;

-- Subs (#/subtrain/<token>): the same must-watch rule. Same as 20261216_sub_trainings.sql plus video progress and the check.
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
        'videos', public.training_video_progress(r.id, true, t.links),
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
  if public.training_videos_left(p_record, true) > 0 then raise exception 'Watch every video for this training first.'; end if;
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
  if public.training_videos_left(rec.id, true) > 0 then raise exception 'Watch every video for this training first.'; end if;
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
        trainer = coalesce(trainer, 'Online lesson, videos and test')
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
