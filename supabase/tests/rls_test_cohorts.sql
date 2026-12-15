-- Cohort tests: who may create cohorts and move students, cohort-only courses, whole-cohort enrolment and attendance.
\set ON_ERROR_STOP on
\set SHOW_CONTEXT always
begin;
create schema tst; grant usage on schema tst to anon, authenticated;
create function tst.err(q text) returns text language plpgsql as $$
begin execute q; return 'ok'; exception when others then return sqlstate; end $$;
grant execute on all functions in schema tst to anon, authenticated;

\set ad  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
\set pr1 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
\set pr2 'b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2'
\set st1 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
\set st2 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'
\set st3 'd3d3d3d3-d3d3-4d3d-8d3d-d3d3d3d3d3d3'
\set C1 '77777777-0000-4000-8000-000000000001'
\set C2 '77777777-0000-4000-8000-000000000002'
\set O1 '44444444-0000-4000-8000-000000000001'
\set O2 '44444444-0000-4000-8000-000000000002'
\set L1 '66666666-0000-4000-8000-000000000001'
insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data) values
  (:'ad', 'office@example.invalid', '{"role":"admin"}', '{"full_name":"Office"}'), (:'pr1', 'p1@example.invalid', '{"role":"professor"}', '{"full_name":"Prof One"}'),
  (:'pr2', 'p2@example.invalid', '{"role":"professor"}', '{"full_name":"Prof Two"}'), (:'st1', 's1@example.invalid', '{"role":"student"}', '{"full_name":"Student One"}'),
  (:'st2', 's2@example.invalid', '{"role":"student"}', '{"full_name":"Student Two"}'), (:'st3', 's3@example.invalid', '{"role":"student"}', '{"full_name":"Student Three"}');
insert into public.terms (id, code, name, starts_on, ends_on) values ('22222222-0000-4000-8000-000000000001', 'T1', 'Term 1', current_date - 30, current_date + 60);
insert into public.courses (id, code, title, credits) values ('33333333-0000-4000-8000-000000000001', 'TST-101', 'A', 3), ('33333333-0000-4000-8000-000000000002', 'TST-102', 'B', 3);
insert into public.offerings (id, course_id, term_id, professor_id, capacity) values
  (:'O1', '33333333-0000-4000-8000-000000000001', '22222222-0000-4000-8000-000000000001', :'pr1', null),
  (:'O2', '33333333-0000-4000-8000-000000000002', '22222222-0000-4000-8000-000000000001', :'pr2', 1);
insert into public.student_records (student_id, student_no) values (:'st1', 'S1'), (:'st2', 'S2'), (:'st3', 'S3');
insert into public.modules (id, offering_id, position, title, opens_at) values ('55555555-0000-4000-8000-000000000001', :'O1', 1, 'M1', now() - interval '5 days');
insert into public.lessons (id, module_id, position, title, kind, video_provider, video_ref, duration_sec) values (:'L1', '55555555-0000-4000-8000-000000000001', 1, 'V1', 'video', 'vimeo', '123456789', 600);

