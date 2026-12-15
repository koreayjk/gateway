-- Phase 4 tests: course content, viewing progress and course files.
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

-- fixtures (database owner): two offerings, st1 enrolled in O1, st2 dropped from O1, st3 not enrolled
insert into public.terms (id, code, name, starts_on, ends_on) values ('22222222-0000-4000-8000-000000000001', 'T1', 'Term 1', current_date - 30, current_date + 60);
insert into public.courses (id, code, title, credits) values ('33333333-0000-4000-8000-000000000001', 'TST-101', 'Course A', 3), ('33333333-0000-4000-8000-000000000002', 'TST-102', 'Course B', 3);
insert into public.offerings (id, course_id, term_id, professor_id) values
  ('44444444-0000-4000-8000-000000000001', '33333333-0000-4000-8000-000000000001', '22222222-0000-4000-8000-000000000001', :'pr1'),
  ('44444444-0000-4000-8000-000000000002', '33333333-0000-4000-8000-000000000002', '22222222-0000-4000-8000-000000000001', :'pr2');
insert into public.student_records (student_id, student_no) values (:'st1', 'S1'), (:'st2', 'S2'), (:'st3', 'S3');
insert into public.enrollments (student_id, offering_id, status) values
  (:'st1', '44444444-0000-4000-8000-000000000001', 'enrolled'), (:'st2', '44444444-0000-4000-8000-000000000001', 'dropped');
insert into public.modules (id, offering_id, position, title, opens_at) values
  ('55555555-0000-4000-8000-000000000001', '44444444-0000-4000-8000-000000000001', 1, 'Week 1', now() - interval '1 day'),
  ('55555555-0000-4000-8000-000000000002', '44444444-0000-4000-8000-000000000001', 2, 'Week 2 (not open)', now() + interval '1 day'),
  ('55555555-0000-4000-8000-000000000003', '44444444-0000-4000-8000-000000000002', 1, 'Other course', now() - interval '1 day');
insert into public.lessons (id, module_id, position, title, kind, video_provider, video_ref, file_path, body) values
  ('66666666-0000-4000-8000-000000000001', '55555555-0000-4000-8000-000000000001', 1, 'Video 1', 'video', 'vimeo', '123456789', null, null),
  ('66666666-0000-4000-8000-000000000002', '55555555-0000-4000-8000-000000000002', 1, 'Video 2 (future)', 'video', 'vimeo', '123456790', null, null),
  ('66666666-0000-4000-8000-000000000003', '55555555-0000-4000-8000-000000000001', 2, 'Notes', 'file', null, null, '44444444-0000-4000-8000-000000000001/aaaa-notes.pdf', null),
  ('66666666-0000-4000-8000-000000000004', '55555555-0000-4000-8000-000000000002', 2, 'Future notes', 'file', null, null, '44444444-0000-4000-8000-000000000001/bbbb-future.pdf', null),
  ('66666666-0000-4000-8000-000000000005', '55555555-0000-4000-8000-000000000001', 3, 'Video 3', 'video', 'vimeo', '123456791', null, null);
insert into storage.objects (bucket_id, name) values
  ('course-materials', '44444444-0000-4000-8000-000000000001/aaaa-notes.pdf'),
  ('course-materials', '44444444-0000-4000-8000-000000000001/bbbb-future.pdf'),
  ('course-materials', '44444444-0000-4000-8000-000000000002/cccc-other.pdf');
do $$ begin
  assert (select value from public.settings where key = 'attendance_percent') = '90', 'default threshold';
  assert (select public from storage.buckets where id = 'course-materials') = false, 'bucket is private';
end $$;

-- ---------------------------------------------------------------- anonymous
set local role anon;
do $$ begin
  assert tst.err('select count(*) from public.lessons') = '42501', 'anon: lessons';
  assert tst.err('select public.record_progress(gen_random_uuid(), 10)') = '42501', 'anon: progress';
end $$;
reset role;

