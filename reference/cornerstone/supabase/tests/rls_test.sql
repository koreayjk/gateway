-- Row Level Security tests: sign in as each role and check what it can read and write.
-- Run after supabase_stub.sql + the migration + seed.sql (see supabase/tests/run.sh).
-- Everything happens in one transaction and is rolled back.
\set ON_ERROR_STOP on
begin;

-- helpers (owned by the test runner, callable by the API roles)
create schema tst;
grant usage on schema tst to anon, authenticated;
-- run a statement; return its SQLSTATE, or 'ok'
create function tst.err(q text) returns text language plpgsql as $$
begin execute q; return 'ok'; exception when others then return sqlstate; end $$;
-- run a statement; return how many rows it changed
create function tst.n(q text) returns int language plpgsql as $$
declare c int; begin execute q; get diagnostics c = row_count; return c; end $$;
grant execute on all functions in schema tst to anon, authenticated;

-- ids from seed.sql
\set kim     '11111111-1111-4111-8111-111111111111'
\set park    '22222222-2222-4222-8222-222222222222'
\set taylor  '33333333-3333-4333-8333-333333333333'
\set allen   '44444444-4444-4444-8444-444444444444'
\set office  '55555555-5555-4555-8555-555555555555'

-- ======================================================== parent (Kim: Grace Gr.10 intl, Joshua Gr.4)
select set_config('request.jwt.claims', json_build_object('sub', :'kim')::text, true) as _ \gset
set local role authenticated;
do $$ begin
  assert (select count(*) from public.students) = 2, 'kim sees only her 2 children';
  assert not exists (select 1 from public.students where first_name = 'Daniel'), 'kim cannot see another family''s child';
  assert (select count(*) from public.guardians) = 2, 'kim sees her own guardian links';
  assert (select count(*) from public.classes) = 2, 'kim sees her children''s classes';
  -- all + upper (Grace) + intl (Grace) + Grade 4 class notice (Joshua)
  assert (select count(*) from public.announcements) = 4, 'kim sees all/upper/intl/class notices for her children';
  assert (select count(*) from public.grades) = 2, 'kim sees only Grace''s grades';
  assert (select count(*) from public.attendance) = 2, 'kim sees her children''s attendance';
  assert (select count(*) from public.doc_requests) = 1, 'kim sees her request';
  assert (select count(*) from public.events) = 3, 'kim sees the public calendar and members-only dates';
  assert tst.err($q$insert into public.events (title, starts_on) values ('Day off', '2027-02-01')$q$) = '42501', 'parents cannot add dates';
  assert (select count(*) from public.profiles) = 4, 'kim sees herself + staff, not other parents';
  assert not exists (select 1 from public.profiles where full_name = 'The Park Family'), 'kim cannot see the Park family';
  assert (select count(*) from public.threads) = 1 and (select count(*) from public.messages) = 1, 'kim sees her thread';
  assert (select count(*) from storage.objects) = 1, 'kim can read only her child''s document file';

  assert tst.err($q$insert into public.doc_requests (student_id, requested_by, type) values ('a0000000-0000-4000-8000-000000000001', '11111111-1111-4111-8111-111111111111', 'transcript')$q$) = 'ok', 'kim can request a document for Grace';
  assert tst.err($q$insert into public.doc_requests (student_id, requested_by, type) values ('a0000000-0000-4000-8000-000000000003', '11111111-1111-4111-8111-111111111111', 'transcript')$q$) = '42501', 'kim cannot request for another child';
  assert tst.err($q$insert into public.doc_requests (student_id, requested_by, type, status, file_path) values ('a0000000-0000-4000-8000-000000000001', '11111111-1111-4111-8111-111111111111', 'transcript', 'ready', 'x.pdf')$q$) = '42501', 'kim cannot create an already-issued request';
  assert tst.n($q$update public.doc_requests set status = 'in_review'$q$) = 0, 'kim cannot move a request forward';
  assert tst.err($q$insert into public.grades (student_id, class_id, term, label, score) values ('a0000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000001', 'Fall 2026', 'Self-graded', 100)$q$) = '42501', 'kim cannot write grades';
  assert tst.n($q$update public.profiles set lang = 'en' where id = '11111111-1111-4111-8111-111111111111'$q$) = 1, 'kim can change her language';
  assert tst.err($q$update public.profiles set role = 'admin' where id = '11111111-1111-4111-8111-111111111111'$q$) = '42501', 'kim cannot make herself admin';
  assert tst.err($q$insert into public.messages (thread_id, sender_id, body) values ('d0000000-0000-4000-8000-000000000001', '11111111-1111-4111-8111-111111111111', 'Yes, please!')$q$) = 'ok', 'kim can reply in her thread';
  assert tst.err($q$insert into public.messages (thread_id, sender_id, body) values ('d0000000-0000-4000-8000-000000000001', '33333333-3333-4333-8333-333333333333', 'spoofed')$q$) = '42501', 'kim cannot send as the teacher';
  assert tst.n($q$update public.messages set read_at = now() where sender_id = '33333333-3333-4333-8333-333333333333'$q$) = 1, 'kim can mark the teacher''s message read';
  assert tst.n($q$update public.messages set read_at = now() where sender_id = '11111111-1111-4111-8111-111111111111'$q$) = 0, 'kim cannot mark her own message read';
  assert tst.err($q$insert into public.announcement_reads (announcement_id, user_id) values ('b0000000-0000-4000-8000-000000000003', '11111111-1111-4111-8111-111111111111')$q$) = 'ok', 'kim can mark a visible notice read';
  assert tst.err($q$insert into public.announcements (author_id, title, body, audience, category) values ('11111111-1111-4111-8111-111111111111', 'x', 'y', 'all', 'event')$q$) = '42501', 'parents cannot post notices';
end $$;
reset role;

