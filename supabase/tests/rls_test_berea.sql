-- Berea: leaders see only their own students, plans are written by the leader or the office, local classes take only their Berea.
\set ON_ERROR_STOP on
begin;
create schema tst; grant usage on schema tst to anon, authenticated;
create function tst.err(q text) returns text language plpgsql as $$
begin execute q; return 'ok'; exception when others then return sqlstate; end $$;
grant execute on all functions in schema tst to anon, authenticated;
\set ad  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
\set l1  'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
\set l2  'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'
\set s1  'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
\set s2  'dddddddd-dddd-4ddd-8ddd-dddddddddddd'
\set b1  '55555555-0000-4000-8000-000000000001'
\set b2  '55555555-0000-4000-8000-000000000002'
\set c1  '33333333-0000-4000-8000-000000000001'
\set o1  '44444444-0000-4000-8000-000000000001'
\set o2  '44444444-0000-4000-8000-000000000002'
insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data) values
  (:'ad', 'o@example.invalid', '{"role":"admin"}', '{"full_name":"Office"}'), (:'l1', 'l1@example.invalid', '{"role":"professor"}', '{"full_name":"Leader One"}'),
  (:'l2', 'l2@example.invalid', '{"role":"professor"}', '{"full_name":"Leader Two"}'),
  (:'s1', 's1@example.invalid', '{"role":"student"}', '{"full_name":"Student One"}'), (:'s2', 's2@example.invalid', '{"role":"student"}', '{"full_name":"Student Two"}');
insert into public.student_records (student_id, student_no) values (:'s1', 'S1'), (:'s2', 'S2');
insert into public.terms (id, code, name, starts_on, ends_on) values ('22222222-0000-4000-8000-000000000001', 'T1', 'T', current_date, current_date + 90);
insert into public.courses (id, code, title, credits, is_core) values (:'c1', 'C1', 'Course 1', 3, true);
insert into public.bereas (id, country_code, country_name, name, leader_id) values (:'b1', 'MM', 'Myanmar', 'Yangon', :'l1'), (:'b2', 'TH', 'Thailand', 'Chiang Mai', :'l2');
insert into public.offerings (id, course_id, term_id, section) values (:'o1', :'c1', '22222222-0000-4000-8000-000000000001', 'A'), (:'o2', :'c1', '22222222-0000-4000-8000-000000000001', 'B');
update public.offerings set berea_id = :'b1' where id = :'o2';

select set_config('request.jwt.claims', json_build_object('sub', :'ad')::text, true) as _ \gset
set local role authenticated;
do $$ begin
  assert public.set_student_berea(array['cccccccc-cccc-4ccc-8ccc-cccccccccccc']::uuid[], '55555555-0000-4000-8000-000000000001') = 1, 'assign s1 to Yangon';
  perform public.set_student_berea(array['dddddddd-dddd-4ddd-8ddd-dddddddddddd']::uuid[], '55555555-0000-4000-8000-000000000002');
  assert tst.err('insert into public.bereas (country_code, country_name, name, leader_id) values (''LA'', ''Laos'', ''X'', ''cccccccc-cccc-4ccc-8ccc-cccccccccccc'')') = '22023', 'a student cannot lead a Berea';
  assert tst.err('insert into public.bereas (country_code, country_name, name) values (''laos'', ''Laos'', ''X'')') = '23514', 'country code is two capitals';
end $$;
reset role;

-- leader 1: sees only his students, plans, enrols into shared and own-Berea classes only
select set_config('request.jwt.claims', json_build_object('sub', :'l1')::text, true) as _ \gset
set local role authenticated;
do $$ declare o jsonb; begin
  o := public.berea_overview('55555555-0000-4000-8000-000000000001');
  assert jsonb_array_length(o->'students') = 1 and o->'students'->0->>'student_no' = 'S1', 'leader sees his student';
  assert tst.err('select public.berea_overview(''55555555-0000-4000-8000-000000000002'')') = '42501', 'leader cannot open another Berea';
  assert (select count(*) from public.bereas) = 1, 'leader reads only his Berea';
  insert into public.study_plan_items (student_id, course_id, term_id) values ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', '33333333-0000-4000-8000-000000000001', '22222222-0000-4000-8000-000000000001');
  assert tst.err('insert into public.study_plan_items (student_id, course_id) values (''dddddddd-dddd-4ddd-8ddd-dddddddddddd'', ''33333333-0000-4000-8000-000000000001'')') <> 'ok', 'cannot plan for another Berea''s student';
  perform public.leader_enroll('cccccccc-cccc-4ccc-8ccc-cccccccccccc', '44444444-0000-4000-8000-000000000001');
  assert tst.err('select public.leader_enroll(''dddddddd-dddd-4ddd-8ddd-dddddddddddd'', ''44444444-0000-4000-8000-000000000001'')') = '42501', 'not his student';
  assert tst.err('select public.enroll_student(''cccccccc-cccc-4ccc-8ccc-cccccccccccc'', ''44444444-0000-4000-8000-000000000002'')') = '42501', 'enroll_student stays office-only';
  assert tst.err('select public.set_student_berea(array[]::uuid[], null)') = '42501', 'leader cannot move students between Bereas';
end $$;
reset role;

-- office: a local class refuses another Berea's student; leader 2's student cannot take Yangon's local class
select set_config('request.jwt.claims', json_build_object('sub', :'ad')::text, true) as _ \gset
set local role authenticated;
do $$ begin
  perform public.enroll_student('cccccccc-cccc-4ccc-8ccc-cccccccccccc', '44444444-0000-4000-8000-000000000002');
  assert tst.err('select public.enroll_student(''dddddddd-dddd-4ddd-8ddd-dddddddddddd'', ''44444444-0000-4000-8000-000000000002'')') = '22023', 'local class is for its own Berea';
end $$;
reset role;

-- students: own plan only; unrelated professor sees nothing
select set_config('request.jwt.claims', json_build_object('sub', :'s1')::text, true) as _ \gset
set local role authenticated;
do $$ begin assert (select count(*) from public.study_plan_items) = 1, 'student reads his plan'; assert (select count(*) from public.bereas) = 1, 'student sees his Berea'; end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', :'s2')::text, true) as _ \gset
set local role authenticated;
do $$ begin assert (select count(*) from public.study_plan_items) = 0, 'another student sees no plan'; assert tst.err('insert into public.study_plan_items (student_id, course_id) values (''dddddddd-dddd-4ddd-8ddd-dddddddddddd'', ''33333333-0000-4000-8000-000000000001'')') <> 'ok', 'a student cannot write a plan'; end $$;
reset role;
rollback;
