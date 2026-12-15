-- Phase 2 tests: profile creation from invitations and who can read / write what.
-- Run after supabase_stub.sql + migrations (see run.sh). One transaction, rolled back.
\set ON_ERROR_STOP on
begin;
create schema tst; grant usage on schema tst to anon, authenticated;
create function tst.err(q text) returns text language plpgsql as $$
begin execute q; return 'ok'; exception when others then return sqlstate; end $$;
create function tst.n(q text) returns int language plpgsql as $$
declare c int; begin execute q; get diagnostics c = row_count; return c; end $$;
grant execute on all functions in schema tst to anon, authenticated;

\set ad  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
\set pr  'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
\set st1 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
\set st2 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'
\set ghost 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'

-- invitation flow: user first (no role) -> no profile; role set afterwards -> profile
insert into auth.users (id, email, raw_user_meta_data) values (:'ghost', 'ghost@example.invalid', '{}');
insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data) values
  (:'ad',  'office@example.invalid', '{"role":"admin"}', '{"full_name":"Office"}'),
  (:'pr',  'prof@example.invalid',   '{"role":"professor"}', '{"full_name":"Prof","lang":"en"}'),
  (:'st1', 'st1@example.invalid',    '{}', '{"full_name":"Student One"}'),
  (:'st2', 'st2@example.invalid',    '{"role":"student"}', '{"full_name":"Student Two","full_name_ko":"학생 둘"}');
do $$ begin
  assert not exists (select 1 from public.profiles where id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'), 'no role => no profile';
  assert (select count(*) from public.profiles) = 3, 'three profiles so far';
  assert (select lang from public.profiles where role = 'professor') = 'en', 'lang from metadata';
  assert (select lang from public.profiles where role = 'admin') = 'ko', 'default language is ko';
end $$;
update auth.users set raw_app_meta_data = '{"role":"student"}' where id = :'st1';
do $$ begin assert (select role from public.profiles where id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc') = 'student', 'role set later creates the profile'; end $$;
update auth.users set raw_app_meta_data = '{"role":"nonsense"}' where id = :'ghost';
do $$ begin assert not exists (select 1 from public.profiles where id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'), 'invalid role ignored'; end $$;

-- anonymous: nothing
set local role anon;
do $$ begin assert tst.err('select count(*) from public.profiles') = '42501', 'anon has no access'; end $$;
reset role;

-- student
select set_config('request.jwt.claims', json_build_object('sub', :'st1')::text, true) as _ \gset
set local role authenticated;
do $$ begin
  assert (select count(*) from public.profiles) = 3, 'student sees self + professor + office, not other students';
  assert not exists (select 1 from public.profiles where role = 'student' and id <> 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'), 'no other students';
  assert tst.n($q$update public.profiles set lang = 'en' where id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'$q$) = 1, 'can change own language';
  assert tst.err($q$update public.profiles set role = 'admin' where id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'$q$) = '42501', 'cannot self-promote';
  assert tst.err($q$update public.profiles set active = true where id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'$q$) = '42501', 'cannot touch active';
  assert tst.n($q$update public.profiles set lang = 'en' where id = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'$q$) = 0, 'cannot edit another profile';
  assert tst.err($q$insert into public.profiles (id, role, full_name, email) values (gen_random_uuid(), 'admin', 'x', 'x')$q$) = '42501', 'no inserts';
  assert tst.err($q$delete from public.profiles$q$) = '42501', 'no deletes';
  assert tst.err($q$select public.set_account_active('dddddddd-dddd-4ddd-8ddd-dddddddddddd', false)$q$) = '42501', 'student cannot deactivate';
end $$;
reset role;

-- office
select set_config('request.jwt.claims', json_build_object('sub', :'ad')::text, true) as _ \gset
set local role authenticated;
do $$ begin
  assert (select count(*) from public.profiles) = 4, 'office sees everyone';
  perform public.set_account_active('dddddddd-dddd-4ddd-8ddd-dddddddddddd', false);
  assert tst.err($q$select public.set_account_active('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', false)$q$) = '22023', 'cannot deactivate self';
end $$;
reset role;

-- a deactivated account loses its role and sees nothing
select set_config('request.jwt.claims', json_build_object('sub', :'st2')::text, true) as _ \gset
set local role authenticated;
do $$ begin
  assert public.my_role() is null, 'inactive => no role';
  assert (select count(*) from public.profiles) = 0, 'inactive account sees nothing';
end $$;
reset role;
rollback;
\echo 'phase 2 RLS tests passed'
