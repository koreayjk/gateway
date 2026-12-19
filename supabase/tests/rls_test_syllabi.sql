-- Syllabi: only the offering's professor edits (while open), only the office reviews, students of the course can read it.
\set ON_ERROR_STOP on
begin;
create schema tst; grant usage on schema tst to anon, authenticated;
create function tst.err(q text) returns text language plpgsql as $$
begin execute q; return 'ok'; exception when others then return sqlstate; end $$;
grant execute on all functions in schema tst to anon, authenticated;
\set ad  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
\set pr1 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
\set pr2 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'
\set st1 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
\set st2 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'
\set off '44444444-0000-4000-8000-000000000001'
insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data) values
  (:'ad', 'office@example.invalid', '{"role":"admin"}', '{"full_name":"Office"}'), (:'pr1', 'p1@example.invalid', '{"role":"professor"}', '{"full_name":"Prof One"}'),
  (:'pr2', 'p2@example.invalid', '{"role":"professor"}', '{"full_name":"Prof Two"}'),
  (:'st1', 's1@example.invalid', '{"role":"student"}', '{"full_name":"Student One"}'), (:'st2', 's2@example.invalid', '{"role":"student"}', '{"full_name":"Student Two"}');
insert into public.student_records (student_id, student_no) values (:'st1', 'S1'), (:'st2', 'S2');
insert into public.terms (id, code, name, starts_on, ends_on) values ('22222222-0000-4000-8000-000000000001', 'T1', 'Term 1', current_date + 100, current_date + 200);
insert into public.courses (id, code, title, credits) values ('33333333-0000-4000-8000-000000000001', 'C1', 'Course 1', 3);
insert into public.offerings (id, course_id, term_id, professor_id) values (:'off', '33333333-0000-4000-8000-000000000001', '22222222-0000-4000-8000-000000000001', :'pr1');
insert into public.enrollments (student_id, offering_id, status) values (:'st1', :'off', 'enrolled');

-- professor 1 creates and fills the syllabus
select set_config('request.jwt.claims', json_build_object('sub', :'pr1')::text, true) as _ \gset
set local role authenticated;
do $$ begin
  insert into public.syllabi (offering_id, contact) values ('44444444-0000-4000-8000-000000000001', 'p1@example.invalid');
  assert tst.err('select public.submit_syllabus(''44444444-0000-4000-8000-000000000001'')') = 'GW301', 'incomplete syllabus cannot be submitted';
  update public.syllabi set meeting_times = 'Mon 19:00', components = 'Reports 40%', late_policy = '10% per day', schedule = 'W1 intro';
  assert (select public.syllabus_due('44444444-0000-4000-8000-000000000001')) = (select starts_on - 42 from public.terms), 'due date is six weeks before the term';
  perform public.submit_syllabus('44444444-0000-4000-8000-000000000001');
  assert (select status from public.syllabi) = 'submitted', 'submitted';
  assert tst.err('update public.syllabi set contact = ''x''') = 'ok' and (select contact from public.syllabi) = 'p1@example.invalid', 'edits after submit change nothing (RLS filters the row)';
  assert tst.err('select public.review_syllabus(''44444444-0000-4000-8000-000000000001'', true, null)') = '42501', 'professor cannot approve';
  assert tst.err('update public.syllabi set status = ''approved''') in ('42501', 'ok') and (select status from public.syllabi) = 'submitted', 'status is not writable by the professor';
end $$;
reset role;

-- another professor sees and does nothing
select set_config('request.jwt.claims', json_build_object('sub', :'pr2')::text, true) as _ \gset
set local role authenticated;
do $$ begin
  assert (select count(*) from public.syllabi) = 0, 'other professor cannot read it';
  assert tst.err('select public.submit_syllabus(''44444444-0000-4000-8000-000000000001'')') = '42501', 'other professor cannot submit';
  assert tst.err('insert into public.syllabi (offering_id) values (''44444444-0000-4000-8000-000000000001'')') <> 'ok', 'other professor cannot create';
end $$;
reset role;

-- students: enrolled sees, other does not
select set_config('request.jwt.claims', json_build_object('sub', :'st1')::text, true) as _ \gset
set local role authenticated;
do $$ begin
  assert (select count(*) from public.syllabi) = 1, 'enrolled student reads it';
  assert tst.err('select public.review_syllabus(''44444444-0000-4000-8000-000000000001'', true, null)') = '42501', 'student cannot approve';
end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', :'st2')::text, true) as _ \gset
set local role authenticated;
do $$ begin assert (select count(*) from public.syllabi) = 0, 'unenrolled student cannot read it'; end $$;
reset role;

-- office returns (note required), professor edits and resubmits, office approves, then reopens
select set_config('request.jwt.claims', json_build_object('sub', :'ad')::text, true) as _ \gset
set local role authenticated;
do $$ begin
  assert tst.err('select public.review_syllabus(''44444444-0000-4000-8000-000000000001'', false, '' '')') = 'GW301', 'note required when returning';
  perform public.review_syllabus('44444444-0000-4000-8000-000000000001', false, 'Add a bibliography');
  assert (select status from public.syllabi) = 'returned' and (select review_note from public.syllabi) = 'Add a bibliography', 'returned with note';
  assert tst.err('select public.review_syllabus(''44444444-0000-4000-8000-000000000001'', true, null)') = 'GW302', 'only submitted syllabi can be reviewed';
end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', :'pr1')::text, true) as _ \gset
set local role authenticated;
do $$ begin
  update public.syllabi set bibliography = 'Book A';
  assert (select bibliography from public.syllabi) = 'Book A', 'professor edits a returned syllabus';
  perform public.submit_syllabus('44444444-0000-4000-8000-000000000001');
  assert (select review_note from public.syllabi) is null, 'note cleared on resubmit';
end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', :'ad')::text, true) as _ \gset
set local role authenticated;
do $$ begin
  perform public.review_syllabus('44444444-0000-4000-8000-000000000001', true, null);
  assert (select status from public.syllabi) = 'approved', 'approved';
  perform public.reopen_syllabus('44444444-0000-4000-8000-000000000001', 'Fix the schedule');
  assert (select status from public.syllabi) = 'returned', 'reopened';
end $$;
reset role;
rollback;
