-- Phase 3 tests: academic structure — who can read / write what, and the rules inside the functions.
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

-- fixtures with fixed ids (inserted as the database owner; the office inserts without ids below)
insert into public.programs (id, code, name) values ('11111111-0000-4000-8000-000000000001', 'TEST-P', 'Test program');
insert into public.terms (id, code, name, starts_on, ends_on, add_drop_until)
  values ('22222222-0000-4000-8000-000000000001', 'T1', 'Term 1', current_date - 30, current_date + 60, current_date + 7),
         ('22222222-0000-4000-8000-000000000002', 'T0', 'Past term', current_date - 200, current_date - 100, current_date - 190);
insert into public.courses (id, code, title, credits) values
  ('33333333-0000-4000-8000-000000000001', 'TST-101', 'Course A', 3),
  ('33333333-0000-4000-8000-000000000002', 'TST-102', 'Course B', 3);
insert into public.offerings (id, course_id, term_id, professor_id, capacity) values
  ('44444444-0000-4000-8000-000000000001', '33333333-0000-4000-8000-000000000001', '22222222-0000-4000-8000-000000000001', :'pr1', 1),
  ('44444444-0000-4000-8000-000000000002', '33333333-0000-4000-8000-000000000002', '22222222-0000-4000-8000-000000000001', :'pr2', null),
  ('44444444-0000-4000-8000-000000000003', '33333333-0000-4000-8000-000000000001', '22222222-0000-4000-8000-000000000002', :'pr1', null);

