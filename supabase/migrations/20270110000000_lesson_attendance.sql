-- Lecture attendance, done properly. Three things:
--  1. Online viewing counts only seconds that were really played, in order: a student cannot skip to the end. The browser sends the
--     ranges it played; the server unions them and refuses a claim that is faster than real time x 1.6 (1.5x playback is allowed).
--  2. The place where a student stopped is stored (position_sec) so they resume there.
--  3. The teacher or the office can mark students as having attended the lecture OFFLINE: that counts as watched.
--  Homework can now hang on a lecture (assignments.lesson_id).
-- The browser also caps playback at 1.5x and rolls a jump past the furthest watched point back — those are UX; the numbers above are the proof.

alter table public.lesson_progress
  add column position_sec int not null default 0 check (position_sec >= 0),
  add column duration_sec int check (duration_sec is null or duration_sec > 0),
  add column ranges       jsonb not null default '[]'::jsonb check (jsonb_typeof(ranges) = 'array'),
  add column source       text not null default 'online' check (source in ('online', 'offline')),
  add column marked_by    uuid references public.profiles (id),
  add column rate_flags   int not null default 0;     -- how many reports were faster than the allowed speed (for the office to audit)

alter table public.assignments add column lesson_id uuid references public.lessons (id) on delete set null;
create index assignments_lesson_idx on public.assignments (lesson_id);
grant insert (lesson_id), update (lesson_id) on public.assignments to authenticated;

create function public.assignments_lesson_check() returns trigger language plpgsql as $$
begin
  if new.lesson_id is not null and public.module_offering((select l.module_id from public.lessons l where l.id = new.lesson_id)) is distinct from new.offering_id then
    raise exception 'the lecture belongs to another course' using errcode = '22023';
  end if;
  return new;
end $$;
create trigger assignments_lesson_check before insert or update of lesson_id, offering_id on public.assignments
  for each row execute function public.assignments_lesson_check();

-- ---------------------------------------------------------------- helpers
create function public.mr_len(m int4multirange) returns int language sql immutable as $$
  select coalesce(sum(upper(r) - lower(r)), 0)::int from unnest(m) r $$;
create function public.ranges_to_mr(j jsonb) returns int4multirange language sql immutable as $$
  select coalesce(range_agg(int4range((x ->> 0)::int, (x ->> 1)::int, '[)')), '{}'::int4multirange) from jsonb_array_elements(j) x $$;
create function public.mr_to_ranges(m int4multirange) returns jsonb language sql immutable as $$
  select coalesce(jsonb_agg(jsonb_build_array(lower(r), upper(r))), '[]'::jsonb) from unnest(m) r $$;
revoke all on function public.mr_len(int4multirange), public.ranges_to_mr(jsonb), public.mr_to_ranges(int4multirange) from public, anon, authenticated;