-- ======================================================== parent (Park: Daniel Gr.10, not international)
select set_config('request.jwt.claims', json_build_object('sub', :'park')::text, true) as _ \gset
set local role authenticated;
do $$ begin
  assert (select count(*) from public.students) = 1, 'park sees only Daniel';
  assert (select count(*) from public.announcements) = 2, 'park sees all + upper only (no intl, no Grade 4 class notice)';
  assert (select count(*) from public.threads) = 0 and (select count(*) from public.messages) = 0, 'park cannot see the Kims'' thread';
  assert (select count(*) from public.doc_requests) = 0, 'park cannot see the Kims'' request';
  assert (select count(*) from storage.objects) = 1, 'park reads only Daniel''s file';
  assert tst.err($q$insert into public.threads (student_id, parent_id, teacher_id) values ('a0000000-0000-4000-8000-000000000001', '22222222-2222-4222-8222-222222222222', '33333333-3333-4333-8333-333333333333')$q$) = '42501', 'park cannot open a thread about Grace';
  assert tst.err($q$insert into public.threads (student_id, parent_id, teacher_id) values ('a0000000-0000-4000-8000-000000000003', '22222222-2222-4222-8222-222222222222', '33333333-3333-4333-8333-333333333333')$q$) = 'ok', 'park can open a thread with a teacher about Daniel';
end $$;
reset role;

-- ======================================================== teacher (Taylor: English II with Grace + Daniel)
select set_config('request.jwt.claims', json_build_object('sub', :'taylor')::text, true) as _ \gset
set local role authenticated;
do $$ begin
  assert (select count(*) from public.students) = 2, 'taylor sees her 2 students';
  assert not exists (select 1 from public.students where first_name = 'Joshua'), 'taylor cannot see a student outside her classes';
  assert (select count(*) from public.grades) = 3, 'taylor sees her class''s grades';
  assert (select count(*) from public.announcements) = 4, 'staff see every notice';
  assert (select count(*) from public.profiles) = 5, 'taylor sees staff + parents of her students';
  -- the Kims' thread + the one Park opened above: only threads where she is the teacher
  assert (select count(*) from public.threads) = 2 and not exists (select 1 from public.threads where teacher_id <> '33333333-3333-4333-8333-333333333333'), 'taylor sees only her own threads';
  assert (select count(*) from public.doc_requests) = 0, 'document requests are for the office';
  assert (select count(*) from storage.objects) = 0, 'teachers cannot read issued documents';

  assert tst.err($q$insert into public.grades (student_id, class_id, term, label, score, letter) values ('a0000000-0000-4000-8000-000000000003', 'c0000000-0000-4000-8000-000000000001', 'Fall 2026', 'Unit 3 Test', 88, 'B+')$q$) = 'ok', 'taylor can grade her student';
  assert tst.err($q$insert into public.grades (student_id, class_id, term, label, score) values ('a0000000-0000-4000-8000-000000000002', 'c0000000-0000-4000-8000-000000000001', 'Fall 2026', 'Unit 3 Test', 88)$q$) = '42501', 'taylor cannot grade a student not in her class';
  assert tst.err($q$insert into public.grades (student_id, class_id, term, label, score) values ('a0000000-0000-4000-8000-000000000002', 'c0000000-0000-4000-8000-000000000002', 'Fall 2026', 'Spelling', 90)$q$) = '42501', 'taylor cannot write in another teacher''s class';
  assert tst.err($q$insert into public.grades (student_id, class_id, term, label, score) values ('a0000000-0000-4000-8000-000000000003', 'c0000000-0000-4000-8000-000000000001', 'Fall 2026', 'Quiz', 140)$q$) = '23514', 'scores must be 0-100';
  assert tst.n($q$update public.grades set score = 70 where label = 'Unit 3 Test' and student_id = 'a0000000-0000-4000-8000-000000000001'$q$) = 1, 'taylor can change a grade';
  assert tst.err($q$insert into public.attendance (student_id, date, status, recorded_by) values ('a0000000-0000-4000-8000-000000000003', '2026-11-21', 'absent', '33333333-3333-4333-8333-333333333333')$q$) = 'ok', 'taylor can take attendance';
  assert tst.err($q$insert into public.attendance (student_id, date, status, recorded_by) values ('a0000000-0000-4000-8000-000000000002', '2026-11-21', 'absent', '33333333-3333-4333-8333-333333333333')$q$) = '42501', 'taylor cannot take attendance for another class';
  assert tst.err($q$insert into public.announcements (author_id, title, body, audience, class_id, category) values ('33333333-3333-4333-8333-333333333333', 'x', 'y', 'class', 'c0000000-0000-4000-8000-000000000002', 'event')$q$) = '42501', 'taylor cannot post to another teacher''s class';
  assert tst.err($q$insert into public.announcements (author_id, title, body, audience, class_id, category) values ('33333333-3333-4333-8333-333333333333', 'Essay due', 'Friday', 'class', 'c0000000-0000-4000-8000-000000000001', 'academics')$q$) = 'ok', 'taylor can post to her class';
  assert tst.err($q$insert into public.announcements (author_id, title, body, audience, category) values ('55555555-5555-4555-8555-555555555555', 'x', 'y', 'all', 'event')$q$) = '42501', 'taylor cannot post as someone else';
  assert tst.n($q$update public.doc_requests set status = 'in_review'$q$) = 0, 'taylor cannot process requests';
end $$;
reset role;

-- ======================================================== teacher (Allen: Grade 4 with Joshua)
select set_config('request.jwt.claims', json_build_object('sub', :'allen')::text, true) as _ \gset
set local role authenticated;
do $$ begin
  assert (select count(*) from public.students) = 1, 'allen sees Joshua only';
  assert (select count(*) from public.threads) = 0, 'allen sees no other teacher''s threads';
  assert (select count(*) from public.grades) = 0, 'allen sees no English II grades';
end $$;
reset role;

