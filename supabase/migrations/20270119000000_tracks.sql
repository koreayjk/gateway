-- Two course tracks and a 4-semester plan.
--  * tracks: "KR" (Korean course, offline intensive week twice per semester, work submitted online) and
--    "INT" (international course, weekly Zoom over 15-16 weeks, weekly deadlines with a grace period).
--    All numbers are editable by the office and marked [confirm] until Gateway fixes them.
--  * track_plan: which courses a track takes in semester 1..semesters (courses_per_term per semester, enforced by a trigger).
--  * cohorts.track_id: a student's track comes from their cohort.
--  * offerings.session_start/end: the intensive week of a Korean-track course.
--  * submit_assignment: on a track with grace_days, work handed in after the deadline but within the grace window is
--    accepted and flagged late (the assignment's late penalty, default 0); after the window it is refused and the work stays at 0.
--  * create_weekly_modules: sets up the weekly structure (Week 1..N, one opening date per week) for an offering.

create table public.tracks (
  id              uuid primary key default gen_random_uuid(),
  code            text not null unique check (code ~ '^[A-Z0-9]{2,8}$'),
  name            text not null check (length(btrim(name)) > 0),
  name_ko         text,
  delivery        text not null default 'zoom_weekly' check (delivery in ('onsite_intensive', 'zoom_weekly')),
  semesters       int  not null default 4 check (semesters between 1 and 12),
  courses_per_term int not null default 2 check (courses_per_term between 1 and 8),
  weeks_per_term  int  not null default 15 check (weeks_per_term between 1 and 30),
  grace_days      int  check (grace_days is null or grace_days between 0 and 60),   -- NULL or 0 = hard deadline
  active          boolean not null default true,
  created_at      timestamptz not null default now()
);
alter table public.tracks enable row level security;
create policy tracks_read  on public.tracks for select to authenticated using (public.my_role() is not null);
create policy tracks_write on public.tracks for all    to authenticated using (public.is_admin()) with check (public.is_admin());
revoke all on public.tracks from anon, authenticated;
grant select on public.tracks to authenticated;
grant insert (code, name, name_ko, delivery, semesters, courses_per_term, weeks_per_term, grace_days, active),
      update (code, name, name_ko, delivery, semesters, courses_per_term, weeks_per_term, grace_days, active), delete on public.tracks to authenticated;

insert into public.tracks (code, name, name_ko, delivery, semesters, courses_per_term, weeks_per_term, grace_days) values
  ('KR',  'Korean course',        '한국 코스',   'onsite_intensive', 4, 2, 15, null),
  ('INT', 'International course', '국제 코스',   'zoom_weekly',      4, 2, 15, 7);   -- 7 days' grace is a default to confirm

create table public.track_plan (
  track_id    uuid not null references public.tracks (id) on delete cascade,
  semester_no int  not null check (semester_no between 1 and 12),
  course_id   uuid not null references public.courses (id) on delete restrict,
  position    int  not null default 1 check (position between 1 and 8),
  primary key (track_id, semester_no, course_id),
  unique (track_id, course_id)                       -- a course appears once in a track's plan
);
alter table public.track_plan enable row level security;
create policy track_plan_read  on public.track_plan for select to authenticated using (public.my_role() is not null);
create policy track_plan_write on public.track_plan for all    to authenticated using (public.is_admin()) with check (public.is_admin());
revoke all on public.track_plan from anon, authenticated;
grant select on public.track_plan to authenticated;
grant insert (track_id, semester_no, course_id, position), update (semester_no, course_id, position), delete on public.track_plan to authenticated;

-- at most courses_per_term courses per semester, and no semester beyond the track's length (GW601/GW602)
create function public.track_plan_check() returns trigger language plpgsql set search_path = public as $$
declare t public.tracks%rowtype; n int;
begin
  select * into t from public.tracks where id = new.track_id;
  if new.semester_no > t.semesters then raise exception 'this track has only % semesters', t.semesters using errcode = 'GW602'; end if;
  select count(*) into n from public.track_plan where track_id = new.track_id and semester_no = new.semester_no
     and not (tg_op = 'UPDATE' and course_id = old.course_id and track_id = old.track_id and semester_no = old.semester_no);
  if n >= t.courses_per_term then raise exception 'semester % already has % courses', new.semester_no, t.courses_per_term using errcode = 'GW601'; end if;
  return new;
end $$;
create trigger track_plan_check before insert or update on public.track_plan for each row execute function public.track_plan_check();

alter table public.cohorts add column track_id uuid references public.tracks (id) on delete set null;
grant insert (track_id), update (track_id) on public.cohorts to authenticated;

alter table public.offerings add column session_start date, add column session_end date;
alter table public.offerings add constraint offerings_session_ck check (session_start is null or session_end is null or session_end >= session_start);
grant insert (session_start, session_end), update (session_start, session_end) on public.offerings to authenticated;

-- the grace window for a student: days after the deadline during which work is still accepted (0 = none)
create function public.my_grace_days(p_student uuid) returns int language sql stable security definer set search_path = public as $$
  select coalesce((select t.grace_days from public.student_records r join public.cohorts c on c.id = r.cohort_id join public.tracks t on t.id = c.track_id
                    where r.student_id = p_student), 0)
$$;
revoke all on function public.my_grace_days(uuid) from public, anon;
grant execute on function public.my_grace_days(uuid) to authenticated;

-- submit_assignment, now with the grace window (everything else is unchanged from 20270104000000)
create or replace function public.submit_assignment(p_assignment uuid, p_body text default null, p_file_path text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare a public.assignments%rowtype; late boolean; ver int; sid uuid := auth.uid(); new_id uuid; fin timestamptz; ext text; grace int;
begin
  if public.my_role() is distinct from 'student' then raise exception 'students only' using errcode = '42501'; end if;
  select * into a from public.assignments where id = p_assignment;
  if not found or not a.published or not public.is_enrolled(a.offering_id) then raise exception 'assignment is not available' using errcode = '42501'; end if;
  select finalized_at into fin from public.offerings where id = a.offering_id;
  if fin is not null then raise exception 'grades are final for this offering' using errcode = '22023'; end if;
  if (p_body is null or length(btrim(p_body)) = 0) and p_file_path is null then raise exception 'submit text or a file' using errcode = '22023'; end if;
  if p_file_path is not null then
    if public.assignment_of_path(p_file_path) is distinct from a.id or public.student_of_path(p_file_path) is distinct from sid or p_file_path ~ '^[0-9a-f-]{36}/feedback/' then
      raise exception 'file must be in your own folder for this assignment' using errcode = '22023'; end if;
    if not exists (select 1 from storage.objects where bucket_id = 'submissions' and name = p_file_path) then raise exception 'file was not uploaded' using errcode = '22023'; end if;
    ext := lower(substring(p_file_path from '\.([A-Za-z0-9]+)$'));
    if cardinality(a.file_types) > 0 and (ext is null or not ext = any (a.file_types)) then
      raise exception 'file type not allowed (%)', array_to_string(a.file_types, ', ') using errcode = '22023'; end if;
  end if;
  late := now() > a.due_at;
  if late then
    grace := public.my_grace_days(sid);
    if grace > 0 then
      if now() > a.due_at + make_interval(days => grace) then raise exception 'the deadline and grace period have passed' using errcode = 'GW001'; end if;
    elsif not a.allow_late then raise exception 'the deadline has passed' using errcode = 'GW001'; end if;
  end if;
  perform 1 from public.student_records where student_id = sid for update;
  if exists (select 1 from public.submissions s join public.submission_grades g on g.submission_id = s.id
              where s.assignment_id = a.id and s.student_id = sid) then raise exception 'already graded' using errcode = 'GW002'; end if;
  select coalesce(max(version), 0) + 1 into ver from public.submissions where assignment_id = a.id and student_id = sid;
  insert into public.submissions (assignment_id, student_id, version, file_path, body, is_late, penalty_pct)
  values (a.id, sid, ver, p_file_path, nullif(btrim(p_body), ''), late, case when late then coalesce(a.late_penalty_pct, 0) else 0 end)
  returning id into new_id;
  return new_id;
end $$;

-- weekly structure: Week 1..N opening one week apart from p_start (a Monday is typical). Existing weeks are kept; new ones follow them.
create function public.create_weekly_modules(p_offering uuid, p_start date, p_weeks int default null)
returns int language plpgsql security definer set search_path = public as $$
declare w int; have int; made int := 0; i int;
begin
  if not public.can_edit_offering(p_offering) then raise exception 'only the teaching professor or the office can do this' using errcode = '42501'; end if;
  if p_start is null then raise exception 'start date required' using errcode = '22023'; end if;
  w := coalesce(p_weeks, (select t.weeks_per_term from public.offerings o join public.cohorts c on c.id = o.cohort_id join public.tracks t on t.id = c.track_id where o.id = p_offering), 15);
  if w < 1 or w > 30 then raise exception 'weeks must be 1 to 30' using errcode = '22023'; end if;
  select coalesce(max(position), 0) into have from public.modules where offering_id = p_offering;
  for i in have + 1 .. w loop
    insert into public.modules (offering_id, position, title, opens_at) values (p_offering, i, 'Week ' || i, (p_start + (i - 1) * 7)::timestamptz);
    made := made + 1;
  end loop;
  return made;
end $$;
revoke all on function public.create_weekly_modules(uuid, date, int) from public, anon;
grant execute on function public.create_weekly_modules(uuid, date, int) to authenticated;
