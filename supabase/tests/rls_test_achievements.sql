-- Achievements: a course counts toward one certificate at most; diplomas count independently; access rules.
\set ON_ERROR_STOP on
begin;
create schema tst; grant usage on schema tst to anon, authenticated;
create function tst.err(q text) returns text language plpgsql as $$
begin execute q; return 'ok'; exception when others then return sqlstate; end $$;
grant execute on all functions in schema tst to anon, authenticated;
\set ad  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
\set pr1 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
\set st1 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
\set st2 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'
insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data) values
  (:'ad', 'office@example.invalid', '{"role":"admin"}', '{"full_name":"Office"}'), (:'pr1', 'p1@example.invalid', '{"role":"professor"}', '{"full_name":"Prof"}'),
  (:'st1', 's1@example.invalid', '{"role":"student"}', '{"full_name":"Student One"}'), (:'st2', 's2@example.invalid', '{"role":"student"}', '{"full_name":"Student Two"}');
insert into public.student_records (student_id, student_no) values (:'st1', 'S1'), (:'st2', 'S2');
insert into public.terms (id, code, name, starts_on, ends_on) values ('22222222-0000-4000-8000-000000000001', 'T1', 'Term 1', current_date - 30, current_date + 60);
insert into public.courses (id, code, title, credits) select ('33333333-0000-4000-8000-0000000000' || lpad(i::text, 2, '0'))::uuid, 'C' || i, 'Course ' || i, 3 from generate_series(1, 8) i;
insert into public.offerings (id, course_id, term_id, professor_id) select ('44444444-0000-4000-8000-0000000000' || lpad(i::text, 2, '0'))::uuid, ('33333333-0000-4000-8000-0000000000' || lpad(i::text, 2, '0'))::uuid, '22222222-0000-4000-8000-000000000001', :'pr1' from generate_series(1, 8) i;
delete from public.grade_scale;
insert into public.grade_scale (letter, min_score, points, counts_gpa, earns_credit) values ('A', 90, 4, true, true), ('F', 0, 0, true, false);
-- st1 passed C1..C8 (24 credits); st2 passed C1..C4 only
insert into public.enrollments (student_id, offering_id, status, final_score, final_letter, grade_points) select :'st1', ('44444444-0000-4000-8000-0000000000' || lpad(i::text, 2, '0'))::uuid, 'enrolled', 95, 'A', 4 from generate_series(1, 8) i;
insert into public.enrollments (student_id, offering_id, status, final_score, final_letter, grade_points) select :'st2', ('44444444-0000-4000-8000-0000000000' || lpad(i::text, 2, '0'))::uuid, 'enrolled', 95, 'A', 4 from generate_series(1, 4) i;
-- programs: two open certificates (any 12 credits), one diploma (any 24), one certificate that needs C1
insert into public.programs (code, name, total_credits, level) values ('CERTA', 'Cert A', 12, 'certificate'), ('CERTB', 'Cert B', 12, 'certificate'), ('DIP', 'Diploma', 24, 'diploma');
insert into public.programs (code, name, total_credits, level) values ('CERTC', 'Cert C', 6, 'certificate');
insert into public.program_requirements (program_id, course_id, kind) select id, '33333333-0000-4000-8000-000000000001', 'required' from public.programs where code = 'CERTC';

select set_config('request.jwt.claims', json_build_object('sub', :'st1')::text, true) as _ \gset
set local role authenticated;
do $$ declare a jsonb; it jsonb; done_certs int; begin
  a := public.achievement_audit();
  select count(*) into done_certs from jsonb_array_elements(a->'items') x where x->>'level' = 'certificate' and (x->>'complete')::boolean;
  -- 8 courses = 24 credits: the diploma is complete; certificates share nothing, so only 2 of the three 12/12/6 fit (6+12 = 18, then 6 left)
  assert (select (x->>'complete')::boolean from jsonb_array_elements(a->'items') x where x->>'code' = 'DIP'), 'diploma complete';
  assert done_certs = 2, 'two certificates, not three (a course counts for one certificate only), got ' || done_certs;
  assert tst.err(format('select public.achievement_audit(%L)', 'dddddddd-dddd-4ddd-8ddd-dddddddddddd')) = '42501', 'a student cannot audit another student';
end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', :'st2')::text, true) as _ \gset
set local role authenticated;
do $$ declare a jsonb; begin
  a := public.achievement_audit();
  assert not (select (x->>'complete')::boolean from jsonb_array_elements(a->'items') x where x->>'code' = 'DIP'), 'diploma not complete at 12 credits';
  assert (select (x->>'counted')::numeric from jsonb_array_elements(a->'items') x where x->>'code' = 'DIP') = 12, 'diploma counts 12';
end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', :'pr1')::text, true) as _ \gset
set local role authenticated;
do $$ begin assert tst.err(format('select public.achievement_audit(%L)', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc')) = '42501', 'a professor cannot audit'; end $$;
rollback;
\echo achievements: all good
