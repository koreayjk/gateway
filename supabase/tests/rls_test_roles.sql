-- Role split: registrar vs director, primary vs assistant instructor.
\set ON_ERROR_STOP on
begin;
create schema tst; grant usage on schema tst to anon, authenticated;
create function tst.err(q text) returns text language plpgsql as $$
begin execute q; return 'ok'; exception when others then return sqlstate; end $$;
grant execute on all functions in schema tst to anon, authenticated;
\set ad  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
\set rg  'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1'
\set pr1 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
\set pr2 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'
\set st1 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
\set off '44444444-0000-4000-8000-000000000001'
insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data) values
  (:'ad', 'd@example.invalid', '{"role":"admin"}', '{"full_name":"Director"}'), (:'rg', 'r@example.invalid', '{"role":"admin"}', '{"full_name":"Registrar"}'),
  (:'pr1', 'p1@example.invalid', '{"role":"professor"}', '{"full_name":"Primary"}'), (:'pr2', 'p2@example.invalid', '{"role":"professor"}', '{"full_name":"Assistant"}'),
  (:'st1', 's1@example.invalid', '{"role":"student"}', '{"full_name":"Student"}');
insert into public.student_records (student_id, student_no) values (:'st1', 'S1');
insert into public.terms (id, code, name, starts_on, ends_on) values ('22222222-0000-4000-8000-000000000001', 'T1', 'T', current_date + 100, current_date + 200);
insert into public.courses (id, code, title, credits) values ('33333333-0000-4000-8000-000000000001', 'C1', 'C1', 3);
insert into public.offerings (id, course_id, term_id, professor_id) values (:'off', '33333333-0000-4000-8000-000000000001', '22222222-0000-4000-8000-000000000001', :'pr1');
insert into public.enrollments (student_id, offering_id, status) values (:'st1', :'off', 'enrolled');
insert into public.syllabi (offering_id, status, contact, meeting_times, components, late_policy, schedule) values (:'off', 'submitted', 'c', 'm', 'k', 'l', 's');

-- director names the registrar, adds an assistant
select set_config('request.jwt.claims', json_build_object('sub', :'ad')::text, true) as _ \gset
set local role authenticated;
do $$ begin
  assert public.is_director(), 'an untitled office account is a director';
  perform public.set_admin_title('a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', 'registrar');
  insert into public.offering_instructors values ('44444444-0000-4000-8000-000000000001', 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee');
  assert tst.err('insert into public.offering_instructors values (''44444444-0000-4000-8000-000000000001'', ''bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'')') = '22023', 'the primary cannot also be an assistant';
  assert tst.err('insert into public.offering_instructors values (''44444444-0000-4000-8000-000000000001'', ''cccccccc-cccc-4ccc-8ccc-cccccccccccc'')') = '22023', 'a student cannot be an assistant';
  assert tst.err('select public.set_admin_title(''aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'', ''registrar'')') = '22023', 'the last director cannot step down';
end $$;
reset role;

-- registrar: still office, but cannot review syllabi or change fee rates
select set_config('request.jwt.claims', json_build_object('sub', :'rg')::text, true) as _ \gset
set local role authenticated;
do $$ begin
  assert public.is_admin() and not public.is_director(), 'registrar is office, not director';
  assert tst.err('select public.review_syllabus(''44444444-0000-4000-8000-000000000001'', true, null)') = '42501', 'registrar cannot approve a syllabus';
  update public.fee_rates set amount_usd = 1 where code = 'support_fee';
  assert (select amount_usd from public.fee_rates where code = 'support_fee') = 39, 'registrar cannot change a fee rate';
  assert tst.err('select public.set_admin_title(''bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'', ''director'')') = '42501', 'registrar cannot name titles';
end $$;
reset role;

-- assistant: reads and edits the syllabus draft, sees the students, cannot submit
select set_config('request.jwt.claims', json_build_object('sub', :'pr2')::text, true) as _ \gset
set local role authenticated;
do $$ begin
  assert public.teaches('44444444-0000-4000-8000-000000000001') and not public.teaches_primary('44444444-0000-4000-8000-000000000001'), 'assistant teaches, is not primary';
  assert (select count(*) from public.syllabi) = 1, 'assistant reads the syllabus';
  assert public.teaches_student('cccccccc-cccc-4ccc-8ccc-cccccccccccc'), 'assistant sees the students';
  assert tst.err('select public.submit_syllabus(''44444444-0000-4000-8000-000000000001'')') = '42501', 'assistant cannot submit the syllabus';
  assert tst.err('select public.submit_final_grades(''44444444-0000-4000-8000-000000000001'')') = '42501', 'assistant cannot submit final grades';
  assert tst.err('insert into public.offering_instructors values (''44444444-0000-4000-8000-000000000001'', ''eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'')') <> 'ok', 'assistant cannot manage assistants';
end $$;
reset role;

-- director approves; primary is the one who may submit
select set_config('request.jwt.claims', json_build_object('sub', :'ad')::text, true) as _ \gset
set local role authenticated;
do $$ begin perform public.review_syllabus('44444444-0000-4000-8000-000000000001', false, 'redo'); end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', :'pr1')::text, true) as _ \gset
set local role authenticated;
do $$ begin perform public.submit_syllabus('44444444-0000-4000-8000-000000000001'); assert (select status from public.syllabi) = 'submitted', 'primary submits'; end $$;
reset role;
rollback;
