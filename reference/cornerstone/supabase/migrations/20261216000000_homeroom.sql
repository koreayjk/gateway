-- Homeroom classes. A class marked `homeroom` is a teacher's homeroom: the students enrolled in it
-- are that teacher's homeroom students. The homeroom teacher takes their daily attendance (as any
-- class teacher can) and now also READS their grades in every class and the classes they are in,
-- for the "My homeroom" overview. Writing grades stays with each class's own teacher (and the office).
-- Health notes and pick-up details stay office only (student_records).
-- message_contacts() gains person_tag ('homeroom' | 'teacher' | null), so a parent sees who is the
-- homeroom teacher, and an office member who also teaches the child is shown as both.

alter table public.classes add column homeroom boolean not null default false;

create function public.homeroom_of(sid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.enrollments e join public.classes c on c.id = e.class_id
                 where e.student_id = sid and c.homeroom and c.teacher_id = auth.uid())
$$;
revoke execute on function public.homeroom_of(uuid) from public, anon;
grant execute on function public.homeroom_of(uuid) to authenticated;

drop policy grades_read on public.grades;
create policy grades_read on public.grades for select to authenticated
  using (public.is_admin() or public.teaches_class(class_id) or public.homeroom_of(student_id) or public.is_guardian_of(student_id));

drop policy enrollments_read on public.enrollments;
create policy enrollments_read on public.enrollments for select to authenticated
  using (public.is_admin() or public.teaches_class(class_id) or public.homeroom_of(student_id) or public.is_guardian_of(student_id));

drop function public.message_contacts();
create function public.message_contacts()
returns table (student_id uuid, student_name text, person_id uuid, person_name text, person_role text, person_tag text)
language sql stable security definer set search_path = public as $$
  -- parent: the teachers of each child's classes (homeroom first), and the office
  select s.id, s.first_name || ' ' || s.last_name, p.id, p.full_name, p.role,
         case when exists (select 1 from public.enrollments e join public.classes c on c.id = e.class_id
                           where e.student_id = s.id and c.teacher_id = p.id and c.homeroom) then 'homeroom'
              when exists (select 1 from public.enrollments e join public.classes c on c.id = e.class_id
                           where e.student_id = s.id and c.teacher_id = p.id) then 'teacher' end
  from public.guardians g
  join public.students s on s.id = g.student_id
  join public.profiles p on p.role = 'admin'
     or (p.role = 'teacher' and exists (select 1 from public.enrollments e join public.classes c on c.id = e.class_id
                                        where e.student_id = s.id and c.teacher_id = p.id))
  where g.parent_id = auth.uid() and public.my_role() = 'parent'
  union
  -- teacher: parents of the students they teach; office: every parent
  select s.id, s.first_name || ' ' || s.last_name, p.id, p.full_name, p.role, null
  from public.guardians g
  join public.students s on s.id = g.student_id
  join public.profiles p on p.id = g.parent_id
  where public.is_admin() or (public.my_role() = 'teacher' and public.teaches_student(s.id))
  order by 2, 4
$$;
revoke execute on function public.message_contacts() from public, anon;
grant execute on function public.message_contacts() to authenticated;
