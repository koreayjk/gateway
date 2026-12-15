-- Cohorts (기수): Gateway runs the program in numbered cohorts. Everyone in cohort 1 takes the same courses, cohort 2 has its own, and so on.
--  * cohorts: one row per cohort (number, names, dates). Readable by every signed-in user, written by the office.
--  * student_records.cohort_id: which cohort a student belongs to (office only, through set_student_cohort).
--  * offerings.cohort_id: the cohort a course is meant for. NULL = open to every cohort. enroll_student refuses a student of another cohort.
--  * enroll_cohort: enrol a whole cohort into a course at once (all or nothing).
--  * mark_cohort_attendance: tick (or un-tick) a whole cohort as having attended a lecture in person, without touching anyone else's mark.

create table public.cohorts (
  id         uuid primary key default gen_random_uuid(),
  number     int  not null unique check (number > 0),
  name       text not null check (length(btrim(name)) > 0),
  name_ko    text,
  starts_on  date,
  ends_on    date,
  active     boolean not null default true,
  created_at timestamptz not null default now(),
  check (starts_on is null or ends_on is null or ends_on >= starts_on)
);
alter table public.cohorts enable row level security;
create policy cohorts_read  on public.cohorts for select to authenticated using (public.my_role() is not null);
create policy cohorts_write on public.cohorts for all    to authenticated using (public.is_admin()) with check (public.is_admin());
revoke all on public.cohorts from anon, authenticated;
grant select on public.cohorts to authenticated;
grant insert (number, name, name_ko, starts_on, ends_on, active), update (number, name, name_ko, starts_on, ends_on, active), delete on public.cohorts to authenticated;

alter table public.student_records add column cohort_id uuid references public.cohorts (id) on delete restrict;
create index student_records_cohort_idx on public.student_records (cohort_id);
alter table public.offerings add column cohort_id uuid references public.cohorts (id) on delete restrict;
create index offerings_cohort_idx on public.offerings (cohort_id);
grant insert (cohort_id), update (cohort_id) on public.offerings to authenticated;

-- ---------------------------------------------------------------- put students into a cohort (many at once). p_cohort NULL clears it.
create function public.set_student_cohort(p_students uuid[], p_cohort uuid)
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not public.is_admin() then raise exception 'only the office can do this' using errcode = '42501'; end if;
  if p_cohort is not null and not exists (select 1 from public.cohorts where id = p_cohort) then raise exception 'unknown cohort' using errcode = '22023'; end if;
  update public.student_records set cohort_id = p_cohort where student_id = any (coalesce(p_students, '{}'::uuid[]));
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.set_student_cohort(uuid[], uuid) from public, anon;
grant execute on function public.set_student_cohort(uuid[], uuid) to authenticated;

-- ---------------------------------------------------------------- enrolment: a cohort-only course refuses other cohorts
create or replace function public.enroll_student(p_student uuid, p_offering uuid)
returns void language plpgsql security definer set search_path = public as $$
declare cap int; taken int; cur text; fin timestamptz; ocoh uuid; scoh uuid;
begin
  if not public.is_admin() then raise exception 'only the office can do this' using errcode = '42501'; end if;
  select cohort_id into scoh from public.student_records where student_id = p_student and status = 'active';
  if not found then raise exception 'only students with an active record can be enrolled' using errcode = '22023'; end if;
  select capacity, finalized_at, cohort_id into cap, fin, ocoh from public.offerings where id = p_offering for update;   -- serialises seat counting
  if not found then raise exception 'unknown offering' using errcode = '22023'; end if;
  if ocoh is not null and scoh is distinct from ocoh then raise exception 'this course is for another cohort' using errcode = '22023'; end if;
  if fin is not null then raise exception 'grades are final for this offering' using errcode = '22023'; end if;
  select status into cur from public.enrollments where student_id = p_student and offering_id = p_offering;
  if cur = 'enrolled' then raise exception 'already enrolled' using errcode = '23505'; end if;
  select count(*) into taken from public.enrollments where offering_id = p_offering and status = 'enrolled';
  if cap is not null and taken >= cap then raise exception 'offering is full' using errcode = '53400'; end if;
  if cur is null then
    insert into public.enrollments (student_id, offering_id) values (p_student, p_offering);
  else
    update public.enrollments set status = 'enrolled', enrolled_at = now() where student_id = p_student and offering_id = p_offering;
  end if;
end $$;

-- Enrols every ACTIVE student of the cohort who is not yet in the course. All or nothing: if the seats run out, nothing is added.
-- Returns how many were added. Errors as enroll_student (53400 full · 22023 wrong cohort / grades final).
create function public.enroll_cohort(p_cohort uuid, p_offering uuid)
returns int language plpgsql security definer set search_path = public as $$
declare s uuid; n int := 0;
begin
  if not public.is_admin() then raise exception 'only the office can do this' using errcode = '42501'; end if;
  if not exists (select 1 from public.cohorts where id = p_cohort) then raise exception 'unknown cohort' using errcode = '22023'; end if;
  for s in select r.student_id from public.student_records r
           where r.cohort_id = p_cohort and r.status = 'active'
             and not exists (select 1 from public.enrollments e where e.student_id = r.student_id and e.offering_id = p_offering and e.status = 'enrolled')
           order by r.student_no loop
    perform public.enroll_student(s, p_offering);
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.enroll_cohort(uuid, uuid) from public, anon;
grant execute on function public.enroll_cohort(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------- lecture attendance for a whole cohort
-- p_on = true: every enrolled student of the cohort is marked as attended in person; false: their in-person mark is removed.
-- Marks of students outside the cohort are left as they are. Returns the number of students whose mark was set (true) or the cohort size (false).
-- The teacher of the course or the office; errors as mark_offline_attendance.
create function public.mark_cohort_attendance(p_lesson uuid, p_cohort uuid, p_on boolean)
returns int language plpgsql security definer set search_path = public as $$
declare off uuid; members uuid[]; cur uuid[]; want uuid[];
begin
  select m.offering_id into off from public.lessons l join public.modules m on m.id = l.module_id where l.id = p_lesson;
  if off is null then raise exception 'unknown lesson' using errcode = '22023'; end if;
  if not public.can_edit_offering(off) then raise exception 'not allowed' using errcode = '42501'; end if;
  select coalesce(array_agg(e.student_id), '{}') into members from public.enrollments e
    join public.student_records r on r.student_id = e.student_id
    where e.offering_id = off and e.status = 'enrolled' and r.cohort_id = p_cohort;
  select coalesce(array_agg(student_id), '{}') into cur from public.lesson_progress where lesson_id = p_lesson and source = 'offline';
  if p_on then want := array(select distinct x from unnest(cur || members) x);
  else want := array(select x from unnest(cur) x where not (x = any (members))); end if;
  perform public.mark_offline_attendance(p_lesson, want);
  return cardinality(members);
end $$;
revoke all on function public.mark_cohort_attendance(uuid, uuid, boolean) from public, anon;
grant execute on function public.mark_cohort_attendance(uuid, uuid, boolean) to authenticated;