-- ---------------------------------------------------------------- professor 1 (teaches O1)
select set_config('request.jwt.claims', json_build_object('sub', :'pr1')::text, true) as _ \gset
set local role authenticated;
do $$ begin
  assert (select count(*) from public.modules) = 2, 'sees own modules incl. not yet open';
  assert (select count(*) from public.lessons) = 5, 'sees own lessons';
  assert tst.n($q$insert into public.modules (offering_id, position, title) values ('44444444-0000-4000-8000-000000000001', 3, 'Week 3')$q$) = 1, 'adds a week';
  assert tst.err($q$insert into public.modules (offering_id, position, title) values ('44444444-0000-4000-8000-000000000002', 2, 'Hijack')$q$) = '42501', 'not into another professor''s offering';
  assert tst.err($q$insert into public.modules (offering_id, position, title) values ('44444444-0000-4000-8000-000000000001', 3, 'Dup')$q$) = '23505', 'positions are unique';
  assert tst.n($q$update public.modules set title = 'Renamed' where id = '55555555-0000-4000-8000-000000000001'$q$) = 1, 'renames own week';
  assert tst.n($q$update public.modules set title = 'x' where id = '55555555-0000-4000-8000-000000000003'$q$) = 0, 'cannot rename another''s week';
  assert tst.err($q$update public.modules set offering_id = '44444444-0000-4000-8000-000000000002' where id = '55555555-0000-4000-8000-000000000001'$q$) = '42501', 'cannot move a week';
  assert tst.n($q$insert into public.lessons (module_id, position, title, kind, video_provider, video_ref, video_hash) values ('55555555-0000-4000-8000-000000000001', 9, 'New', 'video', 'vimeo', '987654321', 'abcdef123456')$q$) = 1, 'adds a video';
  assert tst.err($q$insert into public.lessons (module_id, position, title, kind, video_provider, video_ref) values ('55555555-0000-4000-8000-000000000001', 10, 'Bad', 'video', 'vimeo', '12"><script>')$q$) = '23514', 'video id must be digits';
  assert tst.err($q$insert into public.lessons (module_id, position, title, kind) values ('55555555-0000-4000-8000-000000000001', 11, 'No ref', 'video')$q$) = '23514', 'video needs a reference';
  assert tst.err($q$insert into public.lessons (module_id, position, title, kind, link_url) values ('55555555-0000-4000-8000-000000000001', 12, 'Bad link', 'link', 'javascript:alert(1)')$q$) = '23514', 'links must be http(s)';
  assert tst.n($q$insert into public.lessons (module_id, position, title, kind, link_url) values ('55555555-0000-4000-8000-000000000001', 12, 'Link', 'link', 'https://example.org')$q$) = 1, 'adds a link';
  assert tst.err($q$insert into public.lessons (module_id, position, title, kind, file_path) values ('55555555-0000-4000-8000-000000000001', 13, 'Wrong folder', 'file', '44444444-0000-4000-8000-000000000002/x.pdf')$q$) = '22023', 'file must sit in the offering''s folder';
  assert tst.err($q$insert into public.lessons (module_id, position, title, kind, file_path) values ('55555555-0000-4000-8000-000000000001', 13, 'Odd path', 'file', '../x.pdf')$q$) = '22023', 'odd paths refused';
  assert tst.n($q$delete from public.lessons where id = '66666666-0000-4000-8000-000000000005'$q$) = 1, 'deletes own lesson';
  -- files
  assert (select count(*) from storage.objects) = 2, 'sees own course files only';
  assert tst.n($q$insert into storage.objects (bucket_id, name) values ('course-materials', '44444444-0000-4000-8000-000000000001/dddd-new.pdf')$q$) = 1, 'uploads to own offering';
  assert tst.err($q$insert into storage.objects (bucket_id, name) values ('course-materials', '44444444-0000-4000-8000-000000000002/eeee-x.pdf')$q$) = '42501', 'not to another offering';
  assert tst.err($q$insert into storage.objects (bucket_id, name) values ('course-materials', 'loose.pdf')$q$) = '42501', 'not outside an offering folder';
  assert tst.err($q$select public.record_watch('66666666-0000-4000-8000-000000000001', '[[0,10]]', 0, 100)$q$) = '42501', 'professor cannot record viewing';
  assert (select count(*) from public.lesson_progress) = 0, 'no progress yet';
