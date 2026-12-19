-- Instructor applications: office only; dates must be in order; deleting an application removes its file rows.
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
select set_config('request.jwt.claims', json_build_object('sub', :'ad')::text, true) as _ \gset
set local role authenticated;
do $$ declare i uuid; begin
  insert into public.instructor_applications (full_name, email, subject_area) values ('Test Instructor', 'ti@example.org', 'Old Testament') returning id into i;
  insert into public.instructor_app_files (application_id, label, file_path) values (i, 'Registration form', i || '/form.pdf');
  insert into storage.objects (bucket_id, name) values ('instructor-docs', i || '/form.pdf');
  update public.instructor_applications set status = 'sent', sent_on = current_date where id = i;
  assert (select status from public.instructor_applications) = 'sent', 'the office tracks the forwarding';
  assert tst.err(format('update public.instructor_applications set decided_on = current_date, sent_on = null where id = %L', i)) = '23514', 'a decision needs a sent date';
  assert tst.err(format('update public.instructor_applications set status = ''maybe'' where id = %L', i)) = '23514', 'status is one of four';
  assert tst.err(format('update public.instructor_applications set sent_on = current_date - 5 where id = %L', i)) = '23514', 'sent cannot precede received';
end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', :'pr')::text, true) as _ \gset
set local role authenticated;
do $$ begin
  assert (select count(*) from public.instructor_applications) = 0 and (select count(*) from public.instructor_app_files) = 0, 'a professor sees nothing';
  assert (select count(*) from storage.objects where bucket_id = 'instructor-docs') = 0, 'nor the files';
  assert tst.err('insert into public.instructor_applications (full_name) values (''x'')') = '42501', 'a professor cannot add';
end $$;
reset role;
delete from public.instructor_applications;
do $$ begin assert (select count(*) from public.instructor_app_files) = 0, 'cascade'; end $$;
rollback;
