-- Seeded grade scale, retake rule (best attempt counts), graduation application.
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
  assert (select count(*) from public.grade_scale) = 12, 'the 12-letter scale is seeded';
  assert (select points from public.grade_scale where letter = 'C-') = 1.7 and (select min_score from public.grade_scale where letter = 'A') = 94, 'manual values';
  assert not (select earns_credit from public.grade_scale where letter = 'D-') and (select earns_credit from public.grade_scale where letter = 'D'), 'D passes, D- is flagged not earning';
end $$;
insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data) values
  (:'ad', 'o@example.invalid', '{"role":"admin"}', '{"full_name":"Office"}'), (:'pr', 'p@example.invalid', '{"role":"professor"}', '{"full_name":"Prof"}'),
  (:'s1', 's1@example.invalid', '{"role":"student"}', '{"full_name":"S One"}'), (:'s2', 's2@example.invalid', '{"role":"student"}', '{"full_name":"S Two"}');
insert into public.student_records (student_id, student_no) values (:'s1', 'S1'), (:'s2', 'S2');
insert into public.terms (id, code, name, starts_on, ends_on) values ('22222222-0000-4000-8000-000000000001', 'T1', 'T1', '2027-01-01', '2027-05-01'), ('22222222-0000-4000-8000-000000000002', 'T2', 'T2', '2027-06-01', '2027-10-01');
insert into public.courses (id, code, title, credits) values ('33333333-0000-4000-8000-000000000001', 'C1', 'C1', 3), ('33333333-0000-4000-8000-000000000002', 'C2', 'C2', 3);
insert into public.offerings (id, course_id, term_id, professor_id, section) values
  ('44444444-0000-4000-8000-000000000001', '33333333-0000-4000-8000-000000000001', '22222222-0000-4000-8000-000000000001', :'pr', 'A'),
  ('44444444-0000-4000-8000-000000000002', '33333333-0000-4000-8000-000000000001', '22222222-0000-4000-8000-000000000002', :'pr', 'A'),
  ('44444444-0000-4000-8000-000000000003', '33333333-0000-4000-8000-000000000002', '22222222-0000-4000-8000-000000000001', :'pr', 'A');
-- s1: C1 first an F (0.3) then an A (4.0) in a retake; C2 a B (3.0). Best attempts: A and B -> GPA 3.5. s2: nothing.
insert into public.enrollments (student_id, offering_id, status, final_score, final_letter, grade_points) values
  (:'s1', '44444444-0000-4000-8000-000000000001', 'enrolled', 40, 'F', 0.3), (:'s1', '44444444-0000-4000-8000-000000000002', 'enrolled', 95, 'A', 4.0), (:'s1', '44444444-0000-4000-8000-000000000003', 'enrolled', 85, 'B', 3.0);
insert into public.programs (id, code, name, total_credits, level) values ('55555555-0000-4000-8000-000000000001', 'CERTX', 'Cert X', 6, 'certificate');
do $$ begin assert (select min_gpa from public.programs where code = 'CERTX') = 1.7, 'new programs default to the C- minimum'; end $$;

select set_config('request.jwt.claims', json_build_object('sub', :'s1')::text, true) as _ \gset
set local role authenticated;
do $$ declare id1 uuid; begin
  assert (select (public.transcript()->'cumulative'->>'gpa')::numeric) = 3.5, 'GPA counts only the best attempt of a retaken course, got ' || (public.transcript()->'cumulative'->>'gpa');
  assert tst.err('select public.apply_graduation(''55555555-0000-4000-8000-000000000001'', ''김민준'')') = '22023', 'the printed name must be English letters';
  id1 := public.apply_graduation('55555555-0000-4000-8000-000000000001', '  Minjun   Kim ');
  assert (select printed_name from public.graduation_applications where id = id1) = 'Minjun Kim', 'name is tidied';
  assert tst.err('select public.apply_graduation(''55555555-0000-4000-8000-000000000001'', ''Minjun Kim'')') = 'GW502', 'only one open application';
  assert tst.err('select public.review_graduation(''' || id1 || ''', ''approved'')') = '42501', 'student cannot review';
end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', :'s2')::text, true) as _ \gset
set local role authenticated;
do $$ begin
  assert tst.err('select public.apply_graduation(''55555555-0000-4000-8000-000000000001'', ''Other Student'')') = 'GW501', 'an incomplete program cannot be applied for';
  assert (select count(*) from public.graduation_applications) = 0, 'a student sees only his own applications';
end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', :'ad')::text, true) as _ \gset
set local role authenticated;
do $$ declare a uuid := (select id from public.graduation_applications); begin
  assert tst.err('select public.review_graduation(''' || a || ''', ''issued'')') = 'GW503', 'must be approved before issued';
  perform public.review_graduation(a, 'approved'); perform public.review_graduation(a, 'issued');
  assert (select status from public.graduation_applications) = 'issued', 'issued';
end $$;
reset role;
rollback;
