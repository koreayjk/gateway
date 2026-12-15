-- Phase 11 tests: lecture attendance (anti-skip, resume, offline marks, lecture homework).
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
  (:'ad', 'office@example.invalid', '{"role":"admin"}', '{"full_name":"Office"}'), (:'pr1', 'p1@example.invalid', '{"role":"professor"}', '{"full_name":"Prof One"}'),
  (:'pr2', 'p2@example.invalid', '{"role":"professor"}', '{"full_name":"Prof Two"}'), (:'st1', 's1@example.invalid', '{"role":"student"}', '{"full_name":"Student One"}'),
  (:'st2', 's2@example.invalid', '{"role":"student"}', '{"full_name":"Student Two"}'), (:'st3', 's3@example.invalid', '{"role":"student"}', '{"full_name":"Student Three"}');
insert into public.programs (id, code, name) values ('11111111-0000-4000-8000-000000000001', 'PRG', 'Program'), ('11111111-0000-4000-8000-000000000002', 'PR2', 'Other program');
insert into public.terms (id, code, name, starts_on, ends_on) values ('22222222-0000-4000-8000-000000000001', 'T1', 'Term 1', current_date - 30, current_date + 60);
insert into public.courses (id, code, title, credits) values ('33333333-0000-4000-8000-000000000001', 'TST-101', 'A', 3), ('33333333-0000-4000-8000-000000000002', 'TST-102', 'B', 3);
insert into public.offerings (id, course_id, term_id, professor_id) values
  ('44444444-0000-4000-8000-000000000001', '33333333-0000-4000-8000-000000000001', '22222222-0000-4000-8000-000000000001', :'pr1'),
  ('44444444-0000-4000-8000-000000000002', '33333333-0000-4000-8000-000000000002', '22222222-0000-4000-8000-000000000001', :'pr2');
insert into public.student_records (student_id, student_no, program_id) values (:'st1', 'S1', '11111111-0000-4000-8000-000000000001'), (:'st2', 'S2', '11111111-0000-4000-8000-000000000002'), (:'st3', 'S3', '11111111-0000-4000-8000-000000000001');

insert into public.modules (id, offering_id, position, title, opens_at) values ('55555555-0000-4000-8000-000000000001', '44444444-0000-4000-8000-000000000001', 1, 'M1', now() - interval '5 days');
insert into public.lessons (id, module_id, position, title, kind, video_provider, video_ref, duration_sec) values
  ('66666666-0000-4000-8000-000000000001', '55555555-0000-4000-8000-000000000001', 1, 'V1', 'video', 'vimeo', '123456789', 600),
  ('66666666-0000-4000-8000-000000000002', '55555555-0000-4000-8000-000000000001', 2, 'V2', 'video', 'vimeo', '123456780', 600);
insert into public.enrollments (student_id, offering_id) values (:'st1', '44444444-0000-4000-8000-000000000001'), (:'st3', '44444444-0000-4000-8000-000000000001'), (:'st2', '44444444-0000-4000-8000-000000000002');
\set L1 '66666666-0000-4000-8000-000000000001'
\set L2 '66666666-0000-4000-8000-000000000002'

-- student 1: a real viewer
select set_config('request.jwt.claims', json_build_object('sub', :'st1')::text, true) as _ \gset
set local role authenticated;
do $$ declare r jsonb; begin
  r := public.record_watch('66666666-0000-4000-8000-000000000001', '[[0,30]]', 30);
  assert (r ->> 'percent')::int = 5 and (r ->> 'position')::int = 30 and not (r ->> 'rejected')::boolean, 'first report: 30 of 600 s = 5 %, resume point kept';
  -- an immediate claim of the whole video is faster than real time: refused, nothing changes
  r := public.record_watch('66666666-0000-4000-8000-000000000001', '[[0,600]]', 600);
  assert (r ->> 'rejected')::boolean and (r ->> 'percent')::int = 5, 'skipping to the end is rejected';
  assert (select rate_flags from public.lesson_progress) = 1, 'and flagged for the office';
  assert (select position_sec from public.lesson_progress) = 30, 'the resume point is not moved by a rejected report';
  assert tst.err($q$select public.record_watch('66666666-0000-4000-8000-000000000001', '[[0,5]]', 0)$q$) = 'ok', 'a small report is fine (duration comes from the lesson)';
end $$;
reset role;
-- time passes: 10 minutes later the student has really watched up to the end (1.5x playback is allowed)
update public.lesson_progress set updated_at = now() - interval '10 minutes';
set local role authenticated;
do $$ declare r jsonb; begin
  r := public.record_watch('66666666-0000-4000-8000-000000000001', '[[0,30],[40,600]]', 600);
  assert not (r ->> 'rejected')::boolean and (r ->> 'percent')::int = 98, 'real time earns the seconds (30 + 560, merged)';
  assert (r ->> 'completed')::boolean, 'complete past the threshold';
  assert jsonb_array_length(r -> 'ranges') = 2, 'ranges are merged and returned';