end $$;
reset role;

-- ---------------------------------------------------------------- professor 2
select set_config('request.jwt.claims', json_build_object('sub', :'pr2')::text, true) as _ \gset
set local role authenticated;
do $$ begin
  assert (select count(*) from public.modules) = 1, 'sees only own module';
  assert (select count(*) from public.lessons) = 0, 'and none of O1''s lessons';
  assert (select count(*) from storage.objects) = 1, 'and only own file';
  assert tst.n($q$delete from public.modules where id = '55555555-0000-4000-8000-000000000001'$q$) = 0, 'cannot delete another''s week';
end $$;
reset role;

-- ---------------------------------------------------------------- student 1 (enrolled in O1)
select set_config('request.jwt.claims', json_build_object('sub', :'st1')::text, true) as _ \gset
set local role authenticated;
do $$ begin
  assert (select count(*) from public.modules) = 2, 'only open weeks (week 1 and the week the professor just added)';
  assert (select count(*) from public.lessons) = 4, 'video 1, notes, the video and the link the professor added';
  assert not exists (select 1 from public.lessons where module_id = '55555555-0000-4000-8000-000000000002'), 'future week content is hidden';
  assert not exists (select 1 from public.modules where offering_id = '44444444-0000-4000-8000-000000000002'), 'other course hidden';
  assert tst.err($q$insert into public.modules (offering_id, position, title) values ('44444444-0000-4000-8000-000000000001', 7, 'x')$q$) = '42501', 'student cannot add weeks';
  assert tst.n($q$update public.lessons set title = 'x'$q$) = 0, 'student cannot edit lessons';
  assert tst.n($q$delete from public.lessons$q$) = 0, 'student cannot delete lessons';
  -- files
  assert (select count(*) from storage.objects) = 1, 'sees only the open week''s file';
  assert (select name from storage.objects) like '%aaaa-notes.pdf', 'the right file';
  assert tst.err($q$insert into storage.objects (bucket_id, name) values ('course-materials', '44444444-0000-4000-8000-000000000001/zzzz.pdf')$q$) = '42501', 'student cannot upload';
  -- progress
  assert (public.record_watch('66666666-0000-4000-8000-000000000001', '[[0,40]]', 40, 100) ->> 'percent')::int = 40, 'records 40 %';
  assert (public.record_watch('66666666-0000-4000-8000-000000000001', '[[0,20]]', 20, 100) ->> 'percent')::int = 40, 'never goes down';
  assert (select completed_at from public.lesson_progress) is null, 'not complete below the threshold';
  reset role; update public.lesson_progress set updated_at = now() - interval '1 hour'; set local role authenticated;
  assert (public.record_watch('66666666-0000-4000-8000-000000000001', '[[0,95]]', 95, 100) ->> 'percent')::int = 95, 'goes up';
  assert (select completed_at from public.lesson_progress) is not null, 'complete at the threshold';
  assert (select watched_sec from public.lesson_progress) = 95, 'seconds follow';
  assert tst.err($q$select public.record_watch('66666666-0000-4000-8000-000000000001', '[[5,2]]', 0, 100)$q$) = '22023', 'backwards range refused';
  assert tst.err($q$select public.record_watch('66666666-0000-4000-8000-000000000001', '[[0,500]]', 0, 100)$q$) = '22023', 'range past the end refused';
  assert tst.err($q$select public.record_watch('66666666-0000-4000-8000-000000000002', '[[0,10]]', 0, 100)$q$) = '42501', 'week not open yet';
  assert tst.err($q$select public.record_watch('66666666-0000-4000-8000-000000000003', '[[0,10]]', 0, 100)$q$) = '22023', 'not a video';
  assert tst.err($q$select public.record_watch(gen_random_uuid(), '[[0,10]]', 0, 100)$q$) = '22023', 'unknown lesson';
  assert tst.err($q$select public.record_progress('66666666-0000-4000-8000-000000000001', 100)$q$) = '42501', 'the old claim-a-percentage call is closed';
  assert tst.err($q$insert into public.lesson_progress (student_id, lesson_id, percent) values ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', '66666666-0000-4000-8000-000000000005', 100)$q$) = '42501', 'no direct inserts';
  assert tst.err($q$update public.lesson_progress set percent = 0$q$) = '42501', 'no direct updates';
  assert tst.n($q$update public.settings set value = '1'$q$) = 0, 'student cannot change settings';
  assert (select count(*) from public.lesson_progress) = 1, 'sees own progress';
end $$;
reset role;

-- ---------------------------------------------------------------- student 2 (dropped) and student 3 (never enrolled)
select set_config('request.jwt.claims', json_build_object('sub', :'st2')::text, true) as _ \gset
set local role authenticated;
do $$ begin
  assert (select count(*) from public.modules) = 0 and (select count(*) from public.lessons) = 0, 'dropped student sees nothing';
  assert (select count(*) from storage.objects) = 0, 'and no files';
  assert tst.err($q$select public.record_watch('66666666-0000-4000-8000-000000000001', '[[0,10]]', 0, 100)$q$) = '42501', 'and cannot record';
  assert (select count(*) from public.lesson_progress) = 0, 'and sees no one''s progress';
end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', :'st3')::text, true) as _ \gset
set local role authenticated;
do $$ begin
  assert (select count(*) from public.modules) = 0, 'not enrolled: nothing';
  assert tst.err($q$select public.record_watch('66666666-0000-4000-8000-000000000001', '[[0,10]]', 0, 100)$q$) = '42501', 'not enrolled: cannot record';
end $$;
reset role;

-- ---------------------------------------------------------------- viewing progress is visible to the right people
select set_config('request.jwt.claims', json_build_object('sub', :'pr1')::text, true) as _ \gset
set local role authenticated;
do $$ begin assert (select count(*) from public.lesson_progress) = 1, 'teaching professor sees the roster''s progress'; end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', :'pr2')::text, true) as _ \gset
set local role authenticated;
do $$ begin assert (select count(*) from public.lesson_progress) = 0, 'another professor does not'; end $$;
reset role;

-- ---------------------------------------------------------------- office: sees everything, can change the threshold
select set_config('request.jwt.claims', json_build_object('sub', :'ad')::text, true) as _ \gset
set local role authenticated;
do $$ begin
  assert (select count(*) from public.modules) = 4, 'office sees all weeks';
  assert (select count(*) from public.lesson_progress) = 1, 'and all progress';
  assert (select count(*) from storage.objects) = 4, 'and all files';
  assert tst.n($q$update public.settings set value = '40' where key = 'attendance_percent'$q$) = 1, 'office changes the threshold';
end $$;
reset role;
insert into public.lessons (id, module_id, position, title, kind, video_provider, video_ref) values
  ('66666666-0000-4000-8000-000000000006', '55555555-0000-4000-8000-000000000001', 20, 'Video 6', 'video', 'vimeo', '123456792');
select set_config('request.jwt.claims', json_build_object('sub', :'st1')::text, true) as _ \gset
set local role authenticated;
do $$ begin
  perform public.record_watch('66666666-0000-4000-8000-000000000006', '[[0,45]]', 45, 100);
  assert (select completed_at from public.lesson_progress where lesson_id = '66666666-0000-4000-8000-000000000006') is not null, 'the office''s new threshold (40 %) applies';
end $$;
reset role;
rollback;
\echo 'phase 4 RLS tests passed'
