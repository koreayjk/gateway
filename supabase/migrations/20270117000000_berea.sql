-- Berea groups (베뢰아). Gateway Asia Bible Institute organises students into country groups called "Berea" (Acts 17:11).
--   country -> Berea (e.g. "Yangon Berea") -> students. Each Berea has a leader (a professor-role account) who manages the students' 24-credit plan.
--  * courses.is_core: the core courses the Institute teaches live on Zoom for every Berea.
--  * offerings.berea_id: NULL = open to every Berea (shared Zoom class); set = a local class for that Berea only.
--  * student_records.berea_id: which Berea a student belongs to (office only, set_student_berea).
--  * study_plan_items: which course a student plans to take, in which term. Written by the student's Berea leader or the office.
--  * berea_overview(berea): the leader's dashboard (credits earned, in progress, plan). Errors: 42501 not allowed, 22023 bad input.

alter table public.courses add column is_core boolean not null default false;

create table public.bereas (
  id              uuid primary key default gen_random_uuid(),
  country_code    text not null check (country_code ~ '^[A-Z]{2}$'),
  country_name    text not null check (length(btrim(country_name)) > 0),
  country_name_ko text,
  name            text not null check (length(btrim(name)) > 0),
  name_ko         text,
  leader_id       uuid references public.profiles (id) on delete set null,
  active          boolean not null default true,
  created_at      timestamptz not null default now(),
  unique (country_code, name)
);
alter table public.student_records add column berea_id uuid references public.bereas (id) on delete restrict;
create index student_records_berea_idx on public.student_records (berea_id);
alter table public.offerings add column berea_id uuid references public.bereas (id) on delete restrict;
create index offerings_berea_idx on public.offerings (berea_id);
grant insert (berea_id), update (berea_id) on public.offerings to authenticated;

create function public.check_berea_leader() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.leader_id is not null and not exists (select 1 from public.profiles where id = new.leader_id and role = 'professor' and active) then
    raise exception 'the leader must be an active professor-role account' using errcode = '22023'; end if;
  return new;
end $$;
create trigger bereas_leader_check before insert or update of leader_id on public.bereas for each row execute function public.check_berea_leader();
revoke execute on function public.check_berea_leader() from public, anon, authenticated;

-- helpers (answer only about the caller)
create function public.leads_berea(b uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.bereas where id = b and leader_id = auth.uid() and active) and public.is_professor()
$$;
create function public.leads_student(stu uuid) returns boolean language sql stable security definer set search_path = public as $$
  select public.is_professor() and exists (select 1 from public.student_records r join public.bereas b on b.id = r.berea_id
                                            where r.student_id = stu and b.leader_id = auth.uid() and b.active)
$$;
create function public.my_berea() returns uuid language sql stable security definer set search_path = public as $$
  select berea_id from public.student_records where student_id = auth.uid()
$$;
revoke execute on function public.leads_berea(uuid), public.leads_student(uuid), public.my_berea() from public, anon;
grant execute on function public.leads_berea(uuid), public.leads_student(uuid), public.my_berea() to authenticated;

alter table public.bereas enable row level security;
create policy bereas_read on public.bereas for select to authenticated
  using (public.is_admin() or leader_id = auth.uid() or id = public.my_berea());
create policy bereas_write on public.bereas for all to authenticated using (public.is_admin()) with check (public.is_admin());
revoke all on public.bereas from anon, authenticated;
grant select on public.bereas to authenticated;
grant insert (country_code, country_name, country_name_ko, name, name_ko, leader_id, active), update (country_code, country_name, country_name_ko, name, name_ko, leader_id, active), delete on public.bereas to authenticated;

create function public.set_student_berea(p_students uuid[], p_berea uuid) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not public.is_admin() then raise exception 'only the office can do this' using errcode = '42501'; end if;
  if p_berea is not null and not exists (select 1 from public.bereas where id = p_berea) then raise exception 'unknown Berea' using errcode = '22023'; end if;
  update public.student_records set berea_id = p_berea where student_id = any (coalesce(p_students, '{}'::uuid[]));
  get diagnostics n = row_count; return n;
end $$;