-- ======================================================== admin (Front Office)
select set_config('request.jwt.claims', json_build_object('sub', :'office')::text, true) as _ \gset
set local role authenticated;
do $$ begin
  assert (select count(*) from public.students) = 3, 'office sees every student';
  assert (select count(*) from public.doc_requests) >= 1, 'office sees requests';
  assert (select count(*) from storage.objects) = 2, 'office reads every document';
  assert tst.n($q$update public.doc_requests set status = 'in_review' where id = 'e0000000-0000-4000-8000-000000000001'$q$) = 1, 'office starts the review';
  assert tst.err($q$update public.doc_requests set status = 'ready' where id = 'e0000000-0000-4000-8000-000000000001'$q$) = 'P0001', 'a digital document needs its file before Ready';
  assert tst.err($q$update public.doc_requests set status = 'rejected' where id = 'e0000000-0000-4000-8000-000000000001'$q$) = '23514', 'a rejection needs a reason';
  assert tst.err($q$update public.doc_requests set status = 'ready', file_path = 'a0000000-0000-4000-8000-000000000001/e0000000-0000-4000-8000-000000000001.pdf' where id = 'e0000000-0000-4000-8000-000000000001'$q$) = 'ok', 'office issues the document';
  assert tst.err($q$update public.doc_requests set status = 'submitted' where id = 'e0000000-0000-4000-8000-000000000001'$q$) = 'P0001', 'status cannot go backwards';
  assert tst.err($q$insert into storage.objects (bucket_id, name) values ('documents', 'a0000000-0000-4000-8000-000000000002/new.pdf')$q$) = 'ok', 'office uploads documents';
  assert tst.err($q$update public.profiles set role = 'teacher' where id = '22222222-2222-4222-8222-222222222222'$q$) = '42501', 'role changes go through the service role (Edge Function), not the browser';
  assert tst.err($q$insert into public.students (first_name, last_name, grade, division) values ('New', 'Student', 1, 'lower')$q$) = 'ok', 'office enrols students';
  -- the office keeps the school calendar
  assert (select count(*) from public.events) = 3, 'office sees every date, including members-only ones';
  assert tst.err($q$insert into public.events (title, starts_on, ends_on, kind) values ('Winter storm closure', '2027-01-20', '2027-01-21', 'off')$q$) = 'ok', 'office adds a date';
  assert tst.n($q$update public.events set note = 'Make-up day TBA' where title = 'Winter storm closure'$q$) = 1, 'office edits a date';
  assert tst.err($q$insert into public.events (title, starts_on, ends_on) values ('Backwards', '2027-01-20', '2027-01-19')$q$) = '23514', 'a range cannot end before it starts';
  assert tst.n($q$delete from public.events where title = 'Winter storm closure'$q$) = 1, 'office deletes a date';
end $$;
reset role;

-- a parent may not upload into the private bucket
select set_config('request.jwt.claims', json_build_object('sub', :'kim')::text, true) as _ \gset
set local role authenticated;
do $$ begin
  assert tst.err($q$insert into storage.objects (bucket_id, name) values ('documents', 'a0000000-0000-4000-8000-000000000001/forged.pdf')$q$) = '42501', 'parents cannot upload documents';
end $$;
reset role;

-- ======================================================== anonymous (not signed in)
select set_config('request.jwt.claims', '', true) as _ \gset
set local role anon;
do $$ begin
  assert tst.err('select * from public.students') = '42501', 'anonymous cannot read students';
  assert tst.err('select * from public.announcements') = '42501', 'anonymous cannot read notices';
  -- the website reads the public school calendar without signing in
  assert (select count(*) from public.events) = 2, 'anonymous reads the public calendar';
  assert not exists (select 1 from public.events where not is_public), 'anonymous cannot see members-only dates';
  assert tst.err($q$insert into public.events (title, starts_on) values ('Fake holiday', '2027-02-01')$q$) = '42501', 'anonymous cannot add dates';
  assert tst.err($q$update public.events set title = 'Changed'$q$) = '42501', 'anonymous cannot change dates';
  assert tst.err($q$delete from public.events$q$) = '42501', 'anonymous cannot delete dates';
end $$;
reset role;

-- ======================================================== invitations create profiles
do $$ begin
  insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data)
  values ('66666666-6666-4666-8666-666666666666', 'new.teacher@example.com', '{"role":"teacher"}', '{"full_name":"New Teacher","lang":"es"}');
  assert (select role || '/' || lang from public.profiles where id = '66666666-6666-4666-8666-666666666666') = 'teacher/es', 'an invited user gets a profile with the invited role';
  -- a self-made role in user_metadata is ignored; without app_metadata there is no profile
  insert into auth.users (id, email, raw_user_meta_data)
  values ('77777777-7777-4777-8777-777777777777', 'signup@example.com', '{"role":"admin","full_name":"Sneaky"}');
  assert not exists (select 1 from public.profiles where id = '77777777-7777-4777-8777-777777777777'), 'a user without an invited role gets no profile';
end $$;
select set_config('request.jwt.claims', json_build_object('sub', '77777777-7777-4777-8777-777777777777')::text, true) as _ \gset
set local role authenticated;
do $$ begin
  assert (select count(*) from public.students) = 0, 'uninvited: no students';
  assert (select count(*) from public.announcements) = 0, 'uninvited: no notices, not even school-wide ones';
  assert (select count(*) from public.events) = 2, 'uninvited: only the public calendar, like the website';
  assert (select count(*) from public.profiles) = 0, 'uninvited: no staff names or emails';
  assert tst.err($q$insert into public.doc_requests (student_id, requested_by, type) values ('a0000000-0000-4000-8000-000000000001', '77777777-7777-4777-8777-777777777777', 'transcript')$q$) = '42501', 'uninvited: cannot request documents';
end $$;
reset role;

-- ======================================================== the real invite flow: user first, role second
do $$ begin
  -- inviteUserByEmail: user exists, no role yet -> no profile
  insert into auth.users (id, email, raw_user_meta_data) values ('88888888-8888-4888-8888-888888888888', 'invited.parent@example.com', '{"full_name":"Invited Parent","lang":"zh"}');
  assert not exists (select 1 from public.profiles where id = '88888888-8888-4888-8888-888888888888'), 'no profile before the role is set';
  -- Edge Function: updateUserById(app_metadata.role) -> profile appears
  update auth.users set raw_app_meta_data = '{"role":"parent"}' where id = '88888888-8888-4888-8888-888888888888';
  assert (select role || '/' || lang || '/' || full_name from public.profiles where id = '88888888-8888-4888-8888-888888888888') = 'parent/zh/Invited Parent', 'setting the role creates the profile';
  -- a later role change by the service role is mirrored
  update auth.users set raw_app_meta_data = '{"role":"teacher"}' where id = '88888888-8888-4888-8888-888888888888';
  assert (select role from public.profiles where id = '88888888-8888-4888-8888-888888888888') = 'teacher', 'role changes are mirrored to the profile';
  -- an unknown role is ignored
  update auth.users set raw_app_meta_data = '{"role":"superuser"}' where id = '88888888-8888-4888-8888-888888888888';
  assert (select role from public.profiles where id = '88888888-8888-4888-8888-888888888888') = 'teacher', 'unknown roles are ignored';
