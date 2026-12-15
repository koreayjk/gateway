-- Live messages (2026-12): what each side of a conversation may see, and whom one may write to.
--   * the two people in a thread see each other's name, and the student it is about,
--     even when the teacher does not (yet) teach that student in a class
--   * message_contacts(): the people the caller may start a conversation with, per student
--       parent  -> the teachers of the child's classes, and the office
--       teacher -> the parents of the students in their classes
--       office  -> every parent, per child
--     (threads_insert enforces the same rules; this only lists them)

create function public.shares_thread_with(pid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.threads
                 where (parent_id = auth.uid() and teacher_id = pid) or (teacher_id = auth.uid() and parent_id = pid))
$$;
create function public.has_thread_about(sid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.threads where student_id = sid and auth.uid() in (parent_id, teacher_id))
$$;
revoke execute on function public.shares_thread_with(uuid) from public, anon;
revoke execute on function public.has_thread_about(uuid) from public, anon;
grant execute on function public.shares_thread_with(uuid), public.has_thread_about(uuid) to authenticated;

drop policy profiles_read on public.profiles;
create policy profiles_read on public.profiles for select to authenticated using (
  id = auth.uid() or public.is_admin() or (public.my_role() is not null and role in ('teacher', 'admin'))
  or (public.is_staff() and exists (select 1 from public.guardians g where g.parent_id = profiles.id and public.teaches_student(g.student_id)))
  or public.shares_thread_with(id)
);
drop policy students_read on public.students;
create policy students_read on public.students for select to authenticated
  using (public.is_admin() or public.is_guardian_of(id) or public.teaches_student(id) or public.has_thread_about(id));

create function public.message_contacts()
returns table (student_id uuid, student_name text, person_id uuid, person_name text, person_role text)
language sql stable security definer set search_path = public as $$
  -- parent: class teachers of each child, and the office
  select s.id, s.first_name || ' ' || s.last_name, p.id, p.full_name, p.role
  from public.guardians g
  join public.students s on s.id = g.student_id
  join public.profiles p on p.role = 'admin'
     or (p.role = 'teacher' and exists (select 1 from public.enrollments e join public.classes c on c.id = e.class_id
                                        where e.student_id = s.id and c.teacher_id = p.id))
  where g.parent_id = auth.uid() and public.my_role() = 'parent'
  union
  -- teacher: parents of the students they teach; office: every parent
  select s.id, s.first_name || ' ' || s.last_name, p.id, p.full_name, p.role
  from public.guardians g
  join public.students s on s.id = g.student_id
  join public.profiles p on p.id = g.parent_id
  where public.is_admin() or (public.my_role() = 'teacher' and public.teaches_student(s.id))
  order by 2, 4
$$;
revoke execute on function public.message_contacts() from public, anon;
grant execute on function public.message_contacts() to authenticated;
