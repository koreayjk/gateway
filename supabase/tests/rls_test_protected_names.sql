-- Protected students: professors do not read their profile; ordinary students stay visible.
\set ON_ERROR_STOP on
begin;
create schema tst; grant usage on schema tst to anon, authenticated;
\set st1 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
\set st2 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'
insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data) values
  (:'st1', 's1@example.invalid', '{"role":"student"}', '{"full_name":"Student One"}'), (:'st2', 's2@example.invalid', '{"role":"student"}', '{"full_name":"Student Two"}');

-- professors do not see a protected student's profile; others stay visible
\set pf 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'
insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data) values (:'pf', 'pf@example.invalid', '{"role":"professor"}', '{"full_name":"Prof"}');
insert into public.terms (id, code, name, starts_on, ends_on) values ('22222222-0000-4000-8000-0000000000aa', 'TP', 'TP', '2027-01-01', '2027-05-01');
insert into public.courses (id, code, title, credits) values ('33333333-0000-4000-8000-0000000000aa', 'CP', 'CP', 3);
insert into public.offerings (id, course_id, term_id, professor_id, section) values ('44444444-0000-4000-8000-0000000000aa', '33333333-0000-4000-8000-0000000000aa', '22222222-0000-4000-8000-0000000000aa', :'pf', 'A');
insert into public.student_records (student_id, student_no) values (:'st1', 'S1x'), (:'st2', 'S2x');
update public.student_records set protected = true where student_id = :'st1';
insert into public.enrollments (student_id, offering_id, status) values (:'st1', '44444444-0000-4000-8000-0000000000aa', 'enrolled'), (:'st2', '44444444-0000-4000-8000-0000000000aa', 'enrolled');
select set_config('request.jwt.claims', json_build_object('sub', :'pf')::text, true) as _ \gset
set local role authenticated;
do $$ begin
  assert (select count(*) from public.profiles where id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc') = 0, 'a professor cannot read a protected student profile';
  assert (select count(*) from public.profiles where id = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd') = 1, 'an ordinary student stays visible';
  assert (select full_name from public.message_contacts() where id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc') = (select student_no from public.student_records where student_id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'), 'contacts show the number';
  assert (select count(*) from public.student_records where student_id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc') = 1, 'the number itself is readable';
end $$;
rollback;