end $$;

-- ======================================================== the office's account list
update auth.users set last_sign_in_at = now() where id = '11111111-1111-4111-8111-111111111111';
select set_config('request.jwt.claims', json_build_object('sub', '55555555-5555-4555-8555-555555555555')::text, true) as _ \gset
set local role authenticated;
do $$ begin
  assert (select count(*) from public.account_list()) = (select count(*) from public.profiles), 'office: every account is listed';
  assert (select last_sign_in_at is not null from public.account_list() where email = 'kim.family@example.com'), 'office: sign-in time is shown';
  assert (select cardinality(students) from public.account_list() where email = 'kim.family@example.com') = 2, 'office: a parent lists their children';
end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', '11111111-1111-4111-8111-111111111111')::text, true) as _ \gset
set local role authenticated;
do $$ begin
  assert (select count(*) from public.account_list()) = 0, 'parent: the account list is empty';
end $$;
reset role;
set local role anon;
do $$ begin
  assert tst.err('select * from public.account_list()') = '42501', 'anon: cannot call the account list';
end $$;
reset role;

-- ======================================================== live messages: contacts and the other side's name
select set_config('request.jwt.claims', json_build_object('sub', '11111111-1111-4111-8111-111111111111')::text, true) as _ \gset
set local role authenticated;
do $$ begin
  assert (select count(*) from public.message_contacts()) = 4, 'parent: each child''s class teacher and the office';
  assert (select string_agg(person_name, ',' order by person_name) from public.message_contacts() where student_name = 'Joshua Kim') = 'Front Office,Mrs. Allen', 'parent: Joshua -> his teacher and the office';
end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', '44444444-4444-4444-8444-444444444444')::text, true) as _ \gset
set local role authenticated;
do $$ begin
  assert (select count(*) from public.message_contacts()) = 1 and (select person_name from public.message_contacts()) = 'The Kim Family', 'teacher: the parents of their own students only';
  assert not exists (select 1 from public.profiles where full_name = 'The Park Family'), 'teacher: no other parents before a conversation';
end $$;
reset role;
-- the Park family writes to Mrs. Allen, who does not teach Daniel
select set_config('request.jwt.claims', json_build_object('sub', '22222222-2222-4222-8222-222222222222')::text, true) as _ \gset
set local role authenticated;
insert into public.threads (id, student_id, parent_id, teacher_id) values ('d0000000-0000-4000-8000-0000000000aa', 'a0000000-0000-4000-8000-000000000003', '22222222-2222-4222-8222-222222222222', '44444444-4444-4444-8444-444444444444');
insert into public.messages (thread_id, sender_id, body) values ('d0000000-0000-4000-8000-0000000000aa', '22222222-2222-4222-8222-222222222222', 'Question about the field trip');
reset role;
select set_config('request.jwt.claims', json_build_object('sub', '44444444-4444-4444-8444-444444444444')::text, true) as _ \gset
set local role authenticated;
do $$ begin
  assert exists (select 1 from public.profiles where full_name = 'The Park Family'), 'teacher: sees the parent who wrote to them';
  assert (select first_name from public.students where id = 'a0000000-0000-4000-8000-000000000003') = 'Daniel', 'teacher: sees the student the conversation is about';
  assert (select count(*) from public.students) = 2, 'teacher: still no other students';
  assert (select count(*) from public.messages where thread_id = 'd0000000-0000-4000-8000-0000000000aa') = 1, 'teacher: reads the message';
end $$;
update public.messages set read_at = now() where thread_id = 'd0000000-0000-4000-8000-0000000000aa';
insert into public.messages (thread_id, sender_id, body) values ('d0000000-0000-4000-8000-0000000000aa', '44444444-4444-4444-8444-444444444444', 'Happy to help');
reset role;
select set_config('request.jwt.claims', json_build_object('sub', '55555555-5555-4555-8555-555555555555')::text, true) as _ \gset
set local role authenticated;
do $$ begin
  assert (select count(*) from public.message_contacts()) = 3, 'office: every parent, per child';
end $$;
reset role;
set local role anon;
do $$ begin
  assert tst.err('select * from public.message_contacts()') = '42501', 'anon: no contacts';
end $$;
reset role;

-- ======================================================== live gradebook and attendance
-- Mrs. Allen (Grade 4) adds an assignment for her class and takes attendance
select set_config('request.jwt.claims', json_build_object('sub', '44444444-4444-4444-8444-444444444444')::text, true) as _ \gset
set local role authenticated;
insert into public.grades (student_id, class_id, term, label, score, kind) values ('a0000000-0000-4000-8000-000000000002', 'c0000000-0000-4000-8000-000000000002', 'Fall 2026', 'Spelling quiz', 88, 'daily');
insert into public.attendance (student_id, date, status, recorded_by) values ('a0000000-0000-4000-8000-000000000002', '2026-12-07', 'absent', '44444444-4444-4444-8444-444444444444')
  on conflict (student_id, date) do update set status = excluded.status, recorded_by = excluded.recorded_by;
do $$ begin
  assert tst.err($q$insert into public.grades (student_id, class_id, term, label, score) values ('a0000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000001', 'Fall 2026', 'Sneaky', 100)$q$) = '42501', 'teacher: not in another teacher''s class';
  assert tst.err($q$insert into public.grades (student_id, class_id, term, label, score) values ('a0000000-0000-4000-8000-000000000003', 'c0000000-0000-4000-8000-000000000002', 'Fall 2026', 'Sneaky', 100)$q$) = '42501', 'teacher: only students enrolled in the class';
  assert tst.err($q$insert into public.grades (student_id, class_id, term, label, score, kind) values ('a0000000-0000-4000-8000-000000000002', 'c0000000-0000-4000-8000-000000000002', 'Fall 2026', 'Bad kind', 90, 'bonus')$q$) = '23514', 'grade kind is major or daily';
  assert tst.err($q$insert into public.attendance (student_id, date, status, recorded_by) values ('a0000000-0000-4000-8000-000000000003', '2026-12-07', 'absent', '44444444-4444-4444-8444-444444444444')$q$) = '42501', 'teacher: no attendance for students they do not teach';
