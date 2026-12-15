-- Gateway Asia · ADVANCE — phase 6: exams (quizzes, midterm, final).
-- questions (per offering) + question_keys (the answers: staff only) → assessments (+ items) → attempts → answers.
-- Security model:
--   • Students have NO read access to questions, answer keys, items or answers. During an attempt they receive the
--     questions from get_attempt(), which never contains a key; after release, get_attempt_result() returns what the
--     professor chose to show (nothing / the score / the score with the questions, answers and correct answers).
--   • The clock is the server's: start_attempt() fixes deadline_at, save_answer() refuses anything after it, and an
--     attempt that runs out is submitted (and auto-graded) by the server the next time anyone touches it.
--   • Auto-grading (mc, multi, tf, short) happens in SQL against question_keys; essays wait for the professor.
--   • Once an assessment has attempts, its questions, keys and items are frozen so earlier grades stay meaningful.
-- Error codes: GW101 not open · GW102 no attempts left · GW103 time is up · GW104 already submitted · GW105 results not released.

-- ---------------------------------------------------------------- tables
create table public.questions (
  id          uuid primary key default gen_random_uuid(),
  offering_id uuid not null references public.offerings (id) on delete cascade,
  type        text not null check (type in ('mc', 'multi', 'tf', 'short', 'essay')),
  prompt      text not null check (length(btrim(prompt)) > 0),
  options     jsonb check (options is null or (jsonb_typeof(options) = 'array' and jsonb_array_length(options) between 2 and 12)),
  points      numeric(6,2) not null check (points > 0),
  tags        text[] not null default '{}',
  created_by  uuid default auth.uid() references public.profiles (id),
  created_at  timestamptz not null default now(),
  check ((type in ('mc', 'multi')) = (options is not null))
);
create index questions_offering_idx on public.questions (offering_id);

create table public.question_keys (
  question_id    uuid primary key references public.questions (id) on delete cascade,
  answer         jsonb not null,           -- mc: index · multi: [indexes] · tf: true/false · short: ["accepted", …]
  partial_credit boolean not null default false   -- multi only
);

create table public.assessments (
  id               uuid primary key default gen_random_uuid(),
  offering_id      uuid not null references public.offerings (id) on delete cascade,
  kind             text not null check (kind in ('quiz', 'midterm', 'final')),
  title            text not null check (length(btrim(title)) > 0),
  opens_at         timestamptz not null,
  closes_at        timestamptz not null,    -- the last moment an attempt may START
  time_limit_min   int not null check (time_limit_min > 0),          -- no defaults: Gateway's exam rules are [확인]
  attempts_allowed int not null check (attempts_allowed > 0),
  shuffle          boolean not null default false,                    -- question order only
  release          text not null default 'none' check (release in ('none', 'score', 'full')),
  released_at      timestamptz,
  published        boolean not null default false,
  created_at       timestamptz not null default now(),
  check (closes_at > opens_at)
);
create index assessments_offering_idx on public.assessments (offering_id);

create table public.assessment_items (
  assessment_id uuid not null references public.assessments (id) on delete cascade,
  question_id   uuid not null references public.questions (id) on delete restrict,
  position      int not null check (position > 0),
  points        numeric(6,2) not null check (points > 0),
  primary key (assessment_id, question_id),
  unique (assessment_id, position)
);

create table public.accommodations (
  assessment_id uuid not null references public.assessments (id) on delete cascade,
  student_id    uuid not null references public.student_records (student_id) on delete cascade,
  extra_min     int not null check (extra_min > 0),
  primary key (assessment_id, student_id)
);

create table public.attempts (
  id            uuid primary key default gen_random_uuid(),
  assessment_id uuid not null references public.assessments (id) on delete restrict,
  student_id    uuid not null references public.student_records (student_id) on delete restrict,
  attempt_no    int not null check (attempt_no > 0),
  started_at    timestamptz not null default now(),
  deadline_at   timestamptz not null,
  submitted_at  timestamptz,
  status        text not null default 'in_progress' check (status in ('in_progress', 'submitted', 'graded')),
  blur_count    int not null default 0 check (blur_count >= 0),     -- a note for the professor, never a penalty
  seed          int not null,
  unique (assessment_id, student_id, attempt_no)
);
create index attempts_student_idx on public.attempts (student_id);

