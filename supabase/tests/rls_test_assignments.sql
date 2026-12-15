-- Phase 5 tests: assignments, submissions, grading and release.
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

-- fixtures (database owner)
insert into public.terms (id, code, name, starts_on, ends_on) values ('22222222-0000-4000-8000-000000000001', 'T1', 'Term 1', current_date - 30, current_date + 60);
insert into public.courses (id, code, title, credits) values ('33333333-0000-4000-8000-000000000001', 'TST-101', 'Course A', 3), ('33333333-0000-4000-8000-000000000002', 'TST-102', 'Course B', 3);
insert into public.offerings (id, course_id, term_id, professor_id) values
  ('44444444-0000-4000-8000-000000000001', '33333333-0000-4000-8000-000000000001', '22222222-0000-4000-8000-000000000001', :'pr1'),
  ('44444444-0000-4000-8000-000000000002', '33333333-0000-4000-8000-000000000002', '22222222-0000-4000-8000-000000000001', :'pr2');
insert into public.student_records (student_id, student_no) values (:'st1', 'S1'), (:'st2', 'S2'), (:'st3', 'S3');
insert into public.enrollments (student_id, offering_id, status) values (:'st1', '44444444-0000-4000-8000-000000000001', 'enrolled'), (:'st2', '44444444-0000-4000-8000-000000000001', 'dropped');
insert into public.assignments (id, offering_id, title, due_at, points, allow_late, late_penalty_pct, file_types, published) values
  ('77777777-0000-4000-8000-000000000001', '44444444-0000-4000-8000-000000000001', 'A1 open', now() + interval '1 day', 100, false, null, '{pdf}', true),
  ('77777777-0000-4000-8000-000000000002', '44444444-0000-4000-8000-000000000001', 'A2 late ok (20%)', now() - interval '1 day', 100, true, 20, '{}', true),
  ('77777777-0000-4000-8000-000000000003', '44444444-0000-4000-8000-000000000001', 'A3 closed', now() - interval '1 day', 100, false, null, '{}', true),
  ('77777777-0000-4000-8000-000000000004', '44444444-0000-4000-8000-000000000001', 'A4 draft', now() + interval '1 day', 100, false, null, '{}', false),
  ('77777777-0000-4000-8000-000000000005', '44444444-0000-4000-8000-000000000002', 'A5 other course', now() + interval '1 day', 100, false, null, '{}', true);
insert into storage.objects (bucket_id, name) values
  ('submissions', '77777777-0000-4000-8000-000000000001/cccccccc-cccc-4ccc-8ccc-cccccccccccc/x.pdf'), ('submissions', '77777777-0000-4000-8000-000000000001/cccccccc-cccc-4ccc-8ccc-cccccccccccc/x.exe'), ('submissions', '77777777-0000-4000-8000-000000000002/cccccccc-cccc-4ccc-8ccc-cccccccccccc/late.pdf'),
  ('submissions', '77777777-0000-4000-8000-000000000001/dddddddd-dddd-4ddd-8ddd-dddddddddddd/other.pdf'), ('submissions', '77777777-0000-4000-8000-000000000001/feedback/cccccccc-cccc-4ccc-8ccc-cccccccccccc/f.pdf');
do $$ begin assert (select public from storage.buckets where id = 'submissions') = false, 'bucket is private'; end $$;

-- anonymous
set local role anon;
do $$ begin
  assert tst.err('select count(*) from public.assignments') = '42501', 'anon: assignments';
  assert tst.err('select public.submit_assignment(gen_random_uuid())') = '42501', 'anon: submit';
end $$;
reset role;

