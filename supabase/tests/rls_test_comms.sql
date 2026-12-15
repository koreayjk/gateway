-- Phase 8a tests: notices, calendar, messages, certificate requests.
\set ON_ERROR_STOP on
\set SHOW_CONTEXT always
begin;
create schema tst; grant usage on schema tst to anon, authenticated;
create function tst.err(q text) returns text language plpgsql as $$
begin execute q; return 'ok'; exception when others then return sqlstate; end $$;
create function tst.n(q text) returns int language plpgsql as $$
declare c int; begin execute q; get diagnostics c = row_count; return c; end $$;
grant execute on all functions in schema tst to anon, authenticated;

\set ad  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
\set pr1 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
\set pr2 'b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2'
\set st1 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
\set st2 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'
\set st3 'd3d3d3d3-d3d3-4d3d-8d3d-d3d3d3d3d3d3'
insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data) values
  (:'ad', 'office@example.invalid', '{"role":"admin"}', '{"full_name":"Office"}'), (:'pr1', 'p1@example.invalid', '{"role":"professor"}', '{"full_name":"Prof One"}'),
  (:'pr2', 'p2@example.invalid', '{"role":"professor"}', '{"full_name":"Prof Two"}'), (:'st1', 's1@example.invalid', '{"role":"student"}', '{"full_name":"Student One"}'),
  (:'st2', 's2@example.invalid', '{"role":"student"}', '{"full_name":"Student Two"}'), (:'st3', 's3@example.invalid', '{"role":"student"}', '{"full_name":"Student Three"}');
insert into public.programs (id, code, name) values ('11111111-0000-4000-8000-000000000001', 'PRG', 'Program'), ('11111111-0000-4000-8000-000000000002', 'PR2', 'Other program');
insert into public.terms (id, code, name, starts_on, ends_on) values ('22222222-0000-4000-8000-000000000001', 'T1', 'Term 1', current_date - 30, current_date + 60);
insert into public.courses (id, code, title, credits) values ('33333333-0000-4000-8000-000000000001', 'TST-101', 'A', 3), ('33333333-0000-4000-8000-000000000002', 'TST-102', 'B', 3);
insert into public.offerings (id, course_id, term_id, professor_id) values
  ('44444444-0000-4000-8000-000000000001', '33333333-0000-4000-8000-000000000001', '22222222-0000-4000-8000-000000000001', :'pr1'),
  ('44444444-0000-4000-8000-000000000002', '33333333-0000-4000-8000-000000000002', '22222222-0000-4000-8000-000000000001', :'pr2');
insert into public.student_records (student_id, student_no, program_id) values (:'st1', 'S1', '11111111-0000-4000-8000-000000000001'), (:'st2', 'S2', '11111111-0000-4000-8000-000000000002'), (:'st3', 'S3', '11111111-0000-4000-8000-000000000001');
insert into public.enrollments (student_id, offering_id) values (:'st1', '44444444-0000-4000-8000-000000000001'), (:'st2', '44444444-0000-4000-8000-000000000002');

-- office posts
select set_config('request.jwt.claims', json_build_object('sub', :'ad')::text, true) as _ \gset
set local role authenticated;
do $$ begin
  insert into public.announcements (title, body, audience) values ('To all', 'b', 'all'), ('Students', 'b', 'students'), ('Professors', 'b', 'professors');
  insert into public.announcements (title, body, audience, program_id) values ('Program PRG', 'b', 'program', '11111111-0000-4000-8000-000000000001');
  insert into public.announcements (title, body, audience, offering_id) values ('Offering 1', 'b', 'offering', '44444444-0000-4000-8000-000000000001');
  insert into public.announcements (title, body, audience, published_at) values ('Scheduled', 'b', 'all', now() + interval '3 days');
  assert tst.err($q$insert into public.announcements (title, body, audience) values ('bad', 'b', 'program')$q$) = '23514', 'program notice needs a program';
  insert into public.events (title, kind, starts_at, audience) values ('Term starts', 'academic', now() + interval '1 day', 'all');
  assert (select count(*) from public.announcements) = 6, 'office sees all incl. scheduled';
