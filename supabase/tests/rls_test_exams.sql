-- Phase 6 tests: question bank, exams, attempts, auto-grading, release and freezing.
-- Run after supabase_stub.sql + migrations (see run.sh). One transaction, rolled back.
-- Note: now() is fixed inside a transaction, so "time passing" is simulated by moving deadline_at as the owner.
\set ON_ERROR_STOP on
\set SHOW_CONTEXT always
begin;
create schema tst; grant usage on schema tst to anon, authenticated;
create function tst.err(q text) returns text language plpgsql as $$
begin execute q; return 'ok'; exception when others then return sqlstate; end $$;
create function tst.n(q text) returns int language plpgsql as $$
declare c int; begin execute q; get diagnostics c = row_count; return c; end $$;
create table tst.ids (k text primary key, v uuid);
grant select, insert on tst.ids to authenticated;
grant execute on all functions in schema tst to anon, authenticated;

\set ad  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
\set pr1 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
\set pr2 'b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2'
\set st1 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
\set st2 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'
\set st3 'd3d3d3d3-d3d3-4d3d-8d3d-d3d3d3d3d3d3'

insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data) values
  (:'ad',  'office@example.invalid', '{"role":"admin"}',     '{"full_name":"Office"}'),
  (:'pr1', 'prof1@example.invalid',  '{"role":"professor"}', '{"full_name":"Prof One"}'),
  (:'pr2', 'prof2@example.invalid',  '{"role":"professor"}', '{"full_name":"Prof Two"}'),
  (:'st1', 'st1@example.invalid',    '{"role":"student"}',   '{"full_name":"Student One"}'),
  (:'st2', 'st2@example.invalid',    '{"role":"student"}',   '{"full_name":"Student Two"}'),
  (:'st3', 'st3@example.invalid',    '{"role":"student"}',   '{"full_name":"Student Three"}');

-- fixtures (database owner). O1 is taught by pr1 (st1, st2 enrolled), O2 by pr2.
insert into public.terms (id, code, name, starts_on, ends_on) values ('22222222-0000-4000-8000-000000000001', 'T1', 'Term 1', current_date - 30, current_date + 60);
insert into public.courses (id, code, title, credits) values ('33333333-0000-4000-8000-000000000001', 'TST-101', 'Course A', 3), ('33333333-0000-4000-8000-000000000002', 'TST-102', 'Course B', 3);
insert into public.offerings (id, course_id, term_id, professor_id) values
  ('44444444-0000-4000-8000-000000000001', '33333333-0000-4000-8000-000000000001', '22222222-0000-4000-8000-000000000001', :'pr1'),
  ('44444444-0000-4000-8000-000000000002', '33333333-0000-4000-8000-000000000002', '22222222-0000-4000-8000-000000000001', :'pr2');
insert into public.student_records (student_id, student_no) values (:'st1', 'S1'), (:'st2', 'S2'), (:'st3', 'S3');
insert into public.enrollments (student_id, offering_id, status) values
  (:'st1', '44444444-0000-4000-8000-000000000001', 'enrolled'), (:'st2', '44444444-0000-4000-8000-000000000001', 'enrolled');

insert into public.questions (id, offering_id, type, prompt, options, points) values
  ('88888888-0000-4000-8000-000000000001', '44444444-0000-4000-8000-000000000001', 'mc',    'Q1 mc',    '["a","b","c","d"]', 10),
  ('88888888-0000-4000-8000-000000000002', '44444444-0000-4000-8000-000000000001', 'multi', 'Q2 multi', '["a","b","c","d"]', 10),
  ('88888888-0000-4000-8000-000000000003', '44444444-0000-4000-8000-000000000001', 'tf',    'Q3 tf',    null, 5),
  ('88888888-0000-4000-8000-000000000004', '44444444-0000-4000-8000-000000000001', 'short', 'Q4 short', null, 5),
  ('88888888-0000-4000-8000-000000000005', '44444444-0000-4000-8000-000000000001', 'essay', 'Q5 essay', null, 20),
  ('88888888-0000-4000-8000-000000000006', '44444444-0000-4000-8000-000000000001', 'multi', 'Q6 multi partial', '["a","b","c","d","e"]', 10),
  ('88888888-0000-4000-8000-000000000007', '44444444-0000-4000-8000-000000000002', 'tf',    'Q7 other course', null, 5);
