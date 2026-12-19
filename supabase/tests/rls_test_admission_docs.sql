-- Admission documents: office only; other roles see nothing and cannot write; files in the private bucket follow the same rule.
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
  (:'ad', 'o@example.invalid', '{"role":"admin"}', '{"full_name":"Office"}'), (:'pr', 'p@example.invalid', '{"role":"professor"}', '{"full_name":"Prof"}'), (:'st', 's@example.invalid', '{"role":"student"}', '{"full_name":"Stu"}');
insert into public.admissions (id, full_name, stage) values ('11111111-0000-4000-8000-000000000001', 'Applicant', 'docs');
select set_config('request.jwt.claims', json_build_object('sub', :'ad')::text, true) as _ \gset
set local role authenticated;
do $$ begin
  insert into public.admission_docs (admission_id, label, file_path, file_name, file_size) values ('11111111-0000-4000-8000-000000000001', 'Pastor recommendation', '11111111-0000-4000-8000-000000000001/a-rec.pdf', 'rec.pdf', 1234);
  insert into storage.objects (bucket_id, name) values ('admission-docs', '11111111-0000-4000-8000-000000000001/a-rec.pdf');
  assert (select count(*) from public.admission_docs) = 1 and (select count(*) from storage.objects where bucket_id = 'admission-docs') = 1, 'the office files and reads';
  assert tst.err('insert into public.admission_docs (admission_id, label, file_path) values (''11111111-0000-4000-8000-000000000001'', ''   '', ''x'')') = '23514', 'a label is required';
end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', :'pr')::text, true) as _ \gset
set local role authenticated;
do $$ begin
  assert (select count(*) from public.admission_docs) = 0, 'a professor sees no documents';
  assert (select count(*) from storage.objects where bucket_id = 'admission-docs') = 0, 'nor files';
  assert tst.err('insert into public.admission_docs (admission_id, label, file_path) values (''11111111-0000-4000-8000-000000000001'', ''x'', ''y'')') = '42501', 'a professor cannot add';
  assert tst.err('insert into storage.objects (bucket_id, name) values (''admission-docs'', ''z/y'')') = '42501', 'nor upload';
end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', :'st')::text, true) as _ \gset
set local role authenticated;
do $$ begin assert (select count(*) from public.admission_docs) = 0, 'a student sees no documents'; end $$;
reset role;
-- deleting the card removes its document rows
delete from public.admissions;
do $$ begin assert (select count(*) from public.admission_docs) = 0, 'cascade'; end $$;
rollback;
