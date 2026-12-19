\set ON_ERROR_STOP on
begin;
create schema tst; grant usage on schema tst to anon, authenticated;
create function tst.err(q text) returns text language plpgsql as $$
begin execute q; return 'ok'; exception when others then return sqlstate; end $$;
grant execute on all functions in schema tst to anon, authenticated;
\set ad 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
\set pr 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
\set st 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data) values
  (:'ad', 'o@example.invalid', '{"role":"admin"}', '{"full_name":"O"}'), (:'pr', 'p@example.invalid', '{"role":"professor"}', '{"full_name":"P"}'),
  (:'st', 's@example.invalid', '{"role":"student"}', '{"full_name":"S"}');
insert into public.student_records (student_id, student_no) values (:'st', 'S1');
insert into public.terms (id, code, name, starts_on, ends_on) values ('22222222-0000-4000-8000-000000000001', 'T1', 'T', current_date, current_date + 90);
insert into public.courses (id, code, title, credits) values ('33333333-0000-4000-8000-000000000001', 'C1', 'C1', 3);
insert into public.offerings (id, course_id, term_id, professor_id) values ('44444444-0000-4000-8000-000000000001', '33333333-0000-4000-8000-000000000001', '22222222-0000-4000-8000-000000000001', :'pr');
insert into public.enrollments (student_id, offering_id, status) values (:'st', '44444444-0000-4000-8000-000000000001', 'enrolled');
select set_config('request.jwt.claims', json_build_object('sub', :'ad')::text, true) as _ \gset
set local role authenticated;
do $$ declare t jsonb; begin
  t := public.fee_tally('22222222-0000-4000-8000-000000000001');
  assert (t->>'total')::numeric = 117, '1 student x 3 credits x 39 = 117, got ' || (t->>'total');
end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', :'pr')::text, true) as _ \gset
set local role authenticated;
do $$ begin
  assert tst.err('select public.fee_tally(''22222222-0000-4000-8000-000000000001'')') = '42501', 'professor cannot tally';
  assert (select count(*) from public.fee_rates) = 0, 'professor cannot read rates';
end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', :'st')::text, true) as _ \gset
set local role authenticated;
do $$ begin assert tst.err('select public.fee_tally(''22222222-0000-4000-8000-000000000001'')') = '42501', 'student cannot tally'; end $$;
reset role;
rollback;