insert into public.question_keys (question_id, answer, partial_credit) values
  ('88888888-0000-4000-8000-000000000001', '2', false),
  ('88888888-0000-4000-8000-000000000002', '[0,2]', false),
  ('88888888-0000-4000-8000-000000000003', 'true', false),
  ('88888888-0000-4000-8000-000000000004', '["Paul","apostle paul"]', false),
  ('88888888-0000-4000-8000-000000000006', '[0,1,2]', true),
  ('88888888-0000-4000-8000-000000000007', 'false', false);
insert into public.assessments (id, offering_id, kind, title, opens_at, closes_at, time_limit_min, attempts_allowed, shuffle, published) values
  ('99999999-0000-4000-8000-000000000001', '44444444-0000-4000-8000-000000000001', 'midterm', 'E1 open',   now() - interval '1 day',  now() + interval '1 day',  30, 2, false, true),
  ('99999999-0000-4000-8000-000000000002', '44444444-0000-4000-8000-000000000001', 'quiz',    'E2 closed', now() - interval '3 days', now() - interval '1 day',  30, 1, false, true),
  ('99999999-0000-4000-8000-000000000003', '44444444-0000-4000-8000-000000000001', 'quiz',    'E3 draft',  now() - interval '1 day',  now() + interval '1 day',  30, 1, false, false),
  ('99999999-0000-4000-8000-000000000004', '44444444-0000-4000-8000-000000000002', 'quiz',    'E4 other',  now() - interval '1 day',  now() + interval '1 day',  30, 1, false, true);
insert into public.assessment_items (assessment_id, question_id, position, points) values
  ('99999999-0000-4000-8000-000000000001', '88888888-0000-4000-8000-000000000001', 1, 10),
  ('99999999-0000-4000-8000-000000000001', '88888888-0000-4000-8000-000000000002', 2, 10),
  ('99999999-0000-4000-8000-000000000001', '88888888-0000-4000-8000-000000000003', 3, 5),
  ('99999999-0000-4000-8000-000000000001', '88888888-0000-4000-8000-000000000004', 4, 5),
  ('99999999-0000-4000-8000-000000000001', '88888888-0000-4000-8000-000000000005', 5, 20),
  ('99999999-0000-4000-8000-000000000001', '88888888-0000-4000-8000-000000000006', 6, 10),
  ('99999999-0000-4000-8000-000000000002', '88888888-0000-4000-8000-000000000003', 1, 5),
  ('99999999-0000-4000-8000-000000000003', '88888888-0000-4000-8000-000000000003', 1, 5),
  ('99999999-0000-4000-8000-000000000004', '88888888-0000-4000-8000-000000000007', 1, 5);

-- anonymous
set local role anon;
do $$ begin
  assert tst.err('select count(*) from public.questions') = '42501', 'anon: questions';
  assert tst.err('select count(*) from public.question_keys') = '42501', 'anon: keys';
  assert tst.err('select public.start_attempt(gen_random_uuid())') = '42501', 'anon: start';
end $$;
reset role;

