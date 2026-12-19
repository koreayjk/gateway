-- Protected students: professors no longer read their profile (name, e-mail). The office still sees everything, and a Berea Leader keeps names (they run the local group).
--  * profiles_select_taught excludes protected students.
--  * message_contacts shows a professor the student number instead of a protected student's name.
--  * is_protected_student(id): helper that also works inside policies without touching student_records RLS.
-- The portal shows the student number wherever a professor's profile lookup comes back empty.
create function public.is_protected_student(p_student uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select protected from public.student_records where student_id = p_student), false)
$$;
revoke all on function public.is_protected_student(uuid) from public, anon;
grant execute on function public.is_protected_student(uuid) to authenticated;

drop policy profiles_select_taught on public.profiles;
create policy profiles_select_taught on public.profiles for select to authenticated
  using (public.is_professor() and role = 'student' and public.teaches_student(id) and not public.is_protected_student(id));

create or replace function public.message_contacts() returns table (id uuid, role text, full_name text, full_name_ko text)
language sql stable security definer set search_path = public as $$
  select p.id, p.role,
         case when public.my_role() = 'professor' and public.is_protected_student(p.id) then (select student_no from public.student_records where student_id = p.id) else p.full_name end,
         case when public.my_role() = 'professor' and public.is_protected_student(p.id) then (select student_no from public.student_records where student_id = p.id) else p.full_name_ko end
    from public.profiles p
   where p.active and p.id <> auth.uid() and public.my_role() is not null and (
     public.is_admin()
     or p.role = 'admin'
     or (public.my_role() = 'professor' and p.role = 'student' and public.teaches_student(p.id))
     or (public.my_role() = 'student' and p.role = 'professor' and exists (
           select 1 from public.enrollments e join public.offerings o on o.id = e.offering_id where e.student_id = auth.uid() and e.status = 'enrolled' and o.professor_id = p.id)))
$$;