insert into public.cohorts (id, number, name, name_ko) values ('77777777-0000-4000-8000-000000000001', 1, 'Cohort 1', '1기'), ('77777777-0000-4000-8000-000000000002', 2, 'Cohort 2', '2기');
-- the office creates cohorts and puts students in them
select set_config('request.jwt.claims', json_build_object('sub', :'ad')::text, true) as _ \gset
set local role authenticated;
do $$ begin
  insert into public.cohorts (number, name, name_ko) values (3, 'Cohort 3', '3기');      -- the office can create a cohort
  delete from public.cohorts where number = 3;
  assert tst.err($q$insert into public.cohorts (number, name) values (1, 'dup')$q$) = '23505', 'cohort numbers are unique';
  assert public.set_student_cohort(array['cccccccc-cccc-4ccc-8ccc-cccccccccccc'::uuid, 'd3d3d3d3-d3d3-4d3d-8d3d-d3d3d3d3d3d3'::uuid], '77777777-0000-4000-8000-000000000001') = 2, 'two students into cohort 1';
  assert public.set_student_cohort(array['dddddddd-dddd-4ddd-8ddd-dddddddddddd'::uuid], '77777777-0000-4000-8000-000000000002') = 1, 'one into cohort 2';
  assert tst.err($q$select public.set_student_cohort('{}', '99999999-0000-4000-8000-000000000009')$q$) = '22023', 'unknown cohort';
  -- a course for cohort 1 only
  update public.offerings set cohort_id = '77777777-0000-4000-8000-000000000001' where id = '44444444-0000-4000-8000-000000000001';
  assert tst.err($q$select public.enroll_student('dddddddd-dddd-4ddd-8ddd-dddddddddddd', '44444444-0000-4000-8000-000000000001')$q$) = '22023', 'cohort 2 student refused';
  assert public.enroll_cohort('77777777-0000-4000-8000-000000000001', '44444444-0000-4000-8000-000000000001') = 2, 'whole cohort 1 enrolled at once';
  assert public.enroll_cohort('77777777-0000-4000-8000-000000000001', '44444444-0000-4000-8000-000000000001') = 0, 'running it again adds nobody';
  assert tst.err($q$select public.enroll_cohort('77777777-0000-4000-8000-000000000002', '44444444-0000-4000-8000-000000000001')$q$) = '22023', 'cohort 2 into a cohort 1 course is refused';
  -- all or nothing when seats run out (capacity 1, two students)
  assert tst.err($q$select public.enroll_cohort('77777777-0000-4000-8000-000000000001', '44444444-0000-4000-8000-000000000002')$q$) = '53400', 'not enough seats';
  assert (select count(*) from public.enrollments where offering_id = '44444444-0000-4000-8000-000000000002') = 0, 'and nobody was added';
end $$;
reset role;

-- whole-cohort attendance, by the course's professor
select set_config('request.jwt.claims', json_build_object('sub', :'pr1')::text, true) as _ \gset
set local role authenticated;
do $$ begin
  assert public.mark_cohort_attendance('66666666-0000-4000-8000-000000000001', '77777777-0000-4000-8000-000000000001', true) = 2, 'cohort of two';
  assert (select count(*) from public.lesson_progress where lesson_id = '66666666-0000-4000-8000-000000000001' and source = 'offline') = 2, 'both marked in person';
  assert public.mark_cohort_attendance('66666666-0000-4000-8000-000000000001', '77777777-0000-4000-8000-000000000001', false) = 2, 'un-mark';
  assert (select count(*) from public.lesson_progress where lesson_id = '66666666-0000-4000-8000-000000000001') = 0, 'marks removed';
  assert (select count(*) from public.cohorts) = 2, 'a professor can read cohorts';
  assert tst.err($q$select public.set_student_cohort('{}', null)$q$) = '42501', 'a professor cannot move students';
  assert tst.err($q$insert into public.cohorts (number, name) values (9, 'x')$q$) = '42501', 'a professor cannot create cohorts';
end $$;
reset role;
-- other people cannot mark; a student sees only the cohorts list
select set_config('request.jwt.claims', json_build_object('sub', :'pr2')::text, true) as _ \gset
set local role authenticated;
do $$ begin assert tst.err($q$select public.mark_cohort_attendance('66666666-0000-4000-8000-000000000001', '77777777-0000-4000-8000-000000000001', true)$q$) = '42501', 'another professor cannot'; end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', :'st1')::text, true) as _ \gset
set local role authenticated;
do $$ begin
  assert tst.err($q$select public.mark_cohort_attendance('66666666-0000-4000-8000-000000000001', '77777777-0000-4000-8000-000000000001', true)$q$) = '42501', 'a student cannot';
  assert tst.err($q$select public.enroll_cohort('77777777-0000-4000-8000-000000000001', '44444444-0000-4000-8000-000000000001')$q$) = '42501', 'a student cannot enrol a cohort';
  assert (select cohort_id from public.student_records where student_id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc') is not null, 'a student sees their own cohort';
end $$;
reset role; set local role anon;
do $$ begin assert tst.err($q$select count(*) from public.cohorts$q$) = '42501', 'anon cannot read cohorts'; end $$;
reset role;
rollback;
\echo cohort RLS tests passed
