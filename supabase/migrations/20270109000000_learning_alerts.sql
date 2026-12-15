-- Phase 9a — learning alerts for the academic office. Read-only: one function, no new tables.
-- The thresholds are NOT defaults: the office types them (Gateway's policy is not decided yet).
create function public.learning_alerts(p_inactive_days int, p_overdue_min int)
returns table (student_id uuid, offering_id uuid, overdue int, last_activity timestamptz, lessons_total int, lessons_done int, reasons text[])
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'office only' using errcode = '42501'; end if;
  if p_inactive_days is null or p_inactive_days < 1 or p_overdue_min is null or p_overdue_min < 1 then
    raise exception 'thresholds must be positive' using errcode = '22023';
  end if;
  return query
  with e as (
    select en.student_id, en.offering_id from public.enrollments en where en.status = 'enrolled'
  ), od as (
    select e.student_id, e.offering_id, count(*)::int n
    from e join public.assignments a on a.offering_id = e.offering_id and a.published and a.due_at < now()
    where not exists (select 1 from public.submissions s where s.assignment_id = a.id and s.student_id = e.student_id)
    group by 1, 2
  ), act as (
    select e.student_id, e.offering_id, greatest(
      (select max(lp.updated_at) from public.lesson_progress lp join public.lessons l on l.id = lp.lesson_id join public.modules m on m.id = l.module_id
        where lp.student_id = e.student_id and m.offering_id = e.offering_id),
      (select max(s.submitted_at) from public.submissions s join public.assignments a on a.id = s.assignment_id
        where s.student_id = e.student_id and a.offering_id = e.offering_id)) last_at,
      (select count(*)::int from public.lessons l join public.modules m on m.id = l.module_id where m.offering_id = e.offering_id and m.opens_at <= now()) total,
      (select count(*)::int from public.lesson_progress lp join public.lessons l on l.id = lp.lesson_id join public.modules m on m.id = l.module_id
        where lp.student_id = e.student_id and m.offering_id = e.offering_id and lp.completed_at is not null) done
    from e
  )
  select e.student_id, e.offering_id, coalesce(od.n, 0), act.last_at, act.total, act.done,
    array_remove(array[
      case when coalesce(od.n, 0) >= p_overdue_min then 'overdue' end,
      case when act.total > 0 and (act.last_at is null or act.last_at < now() - make_interval(days => p_inactive_days)) then 'inactive' end], null)
  from e left join od using (student_id, offering_id) join act using (student_id, offering_id)
  where coalesce(od.n, 0) >= p_overdue_min
     or (act.total > 0 and (act.last_at is null or act.last_at < now() - make_interval(days => p_inactive_days)));
end $$;
revoke all on function public.learning_alerts(int, int) from public, anon;
grant execute on function public.learning_alerts(int, int) to authenticated;
