-- Error codes: GW301 required fields missing / note required · GW302 wrong state.
-- Syllabus approval (ADVANCE Local Center Operations Manual 2025-26, section 4).
--  * One syllabus per offering. The locked parts (title, code, credits, description, grading scale) are NOT stored here: they always come from
--    the course and the grade scale. The instructor fills in the rest and submits it; the office reviews it and approves or returns it.
--  * Instructor edits only while the status is draft or returned. Submitting records the time; due_on = term start - 42 days (6 weeks).
--    A late submission is flagged (is_late), never blocked.
--  * Review (approve / return with a note) is office-only and goes through review_syllabus. Direct writes of status fields are not granted.

create table public.syllabi (
  offering_id   uuid primary key references public.offerings (id) on delete cascade,
  status        text not null default 'draft' check (status in ('draft', 'submitted', 'approved', 'returned')),
  contact       text not null default '',
  meeting_times text not null default '',
  components    text not null default '',
  assignments   text not null default '',
  late_policy   text not null default '',
  schedule      text not null default '',
  bibliography  text not null default '',
  submitted_at  timestamptz,
  reviewed_at   timestamptz,
  reviewed_by   uuid references public.profiles (id) on delete set null,
  review_note   text,
  updated_at    timestamptz not null default now()
);
alter table public.syllabi enable row level security;

create policy syllabi_read on public.syllabi for select to authenticated
  using (public.is_admin() or public.teaches(offering_id) or public.is_enrolled(offering_id));
-- Rows are created and edited by the offering's professor (or the office) while the syllabus is still open.
create policy syllabi_insert on public.syllabi for insert to authenticated
  with check (public.can_edit_offering(offering_id) and status = 'draft');
create policy syllabi_update on public.syllabi for update to authenticated
  using (public.can_edit_offering(offering_id) and status in ('draft', 'returned'))
  with check (public.can_edit_offering(offering_id) and status in ('draft', 'returned'));
revoke all on public.syllabi from anon, authenticated;
grant select on public.syllabi to authenticated;
grant insert (offering_id, contact, meeting_times, components, assignments, late_policy, schedule, bibliography),
      update (contact, meeting_times, components, assignments, late_policy, schedule, bibliography) on public.syllabi to authenticated;

create function public.syllabi_touch() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;
create trigger syllabi_touch before update on public.syllabi for each row execute function public.syllabi_touch();
revoke execute on function public.syllabi_touch() from public, anon, authenticated;

-- Deadline for a syllabus: six weeks before the term starts (null when the term has no start date).
create function public.syllabus_due(off uuid) returns date
language sql stable security definer set search_path = public as $$
  select t.starts_on - 42 from public.offerings o join public.terms t on t.id = o.term_id
  where o.id = off and (public.is_admin() or public.teaches(off))
$$;

-- Instructor: send the syllabus to the office. Allowed from draft or returned; every instructor field must be filled in.
create function public.submit_syllabus(p_offering uuid) returns void
language plpgsql security definer set search_path = public as $$
declare s public.syllabi;
begin
  if not public.teaches(p_offering) then raise exception 'not your course' using errcode = '42501'; end if;
  select * into s from public.syllabi where offering_id = p_offering for update;
  if not found or s.status not in ('draft', 'returned') then raise exception 'cannot submit in this state' using errcode = 'GW302'; end if;
  if btrim(s.contact) = '' or btrim(s.meeting_times) = '' or btrim(s.components) = '' or btrim(s.late_policy) = '' or btrim(s.schedule) = '' then
    raise exception 'fill in contact, meeting times, components, late policy and schedule first' using errcode = 'GW301';
  end if;
  update public.syllabi set status = 'submitted', submitted_at = now(), review_note = null where offering_id = p_offering;
end $$;

-- Office: approve, or return with a note (a note is required when returning).
create function public.review_syllabus(p_offering uuid, p_approve boolean, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'office only' using errcode = '42501'; end if;
  if not p_approve and btrim(coalesce(p_note, '')) = '' then raise exception 'a note is required when returning' using errcode = 'GW301'; end if;
  update public.syllabi set status = case when p_approve then 'approved' else 'returned' end, reviewed_at = now(), reviewed_by = auth.uid(),
         review_note = nullif(btrim(coalesce(p_note, '')), '')
   where offering_id = p_offering and status = 'submitted';
  if not found then raise exception 'not awaiting review' using errcode = 'GW302'; end if;
end $$;

-- Office: take an approved syllabus back to the instructor (e.g. a correction after approval).
create function public.reopen_syllabus(p_offering uuid, p_note text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'office only' using errcode = '42501'; end if;
  update public.syllabi set status = 'returned', reviewed_at = now(), reviewed_by = auth.uid(), review_note = nullif(btrim(coalesce(p_note, '')), '')
   where offering_id = p_offering and status = 'approved';
  if not found then raise exception 'not approved' using errcode = 'GW302'; end if;
end $$;

revoke execute on function public.syllabus_due(uuid), public.submit_syllabus(uuid), public.review_syllabus(uuid, boolean, text), public.reopen_syllabus(uuid, text) from public, anon;
grant execute on function public.syllabus_due(uuid), public.submit_syllabus(uuid), public.review_syllabus(uuid, boolean, text), public.reopen_syllabus(uuid, text) to authenticated;