end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', '11111111-1111-4111-8111-111111111111')::text, true) as _ \gset
set local role authenticated;
do $$ begin
  assert (select kind from public.grades where label = 'Spelling quiz') = 'daily', 'parent: reads the new grade and its kind';
  assert (select status from public.attendance where date = '2026-12-07') = 'absent', 'parent: reads today''s attendance';
  assert (select count(*) from public.classes) = 2, 'parent: sees their children''s classes';
  assert tst.n($q$update public.grades set score = 100 where label = 'Spelling quiz'$q$) = 0 and (select score from public.grades where label = 'Spelling quiz') = 88, 'parent: cannot change grades';
end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', '22222222-2222-4222-8222-222222222222')::text, true) as _ \gset
set local role authenticated;
do $$ begin
  assert not exists (select 1 from public.grades where label = 'Spelling quiz'), 'other parent: no grades of other children';
  assert not exists (select 1 from public.attendance where date = '2026-12-07'), 'other parent: no attendance of other children';
end $$;
reset role;
-- the office sets up a class and enrolls a student
select set_config('request.jwt.claims', json_build_object('sub', '55555555-5555-4555-8555-555555555555')::text, true) as _ \gset
set local role authenticated;
insert into public.classes (id, name, division, teacher_id) values ('c0000000-0000-4000-8000-0000000000aa', 'Bible 10', 'upper', '44444444-4444-4444-8444-444444444444');
insert into public.enrollments (student_id, class_id) values ('a0000000-0000-4000-8000-000000000003', 'c0000000-0000-4000-8000-0000000000aa');
reset role;
select set_config('request.jwt.claims', json_build_object('sub', '44444444-4444-4444-8444-444444444444')::text, true) as _ \gset
set local role authenticated;
do $$ begin
  assert exists (select 1 from public.students where first_name = 'Daniel'), 'teacher: sees a student once enrolled in their class';
  assert tst.err($q$insert into public.classes (name, division) values ('Teacher class', 'upper')$q$) = '42501', 'teacher: only the office creates classes';
end $$;
reset role;

-- ======================================================== tuition & billing
-- the office sets up the Kim children and Daniel Park, records a payment and an extra charge
select set_config('request.jwt.claims', json_build_object('sub', '55555555-5555-4555-8555-555555555555')::text, true) as _ \gset
set local role authenticated;
insert into public.billing_settings (school_year, cfg) values (2026, '{"dueDay": 7}');
insert into public.tuition_accounts (student_id, school_year, plan, schedule) values
  ('a0000000-0000-4000-8000-000000000001', 2026, 'I', 'm10'),
  ('a0000000-0000-4000-8000-000000000002', 2026, 'I', 'm10'),
  ('a0000000-0000-4000-8000-000000000003', 2026, 'I', 'year');
insert into public.payments (student_id, school_year, paid_on, amount, method) values
  ('a0000000-0000-4000-8000-000000000001', 2026, '2026-08-07', 984.21, 'draft'),
  ('a0000000-0000-4000-8000-000000000003', 2026, '2026-08-01', 9350.02, 'check');
insert into public.tuition_charges (student_id, school_year, kind, charged_on, amount, note) values
  ('a0000000-0000-4000-8000-000000000002', 2026, 'ec', '2026-09-10', 15, '2 hours');
update public.tuition_accounts set discounts = '[{"kind":"pct","value":10,"note":"Scholarship"}]' where student_id = 'a0000000-0000-4000-8000-000000000003';
do $$ begin
  assert (select created_by from public.payments where amount = 984.21) = '55555555-5555-4555-8555-555555555555', 'payment records who entered it';
  assert tst.err($q$insert into public.payments (student_id, school_year, paid_on, amount, method) values ('a0000000-0000-4000-8000-000000000001', 2026, '2026-09-07', 0, 'draft')$q$) = '23514', 'payment amount is positive';
  assert tst.err($q$insert into public.tuition_accounts (student_id, school_year, plan, schedule) values ('a0000000-0000-4000-8000-000000000001', 2027, 'IV', 'm10')$q$) = '23514', 'plan is I, II or III';
  assert tst.err($q$insert into public.tuition_charges (student_id, school_year, kind, charged_on, amount) values ('a0000000-0000-4000-8000-000000000001', 2026, 'pizza', '2026-09-01', 5)$q$) = '23514', 'charge kind is a preset';
end $$;
reset role;
-- a parent reads only their own children's billing and cannot change it
select set_config('request.jwt.claims', json_build_object('sub', '11111111-1111-4111-8111-111111111111')::text, true) as _ \gset
set local role authenticated;
do $$ begin
  assert (select count(*) from public.tuition_accounts) = 2, 'parent: both children''s accounts';
  assert (select count(*) from public.payments) = 1, 'parent: only their payments';
  assert (select count(*) from public.tuition_charges) = 1, 'parent: their child''s extra charge';
  assert (select count(*) from public.billing_settings) = 1, 'parent: reads the rate table';
  assert tst.err($q$insert into public.payments (student_id, school_year, paid_on, amount, method) values ('a0000000-0000-4000-8000-000000000001', 2026, '2026-09-07', 5000, 'cash')$q$) = '42501', 'parent: cannot record a payment';
  assert tst.n($q$update public.tuition_accounts set plan = 'III'$q$) = 0, 'parent: cannot change the plan';
  assert tst.n($q$delete from public.tuition_charges$q$) = 0, 'parent: cannot delete a charge';
  assert tst.n($q$update public.billing_settings set cfg = '{}'$q$) = 0, 'parent: cannot change rates';
