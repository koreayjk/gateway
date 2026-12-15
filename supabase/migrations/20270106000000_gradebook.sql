-- Gateway Asia · ADVANCE — phase 7: gradebook, final grades, transcript, GPA, degree audit.
-- • grade_scale: the office's letter table (minimum score → letter → grade points). No default rows: Gateway's scale is [확인].
-- • grade_weights: per offering, how much assignments / quizzes / midterm / final count. Entered by the professor.
-- • gradebook(): the weighted running total per student, computed from released-or-not scores (staff only).
-- • Final grades: professor drafts and submits → the office finalizes (letters come from grade_scale) → written to enrollments.
--   Finalized grades can only be changed by the office through correct_grade(), which keeps a history.
-- • transcript() / degree_audit(): the student's own record (or the office's view of anyone).
-- Error codes: GW201 drafts incomplete · GW202 wrong state · GW203 no grade-scale row fits · GW204 grades are locked.

-- ---------------------------------------------------------------- tables
create table public.grade_scale (
  letter       text primary key check (length(btrim(letter)) between 1 and 4),
  min_score    numeric(5,2) not null unique check (min_score between 0 and 100),
  points       numeric(3,2) not null check (points >= 0),
  counts_gpa   boolean not null,            -- false for pass/fail style letters
  earns_credit boolean not null,            -- false for failing letters
  created_at   timestamptz not null default now()
);

create table public.grade_weights (
  offering_id uuid not null references public.offerings (id) on delete cascade,
  kind        text not null check (kind in ('assignment', 'quiz', 'midterm', 'final')),
  weight      numeric(5,2) not null check (weight > 0 and weight <= 100),
  primary key (offering_id, kind)
);

create table public.grade_submissions (
  offering_id  uuid primary key references public.offerings (id) on delete cascade,
  status       text not null default 'draft' check (status in ('draft', 'submitted', 'finalized')),
  submitted_at timestamptz,
  submitted_by uuid references public.profiles (id),
  finalized_at timestamptz,
  finalized_by uuid references public.profiles (id)
);

create table public.final_drafts (
  offering_id uuid not null references public.offerings (id) on delete cascade,
  student_id  uuid not null references public.student_records (student_id) on delete cascade,
  score       numeric(5,2) not null check (score between 0 and 100),
  note        text,
  updated_at  timestamptz not null default now(),
  primary key (offering_id, student_id)
);

create table public.grade_history (
  id          uuid primary key default gen_random_uuid(),
  student_id  uuid not null references public.student_records (student_id) on delete cascade,
  offering_id uuid not null references public.offerings (id) on delete cascade,
  kind        text not null check (kind in ('finalize', 'correct')),
  old_score   numeric(5,2),
  new_score   numeric(5,2) not null,
  old_letter  text,
  new_letter  text not null,
  reason      text,
  changed_by  uuid references public.profiles (id),
  changed_at  timestamptz not null default now()
);
create index grade_history_student_idx on public.grade_history (student_id);

-- ---------------------------------------------------------------- guards
create function public.grades_locked(off uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.grade_submissions where offering_id = off and status in ('submitted', 'finalized'))
$$;

create function public.guard_weights() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if public.grades_locked(coalesce(new.offering_id, old.offering_id)) then raise exception 'grades have been submitted; the weights are locked' using errcode = 'GW204'; end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
create trigger grade_weights_guard before insert or update or delete on public.grade_weights for each row execute function public.guard_weights();

-- a finalized grade cannot disappear because the enrolment was dropped afterwards
create function public.guard_final_enrollment() returns trigger
language plpgsql set search_path = public as $$
begin
  if old.final_letter is not null and new.status <> 'enrolled' then raise exception 'this enrolment has a final grade; the office must correct it first' using errcode = 'GW204'; end if;
  return new;
end $$;
create trigger enrollments_final_guard before update on public.enrollments for each row execute function public.guard_final_enrollment();

-- ---------------------------------------------------------------- RLS
alter table public.grade_scale enable row level security;
alter table public.grade_weights enable row level security;
alter table public.grade_submissions enable row level security;
alter table public.final_drafts enable row level security;
alter table public.grade_history enable row level security;