-- enrolment: the office or the student's Berea leader; a local class takes only its own Berea's students
create function public.enroll_student_core(p_student uuid, p_offering uuid) returns void
language plpgsql security definer set search_path = public as $$
declare cap int; taken int; cur text; fin timestamptz; ocoh uuid; scoh uuid; obe uuid; sbe uuid;
begin
  select cohort_id, berea_id into scoh, sbe from public.student_records where student_id = p_student and status = 'active';
  if not found then raise exception 'only students with an active record can be enrolled' using errcode = '22023'; end if;
  select capacity, finalized_at, cohort_id, berea_id into cap, fin, ocoh, obe from public.offerings where id = p_offering for update;
  if not found then raise exception 'unknown offering' using errcode = '22023'; end if;
  if ocoh is not null and scoh is distinct from ocoh then raise exception 'this course is for another cohort' using errcode = '22023'; end if;
  if obe is not null and sbe is distinct from obe then raise exception 'this course is for another Berea' using errcode = '22023'; end if;
  if fin is not null then raise exception 'grades are final for this offering' using errcode = '22023'; end if;
  select status into cur from public.enrollments where student_id = p_student and offering_id = p_offering;
  if cur = 'enrolled' then raise exception 'already enrolled' using errcode = '23505'; end if;
  select count(*) into taken from public.enrollments where offering_id = p_offering and status = 'enrolled';
  if cap is not null and taken >= cap then raise exception 'offering is full' using errcode = '53400'; end if;
  if cur is null then insert into public.enrollments (student_id, offering_id) values (p_student, p_offering);
  else update public.enrollments set status = 'enrolled', enrolled_at = now() where student_id = p_student and offering_id = p_offering; end if;
end $$;
revoke execute on function public.enroll_student_core(uuid, uuid) from public, anon, authenticated;
create or replace function public.enroll_student(p_student uuid, p_offering uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'only the office can do this' using errcode = '42501'; end if;
  perform public.enroll_student_core(p_student, p_offering);
end $$;
create function public.leader_enroll(p_student uuid, p_offering uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.leads_student(p_student) then raise exception 'not your student' using errcode = '42501'; end if;
  perform public.enroll_student_core(p_student, p_offering);
end $$;

create table public.study_plan_items (
  student_id uuid not null references public.student_records (student_id) on delete cascade,
  course_id  uuid not null references public.courses (id) on delete cascade,
  term_id    uuid references public.terms (id) on delete set null,
  note       text check (note is null or length(note) <= 500),
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  primary key (student_id, course_id)
);
alter table public.study_plan_items enable row level security;
create policy plan_read on public.study_plan_items for select to authenticated
  using (public.is_admin() or student_id = auth.uid() or public.leads_student(student_id));
create policy plan_write on public.study_plan_items for all to authenticated
  using (public.is_admin() or public.leads_student(student_id)) with check (public.is_admin() or public.leads_student(student_id));
revoke all on public.study_plan_items from anon, authenticated;
grant select on public.study_plan_items to authenticated;
grant insert (student_id, course_id, term_id, note), update (term_id, note), delete on public.study_plan_items to authenticated;

-- the leader's dashboard: each student with credits earned, courses in progress and the plan. Protected students keep their name but never an email.
create function public.berea_overview(p_berea uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not (public.is_admin() or public.leads_berea(p_berea)) then raise exception 'not allowed' using errcode = '42501'; end if;
  return jsonb_build_object('berea', (select to_jsonb(b) from public.bereas b where b.id = p_berea),
    'students', coalesce((select jsonb_agg(jsonb_build_object(
        'student_id', r.student_id, 'student_no', r.student_no, 'name', p.full_name, 'name_ko', p.full_name_ko, 'protected', r.protected,
        'email', case when r.protected then null else p.email end, 'status', r.status,
        'credits_earned', coalesce((select sum(credits) from (select distinct on (course_id) course_id, credits from public.academic_rows(r.student_id) where earns order by course_id) x), 0),
        'done', coalesce((select jsonb_agg(distinct course_id) from public.academic_rows(r.student_id) where earns), '[]'),
        'current', coalesce((select jsonb_agg(distinct o.course_id) from public.enrollments e join public.offerings o on o.id = e.offering_id
                              where e.student_id = r.student_id and e.status = 'enrolled' and e.final_letter is null), '[]'),
        'plan', coalesce((select jsonb_agg(jsonb_build_object('course_id', s.course_id, 'term_id', s.term_id, 'note', s.note)) from public.study_plan_items s where s.student_id = r.student_id), '[]'))
        order by r.student_no) from public.student_records r join public.profiles p on p.id = r.student_id where r.berea_id = p_berea), '[]'));
end $$;
revoke execute on function public.set_student_berea(uuid[], uuid), public.enroll_student(uuid, uuid), public.leader_enroll(uuid, uuid), public.berea_overview(uuid) from public, anon;
grant execute on function public.set_student_berea(uuid[], uuid), public.enroll_student(uuid, uuid), public.leader_enroll(uuid, uuid), public.berea_overview(uuid) to authenticated;