-- ---------------------------------------------------------------- student 1: the whole attempt
select set_config('request.jwt.claims', json_build_object('sub', :'st1')::text, true) as _ \gset
set local role authenticated;
do $$ declare a1 uuid; a2 uuid; g jsonb; begin
  assert (select count(*) from public.questions) = 0, 'students never see questions';
  assert (select count(*) from public.question_keys) = 0, 'students never see answer keys';
  assert (select count(*) from public.assessment_items) = 0, 'students never see items';
  assert (select count(*) from public.answers) = 0, 'students never see answers directly';
  assert (select count(*) from public.assessments) = 2, 'published assessments of own course only (E1, E2)';
  assert tst.err($q$insert into public.questions (offering_id, type, prompt, points) values ('44444444-0000-4000-8000-000000000001', 'essay', 'x', 1)$q$) = '42501', 'student cannot add questions';
  assert tst.err($q$insert into public.attempts (assessment_id, student_id, attempt_no, deadline_at, seed) values ('99999999-0000-4000-8000-000000000001', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', 9, now(), 1)$q$) = '42501', 'no direct attempts';
  assert tst.err($q$select public.start_attempt('99999999-0000-4000-8000-000000000002')$q$) = 'GW101', 'closed window';
  assert tst.err($q$select public.start_attempt('99999999-0000-4000-8000-000000000003')$q$) = '42501', 'draft exam';
  assert tst.err($q$select public.start_attempt('99999999-0000-4000-8000-000000000004')$q$) = '42501', 'not my course';
  a1 := public.start_attempt('99999999-0000-4000-8000-000000000001');
  assert public.start_attempt('99999999-0000-4000-8000-000000000001') = a1, 'start resumes the running attempt';
  insert into tst.ids values ('a1', a1);
  assert (select deadline_at - started_at from public.attempts where id = a1) = interval '30 minutes', 'server sets the deadline';
  g := public.get_attempt(a1);
  assert jsonb_array_length(g->'items') = 6, 'six questions';
  assert g->'items'->0->>'type' = 'mc' and g->'items'->4->>'type' = 'essay', 'in item order when not shuffled';
  assert g::text !~ '"correct"' and g::text !~ 'partial_credit' and g::text !~ '"answer"', 'no key material in the paper';
  assert tst.err($q$select public.save_answer((select v from tst.ids where k = 'a1'), '88888888-0000-4000-8000-000000000001', '9')$q$) = '22023', 'option out of range';
  assert tst.err($q$select public.save_answer((select v from tst.ids where k = 'a1'), '88888888-0000-4000-8000-000000000003', '"yes"')$q$) = '22023', 'tf needs a boolean';
  assert tst.err($q$select public.save_answer((select v from tst.ids where k = 'a1'), '88888888-0000-4000-8000-000000000007', 'true')$q$) = '22023', 'question not on this exam';
  perform public.save_answer(a1, '88888888-0000-4000-8000-000000000001', '2', 1);
  perform public.save_answer(a1, '88888888-0000-4000-8000-000000000001', '1', 0);   -- changed mind; blur count never goes down
  perform public.save_answer(a1, '88888888-0000-4000-8000-000000000001', '2', 3);
  perform public.save_answer(a1, '88888888-0000-4000-8000-000000000002', '[2,0]');
  perform public.save_answer(a1, '88888888-0000-4000-8000-000000000003', 'true');
  perform public.save_answer(a1, '88888888-0000-4000-8000-000000000004', '"  APOSTLE   Paul "');
  perform public.save_answer(a1, '88888888-0000-4000-8000-000000000005', '"my essay"');
  perform public.save_answer(a1, '88888888-0000-4000-8000-000000000006', '[0,1,3]');
  assert (select blur_count from public.attempts where id = a1) = 3, 'blur count kept (a note, never a penalty)';
  assert (public.get_attempt(a1)->'answers'->>'88888888-0000-4000-8000-000000000001') = '2', 'autosave is returned on reload';
  assert tst.err($q$select public.get_attempt_result((select v from tst.ids where k = 'a1'))$q$) = 'GW104', 'result of a running attempt';
  assert public.submit_attempt(a1) = 'submitted', 'essay waits for the professor';
  assert tst.err($q$select public.save_answer((select v from tst.ids where k = 'a1'), '88888888-0000-4000-8000-000000000001', '1')$q$) = 'GW104', 'no edits after submit';
  assert tst.err($q$select public.submit_attempt((select v from tst.ids where k = 'a1'))$q$) = 'GW104', 'no double submit';
  assert tst.err($q$select public.get_attempt_result((select v from tst.ids where k = 'a1'))$q$) = 'GW105', 'results not released';
  assert (select count(*) from public.attempt_scores) = 0, 'no score visible';
  assert (public.get_attempt(a1)->'items') = '[]'::jsonb, 'submitted paper is closed';
  -- second try, left empty
  a2 := public.start_attempt('99999999-0000-4000-8000-000000000001');
  assert a2 <> a1 and (select attempt_no from public.attempts where id = a2) = 2, 'second attempt';
  insert into tst.ids values ('a2', a2);
  assert public.submit_attempt(a2) = 'graded', 'nothing pending: graded at once';
  assert tst.err($q$select public.start_attempt('99999999-0000-4000-8000-000000000001')$q$) = 'GW102', 'no attempts left';
  assert (select count(*) from public.attempts) = 2, 'sees own attempts';
end $$;
reset role;

-- auto-grading, as stored by the server
do $$ begin
  assert (select auto_score from public.answers where attempt_id = (select v from tst.ids where k = 'a1') and question_id = '88888888-0000-4000-8000-000000000001') = 10, 'mc';
  assert (select auto_score from public.answers where attempt_id = (select v from tst.ids where k = 'a1') and question_id = '88888888-0000-4000-8000-000000000002') = 10, 'multi, order ignored';
  assert (select auto_score from public.answers where attempt_id = (select v from tst.ids where k = 'a1') and question_id = '88888888-0000-4000-8000-000000000003') = 5, 'tf';
  assert (select auto_score from public.answers where attempt_id = (select v from tst.ids where k = 'a1') and question_id = '88888888-0000-4000-8000-000000000004') = 5, 'short: case and spaces ignored';
  assert (select auto_score from public.answers where attempt_id = (select v from tst.ids where k = 'a1') and question_id = '88888888-0000-4000-8000-000000000005') is null, 'essay waits';
  assert (select auto_score from public.answers where attempt_id = (select v from tst.ids where k = 'a1') and question_id = '88888888-0000-4000-8000-000000000006') = 3.33, 'partial credit (2 right, 1 wrong of 3)';
  assert (select score from public.attempt_scores where attempt_id = (select v from tst.ids where k = 'a2')) = 0, 'empty attempt scores 0';
  assert (select status from public.attempts where id = (select v from tst.ids where k = 'a1')) = 'submitted', 'a1 still waits for the essay';
end $$;

-- ---------------------------------------------------------------- student 2: expiry, other student's attempt
select set_config('request.jwt.claims', json_build_object('sub', :'st2')::text, true) as _ \gset
set local role authenticated;
do $$ declare b1 uuid; begin
  assert tst.err($q$select public.get_attempt((select v from tst.ids where k = 'a1'))$q$) = '42501', 'not someone else''s paper';
  assert tst.err($q$select public.save_answer((select v from tst.ids where k = 'a1'), '88888888-0000-4000-8000-000000000001', '1')$q$) = '42501', 'not someone else''s answers';
  assert (select count(*) from public.attempts) = 0, 'cannot see classmates'' attempts';
  b1 := public.start_attempt('99999999-0000-4000-8000-000000000001');
  insert into tst.ids values ('b1', b1);
  perform public.save_answer(b1, '88888888-0000-4000-8000-000000000001', '2');
end $$;
reset role;
update public.attempts set deadline_at = now() - interval '1 minute' where id = (select v from tst.ids where k = 'b1');
set local role authenticated;
do $$ begin
  assert tst.err($q$select public.save_answer((select v from tst.ids where k = 'b1'), '88888888-0000-4000-8000-000000000002', '[0]')$q$) = 'GW103', 'time is up';
  assert public.get_attempt((select v from tst.ids where k = 'b1'))->'attempt'->>'status' = 'graded', 'expired attempt was submitted and graded by the server';
  assert (select score from public.attempt_scores) is null, 'score hidden until release';
end $$;
reset role;
do $$ begin
  assert (select score from public.attempt_scores where attempt_id = (select v from tst.ids where k = 'b1')) = 10, 'only the answer saved in time counts';
end $$;

-- student 3 is not enrolled
select set_config('request.jwt.claims', json_build_object('sub', :'st3')::text, true) as _ \gset
set local role authenticated;
do $$ begin
  assert (select count(*) from public.assessments) = 0, 'not enrolled: no exams';
  assert tst.err($q$select public.start_attempt('99999999-0000-4000-8000-000000000001')$q$) = '42501', 'not enrolled: cannot start';
end $$;
reset role;

-- ---------------------------------------------------------------- professor 1
select set_config('request.jwt.claims', json_build_object('sub', :'pr1')::text, true) as _ \gset
set local role authenticated;
do $$ declare qn uuid; begin
  assert (select count(*) from public.questions) = 6, 'sees own course questions only';
  assert (select count(*) from public.question_keys) = 5, 'sees own keys';
  assert (select count(*) from public.answers where attempt_id = (select v from tst.ids where k = 'a1')) = 6, 'sees answers';
  -- grading
  assert tst.err($q$select public.grade_answer((select v from tst.ids where k = 'a1'), '88888888-0000-4000-8000-000000000005', 25)$q$) = '22023', 'cannot give more than the points';
  assert tst.err($q$select public.grade_answer((select v from tst.ids where k = 'a1'), '88888888-0000-4000-8000-000000000005', -1)$q$) = '22023', 'no negative marks';
  assert tst.err($q$select public.grade_answer((select v from tst.ids where k = 'b1'), '88888888-0000-4000-8000-000000000005', 5)$q$) = 'ok', 'can grade an expired paper';
  perform public.grade_answer((select v from tst.ids where k = 'a1'), '88888888-0000-4000-8000-000000000005', 15, 'Well argued.');
  assert (select status from public.attempts where id = (select v from tst.ids where k = 'a1')) = 'graded', 'graded once nothing is pending';
  assert (select score from public.attempt_scores where attempt_id = (select v from tst.ids where k = 'a1')) = 48.33, '33.33 auto + 15 manual';
  -- release
  assert tst.err($q$select public.release_assessment('99999999-0000-4000-8000-000000000001', 'everything')$q$) = '22023', 'bad level';
  assert tst.err($q$select public.release_assessment('99999999-0000-4000-8000-000000000004', 'score')$q$) = '42501', 'not my exam';
  -- extensions
  perform public.grant_extension('99999999-0000-4000-8000-000000000001', 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', 10);
  assert (select extra_min from public.accommodations) = 10, 'accommodation stored';
  assert tst.err($q$select public.grant_extension('99999999-0000-4000-8000-000000000001', 'd3d3d3d3-d3d3-4d3d-8d3d-d3d3d3d3d3d3', 10)$q$) = '22023', 'only enrolled students';
  assert tst.err($q$select public.grant_extension('99999999-0000-4000-8000-000000000001', 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', 5000)$q$) = '22023', 'sane limit';
  assert tst.err($q$select public.grant_extension('99999999-0000-4000-8000-000000000004', 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', 10)$q$) = '42501', 'not my exam';
  assert public.sweep_attempts('99999999-0000-4000-8000-000000000001') = 0, 'nothing to sweep';
  -- guards
  assert tst.err($q$update public.questions set prompt = 'changed' where id = '88888888-0000-4000-8000-000000000001'$q$) = '22023', 'frozen once taken';
  assert tst.err($q$delete from public.questions where id = '88888888-0000-4000-8000-000000000001'$q$) = '22023', 'cannot delete a taken question';
  assert tst.err($q$update public.question_keys set answer = '1' where question_id = '88888888-0000-4000-8000-000000000001'$q$) = '22023', 'key frozen';
  assert tst.n($q$update public.questions set tags = '{ch1}' where id = '88888888-0000-4000-8000-000000000001'$q$) = 1, 'tags stay editable';
  assert tst.err($q$insert into public.assessment_items (assessment_id, question_id, position, points) values ('99999999-0000-4000-8000-000000000001', '88888888-0000-4000-8000-000000000003', 9, 1)$q$) = '22023', 'items of a taken exam are frozen';
  assert tst.err($q$delete from public.assessment_items where assessment_id = '99999999-0000-4000-8000-000000000001'$q$) = '22023', 'and cannot be removed';
  assert tst.err($q$insert into public.questions (offering_id, type, prompt, points) values ('44444444-0000-4000-8000-000000000002', 'tf', 'x', 1)$q$) = '42501', 'not into someone else''s bank';
  -- new question + key validation
  insert into public.questions (offering_id, type, prompt, options, points) values ('44444444-0000-4000-8000-000000000001', 'mc', 'Q8', '["a","b","c"]', 4) returning id into qn;
  insert into tst.ids values ('q8', qn);
  assert tst.err(format($q$insert into public.question_keys (question_id, answer) values (%L, '5')$q$, qn)) = '22023', 'key index out of range';
  assert tst.err(format($q$insert into public.question_keys (question_id, answer) values (%L, 'true')$q$, qn)) = '22023', 'key of the wrong shape';
  assert tst.err(format($q$insert into public.question_keys (question_id, answer) values (%L, '1')$q$, qn)) = 'ok', 'good key';
  assert tst.err($q$insert into public.question_keys (question_id, answer) values ('88888888-0000-4000-8000-000000000005', '"x"')$q$) = '22023', 'essays have no key';
  assert tst.err($q$insert into public.questions (offering_id, type, prompt, options, points) values ('44444444-0000-4000-8000-000000000001', 'mc', 'bad', null, 1)$q$) = '23514', 'choice questions need options';
  assert tst.err(format($q$insert into public.assessment_items (assessment_id, question_id, position, points) values ('99999999-0000-4000-8000-000000000003', %L, 5, 4)$q$, qn)) = 'ok', 'add to a draft exam';
  assert tst.err($q$insert into public.assessment_items (assessment_id, question_id, position, points) values ('99999999-0000-4000-8000-000000000003', '88888888-0000-4000-8000-000000000007', 6, 1)$q$) is not null, 'cannot add another course''s question';
end $$;
reset role;

-- the release levels, seen by the student
select set_config('request.jwt.claims', json_build_object('sub', :'pr1')::text, true) as _ \gset
set local role authenticated;
select public.release_assessment('99999999-0000-4000-8000-000000000001', 'score');
reset role;
select set_config('request.jwt.claims', json_build_object('sub', :'st1')::text, true) as _ \gset
set local role authenticated;
do $$ declare r jsonb; begin
  r := public.get_attempt_result((select v from tst.ids where k = 'a1'));
  assert r->>'level' = 'score' and (r->>'score')::numeric = 48.33 and (r->>'total')::numeric = 60 and not (r->>'pending')::boolean, 'score level';
  assert not (r ? 'items'), 'score level hides the paper';
  assert (select count(*) from public.attempt_scores) = 2, 'now sees own scores';
end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', :'ad')::text, true) as _ \gset
set local role authenticated;
select public.release_assessment('99999999-0000-4000-8000-000000000001', 'full');
reset role;
select set_config('request.jwt.claims', json_build_object('sub', :'st1')::text, true) as _ \gset
set local role authenticated;
do $$ declare r jsonb; begin
  r := public.get_attempt_result((select v from tst.ids where k = 'a1'));
  assert r->>'level' = 'full' and jsonb_array_length(r->'items') = 6, 'full level shows the paper';
  assert (r->'items'->0->>'correct') = '2' and (r->'items'->4->>'feedback') = 'Well argued.', 'with correct answers and feedback';
end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', :'pr1')::text, true) as _ \gset
set local role authenticated;
select public.release_assessment('99999999-0000-4000-8000-000000000001', 'none');
reset role;
select set_config('request.jwt.claims', json_build_object('sub', :'st1')::text, true) as _ \gset
set local role authenticated;
do $$ begin
  assert tst.err($q$select public.get_attempt_result((select v from tst.ids where k = 'a1'))$q$) = 'GW105', 'withdrawn';
  assert (select count(*) from public.attempt_scores) = 0, 'scores hidden again';
end $$;
reset role;

-- extension on a running attempt and the sweep
select set_config('request.jwt.claims', json_build_object('sub', :'st2')::text, true) as _ \gset
set local role authenticated;
do $$ begin
  assert (select extra_min from public.accommodations) = 10, 'student sees own accommodation';
  assert tst.err($q$select public.grant_extension('99999999-0000-4000-8000-000000000001', 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', 60)$q$) = '42501', 'students cannot grant';
  insert into tst.ids values ('b2', public.start_attempt('99999999-0000-4000-8000-000000000001'));
  assert (select deadline_at - started_at from public.attempts where id = (select v from tst.ids where k = 'b2')) = interval '40 minutes', '30 min + 10 min accommodation';
end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', :'pr1')::text, true) as _ \gset
set local role authenticated;
do $$ begin
  perform public.grant_extension('99999999-0000-4000-8000-000000000001', 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', 20);
  assert (select deadline_at - started_at from public.attempts where id = (select v from tst.ids where k = 'b2')) = interval '50 minutes', 'running attempt extended';
end $$;
reset role;
update public.attempts set deadline_at = now() - interval '1 minute' where id = (select v from tst.ids where k = 'b2');
select set_config('request.jwt.claims', json_build_object('sub', :'pr2')::text, true) as _ \gset
set local role authenticated;
do $$ begin
  assert (select count(*) from public.questions) = 1, 'professor 2 sees only own bank';
  assert tst.err($q$select public.sweep_attempts('99999999-0000-4000-8000-000000000001')$q$) = '42501', 'other professor cannot sweep';
  assert (select count(*) from public.attempts) = 0, 'other professor sees no attempts';
  assert tst.err($q$select public.grade_answer((select v from tst.ids where k = 'a1'), '88888888-0000-4000-8000-000000000005', 1)$q$) = '42501', 'other professor cannot grade';
end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', :'ad')::text, true) as _ \gset
set local role authenticated;
do $$ begin
  assert (select count(*) from public.questions) = 8, 'the office sees every question';
  assert public.sweep_attempts('99999999-0000-4000-8000-000000000001') = 1, 'the office sweeps the expired attempt';
end $$;
reset role;
do $$ begin
  assert (select status from public.attempts where id = (select v from tst.ids where k = 'b2')) = 'graded', 'swept attempt is graded';
end $$;

rollback;
\echo phase 6 RLS tests passed
