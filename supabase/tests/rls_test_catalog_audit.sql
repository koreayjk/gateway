-- The seeded catalog works with the achievement audit: passing the Introduction to Christian Studies courses completes ICS-A.
\set ON_ERROR_STOP on
begin;
\i supabase/seed/catalog_seed.sql
\set st1 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data) values (:'st1', 's1@example.invalid', '{"role":"student"}', '{"full_name":"Student One"}');
insert into public.student_records (student_id, student_no) values (:'st1', 'S1');
insert into public.terms (id, code, name, starts_on, ends_on) values ('22222222-0000-4000-8000-000000000001', 'T1', 'Term 1', current_date - 30, current_date + 60);
insert into public.offerings (course_id, term_id) select id, '22222222-0000-4000-8000-000000000001' from public.courses where code in ('CLS1114', 'CLS1314', 'CLL1212', 'CLL1113');
delete from public.grade_scale;
insert into public.grade_scale (letter, min_score, points, counts_gpa, earns_credit) values ('A', 90, 4, true, true), ('F', 0, 0, true, false);
insert into public.enrollments (student_id, offering_id, status, final_score, final_letter, grade_points) select :'st1', id, 'enrolled', 95, 'A', 4 from public.offerings;
select set_config('request.jwt.claims', json_build_object('sub', :'st1')::text, true) as _ \gset
set local role authenticated;
do $$ declare a jsonb; begin
  a := public.achievement_audit();
  assert (select (x->>'complete')::boolean from jsonb_array_elements(a->'items') x where x->>'code' = 'ICS-A'), 'ICS-A complete (Theology II counts for the "I or II" slot)';
  assert (select count(*) from jsonb_array_elements(a->'items') x where x->>'level' = 'certificate' and (x->>'complete')::boolean) = 1, 'the four courses lock into ICS-A, so the open certificates stay incomplete';
  assert (select (x->>'counted')::numeric from jsonb_array_elements(a->'items') x where x->>'code' = 'CMD-A') = 12, 'the diploma counts the same 12 credits on its own';
end $$;
rollback;