end $$;
reset role;

-- professor 1 posts only to own offering
select set_config('request.jwt.claims', json_build_object('sub', :'pr1')::text, true) as _ \gset
set local role authenticated;
do $$ begin
  assert tst.err($q$insert into public.announcements (title, body, audience) values ('x', 'b', 'all')$q$) = '42501', 'professor cannot post to everyone';
  assert tst.err($q$insert into public.announcements (title, body, audience, offering_id) values ('x', 'b', 'offering', '44444444-0000-4000-8000-000000000002')$q$) = '42501', 'not another professor''s course';
  insert into public.announcements (title, body, audience, offering_id) values ('Class note', 'b', 'offering', '44444444-0000-4000-8000-000000000001');
  insert into public.events (title, kind, starts_at, audience, offering_id) values ('Review session', 'other', now() + interval '2 days', 'offering', '44444444-0000-4000-8000-000000000001');
  assert (select count(*) from public.announcements) = 4, 'professor sees: all, professors, offering 1 (office), own class note';
  assert tst.n($q$update public.announcements set title = 'hijack' where title = 'To all'$q$) = 0, 'cannot edit the office''s notice';
  assert tst.n($q$update public.announcements set title = 'Class note 2' where title = 'Class note'$q$) = 1, 'edit own';
  assert tst.err($q$insert into public.announcements (title, body, audience, created_by) values ('forged', 'b', 'all', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa')$q$) = '42501', 'cannot sign as the office';
end $$;
reset role;

-- students see exactly their audiences
select set_config('request.jwt.claims', json_build_object('sub', :'st1')::text, true) as _ \gset
set local role authenticated;
do $$ begin
  assert (select array_agg(title order by title) from public.announcements) = array['Class note 2', 'Offering 1', 'Program PRG', 'Students', 'To all'], 'st1: all, students, own program, own offering — no scheduled, no professors';
  assert (select count(*) from public.events) = 2, 'st1: term start + review session';
  assert tst.err($q$insert into public.announcements (title, body, audience) values ('x', 'b', 'all')$q$) = '42501', 'students cannot post';
  insert into public.announcement_reads (announcement_id) select id from public.announcements where title = 'To all';
  assert (select count(*) from public.announcement_reads) = 1, 'read receipt';
end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', :'st2')::text, true) as _ \gset
set local role authenticated;
do $$ begin
  assert (select array_agg(title order by title) from public.announcements) = array['Students', 'To all'], 'st2: other program, other course';
  assert (select count(*) from public.announcement_reads) = 0, 'cannot see others'' receipts';
end $$;
reset role;

-- messages
select set_config('request.jwt.claims', json_build_object('sub', :'st1')::text, true) as _ \gset
set local role authenticated;
do $$ declare m uuid; begin
  assert (select count(*) from public.message_contacts()) = 2, 'st1 may write to the office and own professor';
  assert not exists (select 1 from public.message_contacts() where id in ('b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2', 'dddddddd-dddd-4ddd-8ddd-dddddddddddd')), 'not another professor, not a classmate';
  m := public.send_message('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', ' Question ', ' About week 2 ');
  assert tst.err($q$select public.send_message('b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2', 's', 'b')$q$) = '42501', 'not another professor';
  assert tst.err($q$select public.send_message('dddddddd-dddd-4ddd-8ddd-dddddddddddd', 's', 'b')$q$) = '42501', 'not a classmate';
  assert tst.err($q$insert into public.messages (sender_id, recipient_id, subject, body) values ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 's', 'b')$q$) = '42501', 'no direct inserts';
  assert tst.err($q$select public.send_message('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '  ', 'b')$q$) = '23514', 'subject required';
  assert (select subject from public.messages where id = m) = 'Question', 'trimmed';
end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', :'pr1')::text, true) as _ \gset
set local role authenticated;
do $$ declare m uuid; begin
  assert (select count(*) from public.messages) = 1, 'professor reads what was sent to them';
  m := (select id from public.messages limit 1);
  perform public.mark_message_read(m); assert (select read_at from public.messages where id = m) is not null, 'marked read';
  assert (select count(*) from public.message_contacts()) = 2, 'professor 1: the office and st1';
  perform public.send_message('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'Re: Question', 'See slides');
  assert tst.err($q$select public.send_message('dddddddd-dddd-4ddd-8ddd-dddddddddddd', 's', 'b')$q$) = '42501', 'not a student of another course';
end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', :'pr2')::text, true) as _ \gset
set local role authenticated;
do $$ begin assert (select count(*) from public.messages) = 0, 'other professor reads nothing'; end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', :'st3')::text, true) as _ \gset
set local role authenticated;
do $$ begin assert (select count(*) from public.messages) = 0 and (select count(*) from public.message_contacts()) = 1, 'a student with no professor can still reach the office'; end $$;
reset role;

-- certificate requests
select set_config('request.jwt.claims', json_build_object('sub', :'st1')::text, true) as _ \gset
set local role authenticated;
do $$ declare r uuid; begin
  r := public.request_document('transcript', 'for a visa');
  assert tst.err($q$select public.request_document('transcript')$q$) = 'GW301', 'one open request per kind';
  assert tst.err($q$select public.request_document('diploma')$q$) = '22023', 'unknown kind';
  assert tst.err($q$update public.doc_requests set status = 'issued'$q$) = '42501', 'no direct updates';
  assert tst.err($q$select public.handle_document_request((select id from public.doc_requests limit 1), 'processing')$q$) = '42501', 'only the office handles';
  assert (select count(*) from public.doc_requests) = 1, 'own request';
end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', :'st2')::text, true) as _ \gset
set local role authenticated;
do $$ begin assert (select count(*) from public.doc_requests) = 0, 'not a classmate''s request'; end $$;
reset role;
insert into storage.objects (bucket_id, name) values ('documents', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc/transcript.pdf'), ('documents', 'dddddddd-dddd-4ddd-8ddd-dddddddddddd/other.pdf');
select set_config('request.jwt.claims', json_build_object('sub', :'ad')::text, true) as _ \gset
set local role authenticated;
do $$ declare r uuid := (select id from public.doc_requests limit 1); begin
  perform public.handle_document_request(r, 'processing');
  assert tst.err(format($q$select public.handle_document_request(%L, 'issued', 'dddddddd-dddd-4ddd-8ddd-dddddddddddd/other.pdf')$q$, r)) = '22023', 'file must be in the student''s folder';
  assert tst.err(format($q$select public.handle_document_request(%L, 'issued', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc/missing.pdf')$q$, r)) = '22023', 'file must exist';
  assert tst.err(format($q$select public.handle_document_request(%L, 'rejected')$q$, r)) = '22023', 'rejection needs a reason';
  perform public.handle_document_request(r, 'issued', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc/transcript.pdf');
  assert tst.err(format($q$select public.handle_document_request(%L, 'processing')$q$, r)) = '22023', 'closed is closed';
  assert tst.err($q$select public.request_document('enrollment')$q$) = '42501', 'the office is not a student';
end $$;
reset role;
-- the student can download only an issued file in their own folder
select set_config('request.jwt.claims', json_build_object('sub', :'st1')::text, true) as _ \gset
set local role authenticated;
do $$ begin
  assert (select count(*) from storage.objects where bucket_id = 'documents') = 1, 'student sees only own folder';
  assert (select status from public.doc_requests limit 1) = 'issued', 'student sees the result';
  assert tst.err($q$insert into storage.objects (bucket_id, name) values ('documents', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc/forged.pdf')$q$) = '42501', 'student cannot upload documents';
end $$;
reset role;

rollback;
\echo phase 8a RLS tests passed
