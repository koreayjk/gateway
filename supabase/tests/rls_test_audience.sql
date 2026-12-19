-- Group notices: cohort / track / Berea audiences.
\set ON_ERROR_STOP on
begin;
create schema tst; grant usage on schema tst to anon, authenticated;
create function tst.err(q text) returns text language plpgsql as $$
begin execute q; return 'ok'; exception when others then return sqlstate; end $$;
grant execute on all functions in schema tst to anon, authenticated;
\set ad 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
\set ld 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
\set s1 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
\set s2 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'
\set s3 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'
insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data) values
  (:'ad', 'o@example.invalid', '{"role":"admin"}', '{"full_name":"Office"}'), (:'ld', 'l@example.invalid', '{"role":"professor"}', '{"full_name":"Leader"}'),
  (:'s1', 's1@example.invalid', '{"role":"student"}', '{"full_name":"S1"}'), (:'s2', 's2@example.invalid', '{"role":"student"}', '{"full_name":"S2"}'), (:'s3', 's3@example.invalid', '{"role":"student"}', '{"full_name":"S3"}');
insert into public.cohorts (id, number, name, track_id) values
  ('66666666-0000-4000-8000-000000000001', 1, 'C1', (select id from public.tracks where code = 'INT')), ('66666666-0000-4000-8000-000000000002', 2, 'C2', (select id from public.tracks where code = 'KR'));
insert into public.bereas (id, country_code, country_name, name, leader_id) values
  ('88888888-0000-4000-8000-000000000001', 'MM', 'Myanmar', 'Yangon', :'ld'), ('88888888-0000-4000-8000-000000000002', 'TH', 'Thailand', 'Bangkok', null);
-- s1: cohort 1 (INT), Yangon · s2: cohort 1, Bangkok · s3: cohort 2 (KR), no Berea
insert into public.student_records (student_id, student_no, cohort_id, berea_id) values
  (:'s1', 'S1', '66666666-0000-4000-8000-000000000001', '88888888-0000-4000-8000-000000000001'), (:'s2', 'S2', '66666666-0000-4000-8000-000000000001', '88888888-0000-4000-8000-000000000002'), (:'s3', 'S3', '66666666-0000-4000-8000-000000000002', null);

select set_config('request.jwt.claims', json_build_object('sub', :'ad')::text, true) as _ \gset
set local role authenticated;
insert into public.announcements (title, body, audience, cohort_id) values ('to cohort 1', 'b', 'cohort', '66666666-0000-4000-8000-000000000001');
insert into public.announcements (title, body, audience, track_id) select 'to INT', 'b', 'track', id from public.tracks where code = 'INT';
insert into public.announcements (title, body, audience, berea_id) values ('to Yangon', 'b', 'berea', '88888888-0000-4000-8000-000000000001');
insert into public.events (title, kind, starts_at, audience, berea_id) values ('Yangon meet', 'other', now(), 'berea', '88888888-0000-4000-8000-000000000001');
do $$ begin assert tst.err('insert into public.announcements (title, body, audience) values (''x'', ''b'', ''cohort'')') = '23514', 'a cohort notice needs a cohort'; end $$;

select set_config('request.jwt.claims', json_build_object('sub', :'s1')::text, true) as _ \gset
do $$ begin assert (select count(*) from public.announcements) = 3 and (select count(*) from public.events) = 1, 's1 sees cohort, track and Berea notices'; end $$;
select set_config('request.jwt.claims', json_build_object('sub', :'s2')::text, true) as _ \gset
do $$ begin assert (select array_agg(title order by title collate "C") from public.announcements) = array['to INT', 'to cohort 1'], 's2 (other Berea) misses the Yangon notice'; end $$;
select set_config('request.jwt.claims', json_build_object('sub', :'s3')::text, true) as _ \gset
do $$ begin assert (select count(*) from public.announcements) = 0, 's3 (other cohort and track) sees none'; end $$;

select set_config('request.jwt.claims', json_build_object('sub', :'ld')::text, true) as _ \gset
do $$ begin
  assert (select count(*) from public.announcements) = 1, 'the leader sees their Berea notice';
  insert into public.announcements (title, body, audience, berea_id) values ('from leader', 'b', 'berea', '88888888-0000-4000-8000-000000000001');
  assert tst.err('insert into public.announcements (title, body, audience, berea_id) values (''x'', ''b'', ''berea'', ''88888888-0000-4000-8000-000000000002'')') = '42501', 'not another Berea';
  assert tst.err('insert into public.announcements (title, body, audience, cohort_id) values (''x'', ''b'', ''cohort'', ''66666666-0000-4000-8000-000000000001'')') = '42501', 'not a cohort';
end $$;
select set_config('request.jwt.claims', json_build_object('sub', :'s1')::text, true) as _ \gset
do $$ begin
  assert exists (select 1 from public.announcements where title = 'from leader'), 'students of the Berea see the leader notice';
  assert tst.err('insert into public.announcements (title, body, audience) values (''x'', ''b'', ''all'')') = '42501', 'students cannot post';
end $$;
rollback;