create policy scale_read on public.grade_scale for select to authenticated using (public.my_role() is not null);
create policy scale_write on public.grade_scale for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy weights_read on public.grade_weights for select to authenticated using (public.can_edit_offering(offering_id) or public.is_enrolled(offering_id));
create policy weights_write on public.grade_weights for all to authenticated using (public.can_edit_offering(offering_id)) with check (public.can_edit_offering(offering_id));
create policy gsub_read on public.grade_submissions for select to authenticated using (public.can_edit_offering(offering_id));
create policy drafts_read on public.final_drafts for select to authenticated using (public.can_edit_offering(offering_id));
create policy ghist_read on public.grade_history for select to authenticated using (public.is_admin());

revoke all on public.grade_scale, public.grade_weights, public.grade_submissions, public.final_drafts, public.grade_history from anon, authenticated;
grant select on public.grade_scale, public.grade_weights, public.grade_submissions, public.final_drafts, public.grade_history to authenticated;
grant insert, update, delete on public.grade_scale to authenticated;
grant insert (offering_id, kind, weight), update (weight), delete on public.grade_weights to authenticated;

-- ---------------------------------------------------------------- gradebook (staff): weighted running total per student
-- Per item: assignment = graded score / points; exam = best graded attempt / total points. An item that is closed and untouched counts 0;
-- an open or still-ungraded item is left out. A component is the average of its items; the total re-normalises over the components that exist.
create function public.gradebook(p_offering uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare w jsonb; rows jsonb;
begin
  if not public.can_edit_offering(p_offering) then raise exception 'only the teaching professor or the office can open the gradebook' using errcode = '42501'; end if;
  select coalesce(jsonb_object_agg(kind, weight), '{}') into w from public.grade_weights where offering_id = p_offering;
  with st as (select student_id from public.enrollments where offering_id = p_offering and status = 'enrolled'),
  ai as (
    select s.student_id, 'assignment'::text as kind, a.id,
           case when g.final_score is not null then g.final_score / a.points * 100
                when lat.id is null and a.due_at < now() and not a.allow_late then 0 end as pct
      from st s cross join public.assignments a
      left join lateral (select sb.id from public.submissions sb where sb.assignment_id = a.id and sb.student_id = s.student_id order by sb.version desc limit 1) lat on true
      left join public.submission_grades g on g.submission_id = lat.id
     where a.offering_id = p_offering and a.published and a.points > 0),
  xi as (
    select s.student_id, x.kind, x.id,
           case when best.score is not null then best.score / nullif(tot.t, 0) * 100
                when not exists (select 1 from public.attempts t where t.assessment_id = x.id and t.student_id = s.student_id) and x.closes_at < now() then 0 end as pct
      from st s cross join public.assessments x
      left join lateral (select max(sc.score) as score from public.attempts t join public.attempt_scores sc on sc.attempt_id = t.id where t.assessment_id = x.id and t.student_id = s.student_id) best on true
      left join lateral (select sum(points) as t from public.assessment_items where assessment_id = x.id) tot on true
     where x.offering_id = p_offering and x.published),
  comp as (select student_id, kind, round(avg(pct), 2) as pct from (select * from ai union all select * from xi) u group by student_id, kind)
  select coalesce(jsonb_agg(jsonb_build_object(
      'student_id', st.student_id,
      'components', coalesce((select jsonb_object_agg(c.kind, c.pct) from comp c where c.student_id = st.student_id and c.pct is not null), '{}'),
      'total', (select round(sum(c.pct * gw.weight) / nullif(sum(gw.weight), 0), 2) from comp c join public.grade_weights gw on gw.offering_id = p_offering and gw.kind = c.kind where c.student_id = st.student_id and c.pct is not null))), '[]')
    into rows from st;
  return jsonb_build_object('weights', w, 'students', rows);
end $$;

-- ---------------------------------------------------------------- final grades
create function public.save_final_draft(p_offering uuid, p_student uuid, p_score numeric, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.can_edit_offering(p_offering) then raise exception 'only the teaching professor or the office can do this' using errcode = '42501'; end if;
  if public.grades_locked(p_offering) then raise exception 'grades have been submitted' using errcode = 'GW204'; end if;
  if p_score is null or p_score < 0 or p_score > 100 then raise exception 'score must be between 0 and 100' using errcode = '22023'; end if;
  if not exists (select 1 from public.enrollments where offering_id = p_offering and student_id = p_student and status = 'enrolled') then raise exception 'not enrolled' using errcode = '22023'; end if;
  insert into public.final_drafts (offering_id, student_id, score, note) values (p_offering, p_student, p_score, nullif(btrim(p_note), ''))
    on conflict (offering_id, student_id) do update set score = excluded.score, note = excluded.note, updated_at = now();
end $$;

-- fills a draft from the gradebook total for every student who has none yet; returns how many
create function public.init_final_drafts(p_offering uuid) returns int
language plpgsql security definer set search_path = public as $$
declare r jsonb; n int := 0; s jsonb;
begin
  if not public.can_edit_offering(p_offering) then raise exception 'only the teaching professor or the office can do this' using errcode = '42501'; end if;
  if public.grades_locked(p_offering) then raise exception 'grades have been submitted' using errcode = 'GW204'; end if;
  r := public.gradebook(p_offering);
  for s in select * from jsonb_array_elements(r->'students') loop
    if s->>'total' is not null and not exists (select 1 from public.final_drafts where offering_id = p_offering and student_id = (s->>'student_id')::uuid) then
      insert into public.final_drafts (offering_id, student_id, score) values (p_offering, (s->>'student_id')::uuid, least(100, (s->>'total')::numeric)); n := n + 1;
    end if;
  end loop;
  return n;
end $$;

create function public.submit_final_grades(p_offering uuid) returns void
language plpgsql security definer set search_path = public as $$
declare missing int;
begin
  if not public.can_edit_offering(p_offering) then raise exception 'only the teaching professor or the office can do this' using errcode = '42501'; end if;
  if public.grades_locked(p_offering) then raise exception 'grades were already submitted' using errcode = 'GW202'; end if;
  select count(*) into missing from public.enrollments e where e.offering_id = p_offering and e.status = 'enrolled'
     and not exists (select 1 from public.final_drafts d where d.offering_id = p_offering and d.student_id = e.student_id);
  if missing > 0 then raise exception '% enrolled student(s) have no final score yet', missing using errcode = 'GW201'; end if;
  insert into public.grade_submissions (offering_id, status, submitted_at, submitted_by) values (p_offering, 'submitted', now(), auth.uid())
    on conflict (offering_id) do update set status = 'submitted', submitted_at = now(), submitted_by = auth.uid();
end $$;

create function public.return_final_grades(p_offering uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'office only' using errcode = '42501'; end if;
  update public.grade_submissions set status = 'draft', submitted_at = null where offering_id = p_offering and status = 'submitted';
  if not found then raise exception 'nothing to return' using errcode = 'GW202'; end if;
end $$;

create function public.finalize_grades(p_offering uuid) returns int
language plpgsql security definer set search_path = public as $$
declare d record; g record; n int := 0;
begin
  if not public.is_admin() then raise exception 'office only' using errcode = '42501'; end if;
  if not exists (select 1 from public.grade_submissions where offering_id = p_offering and status = 'submitted') then raise exception 'grades have not been submitted' using errcode = 'GW202'; end if;
  if not exists (select 1 from public.grade_scale) then raise exception 'the grade scale is empty' using errcode = 'GW203'; end if;
  for d in select fd.student_id, fd.score from public.final_drafts fd join public.enrollments e on e.offering_id = fd.offering_id and e.student_id = fd.student_id and e.status = 'enrolled' where fd.offering_id = p_offering loop
    select letter, points into g from public.grade_scale where min_score <= d.score order by min_score desc limit 1;
    if not found then raise exception 'no grade-scale row fits a score of %', d.score using errcode = 'GW203'; end if;
    update public.enrollments set final_score = d.score, final_letter = g.letter, grade_points = g.points, finalized_by = auth.uid(), finalized_at = now()
     where offering_id = p_offering and student_id = d.student_id;
    insert into public.grade_history (student_id, offering_id, kind, new_score, new_letter, changed_by) values (d.student_id, p_offering, 'finalize', d.score, g.letter, auth.uid());
    n := n + 1;
  end loop;
  update public.grade_submissions set status = 'finalized', finalized_at = now(), finalized_by = auth.uid() where offering_id = p_offering;
  return n;
end $$;

create function public.correct_grade(p_student uuid, p_offering uuid, p_score numeric, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare e public.enrollments%rowtype; g record;
begin
  if not public.is_admin() then raise exception 'office only' using errcode = '42501'; end if;
  if p_reason is null or length(btrim(p_reason)) = 0 then raise exception 'a reason is required' using errcode = '22023'; end if;
  if p_score is null or p_score < 0 or p_score > 100 then raise exception 'score must be between 0 and 100' using errcode = '22023'; end if;
  select * into e from public.enrollments where student_id = p_student and offering_id = p_offering and status = 'enrolled' and final_letter is not null;
  if not found then raise exception 'no finalized grade to correct' using errcode = 'GW202'; end if;
  select letter, points into g from public.grade_scale where min_score <= p_score order by min_score desc limit 1;
  if not found then raise exception 'no grade-scale row fits a score of %', p_score using errcode = 'GW203'; end if;
  update public.enrollments set final_score = p_score, final_letter = g.letter, grade_points = g.points, finalized_by = auth.uid(), finalized_at = now() where student_id = p_student and offering_id = p_offering;
  update public.final_drafts set score = p_score, updated_at = now() where offering_id = p_offering and student_id = p_student;
  insert into public.grade_history (student_id, offering_id, kind, old_score, new_score, old_letter, new_letter, reason, changed_by)
    values (p_student, p_offering, 'correct', e.final_score, p_score, e.final_letter, g.letter, btrim(p_reason), auth.uid());
end $$;

-- ---------------------------------------------------------------- transcript and degree audit
create function public.academic_rows(sid uuid)
returns table (course_id uuid, code text, title text, title_ko text, credits numeric, term_id uuid, term_code text, term_name text, term_name_ko text, starts_on date,
               final_score numeric, final_letter text, grade_points numeric, counts_gpa boolean, earns boolean)
language sql stable security definer set search_path = public as $$
  select c.id, c.code, c.title, c.title_ko, c.credits, t.id, t.code, t.name, t.name_ko, t.starts_on, e.final_score, e.final_letter, e.grade_points,
         coalesce(gs.counts_gpa, false) and e.final_letter is not null, coalesce(gs.earns_credit, false) and e.final_letter is not null
    from public.enrollments e join public.offerings o on o.id = e.offering_id join public.courses c on c.id = o.course_id join public.terms t on t.id = o.term_id
    left join public.grade_scale gs on gs.letter = e.final_letter
   where e.student_id = sid and e.status = 'enrolled'
$$;

create function public.transcript(p_student uuid default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare sid uuid := coalesce(p_student, auth.uid()); rec public.student_records%rowtype; pr public.profiles%rowtype; terms jsonb; cum jsonb;
begin
  if not (public.is_admin() or (sid = auth.uid() and public.my_role() = 'student')) then raise exception 'not allowed' using errcode = '42501'; end if;
  select * into rec from public.student_records where student_id = sid; if not found then raise exception 'unknown student' using errcode = '22023'; end if;
  select * into pr from public.profiles where id = sid;
  select coalesce(jsonb_agg(jsonb_build_object('term_id', term_id, 'code', term_code, 'name', term_name, 'name_ko', term_name_ko, 'starts_on', starts_on, 'courses', courses,
      'credits_earned', earned, 'gpa', gpa) order by starts_on), '[]') into terms
    from (select term_id, term_code, term_name, term_name_ko, starts_on,
                 jsonb_agg(jsonb_build_object('code', code, 'title', title, 'title_ko', title_ko, 'credits', credits, 'score', final_score, 'letter', final_letter, 'points', grade_points, 'counts_gpa', counts_gpa) order by code) as courses,
                 coalesce(sum(credits) filter (where earns), 0) as earned,
                 round(sum(grade_points * credits) filter (where counts_gpa) / nullif(sum(credits) filter (where counts_gpa), 0), 2) as gpa
            from public.academic_rows(sid) group by term_id, term_code, term_name, term_name_ko, starts_on) t;
  select jsonb_build_object(
      'credits_earned', coalesce((select sum(credits) from (select distinct on (course_id) course_id, credits from public.academic_rows(sid) where earns order by course_id) x), 0),
      'gpa', (select round(sum(grade_points * credits) filter (where counts_gpa) / nullif(sum(credits) filter (where counts_gpa), 0), 2) from public.academic_rows(sid))) into cum;
  return jsonb_build_object('student', jsonb_build_object('student_id', sid, 'student_no', rec.student_no, 'name', pr.full_name, 'name_ko', pr.full_name_ko, 'status', rec.status, 'admitted_on', rec.admitted_on,
      'program', (select jsonb_build_object('code', p.code, 'name', p.name, 'name_ko', p.name_ko) from public.programs p where p.id = rec.program_id)), 'terms', terms, 'cumulative', cum);
end $$;

-- repeated courses: credits are counted once; every attempt counts in the GPA [확인 with the office]
create function public.degree_audit(p_student uuid default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare sid uuid := coalesce(p_student, auth.uid()); rec public.student_records%rowtype; p public.programs%rowtype; earned numeric; gpa numeric;
        req jsonb; elect numeric; credits_ok boolean; gpa_ok boolean; req_ok boolean; unset text[] := '{}';
begin
  if not (public.is_admin() or (sid = auth.uid() and public.my_role() = 'student')) then raise exception 'not allowed' using errcode = '42501'; end if;
  select * into rec from public.student_records where student_id = sid; if not found then raise exception 'unknown student' using errcode = '22023'; end if;
  select coalesce(sum(credits), 0) into earned from (select distinct on (course_id) course_id, credits from public.academic_rows(sid) where earns order by course_id) x;
  select round(sum(grade_points * credits) filter (where counts_gpa) / nullif(sum(credits) filter (where counts_gpa), 0), 2) into gpa from public.academic_rows(sid);
  if rec.program_id is null then return jsonb_build_object('program', null, 'credits_earned', earned, 'gpa', gpa, 'unset', jsonb_build_array('program')); end if;
  select * into p from public.programs where id = rec.program_id;
  select coalesce(jsonb_agg(jsonb_build_object('code', c.code, 'title', c.title, 'title_ko', c.title_ko, 'credits', c.credits, 'done', exists (select 1 from public.academic_rows(sid) a where a.course_id = c.id and a.earns)) order by c.code), '[]') into req
    from public.program_requirements r join public.courses c on c.id = r.course_id where r.program_id = p.id and r.kind = 'required';
  select coalesce(sum(credits), 0) into elect from (select distinct on (a.course_id) a.course_id, a.credits from public.academic_rows(sid) a
     join public.program_requirements r on r.course_id = a.course_id and r.program_id = p.id and r.kind = 'elective' where a.earns order by a.course_id) x;
  credits_ok := case when p.total_credits is null then null else earned >= p.total_credits end;
  gpa_ok := case when p.min_gpa is null then null else coalesce(gpa >= p.min_gpa, false) end;
  req_ok := case when jsonb_array_length(req) = 0 then null else not exists (select 1 from jsonb_array_elements(req) x where not (x->>'done')::boolean) end;
  if credits_ok is null then unset := array_append(unset, 'total_credits'); end if;
  if gpa_ok is null then unset := array_append(unset, 'min_gpa'); end if;
  if req_ok is null then unset := array_append(unset, 'required_courses'); end if;
  return jsonb_build_object('program', jsonb_build_object('code', p.code, 'name', p.name, 'name_ko', p.name_ko, 'total_credits', p.total_credits, 'min_gpa', p.min_gpa),
    'credits_earned', earned, 'gpa', gpa, 'elective_credits', elect, 'required', req,
    'checks', jsonb_build_object('credits', credits_ok, 'gpa', gpa_ok, 'required', req_ok), 'unset', to_jsonb(unset),
    'eligible', coalesce(credits_ok, false) and coalesce(gpa_ok, false) and coalesce(req_ok, false));
end $$;

-- ---------------------------------------------------------------- hardening
revoke execute on function public.academic_rows(uuid), public.guard_weights(), public.guard_final_enrollment() from public, anon, authenticated;
revoke execute on function public.grades_locked(uuid), public.gradebook(uuid), public.save_final_draft(uuid, uuid, numeric, text), public.init_final_drafts(uuid), public.submit_final_grades(uuid),
  public.return_final_grades(uuid), public.finalize_grades(uuid), public.correct_grade(uuid, uuid, numeric, text), public.transcript(uuid), public.degree_audit(uuid) from public, anon;
grant execute on function public.grades_locked(uuid), public.gradebook(uuid), public.save_final_draft(uuid, uuid, numeric, text), public.init_final_drafts(uuid), public.submit_final_grades(uuid),
  public.return_final_grades(uuid), public.finalize_grades(uuid), public.correct_grade(uuid, uuid, numeric, text), public.transcript(uuid), public.degree_audit(uuid) to authenticated;