end $$;
reset role;

-- student 3: a fresh student cannot post more than the first-report slack
select set_config('request.jwt.claims', json_build_object('sub', :'st3')::text, true) as _ \gset
set local role authenticated;
do $$ begin
  assert (public.record_watch('66666666-0000-4000-8000-000000000001', '[[0,300]]', 300) ->> 'rejected')::boolean, 'a new student cannot claim 300 s at once';
  assert not (public.record_watch('66666666-0000-4000-8000-000000000001', '[[0,40]]', 40) ->> 'rejected')::boolean, 'but 40 s is fine';
end $$;
reset role;

-- offline attendance: professor 1 marks student 3 and (by mistake) a student of another course
select set_config('request.jwt.claims', json_build_object('sub', :'pr1')::text, true) as _ \gset
set local role authenticated;
do $$ begin
  assert public.mark_offline_attendance('66666666-0000-4000-8000-000000000002', array['d3d3d3d3-d3d3-4d3d-8d3d-d3d3d3d3d3d3'::uuid, 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'::uuid]) = 2, 'marks two';
  assert (select count(*) from public.lesson_progress where lesson_id = '66666666-0000-4000-8000-000000000002' and source = 'offline' and completed_at is not null) = 2, 'both count as attended';
  assert tst.err($q$select public.mark_offline_attendance('66666666-0000-4000-8000-000000000002', array['dddddddd-dddd-4ddd-8ddd-dddddddddddd'::uuid])$q$) = '22023', 'a student of another course is refused';
  -- un-mark student 3 (the list now holds student 1 only); student 1 had watched online nothing of V2 -> row removed
  perform public.mark_offline_attendance('66666666-0000-4000-8000-000000000002', array['cccccccc-cccc-4ccc-8ccc-cccccccccccc'::uuid]);
  assert (select count(*) from public.lesson_progress where lesson_id = '66666666-0000-4000-8000-000000000002') = 1, 'un-marked student has no record any more';
  -- marking someone who watched online keeps the progress if later un-marked
  perform public.mark_offline_attendance('66666666-0000-4000-8000-000000000001', array['cccccccc-cccc-4ccc-8ccc-cccccccccccc'::uuid]);
  assert (select source from public.lesson_progress where lesson_id = '66666666-0000-4000-8000-000000000001' and student_id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc') = 'offline', 'marked offline';
  perform public.mark_offline_attendance('66666666-0000-4000-8000-000000000001', '{}');
  assert (select percent from public.lesson_progress where lesson_id = '66666666-0000-4000-8000-000000000001' and student_id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc') = 98, 'online progress comes back when un-marked';
end $$;
-- lecture homework: it must belong to the same course
do $$ begin
  insert into public.assignments (offering_id, lesson_id, title, due_at, points, published) values ('44444444-0000-4000-8000-000000000001', '66666666-0000-4000-8000-000000000001', 'HW1', now() + interval '3 days', 10, true);
  assert tst.err($q$insert into public.assignments (offering_id, lesson_id, title, due_at, points) values ('44444444-0000-4000-8000-000000000002', '66666666-0000-4000-8000-000000000001', 'Wrong course', now(), 1)$q$) in ('22023', '42501'), 'a lecture of another course cannot be used';
end $$;
reset role;

-- an offline-marked student's online report changes nothing
select set_config('request.jwt.claims', json_build_object('sub', :'pr1')::text, true) as _ \gset
set local role authenticated;
select public.mark_offline_attendance('66666666-0000-4000-8000-000000000002', array['cccccccc-cccc-4ccc-8ccc-cccccccccccc'::uuid]);
reset role;
select set_config('request.jwt.claims', json_build_object('sub', :'st1')::text, true) as _ \gset
set local role authenticated;
do $$ declare r jsonb; begin
  r := public.record_watch('66666666-0000-4000-8000-000000000002', '[[0,10]]', 10);
  assert r ->> 'source' = 'offline' and (r ->> 'percent')::int = 100, 'offline-attended: nothing to track, already complete';
  assert tst.err($q$select public.mark_offline_attendance('66666666-0000-4000-8000-000000000002', '{}')$q$) = '42501', 'a student cannot mark attendance';
end $$;
reset role;
-- another professor and anon cannot
select set_config('request.jwt.claims', json_build_object('sub', :'pr2')::text, true) as _ \gset
set local role authenticated;
do $$ begin assert tst.err($q$select public.mark_offline_attendance('66666666-0000-4000-8000-000000000002', '{}')$q$) = '42501', 'another professor cannot'; end $$;
reset role; set local role anon;
do $$ begin assert tst.err($q$select public.mark_offline_attendance('66666666-0000-4000-8000-000000000002', '{}')$q$) = '42501', 'anon cannot'; end $$;
reset role;
rollback;
\echo phase 11 RLS tests passed
