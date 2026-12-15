-- Gateway Asia · ADVANCE — phase 3: academic structure.
-- programs, terms, catalog, offerings (+ meetings), student records (+ history), enrollments, faculty.
-- No seed data: every value (credits, capacity, student-number format, dates…) is entered by the office.
-- Writes that carry rules (status changes, enrolment) go through SECURITY DEFINER functions;
-- plain catalog tables are written directly by the office under RLS.

-- ---------------------------------------------------------------- catalog and calendar
create table public.programs (
  id            uuid primary key default gen_random_uuid(),
  code          text not null unique check (code = upper(code) and length(code) between 2 and 24),
  name          text not null,
  name_ko       text,
  total_credits numeric(5,1) check (total_credits is null or total_credits > 0),
  min_gpa       numeric(3,2) check (min_gpa is null or min_gpa between 0 and 5),
  active        boolean not null default true,
  created_at    timestamptz not null default now()
);

create table public.terms (
  id             uuid primary key default gen_random_uuid(),
  code           text not null unique check (length(code) between 2 and 24),
  name           text not null,
  name_ko        text,
  starts_on      date not null,
  ends_on        date not null,
  add_drop_until date,
  grades_due_on  date,
  created_at     timestamptz not null default now(),
  check (ends_on >= starts_on),
  check (add_drop_until is null or add_drop_until between starts_on and ends_on)
);

create table public.courses (
  id          uuid primary key default gen_random_uuid(),
  code        text not null unique check (code = upper(code) and length(code) between 2 and 24),
  title       text not null,
  title_ko    text,
  credits     numeric(3,1) not null check (credits >= 0),
  description text,
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);

create table public.program_requirements (
  program_id  uuid not null references public.programs (id) on delete cascade,
  course_id   uuid not null references public.courses (id) on delete restrict,
  kind        text not null check (kind in ('required', 'elective')),
  group_label text,
  primary key (program_id, course_id)
);

create table public.offerings (
  id                 uuid primary key default gen_random_uuid(),
  course_id          uuid not null references public.courses (id) on delete restrict,
  term_id            uuid not null references public.terms (id) on delete restrict,
  professor_id       uuid references public.profiles (id) on delete restrict,
  section            text not null default '1',
  capacity           int check (capacity is null or capacity > 0),
  mode               text not null default 'online' check (mode in ('online', 'in_person', 'hybrid')),
  weights            jsonb not null default '{}'::jsonb,      -- phase 7 (gradebook)
  syllabus           jsonb not null default '{}'::jsonb,      -- phase 4
  final_submitted_at timestamptz,                             -- phase 7
  finalized_at       timestamptz,                             -- phase 7
  created_at         timestamptz not null default now(),
  unique (course_id, term_id, section)
);
create index offerings_term_idx on public.offerings (term_id);
create index offerings_professor_idx on public.offerings (professor_id);

create table public.offering_meetings (
  id          uuid primary key default gen_random_uuid(),
  offering_id uuid not null references public.offerings (id) on delete cascade,
  weekday     smallint not null check (weekday between 1 and 7),   -- ISO: 1 = Monday
  starts_at   time not null,
  ends_at     time not null,
  room        text,
  check (ends_at > starts_at)
);
create index offering_meetings_offering_idx on public.offering_meetings (offering_id);

-- only an active professor account may teach
create function public.check_offering_professor() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.professor_id is not null and not exists
     (select 1 from public.profiles where id = new.professor_id and role = 'professor' and active) then
    raise exception 'professor_id must be an active professor account' using errcode = '22023';
  end if;
  return new;
end $$;
create trigger offerings_professor_check before insert or update of professor_id on public.offerings
  for each row execute function public.check_offering_professor();

-- ---------------------------------------------------------------- people
create table public.faculty (
  profile_id uuid primary key references public.profiles (id) on delete cascade,
  title      text,
  title_ko   text,
  bio        text,
  bio_ko     text,
  photo_path text
);

create table public.student_records (
  student_id uuid primary key references public.profiles (id) on delete restrict,
  student_no text not null unique check (length(btrim(student_no)) > 0),
  program_id uuid references public.programs (id) on delete restrict,
  admitted_on date not null default current_date,
  status     text not null default 'active' check (status in ('active', 'leave', 'withdrawn', 'completed', 'graduated')),
  created_at timestamptz not null default now()
);
create index student_records_program_idx on public.student_records (program_id);

-- contact details and the office's private note: never visible to the student or to professors
create table public.student_private (
  student_id   uuid primary key references public.student_records (student_id) on delete cascade,
  phone        text,
  address      text,
  note_private text
);

