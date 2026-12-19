-- Tracks, the 4-semester plan, the grace window and weekly modules.
\set ON_ERROR_STOP on
begin;
create schema tst; grant usage on schema tst to anon, authenticated;
create function tst.err(q text) returns text language plpgsql as $$
begin execute q; return 'ok'; exception when others then return sqlstate; end $$;
grant execute on all functions in schema tst to anon, authenticated;
\set ad 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
\set pr 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
\set s1 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
\set s2 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'
do $$ begin
  assert (select count(*) from public.tracks) = 2 and (select grace_days from public.tracks where code = 'INT') = 7 and (select grace_days from public.tracks where code = 'KR') is null, 'two tracks seeded';
end $$;
insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data) values
  (:'ad', 'o@example.invalid', '{"role":"admin"}', '{"full_name":"Office"}'), (:'pr', 'p@example.invalid', '{"role":"professor"}', '{"full_name":"Prof"}'),
  (:'s1', 's1@example.invalid', '{"role":"student"}', '{"full_name":"S One"}'), (:'s2', 's2@example.invalid', '{"role":"student"}', '{"full_name":"S Two"}');
insert into public.cohorts (id, number, name, track_id) values
  ('66666666-0000-4000-8000-000000000001', 1, 'C1', (select id from public.tracks where code = 'INT')),
  ('66666666-0000-4000-8000-000000000002', 2, 'C2', (select id from public.tracks where code = 'KR'));
insert into public.student_records (student_id, student_no, cohort_id) values (:'s1', 'S1', '66666666-0000-4000-8000-000000000001'), (:'s2', 'S2', '66666666-0000-4000-8000-000000000002');
insert into public.terms (id, code, name, starts_on, ends_on) values ('22222222-0000-4000-8000-000000000001', 'T1', 'T1', '2027-01-01', '2027-05-01');
insert into public.courses (id, code, title, credits) values ('33333333-0000-4000-8000-000000000001', 'C1', 'C1', 3), ('33333333-0000-4000-8000-000000000002', 'C2', 'C2', 3), ('33333333-0000-4000-8000-000000000003', 'C3', 'C3', 3);
insert into public.offerings (id, course_id, term_id, professor_id, section) values ('44444444-0000-4000-8000-000000000001', '33333333-0000-4000-8000-000000000001', '22222222-0000-4000-8000-000000000001', :'pr', 'A');
insert into public.enrollments (student_id, offering_id, status) values (:'s1', '44444444-0000-4000-8000-000000000001', 'enrolled'), (:'s2', '44444444-0000-4000-8000-000000000001', 'enrolled');
insert into public.assignments (id, offering_id, title, due_at, points, published) values
  ('77777777-0000-4000-8000-000000000001', '44444444-0000-4000-8000-000000000001', 'in grace', now() - interval '3 days', 10, true),
  ('77777777-0000-4000-8000-000000000002', '44444444-0000-4000-8000-000000000001', 'past grace', now() - interval '9 days', 10, true);

-- the office sets the plan; the third course in a semester is refused
select set_config('request.jwt.claims', json_build_object('sub', :'ad')::text, true) as _ \gset
set local role authenticated;
do $$ declare t uuid := (select id from public.tracks where code = 'INT'); begin
  insert into public.track_plan (track_id, semester_no, course_id, position) values (t, 1, '33333333-0000-4000-8000-000000000001', 1), (t, 1, '33333333-0000-4000-8000-000000000002', 2);
  assert tst.err(format('insert into public.track_plan (track_id, semester_no, course_id, position) values (%L, 1, %L, 3)', t, '33333333-0000-4000-8000-000000000003')) = 'GW601', 'at most 2 courses per semester';
  assert tst.err(format('insert into public.track_plan (track_id, semester_no, course_id, position) values (%L, 5, %L, 1)', t, '33333333-0000-4000-8000-000000000003')) = 'GW602', 'no semester beyond the track length';
  assert tst.err(format('insert into public.track_plan (track_id, semester_no, course_id, position) values (%L, 2, %L, 1)', t, '33333333-0000-4000-8000-000000000001')) = '23505', 'a course appears once per track';
  update public.tracks set grace_days = 5 where id = t; update public.tracks set grace_days = 7 where id = t;
  assert public.my_grace_days('cccccccc-cccc-4ccc-8ccc-cccccccccccc') = 7 and public.my_grace_days('dddddddd-dddd-4ddd-8ddd-dddddddddddd') = 0, 'grace comes from the cohort track';
end $$;

-- a student cannot change the plan, but reads it
select set_config('request.jwt.claims', json_build_object('sub', :'s1')::text, true) as _ \gset
do $$ begin
  assert (select count(*) from public.track_plan) = 2, 'students read the plan';
  assert tst.err('insert into public.track_plan (track_id, semester_no, course_id) select id, 2, ''33333333-0000-4000-8000-000000000003'' from public.tracks limit 1') in ('42501', '42P01'), 'students cannot edit the plan';
  perform public.submit_assignment('77777777-0000-4000-8000-000000000001', 'late but inside the grace window');
  assert (select is_late from public.submissions where assignment_id = '77777777-0000-4000-8000-000000000001') , 'flagged late';
  assert tst.err('select public.submit_assignment(''77777777-0000-4000-8000-000000000002'', ''too late'')') = 'GW001', 'after the grace window it is refused';
end $$;

-- the Korean-track student has no grace window and the assignment does not allow late work
select set_config('request.jwt.claims', json_build_object('sub', :'s2')::text, true) as _ \gset
do $$ begin
  assert tst.err('select public.submit_assignment(''77777777-0000-4000-8000-000000000001'', ''late'')') = 'GW001', 'no grace on the Korean track';
end $$;

-- weekly modules: office or the teaching professor only; existing weeks are kept
select set_config('request.jwt.claims', json_build_object('sub', :'s1')::text, true) as _ \gset
do $$ begin assert tst.err('select public.create_weekly_modules(''44444444-0000-4000-8000-000000000001'', ''2027-03-01'', 15)') = '42501', 'students cannot create weeks'; end $$;
select set_config('request.jwt.claims', json_build_object('sub', :'pr')::text, true) as _ \gset
do $$ begin
  assert public.create_weekly_modules('44444444-0000-4000-8000-000000000001', '2027-03-01', 16) = 16, '16 weeks created';
  assert (select opens_at::date from public.modules where position = 3) = '2027-03-15', 'one week apart';
  assert public.create_weekly_modules('44444444-0000-4000-8000-000000000001', '2027-03-01', 16) = 0, 'running it again adds nothing';
  assert tst.err('select public.create_weekly_modules(''44444444-0000-4000-8000-000000000001'', ''2027-03-01'', 99)') = '22023', 'weeks are limited to 30';
end $$;
rollback;
