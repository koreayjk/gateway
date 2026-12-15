-- Gateway Asia · ADVANCE — phase 4: course content and lecture viewing.
-- modules (weeks) → lessons (Vimeo video / reading / file / link), per-student viewing progress,
-- a private Storage bucket for course files, and one setting (the attendance threshold).
-- Who may do what:
--   • the teaching professor (and the office) edit content;
--   • only students ENROLLED in the offering read it, and only once a module's opens_at has passed;
--   • viewing progress is written only by record_progress(): it can go up but never down.

-- ---------------------------------------------------------------- settings
create table public.settings (
  key        text primary key,
  value      jsonb not null,
  note       text,
  updated_at timestamptz not null default now()
);
alter table public.settings enable row level security;
create policy settings_read on public.settings for select to authenticated using (public.my_role() is not null);
create policy settings_admin on public.settings for all to authenticated using (public.is_admin()) with check (public.is_admin());
revoke all on public.settings from anon, authenticated;
grant select on public.settings to authenticated;
grant insert, update, delete on public.settings to authenticated;
-- 90 % was the demo's placeholder; Gateway has not confirmed an attendance rule [확인]. The office can change it.
insert into public.settings (key, value, note)
values ('attendance_percent', '90', 'Share of a lecture video that counts as watched. Placeholder, not confirmed by Gateway.');

-- ---------------------------------------------------------------- content
create table public.modules (
  id          uuid primary key default gen_random_uuid(),
  offering_id uuid not null references public.offerings (id) on delete cascade,
  position    int not null check (position > 0),
  title       text not null check (length(btrim(title)) > 0),
  opens_at    timestamptz not null default now(),
  created_at  timestamptz not null default now(),
  unique (offering_id, position)
);

create table public.lessons (
  id             uuid primary key default gen_random_uuid(),
  module_id      uuid not null references public.modules (id) on delete cascade,
  position       int not null check (position > 0),
  title          text not null check (length(btrim(title)) > 0),
  kind           text not null check (kind in ('video', 'reading', 'file', 'link')),
  video_provider text check (video_provider = 'vimeo'),
  video_ref      text check (video_ref ~ '^[0-9]{6,12}$'),        -- digits only: it goes into a player URL
  video_hash     text check (video_hash ~ '^[0-9a-f]{6,20}$'),    -- the "h" key of unlisted Vimeo links
  duration_sec   int check (duration_sec is null or duration_sec > 0),
  file_path      text,                                            -- '<offering_id>/<uuid>-<name>' in bucket course-materials
  link_url       text check (link_url ~* '^https?://'),
  body           text,
  created_at     timestamptz not null default now(),
  unique (module_id, position),
  check (kind <> 'video' or (video_provider = 'vimeo' and video_ref is not null)),
  check (kind <> 'file' or file_path is not null),
  check (kind <> 'link' or link_url is not null)
);

create table public.lesson_progress (
  student_id   uuid not null references public.student_records (student_id) on delete cascade,
  lesson_id    uuid not null references public.lessons (id) on delete cascade,
  percent      smallint not null default 0 check (percent between 0 and 100),
  watched_sec  int not null default 0 check (watched_sec >= 0),
  completed_at timestamptz,
  updated_at   timestamptz not null default now(),
  primary key (student_id, lesson_id)
);
create index lesson_progress_lesson_idx on public.lesson_progress (lesson_id);