create table public.status_history (
  id             uuid primary key default gen_random_uuid(),
  student_id     uuid not null references public.student_records (student_id) on delete cascade,
  from_status    text,
  to_status      text not null,
  effective_on   date not null default current_date,
  reason         text not null check (length(btrim(reason)) > 0),
  changed_by     uuid references public.profiles (id),
  created_at     timestamptz not null default now()
);
create index status_history_student_idx on public.status_history (student_id, created_at);

create table public.enrollments (
  student_id   uuid not null references public.student_records (student_id) on delete restrict,
  offering_id  uuid not null references public.offerings (id) on delete restrict,
  status       text not null default 'enrolled' check (status in ('enrolled', 'dropped', 'withdrawn')),
  enrolled_at  timestamptz not null default now(),
  -- written by the grade functions in phase 7 only (no column grant below)
  final_score  numeric(5,2),
  final_letter text,
  grade_points numeric(3,2),
  finalized_by uuid references public.profiles (id),
  finalized_at timestamptz,
  primary key (student_id, offering_id)
);
create index enrollments_offering_idx on public.enrollments (offering_id);

-- ---------------------------------------------------------------- helpers (answer only about the caller)
create function public.teaches(off uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_professor() and exists
    (select 1 from public.offerings where id = off and professor_id = auth.uid())
$$;
create function public.teaches_student(stu uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_professor() and exists
    (select 1 from public.enrollments e join public.offerings o on o.id = e.offering_id
      where e.student_id = stu and o.professor_id = auth.uid())
$$;

-- ---------------------------------------------------------------- RLS
alter table public.programs enable row level security;
alter table public.terms enable row level security;
alter table public.courses enable row level security;
alter table public.program_requirements enable row level security;
alter table public.offerings enable row level security;
alter table public.offering_meetings enable row level security;
alter table public.faculty enable row level security;
alter table public.student_records enable row level security;
alter table public.student_private enable row level security;
alter table public.status_history enable row level security;
alter table public.enrollments enable row level security;

-- catalog and calendar: every active member reads, the office writes
create policy programs_read on public.programs for select to authenticated using (public.my_role() is not null);
create policy programs_write on public.programs for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy terms_read on public.terms for select to authenticated using (public.my_role() is not null);
create policy terms_write on public.terms for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy courses_read on public.courses for select to authenticated using (public.my_role() is not null);
create policy courses_write on public.courses for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy reqs_read on public.program_requirements for select to authenticated using (public.my_role() is not null);
create policy reqs_write on public.program_requirements for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy offerings_read on public.offerings for select to authenticated using (public.my_role() is not null);
create policy offerings_write on public.offerings for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy meetings_read on public.offering_meetings for select to authenticated using (public.my_role() is not null);
create policy meetings_write on public.offering_meetings for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- faculty directory: members read; the office writes; a professor edits only their own page
create policy faculty_read on public.faculty for select to authenticated using (public.my_role() is not null);
create policy faculty_office on public.faculty for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy faculty_own on public.faculty for update to authenticated
  using (profile_id = auth.uid() and public.is_professor()) with check (profile_id = auth.uid());

-- student records: yourself, the office, and the professors who teach you
create policy records_read on public.student_records for select to authenticated
  using (public.my_role() is not null and (student_id = auth.uid() or public.is_admin() or public.teaches_student(student_id)));
create policy private_office on public.student_private for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy history_office on public.status_history for select to authenticated using (public.is_admin());

-- enrolments: yourself, the office, and the professor of that offering
create policy enrollments_read on public.enrollments for select to authenticated
  using (public.my_role() is not null and (student_id = auth.uid() or public.is_admin() or public.teaches(offering_id)));

-- a professor may read the profiles of the students they teach (names for the roster)
create policy profiles_select_taught on public.profiles for select to authenticated
  using (public.is_professor() and role = 'student' and public.teaches_student(id));

-- ---------------------------------------------------------------- grants (deny by default, then open exactly what is needed)
revoke all on public.programs, public.terms, public.courses, public.program_requirements, public.offerings,
  public.offering_meetings, public.faculty, public.student_records, public.student_private,
  public.status_history, public.enrollments from anon, authenticated;

grant select on public.programs, public.terms, public.courses, public.program_requirements, public.offerings,
  public.offering_meetings, public.faculty, public.student_records, public.status_history, public.enrollments to authenticated;
grant select on public.student_private to authenticated;               -- RLS limits it to the office

grant insert, update, delete on public.programs, public.terms, public.courses, public.program_requirements,
  public.offering_meetings, public.faculty to authenticated;
grant insert (course_id, term_id, professor_id, section, capacity, mode),
      update (course_id, term_id, professor_id, section, capacity, mode),
      delete on public.offerings to authenticated;
grant insert, update, delete on public.student_private to authenticated;
-- student_records, status_history, enrollments: no direct writes — see the functions below.
-- faculty_own may only change these columns (the office's policy still covers all of them):
revoke update on public.faculty from authenticated;
grant update (title, title_ko, bio, bio_ko, photo_path) on public.faculty to authenticated;

-- ---------------------------------------------------------------- writes with rules
create function public.create_student_record(p_student uuid, p_student_no text, p_program uuid default null,
                                             p_admitted_on date default current_date)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'only the office can do this' using errcode = '42501'; end if;
  if not exists (select 1 from public.profiles where id = p_student and role = 'student') then
    raise exception 'that account is not a student' using errcode = '22023';
  end if;
  insert into public.student_records (student_id, student_no, program_id, admitted_on)
  values (p_student, btrim(p_student_no), p_program, coalesce(p_admitted_on, current_date));
  insert into public.student_private (student_id) values (p_student);
  insert into public.status_history (student_id, from_status, to_status, effective_on, reason, changed_by)
  values (p_student, null, 'active', coalesce(p_admitted_on, current_date), 'Admitted', auth.uid());
end $$;

create function public.set_student_status(p_student uuid, p_status text, p_reason text,
                                          p_effective_on date default current_date)
returns void language plpgsql security definer set search_path = public as $$
declare old_status text;
begin
  if not public.is_admin() then raise exception 'only the office can do this' using errcode = '42501'; end if;
  if p_status not in ('active', 'leave', 'withdrawn', 'completed', 'graduated') then
    raise exception 'unknown status' using errcode = '22023';
  end if;
  if p_reason is null or length(btrim(p_reason)) = 0 then
    raise exception 'a reason is required' using errcode = '22023';
  end if;
  select status into old_status from public.student_records where student_id = p_student for update;
  if not found then raise exception 'no student record' using errcode = '22023'; end if;
  if old_status = p_status then raise exception 'same status' using errcode = '22023'; end if;
  update public.student_records set status = p_status where student_id = p_student;
  insert into public.status_history (student_id, from_status, to_status, effective_on, reason, changed_by)
  values (p_student, old_status, p_status, coalesce(p_effective_on, current_date), btrim(p_reason), auth.uid());
end $$;

-- errors: 23505 already enrolled · 53400 offering full · 22023 not allowed for this student/offering
create function public.enroll_student(p_student uuid, p_offering uuid)
returns void language plpgsql security definer set search_path = public as $$
declare cap int; taken int; cur text; fin timestamptz;
begin
  if not public.is_admin() then raise exception 'only the office can do this' using errcode = '42501'; end if;
  if not exists (select 1 from public.student_records where student_id = p_student and status = 'active') then
    raise exception 'only students with an active record can be enrolled' using errcode = '22023';
  end if;
  select capacity, finalized_at into cap, fin from public.offerings where id = p_offering for update;   -- serialises seat counting
  if not found then raise exception 'unknown offering' using errcode = '22023'; end if;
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

-- dropped inside the add/drop window, withdrawn after it
create function public.drop_enrollment(p_student uuid, p_offering uuid)
returns text language plpgsql security definer set search_path = public as $$
declare cur text; fin timestamptz; until date; new_status text;
begin
  if not public.is_admin() then raise exception 'only the office can do this' using errcode = '42501'; end if;
  select e.status, o.finalized_at, t.add_drop_until into cur, fin, until
    from public.enrollments e join public.offerings o on o.id = e.offering_id join public.terms t on t.id = o.term_id
   where e.student_id = p_student and e.offering_id = p_offering for update of e;
  if not found or cur <> 'enrolled' then raise exception 'not enrolled' using errcode = '22023'; end if;
  if fin is not null then raise exception 'grades are final for this offering' using errcode = '22023'; end if;
  new_status := case when until is null or current_date <= until then 'dropped' else 'withdrawn' end;
  update public.enrollments set status = new_status where student_id = p_student and offering_id = p_offering;
  return new_status;
end $$;

-- ---------------------------------------------------------------- hardening
revoke execute on function public.check_offering_professor() from public, anon, authenticated;
revoke execute on function public.teaches(uuid), public.teaches_student(uuid) from public, anon;
grant execute on function public.teaches(uuid), public.teaches_student(uuid) to authenticated;
revoke execute on function public.create_student_record(uuid, text, uuid, date),
  public.set_student_status(uuid, text, text, date), public.enroll_student(uuid, uuid),
  public.drop_enrollment(uuid, uuid) from public, anon;
grant execute on function public.create_student_record(uuid, text, uuid, date),
  public.set_student_status(uuid, text, text, date), public.enroll_student(uuid, uuid),
  public.drop_enrollment(uuid, uuid) to authenticated;
