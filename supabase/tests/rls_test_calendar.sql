-- seed_term_events: office only, idempotent, includes intensive weeks.
\set ON_ERROR_STOP on
begin;
create schema tst; grant usage on schema tst to anon, authenticated;
create function tst.err(q text) returns text language plpgsql as $$
begin execute q; return 'ok'; exception when others then return sqlstate; end $$;
grant execute on all functions in schema tst to anon, authenticated;
\set ad 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
\set pr 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data) values
  (:'ad', 'o@example.invalid', '{"role":"admin"}', '{"full_name":"Office"}'), (:'pr', 'p@example.invalid', '{"role":"professor"}', '{"full_name":"Prof"}');
insert into public.terms (id, code, name, starts_on, ends_on) values ('22222222-0000-4000-8000-000000000001', 'T1', 'Spring', '2027-03-01', '2027-06-20');
insert into public.courses (id, code, title, credits) values ('33333333-0000-4000-8000-000000000001', 'OT101', 'OT', 3);
insert into public.offerings (id, course_id, term_id, professor_id, section, session_start, session_end) values
  ('44444444-0000-4000-8000-000000000001', '33333333-0000-4000-8000-000000000001', '22222222-0000-4000-8000-000000000001', :'pr', 'A', '2027-04-05', '2027-04-09');
select set_config('request.jwt.claims', json_build_object('sub', :'pr')::text, true) as _ \gset
set local role authenticated;
do $$ begin assert tst.err('select public.seed_term_events(''22222222-0000-4000-8000-000000000001'')') = '42501', 'professors cannot seed'; end $$;
select set_config('request.jwt.claims', json_build_object('sub', :'ad')::text, true) as _ \gset
do $$ begin
  assert public.seed_term_events('22222222-0000-4000-8000-000000000001') = 4, 'start, end, syllabus deadline, one intensive week';
  assert public.seed_term_events('22222222-0000-4000-8000-000000000001') = 0, 'idempotent';
  assert (select starts_at::date from public.events where title like 'Syllabus deadline%') = '2027-01-18', 'six weeks before the term';
  assert tst.err('select public.seed_term_events(''99999999-0000-4000-8000-000000000001'')') = '22023', 'unknown term';
end $$;
rollback;