end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', '22222222-2222-4222-8222-222222222222')::text, true) as _ \gset
set local role authenticated;
do $$ begin
  assert (select count(*) from public.tuition_accounts) = 1 and (select discounts->0->>'note' from public.tuition_accounts) = 'Scholarship', 'other parent: only Daniel, with his discount';
  assert (select sum(amount) from public.payments) = 9350.02, 'other parent: only Daniel''s payment';
  assert not exists (select 1 from public.tuition_charges), 'other parent: no charges of other children';
end $$;
reset role;
-- teachers see no billing at all
select set_config('request.jwt.claims', json_build_object('sub', '44444444-4444-4444-8444-444444444444')::text, true) as _ \gset
set local role authenticated;
do $$ begin
  assert not exists (select 1 from public.tuition_accounts) and not exists (select 1 from public.payments) and not exists (select 1 from public.tuition_charges), 'teacher: no billing';
  assert tst.n($q$update public.billing_settings set cfg = '{}'$q$) = 0, 'teacher: cannot change rates';
end $$;
reset role;
set local role anon;
do $$ begin
  assert tst.err('select * from public.payments') = '42501', 'anon: no payments';
  assert tst.err('select * from public.billing_settings') = '42501', 'anon: no rate table';
end $$;
reset role;

-- ======================================================== admissions (office only)
select set_config('request.jwt.claims', json_build_object('sub', '55555555-5555-4555-8555-555555555555')::text, true) as _ \gset
set local role authenticated;
insert into public.admissions (id, first_name, last_name, grade, guardian, email, lang) values
  ('ad000000-0000-4000-8000-000000000001', 'Test', 'Applicant', 2, 'Test Guardian', 'guardian@example.com', 'es');
update public.admissions set stage = 'trial', trial_day = 1, stage_on = '2026-12-01' where id = 'ad000000-0000-4000-8000-000000000001';
update public.admissions set checklist = '{app,rec}' where id = 'ad000000-0000-4000-8000-000000000001';
do $$ begin
  assert (select stage from public.admissions) = 'trial', 'office: moves an inquiry along';
  assert (select created_by from public.admissions) = '55555555-5555-4555-8555-555555555555', 'admission records who added it';
  assert tst.err($q$update public.admissions set stage = 'maybe'$q$) = '23514', 'stage is one of the pipeline steps';
  assert tst.err($q$update public.admissions set trial_day = 4$q$) = '23514', 'the free trial has three days';
  assert tst.err($q$update public.admissions set checklist = '{app,pizza}'$q$) = '23514', 'checklist items are known codes';
end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', '11111111-1111-4111-8111-111111111111')::text, true) as _ \gset
set local role authenticated;
do $$ begin
  assert not exists (select 1 from public.admissions), 'parent: no admissions';
  assert tst.err($q$insert into public.admissions (first_name, last_name, grade, guardian) values ('X', 'Y', 1, 'Z')$q$) = '42501', 'parent: cannot add an inquiry';
end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', '44444444-4444-4444-8444-444444444444')::text, true) as _ \gset
set local role authenticated;
do $$ begin
  assert not exists (select 1 from public.admissions), 'teacher: no admissions';
  assert tst.n($q$update public.admissions set stage = 'declined'$q$) = 0, 'teacher: cannot change admissions';
end $$;
reset role;
set local role anon;
do $$ begin
  assert tst.err('select * from public.admissions') = '42501', 'anon: no admissions';
end $$;
reset role;

-- ======================================================== student records (office only: health notes)
select set_config('request.jwt.claims', json_build_object('sub', '55555555-5555-4555-8555-555555555555')::text, true) as _ \gset
set local role authenticated;
insert into public.student_records (student_id, phone, pickup, health, checklist) values
  ('a0000000-0000-4000-8000-000000000002', '(000) 000-0000', 'Demo Parent', 'Demo allergy note', '{app,imm}');
do $$ begin
  assert (select health from public.student_records) = 'Demo allergy note', 'office: reads the record';
  assert tst.err($q$update public.student_records set checklist = '{app,nope}'$q$) = '23514', 'checklist items are known codes';
end $$;
reset role;
-- the child's own parent and the child's teacher still cannot read health notes
select set_config('request.jwt.claims', json_build_object('sub', '11111111-1111-4111-8111-111111111111')::text, true) as _ \gset
set local role authenticated;
do $$ begin
  assert not exists (select 1 from public.student_records), 'parent: no office records';
  assert tst.err($q$insert into public.student_records (student_id) values ('a0000000-0000-4000-8000-000000000001')$q$) = '42501', 'parent: cannot write records';
end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', '44444444-4444-4444-8444-444444444444')::text, true) as _ \gset
set local role authenticated;
do $$ begin
  assert not exists (select 1 from public.student_records), 'teacher: no health notes, even for their own student';
  assert tst.n($q$update public.student_records set health = null$q$) = 0, 'teacher: cannot change records';
end $$;
reset role;
set local role anon;
do $$ begin
  assert tst.err('select * from public.student_records') = '42501', 'anon: no records';
end $$;
reset role;

-- ======================================================== online applications (Edge Function submits; office reads)
-- the submit-application function inserts with the service role (bypasses RLS, like this owner session)
insert into public.applications (lang, answers) values ('ko', $j${
  "stu": [{"first": "Test", "last": "Applicant", "grade": "3", "dob": "2018-03-04", "program": "full"},
          {"first": "Demo", "last": "Sibling", "grade": "K", "dob": "2021-01-02", "program": "core"}],
  "moName": "Demo Mother", "cell": "(000) 000-0001", "email": "Family@Example.com"}$j$);
do $$ begin
  assert tst.err($q$insert into public.applications (answers) values ('{"stu": [{"first": "A", "last": "B", "grade": "2"}], "routing": "123456789"}')$q$) = '23514', 'bank numbers are refused';
  assert tst.err($q$insert into public.applications (answers) values ('{"stu": []}')$q$) = '23514', 'an application names a student';
  assert tst.err($q$insert into public.applications (answers) values ('{"stu": [{"first": "A", "last": "B", "grade": "13"}]}')$q$) = '23514', 'grade must be K-12';
