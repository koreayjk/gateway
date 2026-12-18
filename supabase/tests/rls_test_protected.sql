-- Protected students: only the office sets the flag, and a protected student's phone/address are never kept.
\set ON_ERROR_STOP on
begin;
create schema tst; grant usage on schema tst to anon, authenticated;
create function tst.err(q text) returns text language plpgsql as $$
begin execute q; return 'ok'; exception when others then return sqlstate; end $$;
grant execute on all functions in schema tst to anon, authenticated;
\set ad  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
\set st1 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
\set st2 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'
insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data) values
  (:'ad', 'office@example.invalid', '{"role":"admin"}', '{"full_name":"Office"}'),
  (:'st1', 's1@example.invalid', '{"role":"student"}', '{"full_name":"Student One"}'),
  (:'st2', 's2@example.invalid', '{"role":"student"}', '{"full_name":"Student Two"}');
insert into public.student_records (student_id, student_no) values (:'st1', 'S1'), (:'st2', 'S2');
insert into public.student_private (student_id, phone, address) values (:'st1', '010', 'Somewhere'), (:'st2', '011', 'Elsewhere') on conflict (student_id) do update set phone = excluded.phone, address = excluded.address;

select set_config('request.jwt.claims', json_build_object('sub', :'st1')::text, true) as _ \gset
set local role authenticated;
do $$ begin
  assert tst.err(format('select public.set_student_protected(array[%L]::uuid[], true)', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc')) = '42501', 'a student cannot protect anyone';
  assert tst.err(format('update public.student_records set protected = true where student_id = %L', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc')) <> 'ok', 'protected is not directly writable';
end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', :'ad')::text, true) as _ \gset
set local role authenticated;
do $$ declare n int; r record; begin
  n := public.set_student_protected(array['cccccccc-cccc-4ccc-8ccc-cccccccccccc']::uuid[], true);
  assert n = 1, 'one student protected';
  select * into r from public.student_private where student_id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  assert r.phone is null and r.address is null, 'stored contact was erased';
  update public.student_private set phone = '999', address = 'x' where student_id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  select * into r from public.student_private where student_id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  assert r.phone is null and r.address is null, 'protected student keeps no contact';
  select * into r from public.student_private where student_id = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
  assert r.phone = '011', 'others are untouched';
  n := public.set_student_protected(array['cccccccc-cccc-4ccc-8ccc-cccccccccccc']::uuid[], false);
  update public.student_private set phone = '555' where student_id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  select * into r from public.student_private where student_id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  assert r.phone = '555', 'protection can be lifted';
end $$;
rollback;
\echo protected students: all good