-- ---------------------------------------------------------------- office builds the structure
select set_config('request.jwt.claims', json_build_object('sub', :'ad')::text, true) as _ \gset
set local role authenticated;
insert into public.offerings (course_id, term_id, section) values ('33333333-0000-4000-8000-000000000002', '22222222-0000-4000-8000-000000000002', '9');   -- admin insert without an id
insert into public.programs (code, name) values ('TEST-Q', 'Second program');
insert into public.courses (code, title, credits) values ('TST-103', 'Course C', 1.5);
insert into public.offering_meetings (offering_id, weekday, starts_at, ends_at, room) values ('44444444-0000-4000-8000-000000000001', 2, '09:00', '10:30', 'A1');
do $$ begin
  assert tst.err($q$insert into public.offerings (course_id, term_id, professor_id) values ('33333333-0000-4000-8000-000000000001', '22222222-0000-4000-8000-000000000001', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc')$q$) = '22023', 'a student cannot teach';
  assert tst.err($q$insert into public.offerings (course_id, term_id, section, capacity) values ('33333333-0000-4000-8000-000000000001', '22222222-0000-4000-8000-000000000001', '2', 0)$q$) = '23514', 'capacity must be positive';
  assert tst.err($q$insert into public.offerings (course_id, term_id) values ('33333333-0000-4000-8000-000000000001', '22222222-0000-4000-8000-000000000001')$q$) = '23505', 'one section per course and term';
  assert tst.err($q$insert into public.offering_meetings (offering_id, weekday, starts_at, ends_at) values ('44444444-0000-4000-8000-000000000001', 2, '10:00', '09:00')$q$) = '23514', 'meeting must end after it starts';
  assert tst.err($q$update public.offerings set finalized_at = now()$q$) = '42501', 'grade-final columns are not writable directly';
  perform public.create_student_record('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'S-001', '11111111-0000-4000-8000-000000000001');
  perform public.create_student_record('dddddddd-dddd-4ddd-8ddd-dddddddddddd', 'S-002');
  assert tst.err($q$select public.create_student_record('dddddddd-dddd-4ddd-8ddd-dddddddddddd', 'S-009')$q$) = '23505', 'one record per student';
  assert tst.err($q$select public.create_student_record('d3d3d3d3-d3d3-4d3d-8d3d-d3d3d3d3d3d3', 'S-001')$q$) = '23505', 'student numbers are unique';
  assert tst.err($q$select public.create_student_record('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'S-100')$q$) = '22023', 'a professor is not a student';
  assert tst.err($q$insert into public.student_records (student_id, student_no) values ('d3d3d3d3-d3d3-4d3d-8d3d-d3d3d3d3d3d3', 'X')$q$) = '42501', 'no direct record inserts';
  assert (select count(*) from public.status_history) = 2, 'admission is logged';
  -- enrolment rules
  perform public.enroll_student('cccccccc-cccc-4ccc-8ccc-cccccccccccc', '44444444-0000-4000-8000-000000000001');
  assert tst.err($q$select public.enroll_student('cccccccc-cccc-4ccc-8ccc-cccccccccccc', '44444444-0000-4000-8000-000000000001')$q$) = '23505', 'no double enrolment';
  assert tst.err($q$select public.enroll_student('dddddddd-dddd-4ddd-8ddd-dddddddddddd', '44444444-0000-4000-8000-000000000001')$q$) = '53400', 'capacity 1 is full';
  assert tst.err($q$select public.enroll_student('d3d3d3d3-d3d3-4d3d-8d3d-d3d3d3d3d3d3', '44444444-0000-4000-8000-000000000002')$q$) = '22023', 'no record, no enrolment';
  perform public.enroll_student('dddddddd-dddd-4ddd-8ddd-dddddddddddd', '44444444-0000-4000-8000-000000000002');
  assert public.drop_enrollment('cccccccc-cccc-4ccc-8ccc-cccccccccccc', '44444444-0000-4000-8000-000000000001') = 'dropped', 'inside the window = dropped';
  perform public.enroll_student('dddddddd-dddd-4ddd-8ddd-dddddddddddd', '44444444-0000-4000-8000-000000000001');   -- the freed seat
  perform public.enroll_student('cccccccc-cccc-4ccc-8ccc-cccccccccccc', '44444444-0000-4000-8000-000000000003');
  assert public.drop_enrollment('cccccccc-cccc-4ccc-8ccc-cccccccccccc', '44444444-0000-4000-8000-000000000003') = 'withdrawn', 'after the window = withdrawn';
  perform public.set_student_status('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'leave', 'family reasons');
  assert tst.err($q$select public.enroll_student('cccccccc-cccc-4ccc-8ccc-cccccccccccc', '44444444-0000-4000-8000-000000000002')$q$) = '22023', 'students on leave cannot be enrolled';
  assert tst.err($q$select public.set_student_status('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'leave', 'again')$q$) = '22023', 'same status refused';
  assert tst.err($q$select public.set_student_status('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'active', '  ')$q$) = '22023', 'a reason is required';
  assert tst.err($q$select public.set_student_status('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'bogus', 'x')$q$) = '22023', 'unknown status refused';
  assert (select count(*) from public.status_history where student_id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc') = 2, 'status change is logged';
  update public.student_private set note_private = 'office only' where student_id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  insert into public.faculty (profile_id, title) values ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Prof'), ('b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2', 'Prof');
end $$;
reset role;

-- ---------------------------------------------------------------- anonymous: nothing
set local role anon;
do $$ begin
  assert tst.err('select count(*) from public.courses') = '42501', 'anon: catalog';
  assert tst.err('select count(*) from public.student_records') = '42501', 'anon: records';
  assert tst.err('select public.enroll_student(gen_random_uuid(), gen_random_uuid())') = '42501', 'anon: functions';
end $$;
reset role;

-- ---------------------------------------------------------------- student 1 (on leave, withdrawn from one course)
select set_config('request.jwt.claims', json_build_object('sub', :'st1')::text, true) as _ \gset
set local role authenticated;
do $$ begin
  assert (select count(*) from public.courses) = 3, 'student reads the catalog';
  assert (select count(*) from public.offerings) = 4, 'student reads offerings';
  assert (select count(*) from public.student_records) = 1, 'student sees only their own record';
  assert (select count(*) from public.enrollments) = 2, 'student sees only their own enrolments';
  assert (select count(*) from public.student_private) = 0, 'student cannot read contact details or the office note';
  assert (select count(*) from public.status_history) = 0, 'student cannot read the history log';
  assert tst.err($q$insert into public.courses (code, title, credits) values ('HACK-1', 'x', 1)$q$) = '42501', 'student cannot write the catalog';
  assert tst.n($q$update public.terms set name = 'x'$q$) = 0, 'student cannot write terms (RLS hides every row)';
  assert tst.err($q$update public.student_records set status = 'graduated'$q$) = '42501', 'student cannot edit the record';
  assert tst.err($q$update public.enrollments set final_score = 100$q$) = '42501', 'student cannot edit grades';
  assert tst.err($q$insert into public.enrollments (student_id, offering_id) values ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', '44444444-0000-4000-8000-000000000002')$q$) = '42501', 'student cannot self-enrol';
  assert tst.err($q$select public.enroll_student('cccccccc-cccc-4ccc-8ccc-cccccccccccc', '44444444-0000-4000-8000-000000000002')$q$) = '42501', 'student cannot call enrol';
  assert tst.err($q$select public.set_student_status('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'active', 'x')$q$) = '42501', 'student cannot call status change';
end $$;
reset role;

-- ---------------------------------------------------------------- professor 1: sees only the people they teach
select set_config('request.jwt.claims', json_build_object('sub', :'pr1')::text, true) as _ \gset
set local role authenticated;
do $$ begin
  assert (select count(*) from public.enrollments) = 3, 'professor sees enrolments of own offerings (incl. dropped)';
  assert not exists (select 1 from public.enrollments where offering_id = '44444444-0000-4000-8000-000000000002'), 'not those of someone else''s offering';
  assert (select count(*) from public.student_records) = 2, 'records only of students in own offerings';
  assert (select count(*) from public.profiles where role = 'student') = 2, 'student names only for own roster';
  assert (select count(*) from public.student_private) = 0, 'professor cannot read private details';
  assert (select count(*) from public.status_history) = 0, 'professor cannot read the history log';
  assert tst.n($q$update public.offerings set capacity = 99$q$) = 0, 'professor cannot edit offerings (RLS hides every row)';
  assert tst.err($q$update public.enrollments set final_score = 100$q$) = '42501', 'professor cannot write grades yet';
  assert tst.err($q$select public.drop_enrollment('dddddddd-dddd-4ddd-8ddd-dddddddddddd', '44444444-0000-4000-8000-000000000001')$q$) = '42501', 'professor cannot drop';
end $$;
reset role;

-- ---------------------------------------------------------------- professor 2: a different roster
select set_config('request.jwt.claims', json_build_object('sub', :'pr2')::text, true) as _ \gset
set local role authenticated;
do $$ begin
  assert (select count(*) from public.enrollments) = 1, 'second professor sees one enrolment';
  assert (select count(*) from public.profiles where role = 'student') = 1, 'and one student';
  assert tst.n($q$update public.faculty set bio = 'mine' where profile_id = 'b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2'$q$) = 1, 'professor edits own page';
  assert tst.n($q$update public.faculty set bio = 'hijack' where profile_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'$q$) = 0, 'not another professor''s page';
  assert tst.err($q$insert into public.faculty (profile_id) values ('cccccccc-cccc-4ccc-8ccc-cccccccccccc')$q$) = '42501', 'professor cannot add faculty pages';
  assert tst.err($q$update public.faculty set profile_id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc' where profile_id = 'b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2'$q$) = '42501', 'professor cannot re-key a page';
end $$;
reset role;
rollback;
\echo 'phase 3 RLS tests passed'