end $$;
set local role anon;
do $$ begin
  assert tst.err('select * from public.applications') = '42501', 'anon: cannot read applications';
  assert tst.err($q$insert into public.applications (answers) values ('{"stu": [{"first": "A", "last": "B", "grade": "2"}]}')$q$) = '42501', 'anon: no direct insert (captcha in the Edge Function)';
  assert tst.err($q$update public.admissions set stage = 'enrolled'$q$) = '42501', 'anon: cannot touch the board';
end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', '11111111-1111-4111-8111-111111111111')::text, true) as _ \gset
set local role authenticated;
do $$ begin
  assert not exists (select 1 from public.applications), 'parent: cannot read applications';
  assert tst.err($q$insert into public.applications (answers) values ('{"stu": [{"first": "A", "last": "B", "grade": "2"}]}')$q$) = '42501', 'signed in: no direct insert either';
end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', '44444444-4444-4444-8444-444444444444')::text, true) as _ \gset
set local role authenticated;
do $$ begin
  assert not exists (select 1 from public.applications), 'teacher: cannot read applications';
  assert tst.n('delete from public.applications') = 0, 'teacher: cannot delete applications';
end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', '55555555-5555-4555-8555-555555555555')::text, true) as _ \gset
set local role authenticated;
do $$
declare app uuid := (select id from public.applications);
begin
  assert (select count(*) from public.applications) = 1, 'office: reads the application';
  assert (select count(*) from public.admissions where application_id = app) = 2, 'one card per student';
  -- the open trial card with the same name moved to "applied" instead of a duplicate
  assert (select count(*) from public.admissions where first_name = 'Test' and last_name = 'Applicant') = 1, 'matches the open card';
  assert (select stage || ':' || app_index || ':' || array_to_string(checklist, ',') from public.admissions where first_name = 'Test')
    in ('applied:0:app,rec', 'applied:0:rec,app'), 'matched card: applied, keeps its checklist';
  assert (select guardian from public.admissions where first_name = 'Test') = 'Test Guardian', 'matched card keeps its guardian';
  assert (select row(grade, guardian, phone, email, lang, stage, app_index)::text from public.admissions where first_name = 'Demo')
    = '(0,"Demo Mother","(000) 000-0001",family@example.com,ko,applied,1)', 'new card from the application';
  assert (select created_by from public.admissions where first_name = 'Demo') is null, 'submitted by the family, not staff';
end $$;
reset role;

-- ======================================================== I-20 documents (parent linked before enrollment)
insert into public.applications (lang, answers) values ('en', '{"stu": [{"first": "Intl", "last": "Applicant", "grade": "9"}], "intl": true}');
insert into public.admissions (id, first_name, last_name, grade, guardian, stage, i20, parent_id)
  values ('e2000000-0000-4000-8000-000000000001', 'Visa', 'Student', 10, 'Kim', 'applied', true, '11111111-1111-4111-8111-111111111111'),
         ('e2000000-0000-4000-8000-000000000002', 'Other', 'Family', 8, 'Someone', 'applied', true, null);
do $$ begin
  assert (select i20 from public.admissions where first_name = 'Intl'), 'the application''s I-20 answer marks the card';
end $$;
select set_config('request.jwt.claims', json_build_object('sub', '11111111-1111-4111-8111-111111111111')::text, true) as _ \gset
set local role authenticated;
do $$ begin
  assert (select count(*) from public.my_i20()) = 1 and (select first_name from public.my_i20()) = 'Visa', 'kim lists her I-20 admission';
  assert not exists (select 1 from public.admissions), 'kim still cannot read the admissions board';
  assert tst.err($q$insert into storage.objects (bucket_id, name) values ('i20', 'e2000000-0000-4000-8000-000000000001/passport-1.pdf')$q$) = 'ok', 'kim uploads a file to her folder';
  assert tst.err($q$insert into storage.objects (bucket_id, name) values ('i20', 'e2000000-0000-4000-8000-000000000002/passport-1.pdf')$q$) = '42501', 'kim cannot upload to another family''s folder';
  assert tst.err($q$insert into public.i20_docs (admission_id, item, file_path, file_name, status) values ('e2000000-0000-4000-8000-000000000001', 'passport', 'e2000000-0000-4000-8000-000000000001/passport-1.pdf', 'passport.pdf', 'accepted')$q$) = 'ok', 'kim records the upload';
  assert (select status from public.i20_docs) = 'uploaded', 'a family cannot mark its own file accepted';
  assert tst.err($q$insert into public.i20_docs (admission_id, item, file_path, file_name) values ('e2000000-0000-4000-8000-000000000002', 'passport', 'e2000000-0000-4000-8000-000000000002/x.pdf', 'x.pdf')$q$) = '42501', 'kim cannot add to another admission';
  assert tst.err($q$insert into public.i20_docs (admission_id, item, file_path, file_name) values ('e2000000-0000-4000-8000-000000000001', 'funds', 'e2000000-0000-4000-8000-000000000002/x.pdf', 'x.pdf')$q$) = '23514', 'the file must sit in the admission''s folder';
end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', '22222222-2222-4222-8222-222222222222')::text, true) as _ \gset
set local role authenticated;
do $$ begin
  assert not exists (select 1 from public.i20_docs), 'park cannot see kim''s I-20 documents';
  assert not exists (select 1 from public.my_i20()), 'park has no I-20 admission';
  assert not exists (select 1 from storage.objects where bucket_id = 'i20'), 'park cannot read the files';
end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', '33333333-3333-4333-8333-333333333333')::text, true) as _ \gset
set local role authenticated;
do $$ begin
  assert not exists (select 1 from public.i20_docs), 'teachers do not see I-20 documents';
end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', '55555555-5555-4555-8555-555555555555')::text, true) as _ \gset
set local role authenticated;
do $$ begin
  assert (select count(*) from storage.objects where bucket_id = 'i20') = 1, 'office reads the files';
  assert tst.n($q$update public.i20_docs set status = 'accepted', reviewed_at = now()$q$) = 1, 'office accepts a document';
  assert (select status from public.i20_docs) = 'accepted', 'accepted stays accepted';
