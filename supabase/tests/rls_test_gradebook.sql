-- Phase 7 tests: gradebook, final grades, transcript, GPA, degree audit.
-- Run after supabase_stub.sql + migrations (see run.sh). One transaction, rolled back.
\set ON_ERROR_STOP on
\set SHOW_CONTEXT always
begin;
create schema tst; grant usage on schema tst to anon, authenticated;
create function tst.err(q text) returns text language plpgsql as $$
begin execute q; return 'ok'; exception when others then return sqlstate; end $$;
create function tst.n(q text) returns int language plpgsql as $$
declare c int; begin execute q; get diagnostics c = row_count; return c; end $$;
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

insert into public.programs (id, code, name, total_credits, min_gpa) values
  ('11111111-0000-4000-8000-000000000001', 'PRG', 'Program', 6, 2.0), ('11111111-0000-4000-8000-000000000002', 'EMPTY', 'Program without rules', null, null);
insert into public.terms (id, code, name, starts_on, ends_on) values
  ('22222222-0000-4000-8000-000000000001', 'T1', 'Term 1', current_date - 200, current_date - 100), ('22222222-0000-4000-8000-000000000002', 'T2', 'Term 2', current_date - 90, current_date + 30);
insert into public.courses (id, code, title, credits) values ('33333333-0000-4000-8000-000000000001', 'TST-101', 'Course A', 3), ('33333333-0000-4000-8000-000000000002', 'TST-102', 'Course B', 3);
insert into public.program_requirements (program_id, course_id, kind) values ('11111111-0000-4000-8000-000000000001', '33333333-0000-4000-8000-000000000001', 'required'), ('11111111-0000-4000-8000-000000000001', '33333333-0000-4000-8000-000000000002', 'elective');
insert into public.offerings (id, course_id, term_id, professor_id) values
  ('44444444-0000-4000-8000-000000000001', '33333333-0000-4000-8000-000000000001', '22222222-0000-4000-8000-000000000001', :'pr1'),
  ('44444444-0000-4000-8000-000000000002', '33333333-0000-4000-8000-000000000002', '22222222-0000-4000-8000-000000000002', :'pr2');
insert into public.student_records (student_id, student_no, program_id) values
  (:'st1', 'S1', '11111111-0000-4000-8000-000000000001'), (:'st2', 'S2', '11111111-0000-4000-8000-000000000002'), (:'st3', 'S3', null);
insert into public.enrollments (student_id, offering_id) values
  (:'st1', '44444444-0000-4000-8000-000000000001'), (:'st2', '44444444-0000-4000-8000-000000000001'), (:'st3', '44444444-0000-4000-8000-000000000001'), (:'st1', '44444444-0000-4000-8000-000000000002');
-- work: A1 (closed) graded 80/100 for st1; A2 still open (ignored); midterm (closed) 40/50 for st1
insert into public.assignments (id, offering_id, title, due_at, points, allow_late, published) values
  ('77777777-0000-4000-8000-000000000001', '44444444-0000-4000-8000-000000000001', 'A1', now() - interval '10 days', 100, false, true),
  ('77777777-0000-4000-8000-000000000002', '44444444-0000-4000-8000-000000000001', 'A2 open', now() + interval '10 days', 100, false, true);
insert into public.submissions (id, assignment_id, student_id, version, body) values ('78888888-0000-4000-8000-000000000001', '77777777-0000-4000-8000-000000000001', :'st1', 1, 'work');
insert into public.submission_grades (submission_id, score, final_score) values ('78888888-0000-4000-8000-000000000001', 80, 80);
insert into public.questions (id, offering_id, type, prompt, points) values ('88888888-0000-4000-8000-000000000001', '44444444-0000-4000-8000-000000000001', 'essay', 'Q', 50);
insert into public.assessments (id, offering_id, kind, title, opens_at, closes_at, time_limit_min, attempts_allowed, published) values
  ('99999999-0000-4000-8000-000000000001', '44444444-0000-4000-8000-000000000001', 'midterm', 'Mid', now() - interval '20 days', now() - interval '15 days', 30, 1, true);