-- ---------------------------------------------------------------- student 1
select set_config('request.jwt.claims', json_build_object('sub', :'st1')::text, true) as _ \gset
set local role authenticated;
do $$ declare v1 uuid; v2 uuid; v3 uuid; late_id uuid; begin
  assert (select count(*) from public.assignments) = 3, 'sees published assignments of own courses only';
  assert tst.err($q$insert into public.submissions (assignment_id, student_id, version, body) values ('77777777-0000-4000-8000-000000000001', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', 1, 'x')$q$) = '42501', 'no direct submission inserts';
  assert tst.n($q$update public.assignments set due_at = now() + interval '9 days'$q$) = 0, 'student cannot move deadlines (RLS hides every row)';
  assert tst.err($q$select public.submit_assignment('77777777-0000-4000-8000-000000000001', '   ')$q$) = '22023', 'empty submission refused';
  v1 := public.submit_assignment('77777777-0000-4000-8000-000000000001', 'my first answer');
  v2 := public.submit_assignment('77777777-0000-4000-8000-000000000001', 'second try');
  assert (select version from public.submissions where id = v2) = 2, 'resubmission = new version';
  assert (select count(*) from public.submissions where assignment_id = '77777777-0000-4000-8000-000000000001') = 2, 'old version kept';
  assert not (select is_late from public.submissions where id = v1), 'on time';
  assert tst.err($q$select public.submit_assignment('77777777-0000-4000-8000-000000000001', null, '77777777-0000-4000-8000-000000000001/cccccccc-cccc-4ccc-8ccc-cccccccccccc/x.exe')$q$) = '22023', 'file type not allowed';
  assert tst.err($q$select public.submit_assignment('77777777-0000-4000-8000-000000000001', null, '77777777-0000-4000-8000-000000000001/dddddddd-dddd-4ddd-8ddd-dddddddddddd/other.pdf')$q$) = '22023', 'not someone else''s file';
  assert tst.err($q$select public.submit_assignment('77777777-0000-4000-8000-000000000001', null, '77777777-0000-4000-8000-000000000001/cccccccc-cccc-4ccc-8ccc-cccccccccccc/missing.pdf')$q$) = '22023', 'file must exist';
  assert tst.err($q$select public.submit_assignment('77777777-0000-4000-8000-000000000001', null, '77777777-0000-4000-8000-000000000001/feedback/cccccccc-cccc-4ccc-8ccc-cccccccccccc/f.pdf')$q$) = '22023', 'cannot submit a feedback file';
  v3 := public.submit_assignment('77777777-0000-4000-8000-000000000001', null, '77777777-0000-4000-8000-000000000001/cccccccc-cccc-4ccc-8ccc-cccccccccccc/x.pdf');
  assert tst.err($q$select public.submit_assignment('77777777-0000-4000-8000-000000000003', 'too late')$q$) = 'GW001', 'deadline passed, late not allowed';
  late_id := public.submit_assignment('77777777-0000-4000-8000-000000000002', 'late but allowed');
  assert (select is_late and penalty_pct = 20 from public.submissions where id = late_id), 'late flag and penalty copied by the server';
  assert tst.err($q$select public.submit_assignment('77777777-0000-4000-8000-000000000004', 'x')$q$) = '42501', 'unpublished';
  assert tst.err($q$select public.submit_assignment('77777777-0000-4000-8000-000000000005', 'x')$q$) = '42501', 'not my course';
  assert (select count(*) from public.submissions) = 4, 'sees own submissions';
  assert (select count(*) from public.submission_grades) = 0, 'nothing graded yet';
  -- uploads
  assert tst.n($q$insert into storage.objects (bucket_id, name) values ('submissions', '77777777-0000-4000-8000-000000000001/cccccccc-cccc-4ccc-8ccc-cccccccccccc/new.pdf')$q$) = 1, 'uploads own file';
  assert tst.err($q$insert into storage.objects (bucket_id, name) values ('submissions', '77777777-0000-4000-8000-000000000001/dddddddd-dddd-4ddd-8ddd-dddddddddddd/forged.pdf')$q$) = '42501', 'not into another student''s folder';
  assert tst.err($q$insert into storage.objects (bucket_id, name) values ('submissions', '77777777-0000-4000-8000-000000000004/cccccccc-cccc-4ccc-8ccc-cccccccccccc/draft.pdf')$q$) = '42501', 'not to an unpublished assignment';
  assert tst.err($q$insert into storage.objects (bucket_id, name) values ('submissions', '77777777-0000-4000-8000-000000000001/feedback/cccccccc-cccc-4ccc-8ccc-cccccccccccc/mine.pdf')$q$) = '42501', 'student cannot write feedback files';
  assert tst.n($q$delete from storage.objects where name = '77777777-0000-4000-8000-000000000001/cccccccc-cccc-4ccc-8ccc-cccccccccccc/new.pdf'$q$) = 1, 'removes an unused upload';
  assert tst.n($q$delete from storage.objects where name = '77777777-0000-4000-8000-000000000001/cccccccc-cccc-4ccc-8ccc-cccccccccccc/x.pdf'$q$) = 0, 'cannot remove a submitted file';
  assert (select count(*) from storage.objects) = 3, 'sees own uploads, not the feedback file or others';
end $$;
reset role;

-- ---------------------------------------------------------------- other students
select set_config('request.jwt.claims', json_build_object('sub', :'st2')::text, true) as _ \gset
set local role authenticated;
do $$ begin
  assert (select count(*) from public.assignments) = 0 and (select count(*) from public.submissions) = 0, 'dropped student sees nothing';
  assert tst.err($q$select public.submit_assignment('77777777-0000-4000-8000-000000000001', 'x')$q$) = '42501', 'dropped student cannot submit';
end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', :'st3')::text, true) as _ \gset
set local role authenticated;
do $$ begin assert (select count(*) from public.submissions) = 0 and tst.err($q$select public.submit_assignment('77777777-0000-4000-8000-000000000001', 'x')$q$) = '42501', 'never enrolled: nothing'; end $$;
reset role;

-- ---------------------------------------------------------------- professor 2 (other course)
select set_config('request.jwt.claims', json_build_object('sub', :'pr2')::text, true) as _ \gset
set local role authenticated;
do $$ declare sid uuid; begin
  select id into sid from public.submissions limit 1;
  assert sid is null, 'sees none of the other course''s submissions';
  assert tst.err($q$select public.grade_submission((select id from public.submissions limit 1), 10)$q$) = '22023', 'cannot even see what to grade';
  assert tst.err($q$select public.release_submissions('77777777-0000-4000-8000-000000000001')$q$) = '42501', 'cannot release another course''s work';
  assert (select count(*) from public.assignments) = 1, 'sees own assignment only';
end $$;
reset role;

-- ---------------------------------------------------------------- professor 1: grading
select set_config('request.jwt.claims', json_build_object('sub', :'pr1')::text, true) as _ \gset
set local role authenticated;
do $$ declare s1 uuid; s3 uuid; sl uuid; begin
  assert (select count(*) from public.assignments) = 4, 'sees all own assignments incl. drafts';
  assert (select count(*) from public.submissions) = 4, 'sees the roster''s submissions';
  select id into s1 from public.submissions where assignment_id = '77777777-0000-4000-8000-000000000001' and version = 1;
  select id into s3 from public.submissions where assignment_id = '77777777-0000-4000-8000-000000000001' and version = 3;
  select id into sl from public.submissions where assignment_id = '77777777-0000-4000-8000-000000000002';
  assert tst.err(format($q$select public.grade_submission(%L, 80)$q$, s1)) = '22023', 'only the latest version is graded';
  assert tst.err(format($q$select public.grade_submission(%L, 101)$q$, s3)) = '22023', 'score above the points refused';
  assert tst.err(format($q$select public.grade_submission(%L, -1)$q$, s3)) = '22023', 'negative refused';
  assert tst.err(format($q$select public.grade_submission(%L, 80, 'ok', '77777777-0000-4000-8000-000000000001/feedback/dddddddd-dddd-4ddd-8ddd-dddddddddddd/f.pdf')$q$, s3)) = '22023', 'feedback file must be for this student';
  assert public.grade_submission(s3, 80, 'Good work', '77777777-0000-4000-8000-000000000001/feedback/cccccccc-cccc-4ccc-8ccc-cccccccccccc/f.pdf') = 80, 'on-time score has no penalty';
  assert public.grade_submission(sl, 50, 'late') = 40.00, 'late penalty (20 %) applied by the server';
  assert public.grade_submission(s3, 90, 'Better') = 90, 'regrading before release is fine';
  assert (select feedback_file_path from public.submission_grades where submission_id = s3) is not null, 'feedback file kept when regrading';
  assert tst.err($q$select public.submit_assignment('77777777-0000-4000-8000-000000000001', 'x')$q$) = '42501', 'professor cannot submit';
  assert tst.n($q$update public.assignments set title = 'Renamed' where id = '77777777-0000-4000-8000-000000000001'$q$) = 1, 'edits own assignment';
  assert tst.err($q$update public.assignments set offering_id = '44444444-0000-4000-8000-000000000002' where id = '77777777-0000-4000-8000-000000000001'$q$) = '42501', 'cannot move an assignment';
  assert tst.err($q$delete from public.assignments where id = '77777777-0000-4000-8000-000000000001'$q$) = '23503', 'cannot delete an assignment with submissions';
  assert tst.n($q$delete from public.assignments where id = '77777777-0000-4000-8000-000000000004'$q$) = 1, 'can delete an empty one';
  assert (select count(*) from storage.objects) = 5, 'sees all files of own assignments';
  assert tst.n($q$insert into storage.objects (bucket_id, name) values ('submissions', '77777777-0000-4000-8000-000000000001/feedback/cccccccc-cccc-4ccc-8ccc-cccccccccccc/g.pdf')$q$) = 1, 'uploads feedback files';
end $$;
reset role;

-- ---------------------------------------------------------------- student 1 again: hidden until released
select set_config('request.jwt.claims', json_build_object('sub', :'st1')::text, true) as _ \gset
set local role authenticated;
do $$ begin
  assert (select count(*) from public.submission_grades) = 0, 'score and comment hidden before release';
  assert not exists (select 1 from storage.objects where name like '%/feedback/%'), 'feedback file hidden before release';
  assert tst.err($q$select public.submit_assignment('77777777-0000-4000-8000-000000000001', 'one more')$q$) = 'GW002', 'a graded submission is final';
  assert tst.err($q$select public.grade_submission((select id from public.submissions limit 1), 100)$q$) = '42501', 'student cannot grade';
  assert tst.err($q$select public.release_submissions('77777777-0000-4000-8000-000000000001')$q$) = '42501', 'student cannot release';
end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', :'pr1')::text, true) as _ \gset
set local role authenticated;
do $$ begin
  assert public.release_submissions('77777777-0000-4000-8000-000000000001') = 1, 'releases the graded work of A1';
end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', :'st1')::text, true) as _ \gset
set local role authenticated;
do $$ begin
  assert (select count(*) from public.submission_grades) = 1, 'released: the student sees the grade';
  assert (select final_score from public.submission_grades) = 90, 'with the right score';
  assert exists (select 1 from storage.objects where name = '77777777-0000-4000-8000-000000000001/feedback/cccccccc-cccc-4ccc-8ccc-cccccccccccc/f.pdf'), 'and the feedback file';
  assert not exists (select 1 from storage.objects where name = '77777777-0000-4000-8000-000000000001/feedback/cccccccc-cccc-4ccc-8ccc-cccccccccccc/g.pdf'), 'but not unreferenced files';
  assert tst.err($q$update public.submission_grades set score = 100$q$) = '42501', 'cannot edit own grade';
end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', :'pr1')::text, true) as _ \gset
set local role authenticated;
do $$ begin
  assert public.release_submissions('77777777-0000-4000-8000-000000000001', false) = 1, 'professor can hide it again';
end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', :'st1')::text, true) as _ \gset
set local role authenticated;
do $$ begin assert (select count(*) from public.submission_grades) = 0, 'hidden again'; end $$;
reset role;

-- ---------------------------------------------------------------- office
select set_config('request.jwt.claims', json_build_object('sub', :'ad')::text, true) as _ \gset
set local role authenticated;
do $$ begin
  assert (select count(*) from public.submissions) = 4 and (select count(*) from public.submission_grades) = 2, 'office sees all work and grades';
  assert (select count(*) from public.assignments) = 4, 'and all assignments';
end $$;
reset role;
rollback;
\echo 'phase 5 RLS tests passed'
