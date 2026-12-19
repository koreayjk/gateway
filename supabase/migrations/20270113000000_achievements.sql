-- Achievements (수료증 · 디플로마 · 리더십 디플로마).
-- ADVANCE manual §9: certificates (12 hours), diplomas (24) and leadership diplomas (48). One course may count toward a
-- diploma, a leadership diploma AND one certificate — but never toward two certificates.
--  * programs.level: which kind of achievement a program is.
--  * achievement_audit(student): progress toward every active program. Diplomas and leadership diplomas are counted on their own;
--    certificates are filled one at a time (most complete first), and a COMPLETED certificate locks the courses it used.
--    A program with no requirement rows counts any passed course ("any 4 courses"); one with rows counts only the listed courses.
--    An unfinished certificate locks nothing, so courses stay free to complete another certificate.
alter table public.programs add column level text not null default 'certificate' check (level in ('certificate', 'diploma', 'leadership_diploma'));
grant insert (level), update (level) on public.programs to authenticated;

create function public.achievement_audit(p_student uuid default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare sid uuid := coalesce(p_student, auth.uid()); pids uuid[]; pcr numeric[]; used uuid[] := '{}'; out jsonb := '[]'; gpa numeric;
        p record; restricted boolean; pool uuid[]; req uuid[]; counted numeric; missing text[]; complete boolean; c uuid; cr numeric; claimed numeric; gpa_ok boolean;
begin
  if not (public.is_admin() or (sid = auth.uid() and public.my_role() = 'student')) then raise exception 'not allowed' using errcode = '42501'; end if;
  if not exists (select 1 from public.student_records where student_id = sid) then raise exception 'unknown student' using errcode = '22023'; end if;
  select array_agg(course_id), array_agg(credits) into pids, pcr
    from (select distinct on (course_id) course_id, credits from public.academic_rows(sid) where earns order by course_id) x;
  pids := coalesce(pids, '{}'); pcr := coalesce(pcr, '{}');
  select round(sum(grade_points * credits) filter (where counts_gpa) / nullif(sum(credits) filter (where counts_gpa), 0), 2) into gpa from public.academic_rows(sid);

  for p in
    select pr.*, case pr.level when 'leadership_diploma' then 1 when 'diploma' then 2 else 3 end as ord,
           (select coalesce(sum(pcr[array_position(pids, x)]), 0) from unnest(pids) x
             where not exists (select 1 from public.program_requirements r where r.program_id = pr.id)
                or exists (select 1 from public.program_requirements r where r.program_id = pr.id and r.course_id = x)) as claimable
      from public.programs pr where pr.active
     order by ord, claimable desc, pr.code
  loop
    restricted := exists (select 1 from public.program_requirements r where r.program_id = p.id);
    select coalesce(array_agg(x), '{}') into pool from unnest(pids) x
     where (p.level <> 'certificate' or not (x = any (used)))
       and (not restricted or exists (select 1 from public.program_requirements r where r.program_id = p.id and r.course_id = x));
    select coalesce(array_agg(r.course_id), '{}') into req from public.program_requirements r where r.program_id = p.id and r.kind = 'required';
    select coalesce(array_agg(co.code order by co.code), '{}') into missing from public.courses co where co.id = any (req) and not (co.id = any (pool));
    select coalesce(sum(pcr[array_position(pids, x)]), 0) into counted from unnest(pool) x;
    gpa_ok := case when p.min_gpa is null then null else coalesce(gpa >= p.min_gpa, false) end;
    complete := case when p.total_credits is null then null
                     else counted >= p.total_credits and cardinality(missing) = 0 and coalesce(gpa_ok, true) end;
    if p.level = 'certificate' and coalesce(complete, false) then
      -- lock the required courses first, then the largest remaining ones, until the credit total is reached
      claimed := 0;
      foreach c in array req loop used := used || c; claimed := claimed + pcr[array_position(pids, c)]; end loop;
      for c, cr in select x, pcr[array_position(pids, x)] from unnest(pool) x where not (x = any (req)) order by 2 desc loop
        exit when claimed >= p.total_credits;
        used := used || c; claimed := claimed + cr;
      end loop;
    end if;
    out := out || jsonb_build_object('code', p.code, 'name', p.name, 'name_ko', p.name_ko, 'level', p.level, 'total_credits', p.total_credits,
      'counted', case when p.total_credits is null then counted else least(counted, p.total_credits) end,
      'required_total', cardinality(req), 'required_missing', to_jsonb(missing), 'gpa_ok', gpa_ok, 'complete', complete);
  end loop;
  return jsonb_build_object('gpa', gpa, 'items', out);
end $$;
revoke execute on function public.achievement_audit(uuid) from public, anon;
grant execute on function public.achievement_audit(uuid) to authenticated;