insert into public.assessment_items (assessment_id, question_id, position, points) values ('99999999-0000-4000-8000-000000000001', '88888888-0000-4000-8000-000000000001', 1, 50);
insert into public.attempts (id, assessment_id, student_id, attempt_no, deadline_at, seed, status) values ('a9999999-0000-4000-8000-000000000001', '99999999-0000-4000-8000-000000000001', :'st1', 1, now() - interval '16 days', 1, 'graded');
insert into public.attempt_scores (attempt_id, score) values ('a9999999-0000-4000-8000-000000000001', 40);

-- anonymous
set local role anon;
do $$ begin
  assert tst.err('select count(*) from public.grade_scale') = '42501', 'anon: scale';
  assert tst.err('select public.transcript()') = '42501', 'anon: transcript';
end $$;
reset role;

-- students: no gradebook, no writes
select set_config('request.jwt.claims', json_build_object('sub', :'st1')::text, true) as _ \gset
set local role authenticated;
do $$ begin
  assert tst.err($q$select public.gradebook('44444444-0000-4000-8000-000000000001')$q$) = '42501', 'student: no gradebook';
  assert tst.err($q$insert into public.grade_weights (offering_id, kind, weight) values ('44444444-0000-4000-8000-000000000001', 'final', 10)$q$) = '42501', 'student: no weights';
  assert tst.err($q$insert into public.grade_scale values ('A', 90, 4, true, true)$q$) = '42501', 'student: no scale';
  assert tst.err($q$select public.save_final_draft('44444444-0000-4000-8000-000000000001', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', 100)$q$) = '42501', 'student: no drafts';
  assert tst.err($q$select public.finalize_grades('44444444-0000-4000-8000-000000000001')$q$) = '42501', 'student: no finalize';
  assert (select count(*) from public.final_drafts) = 0 and (select count(*) from public.grade_history) = 0, 'student: no drafts or history';
end $$;
reset role;

-- office sets the scale
select set_config('request.jwt.claims', json_build_object('sub', :'ad')::text, true) as _ \gset
set local role authenticated;
do $$ begin
  assert tst.err($q$select public.finalize_grades('44444444-0000-4000-8000-000000000001')$q$) = 'GW202', 'not submitted yet';
  delete from public.grade_scale;   -- the migration seeds the manual's 12 letters; this test uses its own four
  insert into public.grade_scale (letter, min_score, points, counts_gpa, earns_credit) values ('A', 90, 4.0, true, true), ('B', 80, 3.0, true, true), ('C', 70, 2.0, true, true), ('F', 0, 0.0, true, false);
  assert (select count(*) from public.grade_scale) = 4, 'scale saved';
end $$;
reset role;

-- professor 1: weights, gradebook, drafts, submit
select set_config('request.jwt.claims', json_build_object('sub', :'pr1')::text, true) as _ \gset
set local role authenticated;
do $$ declare gb jsonb; s1 jsonb; s2 jsonb; begin
  assert tst.err($q$insert into public.grade_weights (offering_id, kind, weight) values ('44444444-0000-4000-8000-000000000002', 'final', 10)$q$) = '42501', 'not another professor''s course';
  insert into public.grade_weights (offering_id, kind, weight) values ('44444444-0000-4000-8000-000000000001', 'assignment', 40), ('44444444-0000-4000-8000-000000000001', 'midterm', 60);
  gb := public.gradebook('44444444-0000-4000-8000-000000000001');
  select x into s1 from jsonb_array_elements(gb->'students') x where x->>'student_id' = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  select x into s2 from jsonb_array_elements(gb->'students') x where x->>'student_id' = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
  assert (s1->'components'->>'assignment')::numeric = 80 and (s1->'components'->>'midterm')::numeric = 80, 'components: open work ignored, 40/50 = 80';
  assert (s1->>'total')::numeric = 80, 'weighted total 0.4*80 + 0.6*80';
  assert (s2->>'total')::numeric = 0, 'closed work never handed in counts 0';
  assert jsonb_array_length(gb->'students') = 3, 'three enrolled';
  assert tst.err($q$select public.save_final_draft('44444444-0000-4000-8000-000000000001', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', 101)$q$) = '22023', 'score range';
  assert public.init_final_drafts('44444444-0000-4000-8000-000000000001') = 3, 'drafts from the gradebook';
  assert public.init_final_drafts('44444444-0000-4000-8000-000000000001') = 0, 'idempotent';
  perform public.save_final_draft('44444444-0000-4000-8000-000000000001', 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', 50, 'adjusted');
  assert (select score from public.final_drafts where student_id = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd') = 50, 'professor adjusts';
  assert tst.err($q$select public.save_final_draft('44444444-0000-4000-8000-000000000002', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', 50)$q$) = '42501', 'other course';
end $$;
reset role;
delete from public.final_drafts where student_id = 'd3d3d3d3-d3d3-4d3d-8d3d-d3d3d3d3d3d3';
set local role authenticated;
do $$ begin
  assert tst.err($q$select public.submit_final_grades('44444444-0000-4000-8000-000000000001')$q$) = 'GW201', 'a student without a score blocks submission';
  perform public.save_final_draft('44444444-0000-4000-8000-000000000001', 'd3d3d3d3-d3d3-4d3d-8d3d-d3d3d3d3d3d3', 72);
  perform public.submit_final_grades('44444444-0000-4000-8000-000000000001');
  assert tst.err($q$select public.submit_final_grades('44444444-0000-4000-8000-000000000001')$q$) = 'GW202', 'only once';
  assert tst.err($q$update public.grade_weights set weight = 10$q$) = 'GW204', 'weights locked';
  assert tst.err($q$select public.save_final_draft('44444444-0000-4000-8000-000000000001', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', 99)$q$) = 'GW204', 'drafts locked';
  assert tst.err($q$select public.finalize_grades('44444444-0000-4000-8000-000000000001')$q$) = '42501', 'professor cannot finalize';
  assert tst.err($q$select public.return_final_grades('44444444-0000-4000-8000-000000000001')$q$) = '42501', 'professor cannot take it back';
end $$;
reset role;

-- office: return, resubmit (as the office), finalize
select set_config('request.jwt.claims', json_build_object('sub', :'ad')::text, true) as _ \gset
set local role authenticated;
do $$ begin
  perform public.return_final_grades('44444444-0000-4000-8000-000000000001');
  perform public.save_final_draft('44444444-0000-4000-8000-000000000001', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', 80);
  perform public.submit_final_grades('44444444-0000-4000-8000-000000000001');
  assert public.finalize_grades('44444444-0000-4000-8000-000000000001') = 3, 'three grades written';
  assert (select final_letter from public.enrollments where student_id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc' and offering_id = '44444444-0000-4000-8000-000000000001') = 'B', '80 → B';
  assert (select final_letter from public.enrollments where student_id = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd' and offering_id = '44444444-0000-4000-8000-000000000001') = 'F', '50 → F';
  assert (select grade_points from public.enrollments where student_id = 'd3d3d3d3-d3d3-4d3d-8d3d-d3d3d3d3d3d3' and offering_id = '44444444-0000-4000-8000-000000000001') = 2.0, '72 → C';
  assert tst.err($q$select public.finalize_grades('44444444-0000-4000-8000-000000000001')$q$) = 'GW202', 'only once';
  assert tst.err($q$select public.drop_enrollment('cccccccc-cccc-4ccc-8ccc-cccccccccccc', '44444444-0000-4000-8000-000000000001')$q$) = 'GW204', 'a graded enrolment cannot be dropped';
  assert tst.err($q$select public.correct_grade('cccccccc-cccc-4ccc-8ccc-cccccccccccc', '44444444-0000-4000-8000-000000000001', 95, '  ')$q$) = '22023', 'reason required';
  assert tst.err($q$select public.correct_grade('cccccccc-cccc-4ccc-8ccc-cccccccccccc', '44444444-0000-4000-8000-000000000002', 95, 'x')$q$) = 'GW202', 'nothing finalized there';
  perform public.correct_grade('cccccccc-cccc-4ccc-8ccc-cccccccccccc', '44444444-0000-4000-8000-000000000001', 95, 'Re-marked midterm');
  assert (select final_letter from public.enrollments where student_id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc' and offering_id = '44444444-0000-4000-8000-000000000001') = 'A', 'corrected to A';
  assert (select count(*) from public.grade_history where kind = 'finalize') = 3 and (select count(*) from public.grade_history where kind = 'correct' and old_letter = 'B' and new_letter = 'A') = 1, 'history kept';
end $$;
reset role;

-- professor 2 finalizes course B for st1 (55 → F)
select set_config('request.jwt.claims', json_build_object('sub', :'pr2')::text, true) as _ \gset
set local role authenticated;
do $$ begin
  assert public.init_final_drafts('44444444-0000-4000-8000-000000000002') = 0, 'no graded work: nothing to draft';
  perform public.save_final_draft('44444444-0000-4000-8000-000000000002', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', 55);
  perform public.submit_final_grades('44444444-0000-4000-8000-000000000002');
  assert (select count(*) from public.final_drafts) = 1, 'sees only own drafts';
  assert (select count(*) from public.grade_history) = 0, 'professor cannot read history';
end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', :'ad')::text, true) as _ \gset
set local role authenticated;
select public.finalize_grades('44444444-0000-4000-8000-000000000002');
reset role;

-- student 1: transcript and degree audit
select set_config('request.jwt.claims', json_build_object('sub', :'st1')::text, true) as _ \gset
set local role authenticated;
do $$ declare t jsonb; d jsonb; begin
  t := public.transcript();
  assert jsonb_array_length(t->'terms') = 2 and t->'terms'->0->>'code' = 'T1', 'two terms in order';
  assert (t->'cumulative'->>'credits_earned')::numeric = 3, 'F earns no credit';
  assert (t->'cumulative'->>'gpa')::numeric = 2.00, 'GPA = (4*3 + 0*3) / 6';
  assert (t->'terms'->0->>'gpa')::numeric = 4.00 and t->'terms'->0->'courses'->0->>'letter' = 'A', 'term GPA';
  assert t->'student'->>'student_no' = 'S1', 'header';
  d := public.degree_audit();
  assert (d->'checks'->>'credits')::boolean = false and (d->'checks'->>'gpa')::boolean = true and (d->'checks'->>'required')::boolean = true, 'checks';
  assert not (d->>'eligible')::boolean and (d->>'credits_earned')::numeric = 3 and jsonb_array_length(d->'required') = 1, 'not yet eligible';
  assert tst.err($q$select public.transcript('dddddddd-dddd-4ddd-8ddd-dddddddddddd')$q$) = '42501', 'not a classmate''s transcript';
  assert (select final_letter from public.enrollments where offering_id = '44444444-0000-4000-8000-000000000001') = 'A', 'sees own final letter';
  assert (select count(*) from public.grade_weights) = 2, 'enrolled students see the weights';
end $$;
reset role;

-- student 2 (program without rules) and student 3 (no program), professor and office
select set_config('request.jwt.claims', json_build_object('sub', :'st2')::text, true) as _ \gset
set local role authenticated;
do $$ declare d jsonb; begin
  d := public.degree_audit();
  assert d->'unset' @> '["total_credits","min_gpa","required_courses"]'::jsonb and not (d->>'eligible')::boolean, 'unset rules are reported, never assumed';
  assert (public.transcript()->'cumulative'->>'credits_earned')::numeric = 0, 'failed: no credit';
end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', :'st3')::text, true) as _ \gset
set local role authenticated;
do $$ begin assert public.degree_audit()->'unset' @> '["program"]'::jsonb, 'no program assigned'; end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', :'pr1')::text, true) as _ \gset
set local role authenticated;
do $$ begin assert tst.err($q$select public.transcript('cccccccc-cccc-4ccc-8ccc-cccccccccccc')$q$) = '42501', 'professors do not get transcripts'; end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', :'ad')::text, true) as _ \gset
set local role authenticated;
do $$ begin
  assert public.transcript('cccccccc-cccc-4ccc-8ccc-cccccccccccc')->'student'->>'student_no' = 'S1', 'office reads any transcript';
  assert (select count(*) from public.grade_history) = 5, 'office reads history';
end $$;
reset role;

rollback;
\echo phase 7 RLS tests passed
