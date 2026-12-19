-- Budget lines: the office reads, only the director writes, nobody else sees them.
\set ON_ERROR_STOP on
begin;
create schema tst; grant usage on schema tst to anon, authenticated;
create function tst.err(q text) returns text language plpgsql as $$
begin execute q; return 'ok'; exception when others then return sqlstate; end $$;
grant execute on all functions in schema tst to anon, authenticated;
\set dr 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
\set rg 'abababab-abab-4aba-8aba-abababababab'
\set pr 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data) values
  (:'dr', 'd@example.invalid', '{"role":"admin"}', '{"full_name":"Director"}'), (:'rg', 'r@example.invalid', '{"role":"admin"}', '{"full_name":"Registrar"}'), (:'pr', 'p@example.invalid', '{"role":"professor"}', '{"full_name":"Prof"}');
select public.is_director() from (select 1) x;   -- helper exists
update public.profiles set admin_title = 'director' where id = :'dr';
update public.profiles set admin_title = 'registrar' where id = :'rg';
insert into public.terms (id, code, name, starts_on, ends_on) values ('22222222-0000-4000-8000-000000000001', 'T1', 'T1', '2027-01-01', '2027-05-01');
select set_config('request.jwt.claims', json_build_object('sub', :'dr')::text, true) as _ \gset
set local role authenticated;
do $$ begin
  insert into public.budget_lines (term_id, kind, label, country_code, qty, unit_usd) values ('22222222-0000-4000-8000-000000000001', 'income', 'Tuition', 'MM', 10, 120);
  assert (select count(*) from public.budget_lines) = 1, 'director writes and reads';
  assert tst.err('insert into public.budget_lines (term_id, kind, label, country_code) values (''22222222-0000-4000-8000-000000000001'', ''income'', ''x'', ''mm'')') = '23514', 'country code is two capitals';
  assert tst.err('insert into public.budget_lines (term_id, kind, label, qty) values (''22222222-0000-4000-8000-000000000001'', ''expense'', ''x'', -1)') = '23514', 'no negative quantity';
end $$;
select set_config('request.jwt.claims', json_build_object('sub', :'rg')::text, true) as _ \gset
do $$ begin
  assert (select count(*) from public.budget_lines) = 1, 'the registrar reads';
  assert tst.err('insert into public.budget_lines (term_id, kind, label) values (''22222222-0000-4000-8000-000000000001'', ''expense'', ''x'')') = '42501', 'the registrar cannot write';
  delete from public.budget_lines; assert (select count(*) from public.budget_lines) = 1, 'the registrar cannot delete';
end $$;
select set_config('request.jwt.claims', json_build_object('sub', :'pr')::text, true) as _ \gset
do $$ begin assert (select count(*) from public.budget_lines) = 0, 'professors see nothing'; end $$;
rollback;
