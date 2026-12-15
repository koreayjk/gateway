-- Gateway Asia · ADVANCE — phase 5: assignments (reports).
-- assignments → submissions (what the student handed in, one row per version, never edited)
--            → submission_grades (score / comment / feedback file, hidden from the student until released).
-- Rules the server enforces, never the browser:
--   • only students enrolled in the offering submit, only to published assignments;
--   • lateness is decided by the server clock against due_at (and refused when late work is not allowed);
--   • a resubmission is a new version; the old one stays; a graded submission is final;
--   • the late penalty is copied onto the submission when it is made, so later edits to the assignment don't change it;
--   • a student sees their score and feedback only after the professor releases them.
-- Files live in the private bucket "submissions":  <assignment_id>/<student_id>/<file>   (student uploads)
--                                                   <assignment_id>/feedback/<student_id>/<file>   (professor's annotated files)

create table public.assignments (
  id               uuid primary key default gen_random_uuid(),
  offering_id      uuid not null references public.offerings (id) on delete cascade,
  module_id        uuid references public.modules (id) on delete set null,
  title            text not null check (length(btrim(title)) > 0),
  instructions     text,
  due_at           timestamptz not null,
  points           numeric(6,2) not null check (points > 0),
  allow_late       boolean not null default false,
  late_penalty_pct numeric(5,2) check (late_penalty_pct is null or late_penalty_pct between 0 and 100),  -- no default: Gateway's policy is [확인]
  file_types       text[] not null default '{}',                   -- lowercase extensions, empty = text-only or any
  rubric           jsonb not null default '[]'::jsonb check (jsonb_typeof(rubric) = 'array'),
  published        boolean not null default false,
  created_at       timestamptz not null default now(),
  check (not (file_types && array['']::text[]))
);
create index assignments_offering_idx on public.assignments (offering_id);

create table public.submissions (
  id              uuid primary key default gen_random_uuid(),
  assignment_id   uuid not null references public.assignments (id) on delete restrict,   -- an assignment with work in it cannot be deleted
  student_id      uuid not null references public.student_records (student_id) on delete restrict,
  version         int not null check (version > 0),
  file_path       text,
  body            text check (length(body) <= 50000),
  submitted_at    timestamptz not null default now(),
  is_late         boolean not null default false,
  penalty_pct     numeric(5,2) not null default 0,               -- copy of the assignment's penalty if this version was late
  unique (assignment_id, student_id, version),
  check (file_path is not null or (body is not null and length(btrim(body)) > 0))
);
create index submissions_student_idx on public.submissions (student_id);

create table public.submission_grades (
  submission_id      uuid primary key references public.submissions (id) on delete cascade,
  score              numeric(6,2) not null check (score >= 0),
  final_score        numeric(6,2) not null check (final_score >= 0),     -- score after the late penalty
  feedback           text,
  feedback_file_path text,
  graded_by          uuid references public.profiles (id),
  graded_at          timestamptz not null default now(),
  released           boolean not null default false,
  released_at        timestamptz
);

-- ---------------------------------------------------------------- helpers
create function public.assignment_offering(a uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select offering_id from public.assignments where id = a
$$;
create function public.assignment_of_path(p text) returns uuid
language sql immutable set search_path = public as $$
  select case when p ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/' then split_part(p, '/', 1)::uuid end
$$;
-- 'aid/<student>/file' -> student;  'aid/feedback/<student>/file' -> student
create function public.student_of_path(p text) returns uuid
language sql immutable set search_path = public as $$
  select case
    when p ~ '^[0-9a-f-]{36}/feedback/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/' then split_part(p, '/', 3)::uuid
    when p ~ '^[0-9a-f-]{36}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/' then split_part(p, '/', 2)::uuid end
$$;
create function public.can_upload_submission(p text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.student_of_path(p) = auth.uid() and p !~ '^[0-9a-f-]{36}/feedback/', false)
     and exists (select 1 from public.assignments a where a.id = public.assignment_of_path(p) and a.published and public.is_enrolled(a.offering_id))
$$;
create function public.can_read_submission_file(p text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.can_edit_offering(public.assignment_offering(public.assignment_of_path(p))), false)
      or (public.student_of_path(p) = auth.uid() and p !~ '^[0-9a-f-]{36}/feedback/' and public.my_role() = 'student')
      or exists (select 1 from public.submission_grades g join public.submissions s on s.id = g.submission_id
                  where g.feedback_file_path = p and g.released and s.student_id = auth.uid())
$$;

-- ---------------------------------------------------------------- RLS
alter table public.assignments enable row level security;
alter table public.submissions enable row level security;
alter table public.submission_grades enable row level security;

create policy assignments_read on public.assignments for select to authenticated
  using (public.can_edit_offering(offering_id) or (published and public.is_enrolled(offering_id)));
create policy assignments_write on public.assignments for all to authenticated
  using (public.can_edit_offering(offering_id)) with check (public.can_edit_offering(offering_id));
create policy submissions_read on public.submissions for select to authenticated using (
  public.my_role() is not null and (student_id = auth.uid() or public.can_edit_offering(public.assignment_offering(assignment_id))));
create policy grades_read on public.submission_grades for select to authenticated using (
  public.my_role() is not null and exists (select 1 from public.submissions s where s.id = submission_id and
    (public.can_edit_offering(public.assignment_offering(s.assignment_id)) or (released and s.student_id = auth.uid()))));

revoke all on public.assignments, public.submissions, public.submission_grades from anon, authenticated;
grant select on public.assignments, public.submissions, public.submission_grades to authenticated;
grant insert (offering_id, module_id, title, instructions, due_at, points, allow_late, late_penalty_pct, file_types, rubric, published),
      update (module_id, title, instructions, due_at, points, allow_late, late_penalty_pct, file_types, rubric, published),
      delete on public.assignments to authenticated;
-- submissions and submission_grades: no direct writes — submit_assignment(), grade_submission(), release_submissions().

-- ---------------------------------------------------------------- submit
-- errors: GW001 deadline passed and late work is not allowed · GW002 already graded · 22023 bad input · 42501 not allowed
create function public.submit_assignment(p_assignment uuid, p_body text default null, p_file_path text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare a public.assignments%rowtype; late boolean; ver int; sid uuid := auth.uid(); new_id uuid; fin timestamptz; ext text;
begin
  if public.my_role() is distinct from 'student' then raise exception 'students only' using errcode = '42501'; end if;
  select * into a from public.assignments where id = p_assignment;
  if not found or not a.published or not public.is_enrolled(a.offering_id) then raise exception 'assignment is not available' using errcode = '42501'; end if;
  select finalized_at into fin from public.offerings where id = a.offering_id;
  if fin is not null then raise exception 'grades are final for this offering' using errcode = '22023'; end if;
  if (p_body is null or length(btrim(p_body)) = 0) and p_file_path is null then raise exception 'submit text or a file' using errcode = '22023'; end if;
  if p_file_path is not null then
    if public.assignment_of_path(p_file_path) is distinct from a.id or public.student_of_path(p_file_path) is distinct from sid or p_file_path ~ '^[0-9a-f-]{36}/feedback/' then
      raise exception 'file must be in your own folder for this assignment' using errcode = '22023'; end if;
    if not exists (select 1 from storage.objects where bucket_id = 'submissions' and name = p_file_path) then raise exception 'file was not uploaded' using errcode = '22023'; end if;
    ext := lower(substring(p_file_path from '\.([A-Za-z0-9]+)$'));
    if cardinality(a.file_types) > 0 and (ext is null or not ext = any (a.file_types)) then
      raise exception 'file type not allowed (%)', array_to_string(a.file_types, ', ') using errcode = '22023'; end if;
  end if;
  late := now() > a.due_at;
  if late and not a.allow_late then raise exception 'the deadline has passed' using errcode = 'GW001'; end if;
  perform 1 from public.student_records where student_id = sid for update;          -- serialise this student's versions
  if exists (select 1 from public.submissions s join public.submission_grades g on g.submission_id = s.id
              where s.assignment_id = a.id and s.student_id = sid) then raise exception 'already graded' using errcode = 'GW002'; end if;
  select coalesce(max(version), 0) + 1 into ver from public.submissions where assignment_id = a.id and student_id = sid;
  insert into public.submissions (assignment_id, student_id, version, file_path, body, is_late, penalty_pct)
  values (a.id, sid, ver, p_file_path, nullif(btrim(p_body), ''), late, case when late then coalesce(a.late_penalty_pct, 0) else 0 end)
  returning id into new_id;
  return new_id;
end $$;

-- ---------------------------------------------------------------- grade and release
create function public.grade_submission(p_submission uuid, p_score numeric, p_feedback text default null, p_feedback_file text default null)
returns numeric language plpgsql security definer set search_path = public as $$
declare s public.submissions%rowtype; a public.assignments%rowtype; final numeric;
begin
  select * into s from public.submissions where id = p_submission;
  if not found then raise exception 'unknown submission' using errcode = '22023'; end if;
  select * into a from public.assignments where id = s.assignment_id;
  if not public.can_edit_offering(a.offering_id) then raise exception 'only the teaching professor or the office can grade' using errcode = '42501'; end if;
  if p_score is null or p_score < 0 or p_score > a.points then raise exception 'score must be between 0 and %', a.points using errcode = '22023'; end if;
  if s.version <> (select max(version) from public.submissions where assignment_id = s.assignment_id and student_id = s.student_id) then
    raise exception 'grade the latest version' using errcode = '22023'; end if;
  if p_feedback_file is not null and (public.assignment_of_path(p_feedback_file) is distinct from a.id or public.student_of_path(p_feedback_file) is distinct from s.student_id
       or p_feedback_file !~ '^[0-9a-f-]{36}/feedback/') then raise exception 'feedback file must be in this student''s feedback folder' using errcode = '22023'; end if;
  final := round(p_score * (1 - s.penalty_pct / 100), 2);
  insert into public.submission_grades (submission_id, score, final_score, feedback, feedback_file_path, graded_by)
  values (s.id, p_score, final, nullif(btrim(p_feedback), ''), p_feedback_file, auth.uid())
  on conflict (submission_id) do update set score = excluded.score, final_score = excluded.final_score, feedback = excluded.feedback,
    feedback_file_path = coalesce(excluded.feedback_file_path, public.submission_grades.feedback_file_path), graded_by = excluded.graded_by, graded_at = now();
  return final;
end $$;

-- release (or hide again) graded work; p_submission_ids = null means every graded submission of the assignment
create function public.release_submissions(p_assignment uuid, p_release boolean default true, p_submission_ids uuid[] default null)
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not public.can_edit_offering(public.assignment_offering(p_assignment)) then raise exception 'only the teaching professor or the office can release' using errcode = '42501'; end if;
  update public.submission_grades g set released = p_release, released_at = case when p_release then now() end
   from public.submissions s
   where s.id = g.submission_id and s.assignment_id = p_assignment and (p_submission_ids is null or s.id = any (p_submission_ids));
  get diagnostics n = row_count; return n;
end $$;

-- ---------------------------------------------------------------- private bucket
insert into storage.buckets (id, name, public) values ('submissions', 'submissions', false) on conflict (id) do nothing;
create policy submissions_files_read on storage.objects for select to authenticated
  using (bucket_id = 'submissions' and public.can_read_submission_file(name));
create policy submissions_files_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'submissions' and (public.can_upload_submission(name)
    or public.can_edit_offering(public.assignment_offering(public.assignment_of_path(name)))));
create policy submissions_files_update on storage.objects for update to authenticated
  using (bucket_id = 'submissions' and public.can_edit_offering(public.assignment_offering(public.assignment_of_path(name))))
  with check (bucket_id = 'submissions' and public.can_edit_offering(public.assignment_offering(public.assignment_of_path(name))));
-- a student may delete an upload only while no submission points at it (so a failed submit can be cleaned up)
create policy submissions_files_delete on storage.objects for delete to authenticated
  using (bucket_id = 'submissions' and (public.can_edit_offering(public.assignment_offering(public.assignment_of_path(name)))
    or (public.can_upload_submission(name) and not exists (select 1 from public.submissions s where s.file_path = name))));

-- ---------------------------------------------------------------- hardening
revoke execute on function public.assignment_offering(uuid), public.assignment_of_path(text), public.student_of_path(text),
  public.can_upload_submission(text), public.can_read_submission_file(text), public.submit_assignment(uuid, text, text),
  public.grade_submission(uuid, numeric, text, text), public.release_submissions(uuid, boolean, uuid[]) from public, anon;
grant execute on function public.assignment_offering(uuid), public.assignment_of_path(text), public.student_of_path(text),
  public.can_upload_submission(text), public.can_read_submission_file(text), public.submit_assignment(uuid, text, text),
  public.grade_submission(uuid, numeric, text, text), public.release_submissions(uuid, boolean, uuid[]) to authenticated;
