-- Grade scale, GPA rules and the graduation application (Operations Manual 2025-26, Q12 and graduation).
--  * grade_scale is seeded with the manual's 12 letters when it is still empty. Two values are flagged [confirm]: the manual lists F as 0.3 grade
--    points, and does not say whether D- earns credit (seeded as NOT earning). The office can change any row in the Final grades screen.
--  * programs.min_gpa defaults to 1.70 (C-, the manual's minimum for graduation); existing programs without a value get it too.
--  * Retakes: only the best attempt of a course counts toward GPA (the transcript still lists every attempt). Implemented in academic_rows.
--  * graduation_applications: a student applies for a program they have completed, with the English name to print; the office approves, rejects, or marks it issued.
-- Error codes: GW501 program not complete · GW502 already applied · GW503 wrong state · 22023 bad input · 42501 not allowed.

insert into public.grade_scale (letter, min_score, points, counts_gpa, earns_credit)
select * from (values
  ('A', 94, 4.0, true, true), ('A-', 90, 3.7, true, true), ('B+', 87, 3.3, true, true), ('B', 84, 3.0, true, true), ('B-', 80, 2.7, true, true),
  ('C+', 77, 2.3, true, true), ('C', 74, 2.0, true, true), ('C-', 70, 1.7, true, true), ('D+', 67, 1.3, true, true), ('D', 64, 1.0, true, true),
  ('D-', 60, 0.7, true, false), ('F', 0, 0.3, true, false)) v (letter, min_score, points, counts_gpa, earns_credit)
where not exists (select 1 from public.grade_scale);

alter table public.programs alter column min_gpa set default 1.70;
update public.programs set min_gpa = 1.70 where min_gpa is null;

-- same columns as before; counts_gpa is now true only for the best attempt of each course
create or replace function public.academic_rows(sid uuid)
returns table (course_id uuid, code text, title text, title_ko text, credits numeric, term_id uuid, term_code text, term_name text, term_name_ko text, starts_on date,
               final_score numeric, final_letter text, grade_points numeric, counts_gpa boolean, earns boolean)
language sql stable security definer set search_path = public as $$
  with r as (
    select c.id cid, c.code, c.title, c.title_ko, c.credits, t.id tid, t.code tcode, t.name tname, t.name_ko tname_ko, t.starts_on, e.final_score, e.final_letter, e.grade_points,
           coalesce(gs.counts_gpa, false) and e.final_letter is not null as cg, coalesce(gs.earns_credit, false) and e.final_letter is not null as ec,
           row_number() over (partition by c.id order by (e.final_letter is not null) desc, e.grade_points desc nulls last, t.starts_on desc) rn
      from public.enrollments e join public.offerings o on o.id = e.offering_id join public.courses c on c.id = o.course_id join public.terms t on t.id = o.term_id
      left join public.grade_scale gs on gs.letter = e.final_letter
     where e.student_id = sid and e.status = 'enrolled')
  select cid, code, title, title_ko, credits, tid, tcode, tname, tname_ko, starts_on, final_score, final_letter, grade_points, cg and rn = 1, ec from r
$$;

create table public.graduation_applications (
  id           uuid primary key default gen_random_uuid(),
  student_id   uuid not null references public.student_records (student_id) on delete cascade,
  program_id   uuid not null references public.programs (id) on delete restrict,
  printed_name text not null check (printed_name ~ '^[A-Za-z][A-Za-z .''-]{1,78}$'),
  status       text not null default 'submitted' check (status in ('submitted', 'approved', 'rejected', 'issued')),
  note         text,
  applied_at   timestamptz not null default now(),
  reviewed_by  uuid references public.profiles (id) on delete set null,
  reviewed_at  timestamptz
);
create unique index graduation_open_idx on public.graduation_applications (student_id, program_id) where status in ('submitted', 'approved', 'issued');
alter table public.graduation_applications enable row level security;
create policy grad_read on public.graduation_applications for select to authenticated using (public.is_admin() or student_id = auth.uid());
revoke all on public.graduation_applications from anon, authenticated;
grant select on public.graduation_applications to authenticated;

create function public.apply_graduation(p_program uuid, p_printed_name text) returns uuid
language plpgsql security definer set search_path = public as $$
declare code text; ok boolean; nm text := regexp_replace(btrim(coalesce(p_printed_name, '')), '\s+', ' ', 'g'); id uuid;
begin
  if public.my_role() is distinct from 'student' then raise exception 'students only' using errcode = '42501'; end if;
  if nm !~ '^[A-Za-z][A-Za-z .''-]{1,78}$' then raise exception 'print the name in English letters' using errcode = '22023'; end if;
  select p.code into code from public.programs p where p.id = p_program;
  if code is null then raise exception 'unknown program' using errcode = '22023'; end if;
  select coalesce(bool_or((x ->> 'complete')::boolean), false) into ok from jsonb_array_elements(public.achievement_audit() -> 'items') x where x ->> 'code' = code;
  if not ok then raise exception 'the program is not complete yet' using errcode = 'GW501'; end if;
  if exists (select 1 from public.graduation_applications where student_id = auth.uid() and program_id = p_program and status in ('submitted', 'approved', 'issued')) then
    raise exception 'already applied' using errcode = 'GW502'; end if;
  insert into public.graduation_applications (student_id, program_id, printed_name) values (auth.uid(), p_program, nm) returning graduation_applications.id into id;
  return id;
end $$;

-- office: submitted -> approved | rejected, approved -> issued
create function public.review_graduation(p_id uuid, p_status text, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare cur text;
begin
  if not public.is_admin() then raise exception 'office only' using errcode = '42501'; end if;
  select status into cur from public.graduation_applications where id = p_id for update;
  if cur is null then raise exception 'unknown application' using errcode = '22023'; end if;
  if not ((cur = 'submitted' and p_status in ('approved', 'rejected')) or (cur = 'approved' and p_status = 'issued')) then raise exception 'not possible from %', cur using errcode = 'GW503'; end if;
  if p_status = 'rejected' and btrim(coalesce(p_note, '')) = '' then raise exception 'a note is required when rejecting' using errcode = '22023'; end if;
  update public.graduation_applications set status = p_status, note = nullif(btrim(coalesce(p_note, '')), ''), reviewed_by = auth.uid(), reviewed_at = now() where id = p_id;
end $$;
revoke execute on function public.apply_graduation(uuid, text), public.review_graduation(uuid, text, text) from public, anon;
grant execute on function public.apply_graduation(uuid, text), public.review_graduation(uuid, text, text) to authenticated;