end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', '11111111-1111-4111-8111-111111111111')::text, true) as _ \gset
set local role authenticated;
do $$ begin
  assert tst.n($q$update public.i20_docs set file_name = 'other.pdf'$q$) = 0, 'kim cannot replace an accepted document';
  assert tst.n('delete from public.i20_docs') = 0, 'kim cannot delete an accepted document';
end $$;
reset role;

-- ======================================================== homeroom: Mrs. Allen is also Grace's homeroom teacher
insert into public.classes (id, name, division, teacher_id, homeroom) values ('c0000000-0000-4000-8000-0000000000a1', 'Grade 10 Homeroom', 'upper', '44444444-4444-4444-8444-444444444444', true);
insert into public.enrollments (student_id, class_id) values ('a0000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-0000000000a1');
select set_config('request.jwt.claims', json_build_object('sub', '44444444-4444-4444-8444-444444444444')::text, true) as _ \gset
set local role authenticated;
do $$ begin
  assert exists (select 1 from public.students where first_name = 'Grace'), 'homeroom: sees her homeroom student';
  assert (select count(*) from public.grades where student_id = 'a0000000-0000-4000-8000-000000000001') >= 2, 'homeroom: reads Grace''s grades in English II';
  assert not exists (select 1 from public.grades where student_id = 'a0000000-0000-4000-8000-000000000003'), 'homeroom: not Daniel''s grades';
  assert exists (select 1 from public.enrollments where class_id = 'c0000000-0000-4000-8000-000000000001' and student_id = 'a0000000-0000-4000-8000-000000000001'), 'homeroom: sees Grace''s other classes';
  assert not exists (select 1 from public.enrollments where student_id = 'a0000000-0000-4000-8000-000000000003' and class_id = 'c0000000-0000-4000-8000-000000000001'), 'homeroom: not other students'' classes';
  assert exists (select 1 from public.attendance where student_id = 'a0000000-0000-4000-8000-000000000001'), 'homeroom: reads Grace''s attendance';
  assert tst.err($q$insert into public.grades (student_id, class_id, term, label, score) values ('a0000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000001', 'Fall 2026', 'Homeroom edit', 50)$q$) = '42501', 'homeroom: cannot write grades in another teacher''s class';
  assert not exists (select 1 from public.student_records), 'homeroom: health notes stay office only';
end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', '11111111-1111-4111-8111-111111111111')::text, true) as _ \gset
set local role authenticated;
do $$ begin
  assert (select person_tag from public.message_contacts() where student_name = 'Grace Kim' and person_name = 'Mrs. Allen') = 'homeroom', 'parent: the homeroom teacher is marked';
  assert (select person_tag from public.message_contacts() where student_name = 'Grace Kim' and person_role = 'teacher' and person_name <> 'Mrs. Allen') = 'teacher', 'parent: a class teacher is marked';
  assert (select person_tag from public.message_contacts() where student_name = 'Grace Kim' and person_role = 'admin') is null, 'parent: the office is not a teacher';
end $$;
reset role;

-- ======================================================== schedules: meeting times and a grade's common schedule
insert into public.class_meetings (class_id, weekday, starts_at, ends_at, room) values
  ('c0000000-0000-4000-8000-000000000001', 1, '09:00', '09:50', '201'),
  ('c0000000-0000-4000-8000-000000000002', 2, '08:00', '11:30', '104');
insert into public.grade_classes (grade, class_id) values (10, 'c0000000-0000-4000-8000-000000000001');
select set_config('request.jwt.claims', json_build_object('sub', '22222222-2222-4222-8222-222222222222')::text, true) as _ \gset
set local role authenticated;
do $$ begin
  assert (select count(*) from public.class_meetings) = 1, 'park: sees only Daniel''s class times';
  assert not exists (select 1 from public.grade_classes), 'park: grade schedules are office only';
  assert tst.err($q$insert into public.class_meetings (class_id, weekday, starts_at, ends_at) values ('c0000000-0000-4000-8000-000000000001', 3, '10:00', '10:50')$q$) = '42501', 'park: cannot add class times';
  assert tst.err($q$insert into public.enrollments (student_id, class_id) values ('a0000000-0000-4000-8000-000000000003', 'c0000000-0000-4000-8000-000000000002')$q$) = '42501', 'park: cannot change Daniel''s schedule';
end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', '33333333-3333-4333-8333-333333333333')::text, true) as _ \gset
set local role authenticated;
do $$ begin
  assert (select count(*) from public.class_meetings) = 2, 'teacher: reads class times';
  assert tst.n($q$update public.class_meetings set room = 'X'$q$) = 0, 'teacher: cannot change class times';
  assert tst.n($q$update public.classes set capacity = 99$q$) = 0, 'teacher: cannot change a class capacity';
  assert tst.err($q$insert into public.grade_classes (grade, class_id) values (4, 'c0000000-0000-4000-8000-000000000002')$q$) = '42501', 'teacher: cannot set a grade schedule';
end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', '55555555-5555-4555-8555-555555555555')::text, true) as _ \gset
set local role authenticated;
do $$ begin
  assert tst.err($q$insert into public.grade_classes (grade, class_id) values (4, 'c0000000-0000-4000-8000-000000000002')$q$) = 'ok', 'office: sets a grade schedule';
  assert tst.err($q$insert into public.class_meetings (class_id, weekday, starts_at, ends_at) values ('c0000000-0000-4000-8000-000000000001', 3, '10:00', '09:00')$q$) = '23514', 'a class ends after it starts';
  assert tst.n($q$delete from public.class_meetings where weekday = 1$q$) = 1, 'office: removes a class time';
  assert tst.n($q$update public.classes set capacity = 15 where id = 'c0000000-0000-4000-8000-000000000001'$q$) = 1, 'office: sets a class capacity';
  assert tst.err($q$update public.classes set capacity = 0$q$) = '23514', 'a capacity is at least 1';
end $$;
reset role;

-- every public table has RLS on
do $$ begin
  assert not exists (select 1 from pg_tables where schemaname = 'public' and not rowsecurity), 'every public table has RLS enabled';
end $$;

\echo 'RLS tests passed'
rollback;