create table public.answers (
  attempt_id   uuid not null references public.attempts (id) on delete cascade,
  question_id  uuid not null references public.questions (id) on delete restrict,
  response     jsonb,
  auto_score   numeric(6,2),
  manual_score numeric(6,2),
  feedback     text,
  saved_at     timestamptz not null default now(),
  primary key (attempt_id, question_id)
);

-- the total lives apart from the attempt so the student cannot read it before release
create table public.attempt_scores (
  attempt_id uuid primary key references public.attempts (id) on delete cascade,
  score      numeric(7,2) not null,
  graded_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------- helpers
create function public.question_offering(q uuid) returns uuid
language sql stable security definer set search_path = public as $$ select offering_id from public.questions where id = q $$;
create function public.assessment_offering(a uuid) returns uuid
language sql stable security definer set search_path = public as $$ select offering_id from public.assessments where id = a $$;
create function public.attempt_offering(t uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select s.offering_id from public.attempts a join public.assessments s on s.id = a.assessment_id where a.id = t
$$;
create function public.assessment_has_attempts(a uuid) returns boolean
language sql stable security definer set search_path = public as $$ select exists (select 1 from public.attempts where assessment_id = a) $$;
create function public.question_is_frozen(q uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.assessment_items i join public.attempts t on t.assessment_id = i.assessment_id where i.question_id = q)
$$;

-- ---------------------------------------------------------------- guards (frozen once attempts exist; keys must fit the question)
create function public.guard_question() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if public.question_is_frozen(old.id) and (tg_op = 'DELETE' or (new.type, new.prompt, new.options, new.points) is distinct from (old.type, old.prompt, old.options, old.points)) then
    raise exception 'this question is part of an exam that has been taken' using errcode = '22023'; end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
create trigger questions_guard before update or delete on public.questions for each row execute function public.guard_question();

create function public.guard_key() returns trigger
language plpgsql security definer set search_path = public as $$
declare q public.questions%rowtype; qid uuid := coalesce(new.question_id, old.question_id); n int; ok boolean := true; v jsonb;
begin
  if public.question_is_frozen(qid) then raise exception 'this question is part of an exam that has been taken' using errcode = '22023'; end if;
  if tg_op = 'DELETE' then return old; end if;
  select * into q from public.questions where id = qid;
  n := coalesce(jsonb_array_length(q.options), 0);
  if q.type = 'mc' then ok := jsonb_typeof(new.answer) = 'number' and (new.answer #>> '{}') ~ '^[0-9]+$' and (new.answer #>> '{}')::int < n;
  elsif q.type = 'multi' then
    ok := jsonb_typeof(new.answer) = 'array' and jsonb_array_length(new.answer) > 0;
    if ok then for v in select * from jsonb_array_elements(new.answer) loop
      if jsonb_typeof(v) <> 'number' or (v #>> '{}') !~ '^[0-9]+$' or (v #>> '{}')::int >= n then ok := false; end if; end loop; end if;
  elsif q.type = 'tf' then ok := jsonb_typeof(new.answer) = 'boolean';
  elsif q.type = 'short' then
    ok := jsonb_typeof(new.answer) = 'array' and jsonb_array_length(new.answer) > 0;
    if ok then for v in select * from jsonb_array_elements(new.answer) loop
      if jsonb_typeof(v) <> 'string' or length(btrim(v #>> '{}')) = 0 then ok := false; end if; end loop; end if;
  else ok := false;     -- essays have no key
  end if;
  if not ok then raise exception 'the answer key does not fit this question type' using errcode = '22023'; end if;
  return new;
end $$;
create trigger question_keys_guard before insert or update or delete on public.question_keys for each row execute function public.guard_key();

create function public.guard_item() returns trigger
language plpgsql security definer set search_path = public as $$
declare aid uuid := coalesce(new.assessment_id, old.assessment_id);
begin
  if public.assessment_has_attempts(aid) then raise exception 'this exam has been taken; its questions are frozen' using errcode = '22023'; end if;
  if tg_op <> 'DELETE' and public.question_offering(new.question_id) is distinct from public.assessment_offering(new.assessment_id) then
    raise exception 'the question belongs to another course' using errcode = '22023'; end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
create trigger assessment_items_guard before insert or update or delete on public.assessment_items for each row execute function public.guard_item();

-- ---------------------------------------------------------------- RLS (students read assessments and their own attempts; nothing else)
alter table public.questions enable row level security;
alter table public.question_keys enable row level security;
alter table public.assessments enable row level security;
alter table public.assessment_items enable row level security;
alter table public.accommodations enable row level security;
alter table public.attempts enable row level security;
alter table public.answers enable row level security;
alter table public.attempt_scores enable row level security;

create policy questions_staff on public.questions for all to authenticated using (public.can_edit_offering(offering_id)) with check (public.can_edit_offering(offering_id));
create policy keys_staff on public.question_keys for all to authenticated
  using (public.can_edit_offering(public.question_offering(question_id))) with check (public.can_edit_offering(public.question_offering(question_id)));
create policy assessments_read on public.assessments for select to authenticated using (public.can_edit_offering(offering_id) or (published and public.is_enrolled(offering_id)));
create policy assessments_write on public.assessments for all to authenticated using (public.can_edit_offering(offering_id)) with check (public.can_edit_offering(offering_id));
create policy items_staff on public.assessment_items for all to authenticated
  using (public.can_edit_offering(public.assessment_offering(assessment_id))) with check (public.can_edit_offering(public.assessment_offering(assessment_id)));
create policy accommodations_read on public.accommodations for select to authenticated
  using (student_id = auth.uid() or public.can_edit_offering(public.assessment_offering(assessment_id)));
create policy attempts_read on public.attempts for select to authenticated
  using (public.my_role() is not null and (student_id = auth.uid() or public.can_edit_offering(public.assessment_offering(assessment_id))));
create policy answers_staff on public.answers for select to authenticated using (public.can_edit_offering(public.attempt_offering(attempt_id)));
create policy scores_read on public.attempt_scores for select to authenticated using (
  public.my_role() is not null and exists (select 1 from public.attempts a join public.assessments s on s.id = a.assessment_id
    where a.id = attempt_id and (public.can_edit_offering(s.offering_id) or (a.student_id = auth.uid() and s.released_at is not null and s.release in ('score', 'full')))));

revoke all on public.questions, public.question_keys, public.assessments, public.assessment_items, public.accommodations,
  public.attempts, public.answers, public.attempt_scores from anon, authenticated;
grant select on public.questions, public.question_keys, public.assessments, public.assessment_items, public.accommodations,
  public.attempts, public.answers, public.attempt_scores to authenticated;
grant insert (offering_id, type, prompt, options, points, tags), update (type, prompt, options, points, tags), delete on public.questions to authenticated;
grant insert, update, delete on public.question_keys to authenticated;
grant insert (offering_id, kind, title, opens_at, closes_at, time_limit_min, attempts_allowed, shuffle, published),
      update (kind, title, opens_at, closes_at, time_limit_min, attempts_allowed, shuffle, published), delete on public.assessments to authenticated;
grant insert, update, delete on public.assessment_items to authenticated;
-- accommodations, attempts, answers, attempt_scores: no direct writes — the functions below.

-- ---------------------------------------------------------------- grading
create function public.score_answer(p_type text, p_key jsonb, p_partial boolean, p_resp jsonb, p_points numeric)
returns numeric language plpgsql immutable set search_path = public as $$
declare sel int[]; keys int[]; c int; w int; norm text;
begin
  if p_type = 'essay' then return null; end if;
  if p_resp is null or p_resp = 'null'::jsonb or p_key is null then return 0; end if;
  if p_type in ('mc', 'tf') then return case when p_resp = p_key then p_points else 0 end; end if;
  if p_type = 'multi' then
    select coalesce(array_agg(distinct x::int), '{}') into sel from jsonb_array_elements_text(p_resp) x;
    select coalesce(array_agg(distinct x::int), '{}') into keys from jsonb_array_elements_text(p_key) x;
    select count(*) into c from unnest(sel) s where s = any (keys);
    w := cardinality(sel) - c;
    if p_partial then return round(greatest(0, (c - w)::numeric / cardinality(keys)) * p_points, 2); end if;
    return case when c = cardinality(keys) and w = 0 then p_points else 0 end;
  end if;
  norm := lower(regexp_replace(btrim(p_resp #>> '{}'), '\s+', ' ', 'g'));
  return case when exists (select 1 from jsonb_array_elements_text(p_key) k where lower(regexp_replace(btrim(k), '\s+', ' ', 'g')) = norm) then p_points else 0 end;
end $$;

-- when nothing is waiting for a human, total the attempt and mark it graded
create function public.refresh_attempt(p_attempt uuid) returns void
language plpgsql security definer set search_path = public as $$
declare pend int; total numeric;
begin
  select count(*) into pend from public.answers where attempt_id = p_attempt and coalesce(manual_score, auto_score) is null;
  select coalesce(sum(coalesce(manual_score, auto_score)), 0) into total from public.answers where attempt_id = p_attempt;
  if (select status from public.attempts where id = p_attempt) = 'in_progress' then return; end if;
  if pend = 0 then
    insert into public.attempt_scores (attempt_id, score) values (p_attempt, total)
      on conflict (attempt_id) do update set score = excluded.score, graded_at = now();
    update public.attempts set status = 'graded' where id = p_attempt;
  end if;
end $$;

-- submit + auto-grade. Used by the student's submit, by expiry, and by the professor's sweep.
create function public.finish_attempt(p_attempt uuid) returns void
language plpgsql security definer set search_path = public as $$
declare a public.attempts%rowtype;
begin
  select * into a from public.attempts where id = p_attempt for update;
  if not found or a.status <> 'in_progress' then return; end if;
  insert into public.answers (attempt_id, question_id) select a.id, i.question_id from public.assessment_items i where i.assessment_id = a.assessment_id on conflict do nothing;
  update public.answers an set auto_score = public.score_answer(q.type, k.answer, coalesce(k.partial_credit, false), an.response, i.points)
    from public.assessment_items i join public.questions q on q.id = i.question_id left join public.question_keys k on k.question_id = q.id
   where an.attempt_id = a.id and i.assessment_id = a.assessment_id and an.question_id = i.question_id;
  update public.answers an set auto_score = 0 from public.questions q
   where an.attempt_id = a.id and q.id = an.question_id and q.type = 'essay' and btrim(coalesce(an.response #>> '{}', '')) = '';
  update public.attempts set status = 'submitted', submitted_at = least(now(), deadline_at) where id = a.id;
  perform public.refresh_attempt(a.id);
end $$;

-- ---------------------------------------------------------------- the student's side
create function public.start_attempt(p_assessment uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare s public.assessments%rowtype; sid uuid := auth.uid(); t uuid; cnt int; extra int; new_id uuid;
begin
  if public.my_role() is distinct from 'student' then raise exception 'students only' using errcode = '42501'; end if;
  select * into s from public.assessments where id = p_assessment;
  if not found or not s.published or not public.is_enrolled(s.offering_id) then raise exception 'exam is not available' using errcode = '42501'; end if;
  perform 1 from public.student_records where student_id = sid for update;                       -- one start at a time per student
  for t in select id from public.attempts where assessment_id = s.id and student_id = sid and status = 'in_progress' and deadline_at < now() loop
    perform public.finish_attempt(t); end loop;
  select id into t from public.attempts where assessment_id = s.id and student_id = sid and status = 'in_progress';
  if found then return t; end if;                                                               -- resume
  if now() < s.opens_at or now() > s.closes_at then raise exception 'the exam is not open' using errcode = 'GW101'; end if;
  select count(*) into cnt from public.attempts where assessment_id = s.id and student_id = sid;
  if cnt >= s.attempts_allowed then raise exception 'no attempts left' using errcode = 'GW102'; end if;
  if not exists (select 1 from public.assessment_items where assessment_id = s.id) then raise exception 'the exam has no questions yet' using errcode = '22023'; end if;
  select coalesce(extra_min, 0) into extra from public.accommodations where assessment_id = s.id and student_id = sid;
  insert into public.attempts (assessment_id, student_id, attempt_no, deadline_at, seed)
  values (s.id, sid, cnt + 1, now() + make_interval(mins => s.time_limit_min + coalesce(extra, 0)), floor(random() * 2147483647)::int) returning id into new_id;
  return new_id;
end $$;

-- the questions of an attempt in progress — never any key
create function public.get_attempt(p_attempt uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a public.attempts%rowtype; s public.assessments%rowtype;
begin
  select * into a from public.attempts where id = p_attempt;
  if not found or a.student_id is distinct from auth.uid() or public.my_role() is distinct from 'student' then raise exception 'not your attempt' using errcode = '42501'; end if;
  if a.status = 'in_progress' and a.deadline_at < now() then perform public.finish_attempt(a.id); select * into a from public.attempts where id = p_attempt; end if;
  select * into s from public.assessments where id = a.assessment_id;
  return jsonb_build_object(
    'attempt', jsonb_build_object('id', a.id, 'assessment_id', s.id, 'title', s.title, 'status', a.status, 'started_at', a.started_at, 'deadline_at', a.deadline_at, 'server_now', now(), 'blur_count', a.blur_count),
    'items', case when a.status <> 'in_progress' then '[]'::jsonb else coalesce((
      select jsonb_agg(jsonb_build_object('question_id', q.id, 'type', q.type, 'prompt', q.prompt, 'options', q.options, 'points', i.points)
                       order by case when s.shuffle then md5(a.seed::text || q.id::text) else lpad(i.position::text, 6, '0') end)
        from public.assessment_items i join public.questions q on q.id = i.question_id where i.assessment_id = s.id), '[]'::jsonb) end,
    'answers', case when a.status <> 'in_progress' then '{}'::jsonb else coalesce((select jsonb_object_agg(question_id::text, response) from public.answers where attempt_id = a.id and response is not null), '{}'::jsonb) end);
end $$;

create function public.save_answer(p_attempt uuid, p_question uuid, p_response jsonb, p_blur int default null) returns void
language plpgsql security definer set search_path = public as $$
declare a public.attempts%rowtype; qt text; nopt int; ok boolean := true; v jsonb;
begin
  select * into a from public.attempts where id = p_attempt for update;
  if not found or a.student_id is distinct from auth.uid() or public.my_role() is distinct from 'student' then raise exception 'not your attempt' using errcode = '42501'; end if;
  if a.status <> 'in_progress' then raise exception 'already submitted' using errcode = 'GW104'; end if;
  if now() > a.deadline_at then raise exception 'time is up' using errcode = 'GW103'; end if;
  select q.type, coalesce(jsonb_array_length(q.options), 0) into qt, nopt from public.assessment_items i join public.questions q on q.id = i.question_id
   where i.assessment_id = a.assessment_id and i.question_id = p_question;
  if not found then raise exception 'unknown question' using errcode = '22023'; end if;
  if p_response is not null and p_response <> 'null'::jsonb then
    if qt = 'mc' then ok := jsonb_typeof(p_response) = 'number' and (p_response #>> '{}') ~ '^[0-9]+$' and (p_response #>> '{}')::int < nopt;
    elsif qt = 'multi' then ok := jsonb_typeof(p_response) = 'array' and jsonb_array_length(p_response) <= nopt;
      if ok then for v in select * from jsonb_array_elements(p_response) loop
        if jsonb_typeof(v) <> 'number' or (v #>> '{}') !~ '^[0-9]+$' or (v #>> '{}')::int >= nopt then ok := false; end if; end loop; end if;
    elsif qt = 'tf' then ok := jsonb_typeof(p_response) = 'boolean';
    else ok := jsonb_typeof(p_response) = 'string' and length(p_response #>> '{}') <= 20000;
    end if;
    if not ok then raise exception 'answer does not fit the question' using errcode = '22023'; end if;
  end if;
  insert into public.answers (attempt_id, question_id, response) values (a.id, p_question, nullif(p_response, 'null'::jsonb))
    on conflict (attempt_id, question_id) do update set response = excluded.response, saved_at = now();
  if p_blur is not null and p_blur > a.blur_count then update public.attempts set blur_count = p_blur where id = a.id; end if;
end $$;

create function public.submit_attempt(p_attempt uuid) returns text
language plpgsql security definer set search_path = public as $$
declare a public.attempts%rowtype;
begin
  select * into a from public.attempts where id = p_attempt;
  if not found or a.student_id is distinct from auth.uid() or public.my_role() is distinct from 'student' then raise exception 'not your attempt' using errcode = '42501'; end if;
  if a.status <> 'in_progress' then raise exception 'already submitted' using errcode = 'GW104'; end if;
  perform public.finish_attempt(a.id);
  return (select status from public.attempts where id = a.id);
end $$;

-- what the student may see once the professor has released results
create function public.get_attempt_result(p_attempt uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a public.attempts%rowtype; s public.assessments%rowtype; total numeric; sc numeric;
begin
  select * into a from public.attempts where id = p_attempt;
  if not found or a.student_id is distinct from auth.uid() or public.my_role() is distinct from 'student' then raise exception 'not your attempt' using errcode = '42501'; end if;
  select * into s from public.assessments where id = a.assessment_id;
  if a.status = 'in_progress' then raise exception 'not submitted yet' using errcode = 'GW104'; end if;
  if s.released_at is null or s.release = 'none' then raise exception 'results are not released' using errcode = 'GW105'; end if;
  select coalesce(sum(points), 0) into total from public.assessment_items where assessment_id = s.id;
  select score into sc from public.attempt_scores where attempt_id = a.id;
  if s.release = 'score' then return jsonb_build_object('level', 'score', 'title', s.title, 'score', sc, 'total', total, 'pending', sc is null); end if;
  return jsonb_build_object('level', 'full', 'title', s.title, 'score', sc, 'total', total, 'pending', sc is null, 'items', coalesce((
    select jsonb_agg(jsonb_build_object('question_id', q.id, 'type', q.type, 'prompt', q.prompt, 'options', q.options, 'points', i.points, 'response', an.response,
             'correct', k.answer, 'score', coalesce(an.manual_score, an.auto_score), 'feedback', an.feedback) order by i.position)
      from public.assessment_items i join public.questions q on q.id = i.question_id
      left join public.answers an on an.attempt_id = a.id and an.question_id = q.id left join public.question_keys k on k.question_id = q.id
     where i.assessment_id = s.id), '[]'::jsonb));
end $$;

-- ---------------------------------------------------------------- the professor's / office's side
create function public.grade_answer(p_attempt uuid, p_question uuid, p_score numeric, p_feedback text default null) returns void
language plpgsql security definer set search_path = public as $$
declare a public.attempts%rowtype; pts numeric;
begin
  select * into a from public.attempts where id = p_attempt;
  if not found then raise exception 'unknown attempt' using errcode = '22023'; end if;
  if not public.can_edit_offering(public.assessment_offering(a.assessment_id)) then raise exception 'only the teaching professor or the office can grade' using errcode = '42501'; end if;
  if a.status = 'in_progress' then raise exception 'the attempt is still in progress' using errcode = '22023'; end if;
  select points into pts from public.assessment_items where assessment_id = a.assessment_id and question_id = p_question;
  if not found then raise exception 'unknown question' using errcode = '22023'; end if;
  if p_score is null or p_score < 0 or p_score > pts then raise exception 'score must be between 0 and %', pts using errcode = '22023'; end if;
  insert into public.answers (attempt_id, question_id, manual_score, feedback) values (a.id, p_question, p_score, nullif(btrim(p_feedback), ''))
    on conflict (attempt_id, question_id) do update set manual_score = excluded.manual_score, feedback = excluded.feedback;
  perform public.refresh_attempt(a.id);
end $$;

create function public.release_assessment(p_assessment uuid, p_level text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.can_edit_offering(public.assessment_offering(p_assessment)) then raise exception 'only the teaching professor or the office can release' using errcode = '42501'; end if;
  if p_level not in ('none', 'score', 'full') then raise exception 'level must be none, score or full' using errcode = '22023'; end if;
  update public.assessments set release = p_level, released_at = case when p_level = 'none' then null else now() end where id = p_assessment;
end $$;

create function public.grant_extension(p_assessment uuid, p_student uuid, p_extra_min int) returns void
language plpgsql security definer set search_path = public as $$
declare s public.assessments%rowtype;
begin
  select * into s from public.assessments where id = p_assessment;
  if not found or not public.can_edit_offering(s.offering_id) then raise exception 'only the teaching professor or the office can do this' using errcode = '42501'; end if;
  if p_extra_min is null or p_extra_min < 0 or p_extra_min > 1440 then raise exception 'extra minutes must be 0..1440' using errcode = '22023'; end if;
  if not exists (select 1 from public.enrollments where student_id = p_student and offering_id = s.offering_id and status = 'enrolled') then raise exception 'not enrolled' using errcode = '22023'; end if;
  if p_extra_min = 0 then delete from public.accommodations where assessment_id = s.id and student_id = p_student;
  else insert into public.accommodations (assessment_id, student_id, extra_min) values (s.id, p_student, p_extra_min)
    on conflict (assessment_id, student_id) do update set extra_min = excluded.extra_min; end if;
  update public.attempts set deadline_at = started_at + make_interval(mins => s.time_limit_min + p_extra_min)
   where assessment_id = s.id and student_id = p_student and status = 'in_progress';
end $$;

-- submit every attempt whose time has run out (so the professor sees complete results)
create function public.sweep_attempts(p_assessment uuid) returns int
language plpgsql security definer set search_path = public as $$
declare t uuid; n int := 0;
begin
  if not public.can_edit_offering(public.assessment_offering(p_assessment)) then raise exception 'only the teaching professor or the office can do this' using errcode = '42501'; end if;
  for t in select id from public.attempts where assessment_id = p_assessment and status = 'in_progress' and deadline_at < now() loop perform public.finish_attempt(t); n := n + 1; end loop;
  return n;
end $$;

-- ---------------------------------------------------------------- hardening
revoke execute on function public.guard_question(), public.guard_key(), public.guard_item(), public.refresh_attempt(uuid), public.finish_attempt(uuid),
  public.score_answer(text, jsonb, boolean, jsonb, numeric) from public, anon, authenticated;
revoke execute on function public.question_offering(uuid), public.assessment_offering(uuid), public.attempt_offering(uuid), public.assessment_has_attempts(uuid),
  public.question_is_frozen(uuid), public.start_attempt(uuid), public.get_attempt(uuid), public.save_answer(uuid, uuid, jsonb, int), public.submit_attempt(uuid),
  public.get_attempt_result(uuid), public.grade_answer(uuid, uuid, numeric, text), public.release_assessment(uuid, text), public.grant_extension(uuid, uuid, int),
  public.sweep_attempts(uuid) from public, anon;
grant execute on function public.question_offering(uuid), public.assessment_offering(uuid), public.attempt_offering(uuid), public.assessment_has_attempts(uuid),
  public.question_is_frozen(uuid), public.start_attempt(uuid), public.get_attempt(uuid), public.save_answer(uuid, uuid, jsonb, int), public.submit_attempt(uuid),
  public.get_attempt_result(uuid), public.grade_answer(uuid, uuid, numeric, text), public.release_assessment(uuid, text), public.grant_extension(uuid, uuid, int),
  public.sweep_attempts(uuid) to authenticated;
