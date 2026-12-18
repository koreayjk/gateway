-- Protected students (보호 학생): the ADVANCE manual (Data Security) says students in places where their information
-- could cause harm need only an ID and password; phone, e-mail and address may be left blank or kept on paper at the center.
--  * student_records.protected: set only by the office, through set_student_protected.
--  * A protected student's phone and address are never stored in student_private (a trigger blanks them), and turning
--    protection on erases whatever was stored.
create function public.set_student_protected(p_students uuid[], p_value boolean)
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not public.is_admin() then raise exception 'only the office can do this' using errcode = '42501'; end if;
  update public.student_records set protected = coalesce(p_value, false) where student_id = any (coalesce(p_students, '{}'::uuid[]));
  get diagnostics n = row_count;
  if coalesce(p_value, false) then
    update public.student_private set phone = null, address = null where student_id = any (coalesce(p_students, '{}'::uuid[]));
  end if;
  return n;
end $$;
revoke all on function public.set_student_protected(uuid[], boolean) from public, anon;
grant execute on function public.set_student_protected(uuid[], boolean) to authenticated;

alter table public.student_records add column protected boolean not null default false;

create function public.student_private_guard() returns trigger language plpgsql as $$
begin
  if exists (select 1 from public.student_records where student_id = new.student_id and protected) then
    new.phone := null; new.address := null;
  end if;
  return new;
end $$;
create trigger student_private_guard before insert or update on public.student_private
  for each row execute function public.student_private_guard();
