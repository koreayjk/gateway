-- Phase 9a tests: learning alerts.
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

-- fixtures (as the table owner): offering 1 has a module with 2 lessons and 2 past-due published assignments
insert into public.modules (id, offering_id, position, title, opens_at) values ('55555555-0000-4000-8000-000000000001', '44444444-0000-4000-8000-000000000001', 1, 'M1', now() - interval '60 days');
insert into public.lessons (id, module_id, position, title, kind, body) values ('66666666-0000-4000-8000-000000000001', '55555555-0000-4000-8000-000000000001', 1, 'L1', 'reading', 'x'), ('66666666-0000-4000-8000-000000000002', '55555555-0000-4000-8000-000000000001', 2, 'L2', 'reading', 'x');
insert into public.assignments (id, offering_id, title, due_at, points, published) values
  ('77777777-0000-4000-8000-000000000001', '44444444-0000-4000-8000-000000000001', 'A1', now() - interval '10 days', 10, true),
  ('77777777-0000-4000-8000-000000000002', '44444444-0000-4000-8000-000000000001', 'A2', now() - interval '5 days', 10, true),
  ('77777777-0000-4000-8000-000000000003', '44444444-0000-4000-8000-000000000001', 'Draft', now() - interval '5 days', 10, false);
insert into public.enrollments (student_id, offering_id) values (:'st1', '44444444-0000-4000-8000-000000000001'), (:'st3', '44444444-0000-4000-8000-000000000001');
-- st3 is active: finished a lesson yesterday and handed in both assignments; st1 did nothing
insert into public.lesson_progress (student_id, lesson_id, percent, completed_at, updated_at) values (:'st3', '66666666-0000-4000-8000-000000000001', 100, now(), now() - interval '1 day');
insert into public.submissions (assignment_id, student_id, version, body) values ('77777777-0000-4000-8000-000000000001', :'st3', 1, 'x'), ('77777777-0000-4000-8000-000000000002', :'st3', 1, 'x');

select set_config('request.jwt.claims', json_build_object('sub', :'ad')::text, true) as _ \gset
set local role authenticated;
do $$ declare r record; begin
  select * into r from public.learning_alerts(7, 2) where student_id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  assert r.overdue = 2 and r.reasons = array['overdue', 'inactive'], 'st1 flagged';
  assert r.lessons_total = 2 and r.lessons_done = 0, 'lesson counts';
  assert not exists (select 1 from public.learning_alerts(7, 2) where student_id = 'd3d3d3d3-d3d3-4d3d-8d3d-d3d3d3d3d3d3'), 'an active student with work in is not flagged';
  assert not exists (select 1 from public.learning_alerts(7, 3) where student_id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc' and 'overdue' = any (reasons)), 'threshold is respected';
  assert tst.err('select * from public.learning_alerts(0, 1)') = '22023', 'thresholds are required, not defaulted';
end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', :'pr1')::text, true) as _ \gset
set local role authenticated;
do $$ begin assert tst.err('select * from public.learning_alerts(7, 2)') = '42501', 'professor: refused'; end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', :'st1')::text, true) as _ \gset
set local role authenticated;
do $$ begin assert tst.err('select * from public.learning_alerts(7, 2)') = '42501', 'student: refused'; end $$;
reset role; set local role anon;
do $$ begin assert tst.err('select * from public.learning_alerts(7, 2)') = '42501', 'anon: refused'; end $$;
reset role;
rollback;
\echo phase 9a RLS tests passed
