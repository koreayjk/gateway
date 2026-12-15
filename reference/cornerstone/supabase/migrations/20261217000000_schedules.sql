-- Class schedules. The office sets each class's meeting times (like a college timetable: a class can
-- meet on several weekdays, at different times), keeps a common schedule per grade (the classes every
-- student in that grade takes) and adjusts each student's own schedule through `enrollments`.
-- Parents read their children's timetable; students do not choose classes.
--   class_meetings: one row per class, weekday and time (Mon = 1 … Fri = 5), with an optional room.
--                   Readable wherever the class itself is (staff; a parent for their children's classes).
--   grade_classes:  the common schedule of a grade (-1 = Pre-K, 0 = K, 1-12). Office only.
-- Writing either table is office only; enrolling students stays office only (enrollments_admin).

create table public.class_meetings (
  id        uuid primary key default gen_random_uuid(),
  class_id  uuid not null references public.classes (id) on delete cascade,
  weekday   smallint not null check (weekday between 1 and 5),
  starts_at time not null,
  ends_at   time not null,
  room      text check (char_length(room) <= 40),
  check (ends_at > starts_at)
);
create index class_meetings_class on public.class_meetings (class_id);
alter table public.class_meetings enable row level security;

create policy class_meetings_read on public.class_meetings for select to authenticated
  using (exists (select 1 from public.classes c where c.id = class_meetings.class_id));   -- classes_read decides
create policy class_meetings_admin on public.class_meetings for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create table public.grade_classes (
  grade    smallint not null check (grade between -1 and 12),
  class_id uuid not null references public.classes (id) on delete cascade,
  primary key (grade, class_id)
);
alter table public.grade_classes enable row level security;

create policy grade_classes_admin on public.grade_classes for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

revoke all on public.class_meetings, public.grade_classes from anon, authenticated;
grant select, insert, update, delete on public.class_meetings, public.grade_classes to authenticated;
