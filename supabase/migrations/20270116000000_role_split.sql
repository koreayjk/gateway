-- Role split (Operations Manual 2025-26): the office is a Director and a Registrar; a course has a Primary instructor and optional Assistants.
--  * profiles.admin_title: NULL or 'director' = full office (so existing accounts keep working); 'registrar' = records and enrolment, but not
--    syllabus review or fee rates. Set only through set_admin_title (director only).
--  * offering_instructors: assistant instructors per offering (office manages). The primary is still offerings.professor_id.
--  * teaches()/teaches_student() now include assistants (they build content, grade and read their students). Submitting the syllabus and the
--    final grades is the primary instructor's (or the office's) job: teaches_primary().
-- Error codes: unchanged (42501 not allowed).

alter table public.profiles add column admin_title text check (admin_title in ('director', 'registrar'));

create function public.is_director() returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_admin() and coalesce((select admin_title from public.profiles where id = auth.uid()), 'director') = 'director'
$$;

create function public.set_admin_title(p_user uuid, p_title text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_director() then raise exception 'director only' using errcode = '42501'; end if;
  if p_title is not null and p_title not in ('director', 'registrar') then raise exception 'bad title' using errcode = '22023'; end if;
  if p_user = auth.uid() and p_title = 'registrar' and (select count(*) from public.profiles where role = 'admin' and active and coalesce(admin_title, 'director') = 'director') <= 1 then
    raise exception 'the last director cannot step down' using errcode = '22023'; end if;
  update public.profiles set admin_title = p_title where id = p_user and role = 'admin';
  if not found then raise exception 'not an office account' using errcode = '22023'; end if;
end $$;

create table public.offering_instructors (
  offering_id  uuid not null references public.offerings (id) on delete cascade,
  professor_id uuid not null references public.profiles (id) on delete cascade,
  created_at   timestamptz not null default now(),
  primary key (offering_id, professor_id)
);
create index offering_instructors_prof_idx on public.offering_instructors (professor_id);

create function public.check_assistant() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.profiles where id = new.professor_id and role = 'professor' and active) then
    raise exception 'assistant must be an active professor account' using errcode = '22023'; end if;
  if exists (select 1 from public.offerings where id = new.offering_id and professor_id = new.professor_id) then
    raise exception 'already the primary instructor' using errcode = '22023'; end if;
  return new;
end $$;
create trigger offering_instructors_check before insert or update on public.offering_instructors for each row execute function public.check_assistant();
revoke execute on function public.check_assistant() from public, anon, authenticated;

create or replace function public.teaches(off uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_professor() and (
    exists (select 1 from public.offerings where id = off and professor_id = auth.uid())
    or exists (select 1 from public.offering_instructors where offering_id = off and professor_id = auth.uid()))
$$;
create or replace function public.teaches_student(stu uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_professor() and exists
    (select 1 from public.enrollments e join public.offerings o on o.id = e.offering_id
      where e.student_id = stu and (o.professor_id = auth.uid()
        or exists (select 1 from public.offering_instructors i where i.offering_id = o.id and i.professor_id = auth.uid())))
$$;
create function public.teaches_primary(off uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_professor() and exists (select 1 from public.offerings where id = off and professor_id = auth.uid())
$$;
revoke execute on function public.is_director(), public.set_admin_title(uuid, text), public.teaches_primary(uuid) from public, anon;
grant execute on function public.is_director(), public.set_admin_title(uuid, text), public.teaches_primary(uuid) to authenticated;

alter table public.offering_instructors enable row level security;
create policy oi_read on public.offering_instructors for select to authenticated
  using (public.is_admin() or professor_id = auth.uid() or public.teaches(offering_id));
create policy oi_write on public.offering_instructors for all to authenticated using (public.is_admin()) with check (public.is_admin());
revoke all on public.offering_instructors from anon, authenticated;
grant select on public.offering_instructors to authenticated;
grant insert (offering_id, professor_id), delete on public.offering_instructors to authenticated;

-- primary-only submissions
create or replace function public.submit_final_grades(p_offering uuid) returns void
language plpgsql security definer set search_path = public as $$
declare missing int;
begin
  if not (public.is_admin() or public.teaches_primary(p_offering)) then raise exception 'only the primary instructor or the office can do this' using errcode = '42501'; end if;
  if public.grades_locked(p_offering) then raise exception 'grades were already submitted' using errcode = 'GW202'; end if;
  select count(*) into missing from public.enrollments e where e.offering_id = p_offering and e.status = 'enrolled'
     and not exists (select 1 from public.final_drafts d where d.offering_id = p_offering and d.student_id = e.student_id);
  if missing > 0 then raise exception '% enrolled student(s) have no final score yet', missing using errcode = 'GW201'; end if;
  insert into public.grade_submissions (offering_id, status, submitted_at, submitted_by) values (p_offering, 'submitted', now(), auth.uid())
    on conflict (offering_id) do update set status = 'submitted', submitted_at = now(), submitted_by = auth.uid();
end $$;

create or replace function public.submit_syllabus(p_offering uuid) returns void
language plpgsql security definer set search_path = public as $$
declare s public.syllabi;
begin
  if not public.teaches_primary(p_offering) then raise exception 'only the primary instructor can submit' using errcode = '42501'; end if;
  select * into s from public.syllabi where offering_id = p_offering for update;
  if not found or s.status not in ('draft', 'returned') then raise exception 'cannot submit in this state' using errcode = 'GW302'; end if;
  if btrim(s.contact) = '' or btrim(s.meeting_times) = '' or btrim(s.components) = '' or btrim(s.late_policy) = '' or btrim(s.schedule) = '' then
    raise exception 'fill in contact, meeting times, components, late policy and schedule first' using errcode = 'GW301';
  end if;
  update public.syllabi set status = 'submitted', submitted_at = now(), review_note = null where offering_id = p_offering;
end $$;

-- director-only review and fee rates (a registrar keeps the records, not the approvals)
create or replace function public.review_syllabus(p_offering uuid, p_approve boolean, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_director() then raise exception 'director only' using errcode = '42501'; end if;
  if not p_approve and btrim(coalesce(p_note, '')) = '' then raise exception 'a note is required when returning' using errcode = 'GW301'; end if;
  update public.syllabi set status = case when p_approve then 'approved' else 'returned' end, reviewed_at = now(), reviewed_by = auth.uid(),
         review_note = nullif(btrim(coalesce(p_note, '')), '')
   where offering_id = p_offering and status = 'submitted';
  if not found then raise exception 'not awaiting review' using errcode = 'GW302'; end if;
end $$;
create or replace function public.reopen_syllabus(p_offering uuid, p_note text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_director() then raise exception 'director only' using errcode = '42501'; end if;
  update public.syllabi set status = 'returned', reviewed_at = now(), reviewed_by = auth.uid(), review_note = nullif(btrim(coalesce(p_note, '')), '')
   where offering_id = p_offering and status = 'approved';
  if not found then raise exception 'not approved' using errcode = 'GW302'; end if;
end $$;
drop policy fee_rates_admin on public.fee_rates;
create policy fee_rates_read  on public.fee_rates for select to authenticated using (public.is_admin());
create policy fee_rates_write on public.fee_rates for all    to authenticated using (public.is_director()) with check (public.is_director());
