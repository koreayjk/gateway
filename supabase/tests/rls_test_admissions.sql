-- Phase 8b tests: admissions board and applications. Run after supabase_stub.sql + migrations (see run.sh).
\set ON_ERROR_STOP on
\set SHOW_CONTEXT always
begin;
create schema tst; grant usage on schema tst to anon, authenticated;
create function tst.err(q text) returns text language plpgsql as $$
begin execute q; return 'ok'; exception when others then return sqlstate; end $$;
grant execute on all functions in schema tst to anon, authenticated;
\set ad  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
\set pr1 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
\set st1 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data) values
  (:'ad', 'office@example.invalid', '{"role":"admin"}', '{"full_name":"Office"}'), (:'pr1', 'p1@example.invalid', '{"role":"professor"}', '{"full_name":"Prof"}'), (:'st1', 's1@example.invalid', '{"role":"student"}', '{"full_name":"Stu"}');

-- the Edge Function inserts as the service role (the table owner in this test)
insert into public.applications (answers, lang) values ('{"full_name":"Kim Minjun","email":"Minjun@Example.org","church":"Grace Church","ministry_area":"Missions","country":"KR"}', 'ko');
do $$ begin
  assert (select count(*) from public.admissions where stage = 'applied' and email = 'minjun@example.org' and application_id is not null) = 1, 'an application becomes an "applied" card';
  assert (select count(*) from public.admission_events) = 1, 'and is logged';
  assert exists (select 1 from pg_constraint where conrelid = 'public.applications'::regclass and contype = 'c'), 'answers are constrained';
end $$;
-- an open inquiry with the same email is moved, not duplicated
insert into public.admissions (full_name, email, stage) values ('Lee Soyeon', 'soyeon@example.org', 'inquiry');
insert into public.applications (answers) values ('{"full_name":"Lee Soyeon","email":"SOYEON@example.org","phone":"010-0000-0000"}');
do $$ begin
  assert (select count(*) from public.admissions where lower(email) = 'soyeon@example.org') = 1, 'no duplicate card';
  assert (select stage || phone from public.admissions where lower(email) = 'soyeon@example.org') = 'applied010-0000-0000', 'inquiry moved to applied, phone filled';
  assert (select count(*) from public.admission_events where from_stage = 'inquiry') = 1, 'move logged';
end $$;
-- bad answers are refused by the database itself
do $$ begin
  assert tst.err($q$insert into public.applications (answers) values ('{"full_name":"X","email":"not-an-email"}')$q$) = '23514', 'email checked';
  assert tst.err($q$insert into public.applications (answers) values ('{"full_name":" ","email":"a@b.co"}')$q$) = '23514', 'name required';
  assert tst.err($q$insert into public.applications (answers) values ('{"full_name":"X","email":"a@b.co","card":"4111"}')$q$) = '23514', 'no payment details';
end $$;

-- nobody but the office
set local role anon;
do $$ begin
  assert tst.err('select count(*) from public.admissions') = '42501', 'anon: board';
  assert tst.err($q$insert into public.applications (answers) values ('{"full_name":"X","email":"a@b.co"}')$q$) = '42501', 'anon cannot file an application directly (captcha cannot be skipped)';
end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', :'st1')::text, true) as _ \gset
set local role authenticated;
do $$ begin
  assert (select count(*) from public.admissions) = 0 and (select count(*) from public.applications) = 0 and (select count(*) from public.admission_events) = 0, 'student sees nothing';
  assert tst.err($q$insert into public.applications (answers) values ('{"full_name":"X","email":"a@b.co"}')$q$) = '42501', 'student cannot file directly';
  assert tst.err($q$select public.move_admission((select id from public.admissions limit 1), 'docs')$q$) = '42501', 'student cannot move';
end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', :'pr1')::text, true) as _ \gset
set local role authenticated;
do $$ begin assert (select count(*) from public.admissions) = 0, 'professor sees nothing'; end $$;
reset role;

-- the office
select set_config('request.jwt.claims', json_build_object('sub', :'ad')::text, true) as _ \gset
set local role authenticated;
do $$ declare c uuid; begin
  assert (select count(*) from public.admissions) = 2 and (select count(*) from public.applications) = 2, 'office sees all';
  insert into public.admissions (full_name, email, church) values ('Park Jisoo', 'jisoo@example.org', 'Hope Church');
  c := (select id from public.admissions where full_name = 'Park Jisoo');
  assert (select stage from public.admissions where id = c) = 'inquiry', 'new cards start as inquiries';
  assert tst.err(format($q$update public.admissions set stage = 'admitted' where id = %L$q$, c)) = '42501', 'stage only via move_admission';
  perform public.move_admission(c, 'docs', 'Waiting for recommendation');
  perform public.move_admission(c, 'docs');
  assert (select stage from public.admissions where id = c) = 'docs' and (select count(*) from public.admission_events where admission_id = c) = 1, 'moved once, logged once';
  assert tst.err(format($q$select public.move_admission(%L, 'graduated')$q$, c)) = '22023', 'unknown stage';
  update public.admissions set note = 'Called on Monday' where id = c;
  assert (select note from public.admissions where id = c) = 'Called on Monday', 'notes editable';
  delete from public.admissions where id = c;
  assert (select count(*) from public.admission_events where admission_id = c) = 0, 'events go with the card';
end $$;
reset role;

-- flood brake
reset role;
do $$ declare i int; begin
  for i in 1..30 loop insert into public.applications (answers) values (format('{"full_name":"Bulk %s","email":"bulk%s@example.org"}', i, i)::jsonb); end loop;
exception when sqlstate '54000' then null; end $$;
do $$ begin assert (select count(*) from public.applications) <= 30, 'throttle caps an hour at 30'; end $$;
rollback;
\echo phase 8b RLS tests passed