-- ---------------------------------------------------------------- the student's report
-- p_ranges: [[start, end], ...] in whole seconds actually played (the browser's cumulative list for this lecture).
-- Returns {percent, position, completed, source, ranges, rejected}. Errors: 42501 not allowed · 22023 bad input.
create function public.record_watch(p_lesson uuid, p_ranges jsonb, p_position int default 0, p_duration int default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare off uuid; opens timestamptz; kind_ text; dur int; need int; cur public.lesson_progress; old_mr int4multirange; new_mr int4multirange;
        old_len int; new_len int; elapsed numeric; pct int; done boolean;
begin
  if public.my_role() is distinct from 'student' then raise exception 'students only' using errcode = '42501'; end if;
  select m.offering_id, m.opens_at, l.kind, l.duration_sec into off, opens, kind_, dur
    from public.lessons l join public.modules m on m.id = l.module_id where l.id = p_lesson;
  if not found or kind_ <> 'video' then raise exception 'not a video lesson' using errcode = '22023'; end if;
  if opens > now() or not public.is_enrolled(off) then raise exception 'lesson is not available' using errcode = '42501'; end if;
  dur := coalesce(dur, p_duration);
  if dur is null or dur < 10 or dur > 86400 then raise exception 'unknown or implausible length' using errcode = '22023'; end if;
  if p_ranges is null or jsonb_typeof(p_ranges) <> 'array' or jsonb_array_length(p_ranges) > 300 then raise exception 'bad ranges' using errcode = '22023'; end if;
  if exists (select 1 from jsonb_array_elements(p_ranges) x where jsonb_typeof(x) <> 'array' or jsonb_array_length(x) <> 2
             or (x ->> 0) !~ '^[0-9]{1,6}$' or (x ->> 1) !~ '^[0-9]{1,6}$' or (x ->> 0)::int >= (x ->> 1)::int or (x ->> 1)::int > dur + 1) then
    raise exception 'bad ranges' using errcode = '22023';
  end if;
  select coalesce((value #>> '{}')::int, 90) into need from public.settings where key = 'attendance_percent'; need := coalesce(need, 90);

  select * into cur from public.lesson_progress where student_id = auth.uid() and lesson_id = p_lesson;
  if found and cur.source = 'offline' then      -- attended in person: nothing to track
    return jsonb_build_object('percent', 100, 'position', cur.position_sec, 'completed', true, 'source', 'offline', 'ranges', cur.ranges, 'rejected', false);
  end if;
  old_mr := case when found then public.ranges_to_mr(cur.ranges) else '{}'::int4multirange end;
  new_mr := old_mr + public.ranges_to_mr(p_ranges);
  old_len := public.mr_len(old_mr); new_len := public.mr_len(new_mr);
  -- speed check: new seconds <= real seconds since the last accepted report x 1.6 (+3). The very first report gets 45 s of slack.
  elapsed := case when found then extract(epoch from now() - cur.updated_at) else 0 end;
  if new_len - old_len > elapsed * 1.6 + (case when found then 3 else 45 end) then
    if found then update public.lesson_progress set rate_flags = rate_flags + 1 where student_id = auth.uid() and lesson_id = p_lesson; end if;
    return jsonb_build_object('percent', coalesce(cur.percent, 0), 'position', coalesce(cur.position_sec, 0), 'completed', cur.completed_at is not null,
                              'source', 'online', 'ranges', coalesce(cur.ranges, '[]'::jsonb), 'rejected', true);
  end if;
  pct := least(100, (new_len * 100) / dur); done := pct >= need;
  insert into public.lesson_progress (student_id, lesson_id, percent, watched_sec, completed_at, position_sec, duration_sec, ranges, source)
  values (auth.uid(), p_lesson, pct, new_len, case when done then now() end, least(greatest(coalesce(p_position, 0), 0), dur), dur, public.mr_to_ranges(new_mr), 'online')
  on conflict (student_id, lesson_id) do update set
    percent = greatest(public.lesson_progress.percent, excluded.percent), watched_sec = excluded.watched_sec,
    completed_at = coalesce(public.lesson_progress.completed_at, excluded.completed_at), position_sec = excluded.position_sec,
    duration_sec = excluded.duration_sec, ranges = excluded.ranges, updated_at = now()
  returning * into cur;
  return jsonb_build_object('percent', cur.percent, 'position', cur.position_sec, 'completed', cur.completed_at is not null, 'source', 'online', 'ranges', cur.ranges, 'rejected', false);
end $$;
revoke all on function public.record_watch(uuid, jsonb, int, int) from public, anon;
grant execute on function public.record_watch(uuid, jsonb, int, int) to authenticated;

-- The old report took a percentage the browser simply claimed (a seek to the end counted). It is closed.
revoke execute on function public.record_progress(uuid, int, int) from authenticated;

-- ---------------------------------------------------------------- offline attendance
-- Sets EXACTLY who attended this lecture in person: p_students are marked, every other offline mark on it is removed.
-- A student who had also watched online keeps that progress when un-marked. Errors: 42501 not your course · 22023 a listed student is not enrolled.
create function public.mark_offline_attendance(p_lesson uuid, p_students uuid[])
returns int language plpgsql security definer set search_path = public as $$
declare off uuid; need int; n int := 0; r record; pct int;
begin
  select m.offering_id into off from public.lessons l join public.modules m on m.id = l.module_id where l.id = p_lesson;
  if off is null then raise exception 'unknown lesson' using errcode = '22023'; end if;
  if not public.can_edit_offering(off) then raise exception 'not allowed' using errcode = '42501'; end if;
  p_students := coalesce(p_students, '{}'::uuid[]);
  if exists (select 1 from unnest(p_students) s where not exists
      (select 1 from public.enrollments e where e.student_id = s and e.offering_id = off and e.status = 'enrolled')) then
    raise exception 'a listed student is not enrolled' using errcode = '22023';
  end if;
  select coalesce((value #>> '{}')::int, 90) into need from public.settings where key = 'attendance_percent'; need := coalesce(need, 90);
  insert into public.lesson_progress (student_id, lesson_id, percent, completed_at, source, marked_by)
  select s, p_lesson, 100, now(), 'offline', auth.uid() from unnest(p_students) s
  on conflict (student_id, lesson_id) do update set source = 'offline', percent = 100, completed_at = coalesce(public.lesson_progress.completed_at, now()),
    marked_by = auth.uid(), updated_at = now();
  get diagnostics n = row_count;
  for r in select * from public.lesson_progress where lesson_id = p_lesson and source = 'offline' and not (student_id = any (p_students)) loop
    if jsonb_array_length(r.ranges) = 0 or r.duration_sec is null then
      delete from public.lesson_progress where student_id = r.student_id and lesson_id = p_lesson;
    else
      pct := least(100, (public.mr_len(public.ranges_to_mr(r.ranges)) * 100) / r.duration_sec);
      update public.lesson_progress set source = 'online', percent = pct, marked_by = null, updated_at = now(),
        completed_at = case when pct >= need then coalesce(r.completed_at, now()) end
      where student_id = r.student_id and lesson_id = p_lesson;
    end if;
  end loop;
  return n;
end $$;
revoke all on function public.mark_offline_attendance(uuid, uuid[]) from public, anon;
grant execute on function public.mark_offline_attendance(uuid, uuid[]) to authenticated;