-- ---------------------------------------------------------------- helpers (answer only about the caller)
create function public.can_edit_offering(off uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_admin() or public.teaches(off)
$$;
create function public.is_enrolled(off uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.my_role() = 'student' and exists
    (select 1 from public.enrollments where student_id = auth.uid() and offering_id = off and status = 'enrolled')
$$;
create function public.module_offering(m uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select offering_id from public.modules where id = m
$$;
-- may the caller read this module's content right now?
create function public.can_view_module(m uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.modules x where x.id = m and
    (public.can_edit_offering(x.offering_id) or (public.is_enrolled(x.offering_id) and x.opens_at <= now())))
$$;
-- the offering a storage path belongs to ('<uuid>/…'), or null for anything else
create function public.offering_of_path(p text) returns uuid
language sql immutable set search_path = public as $$
  select case when p ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/' then split_part(p, '/', 1)::uuid end
$$;
create function public.can_read_material(p text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.can_edit_offering(public.offering_of_path(p)), false) or exists
    (select 1 from public.lessons l join public.modules m on m.id = l.module_id
      where l.file_path = p and public.is_enrolled(m.offering_id) and m.opens_at <= now())
$$;

-- a lesson's file must live under its own offering's folder
create function public.check_lesson_file() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.file_path is not null and public.offering_of_path(new.file_path) is distinct from public.module_offering(new.module_id) then
    raise exception 'file must be stored under the offering''s own folder' using errcode = '22023';
  end if;
  return new;
end $$;
create trigger lessons_file_check before insert or update of file_path, module_id on public.lessons
  for each row execute function public.check_lesson_file();

-- ---------------------------------------------------------------- RLS
alter table public.modules enable row level security;
alter table public.lessons enable row level security;
alter table public.lesson_progress enable row level security;

create policy modules_read on public.modules for select to authenticated using (public.can_view_module(id));
create policy modules_write on public.modules for all to authenticated
  using (public.can_edit_offering(offering_id)) with check (public.can_edit_offering(offering_id));
create policy lessons_read on public.lessons for select to authenticated using (public.can_view_module(module_id));
create policy lessons_write on public.lessons for all to authenticated
  using (public.can_edit_offering(public.module_offering(module_id))) with check (public.can_edit_offering(public.module_offering(module_id)));
create policy progress_read on public.lesson_progress for select to authenticated using (
  public.my_role() is not null and (student_id = auth.uid() or public.is_admin() or exists
    (select 1 from public.lessons l where l.id = lesson_id and public.teaches(public.module_offering(l.module_id)))));

revoke all on public.modules, public.lessons, public.lesson_progress from anon, authenticated;
grant select on public.modules, public.lessons, public.lesson_progress to authenticated;
grant insert (offering_id, position, title, opens_at), update (position, title, opens_at), delete on public.modules to authenticated;
grant insert (module_id, position, title, kind, video_provider, video_ref, video_hash, duration_sec, file_path, link_url, body),
      update (position, title, kind, video_provider, video_ref, video_hash, duration_sec, file_path, link_url, body),
      delete on public.lessons to authenticated;
-- lesson_progress: no direct writes — record_progress() below.

-- ---------------------------------------------------------------- viewing progress
-- Called by the student's browser from the Vimeo player. Progress only goes up. The percentage is reported by the
-- browser, so it is a record of what the player said, not proof of attendance — the office can audit it.
create function public.record_progress(p_lesson uuid, p_percent int, p_seconds int default null)
returns int language plpgsql security definer set search_path = public as $$
declare off uuid; opens timestamptz; kind_ text; need int; pct int; stored int;
begin
  if public.my_role() is distinct from 'student' then raise exception 'students only' using errcode = '42501'; end if;
  if p_percent is null or p_percent < 0 or p_percent > 100 then raise exception 'percent must be 0..100' using errcode = '22023'; end if;
  select m.offering_id, m.opens_at, l.kind into off, opens, kind_
    from public.lessons l join public.modules m on m.id = l.module_id where l.id = p_lesson;
  if not found or kind_ <> 'video' then raise exception 'not a video lesson' using errcode = '22023'; end if;
  if opens > now() or not public.is_enrolled(off) then raise exception 'lesson is not available' using errcode = '42501'; end if;
  select coalesce((value #>> '{}')::int, 90) into need from public.settings where key = 'attendance_percent';
  need := coalesce(need, 90); pct := p_percent;
  insert into public.lesson_progress (student_id, lesson_id, percent, watched_sec, completed_at)
  values (auth.uid(), p_lesson, pct, greatest(coalesce(p_seconds, 0), 0), case when pct >= need then now() end)
  on conflict (student_id, lesson_id) do update set
    percent = greatest(public.lesson_progress.percent, excluded.percent),
    watched_sec = greatest(public.lesson_progress.watched_sec, excluded.watched_sec),
    completed_at = coalesce(public.lesson_progress.completed_at, case when greatest(public.lesson_progress.percent, excluded.percent) >= need then now() end),
    updated_at = now()
  returning percent into stored;
  return stored;
end $$;

-- ---------------------------------------------------------------- course files (private bucket)
insert into storage.buckets (id, name, public) values ('course-materials', 'course-materials', false) on conflict (id) do nothing;
create policy course_materials_read on storage.objects for select to authenticated
  using (bucket_id = 'course-materials' and public.can_read_material(name));
create policy course_materials_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'course-materials' and public.can_edit_offering(public.offering_of_path(name)));
create policy course_materials_update on storage.objects for update to authenticated
  using (bucket_id = 'course-materials' and public.can_edit_offering(public.offering_of_path(name)))
  with check (bucket_id = 'course-materials' and public.can_edit_offering(public.offering_of_path(name)));
create policy course_materials_delete on storage.objects for delete to authenticated
  using (bucket_id = 'course-materials' and public.can_edit_offering(public.offering_of_path(name)));

-- ---------------------------------------------------------------- hardening
revoke execute on function public.check_lesson_file() from public, anon, authenticated;
revoke execute on function public.can_edit_offering(uuid), public.is_enrolled(uuid), public.module_offering(uuid),
  public.can_view_module(uuid), public.offering_of_path(text), public.can_read_material(text),
  public.record_progress(uuid, int, int) from public, anon;
grant execute on function public.can_edit_offering(uuid), public.is_enrolled(uuid), public.module_offering(uuid),
  public.can_view_module(uuid), public.offering_of_path(text), public.can_read_material(text),
  public.record_progress(uuid, int, int) to authenticated;
