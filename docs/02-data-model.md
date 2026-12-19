# Data model (draft) — Gateway Advance

Starting point for the Supabase schema. Review with Moses before writing migrations
(CLAUDE.md: state the plan before schema changes). Tables marked *(CS)* exist in
Cornerstone and can be adapted from `cornerstone-base/supabase/migrations`.

## Roles

`profiles.role in ('student','professor','admin')`. Accounts are created by invitation only
(Edge Function `invite-user`, sets `app_metadata.role`). No public sign-up.

## Tables

```
-- people
profiles(id uuid pk = auth.users.id, role, full_name, full_name_ko, email, lang default 'ko')   (CS)
student_records(student_id pk → profiles, student_no unique, program_id, admitted_on,
                status in ('active','leave','withdrawn','completed','graduated'),
                phone, address, note_private)                                   -- office only (CS: student_records)
status_history(id, student_id, from_status, to_status, effective_on, reason, changed_by, created_at)
faculty(profile_id pk → profiles, title, bio, bio_ko, photo_path)                 -- public read for the website

-- academic structure
programs(id, code, name, name_ko, total_credits, min_gpa)
terms(id, code e.g. '2027-1', name, starts_on, ends_on, add_drop_until, grades_due_on)
courses(id, code unique, title, title_ko, credits, description)                    -- the catalog
program_requirements(program_id, course_id, kind in ('required','elective'), group_label)
offerings(id, course_id, term_id, professor_id → profiles, section, capacity,
          mode in ('online','in_person','hybrid'), weights jsonb, syllabus jsonb,
          final_submitted_at, finalized_at)                                         (CS: classes)
offering_meetings(id, offering_id, weekday, starts_at, ends_at, room)               (CS: class_meetings)
cohorts(id, number unique, name, name_ko, starts_on, ends_on, active)         (기수: 1기·2기. student_records.cohort_id = 학생의 기수, offerings.cohort_id = 강좌의 대상 기수, NULL = 모든 기수)
enrollments(student_id, offering_id, status in ('enrolled','dropped','withdrawn'),
            final_score, final_letter, grade_points, finalized_by, finalized_at)    (CS: enrollments)

-- course content
modules(id, offering_id, position, title, opens_at)
lessons(id, module_id, position, title, kind in ('video','reading','file','link'),
        video_provider, video_ref, duration_sec, file_path, body)
lesson_progress(student_id, lesson_id, watched_sec, completed_at)

-- assignments
assignments(id, offering_id, module_id null, title, instructions, due_at, points,
            allow_late bool, late_penalty_pct, file_types text[], rubric jsonb, published bool)
submissions(id, assignment_id, student_id, version, file_path, body, submitted_at, is_late,
            score, feedback, feedback_file_path, graded_by, graded_at, released bool)

-- exams
questions(id, offering_id or course_id, type in ('mc','multi','tf','short','essay'),
          prompt, options jsonb, points, tags text[], created_by)
question_keys(question_id pk, answer jsonb)          -- NEVER readable by students
assessments(id, offering_id, kind in ('quiz','midterm','final'), title, opens_at, closes_at,
            time_limit_min, attempts_allowed, shuffle bool, release in ('none','score','full'),
            released_at, published bool)
assessment_items(assessment_id, question_id, position, points)
accommodations(assessment_id, student_id, extra_min)
attempts(id, assessment_id, student_id, started_at, deadline_at, submitted_at,
         status in ('in_progress','submitted','graded'), score, blur_count)
answers(attempt_id, question_id, response jsonb, auto_score, manual_score, feedback, saved_at)

-- reused from Cornerstone (adapt audiences: all / program / offering)
announcements, announcement_reads, threads, messages, events, doc_requests,
admissions, applications, (optional) billing_settings, tuition_accounts, tuition_charges, payments
```

## Row Level Security (principles)

- **Student**: own profile and record (not `note_private`); offerings they are enrolled in and
  their modules, lessons, assignments, published assessments; own progress, submissions,
  attempts and answers; scores only when `released`; never `question_keys`, never other
  students' rows.
- **Professor**: offerings they teach and everything inside them (content, submissions,
  attempts, answers, the gradebook); their own question bank and its keys; enrolled students'
  names and student numbers, not `student_records` private fields.
- **Admin**: everything.
- Storage: private buckets `submissions/<offering>/<assignment>/<student>/…`,
  `materials/<offering>/…`, `documents/<student>/…`; downloads through short signed URLs.

## Server-side functions (SECURITY DEFINER, tested per role)

- `start_attempt(assessment_id)` → checks window, attempts left, accommodations; sets
  `deadline_at`; returns the questions without keys (shuffled if set).
- `save_answer(attempt_id, question_id, response)` → refuses after `deadline_at` (+ a short grace).
- `submit_attempt(attempt_id)` → marks submitted and auto-grades mc/multi/tf/short against
  `question_keys`; essays wait for manual scores.
- `set_student_cohort(students[], cohort)` (admin) · `enroll_cohort(cohort, offering)` (admin, all-or-nothing) · `mark_cohort_attendance(lesson, cohort, on)` (teacher of the course or admin). `enroll_student` refuses a student of another cohort when the offering has a cohort.
- `finalize_grades(offering_id)` (admin) → copies final letters/points into `enrollments`.
- `transcript(student_id)` and `degree_audit(student_id)` → terms, courses, credits, GPA,
  requirements met / missing.
- A scheduled job (or the next read) closes attempts whose `deadline_at` passed.

## Tests

Extend `supabase/tests/run.sh` (PostgreSQL 16 in CI): for each role, what it can and cannot
read or write — especially that a student can never read `question_keys`, unreleased scores,
another student's submission, or submit after the deadline.

## 보호 학생 (protected students)
`student_records.protected` (사무처만 `set_student_protected`로 변경). 보호 학생은 `student_private`의 전화·주소가 저장되지 않으며(트리거), 지정 시 기존 값은 삭제됨. 근거: ADVANCE 운영 매뉴얼 Data Security(위험 지역 학생은 학번·비밀번호만 필요). 남은 일: 교수 화면에서 보호 학생 이름 가리기, 학번+비밀번호 로그인(이메일 없는 계정).

## 수료증·디플로마 (achievements)
`programs.level` = certificate | diploma | leadership_diploma. `achievement_audit(student)`: 디플로마·리더십 디플로마는 각자 계산하고, 수료증은 가장 완성도 높은 것부터 채우며 **완성된 수료증이 쓴 과목은 다른 수료증에 쓰이지 않음**(매뉴얼 §9). 요건 과목이 없는 과정은 어떤 이수 과목이든 인정(예: 아무 4과목). 미완성 수료증은 과목을 잡아두지 않음. 근사 계산이며 최종 인정은 Gateway [확인]. 수료증별 필수 과목은 Academic Catalog를 받으면 관리자 화면(과정 → 필수·선택 과목)에서 입력.

## Syllabi (migration 20270114000000)
- `syllabi` (one per offering): status `draft | submitted | approved | returned`, instructor fields (contact, meeting_times, components, assignments, late_policy, schedule, bibliography), `submitted_at`, `reviewed_at/by`, `review_note`.
- Locked template fields (title, code, credits, description, grading scale) are never stored; they are read from `courses` and `grade_scale`.
- RLS: read by the office, the offering's professor and enrolled students; the professor inserts/updates only while `draft` or `returned`; status is changed only through RPCs.
- RPCs: `submit_syllabus` (professor; GW301 if required fields are empty), `review_syllabus(approve, note)` (office; note required when returning), `reopen_syllabus` (office), `syllabus_due` (term start − 42 days; late submissions are flagged, not blocked).
- UI: professor tab "강의계획서" (`js/portal/live-syllabi.js`), office page "강의계획서 승인".

## Fee tally (migration 20270115000000)
- `fee_rates` (office only): support fee per credit, per-course cap, application, printing and graduation fees, seeded from the manual and marked `[confirm]` (the manual states the cap as both $300 and $400).
- `fee_tally(term)` (office only): per offering, enrolled students × credits × support fee, plus a term total. UI: office page "수수료 집계" with print.

## Role split (migration 20270116000000)
- `profiles.admin_title` (NULL/`director`/`registrar`): untitled office accounts count as Director. Director-only: syllabus review/reopen, fee rates, `set_admin_title`. Registrar keeps records, enrolment and admissions.
- `offering_instructors`: assistant instructors per offering. `teaches()` / `teaches_student()` include assistants; `teaches_primary()` (offerings.professor_id) is required to submit the syllabus and final grades.
- UI: Academic structure → "사무국 직함", offering drawer → "주 강사 · 보조 강사".

## Application fields (no migration; stored in `applications.answers`)
- Added: `birth_date` (18+ enforced by the Edge Function), `years_christian` (≥1), `pastor_name`, `pastor_email` (church endorsement; the automatic request email waits for email setup), `ref1_*` (required) and `ref2_*`, `enrollment_type` (`credit`|`audit`), `other_school` (dual enrolment), `ethics` (Ethical Conduct Standard).
- **The `submit-application` Edge Function must be redeployed** (paste `supabase/dashboard/submit-application.ts`) or the new form is rejected.

## Berea groups (migration 20270117000000)
- Concept: `docs/07-베뢰아-운영모델.pdf` (KO + EN). Institute → country → **Berea** (learning group, Acts 17:11) → students. Never call a group a "branch", "center" or "campus" (ADVANCE naming rules).
- `bereas` (country_code, names, leader_id → professor account, active); `student_records.berea_id` (office only, `set_student_berea`); `offerings.berea_id` (NULL = shared Zoom class, set = Berea-only class); `courses.is_core` (taught live by the Institute).
- `study_plan_items` (student, course, planned term): written by the student's Berea leader or the office, read by the student.
- RPCs: `berea_overview(berea)` (leader/office dashboard: credits earned, in progress, plan; protected students never show an email), `leader_enroll` (leader enrols own students; shared or own-Berea classes only). `enroll_student` is now a thin office-only wrapper over `enroll_student_core`, which also refuses another Berea's local class.
- UI: office → Academic structure → "베뢰아" tab, bulk assign on Students, Berea select on the offering form, "핵심 과목" on the course form; professor → "베뢰아" page (leader); student → "내 이수 계획" under Grades.
- Limitation: a leader is a professor-role account (the invite function supports student/professor/admin only).

## Grade scale, GPA and graduation (migration 20270118000000)
- `grade_scale` seeded (only if empty) with the manual's 12 letters: A 94 (4.0) … D- 60 (0.7), F 0 (0.3). **[confirm]** F = 0.3 is as printed in the manual and looks odd; D- is seeded as *not* earning credit because the manual only says a D passes. The office edits rows in "Final grades".
- `programs.min_gpa` defaults to 1.70 (C-, the manual's minimum for graduation); existing programs without a value were set to it.
- Retakes: `academic_rows` marks only the best attempt of a course as counting toward GPA; the transcript still lists every attempt.
- `graduation_applications` (student, program, English `printed_name`, status submitted → approved → issued, or rejected with a note). RPCs `apply_graduation` (student; program must be complete in `achievement_audit`; GW501/GW502) and `review_graduation` (office; GW503). UI: student card under Grades, office page "졸업 신청". The official certificate is issued by Gateway; this records the center copy.

## Course tracks and the 4-semester plan (migration `20270119000000_tracks.sql`)

- `tracks` — two seeded rows, all values `[확인]` and editable by the office: **KR** (Korean course: offline intensive, two courses a term, each finished in one week, one week in the first half and one in the second half; work is submitted online) and **INT** (international course: Zoom, two courses a term over 15–16 weeks, weekly deadlines). Columns: `delivery`, `semesters` (4), `courses_per_term` (2), `weeks_per_term` (15), `grace_days` (INT default 7, KR none).
- `track_plan(track, semester_no, course, position)` — the office picks the courses of each semester. A trigger refuses a third course in a semester (`GW601`) and a semester beyond the track length (`GW602`); a course appears once per track. Readable by every signed-in user, so a student sees their own plan.
- `cohorts.track_id` — a student's track is their cohort's track.
- `offerings.session_start/session_end` — the intensive week of a Korean-track course.
- `submit_assignment` — on a track with `grace_days`, work handed in after the deadline but inside the window is accepted, flagged late, and takes the assignment's late penalty (default 0). After the window it is refused (`GW001`) and the work stays at 0. Tracks without grace keep the old rule (`allow_late`).
- `create_weekly_modules(offering, start_date, weeks)` — creates Week 1..N opening a week apart; existing weeks are kept. Weeks default to the track's `weeks_per_term`.
- UI: office Academic structure → "코스 트랙" (track settings and the semester × course grid), track select on the cohort form, intensive-week dates on the offering form; professor Lessons tab → "주차 자동 생성"; student Grades page → "학기별 수강 계획".

## Calendar fill and .ics export (migration `20270120000000_calendar_seed.sql`)

- `seed_term_events(term)` (office only) adds the term start and end, the syllabus deadline (start − 42 days, for professors) and each offering's intensive week to `events`. Safe to run twice: an event with the same title and start is not added again.
- Portal: Calendar tab → "학기 일정 자동 채우기" (office) and ".ics 내려받기" (everyone, only the events they may see). `P.icsText(rows)` builds the RFC 5545 file in the browser.

## Group notices (migration `20270121000000_audience_groups.sql`)

- `announcements` and `events` accept audiences `cohort`, `track` and `berea` (with `cohort_id` / `track_id` / `berea_id`; a check keeps audience and id in step).
- Students see notices for their own cohort, their cohort's track and their own Berea. The office posts to any group; a Berea Leader posts only to the Berea they lead and also sees it.
- `can_see_audience(…6 args)` and `can_post_audience(aud, offering, berea)` wrap the earlier helpers; all four policies per table were recreated on them.

### Protected students, follow-ups (migration `20270122000000_protected_names.sql`)

- Professors no longer read a protected student's profile (`profiles_select_taught` excludes them; helper `is_protected_student`). The portal shows the student number where the lookup is empty (`P.withMasked`), and `message_contacts()` returns the number instead of the name for professors. The office sees everything; a Berea Leader keeps names (they run the local group) but never an email.
- ID + password sign-in: the Edge Function `create-protected-student` (office only; paste `supabase/dashboard/create-protected-student.ts`, Verify JWT may stay on) creates a confirmed account with the internal address `<student number, lower case>@id.example.org` and a `student_records` row with `protected = true`. The portal login accepts "email or student ID" and maps an ID (no `@`) to that address (`loginEmail` in `js/portal/core.js`). Such accounts cannot reset by email; the office resets them.

## Center budget (migration `20270123000000_center_budget.sql`)

`budget_lines(term, kind income|expense, label, country_code, qty, unit_usd, note)`. Every office account reads; only the Center Director writes (`is_director()`). The portal page "센터 예산" shows income, expenses, balance, balance by country, and can add the term's ADVANCE support fee (from `fee_tally`) as an expense line. All figures are USD and `[confirm]`.

## Catalog seed (courses and programs)

`supabase/seed/catalog_seed.sql` loads 63 courses (CLS/CLL/CLE/CLP/CLI/CLM codes, all 3 credits), 26 programs (23 certificates, diplomas CMD-A and MED-A, leadership diploma CML-A) and their `program_requirements`, from the Gateway Academic Catalog excerpt (ADVANCE programs, pp. 187–208). It lives in `supabase/seed`, **not** in migrations: paste it into the SQL Editor once; it is idempotent (`on conflict do nothing`).
Generated by `node tools/build-catalog.mjs` from `tools/catalog-data.mjs`, which also rewrites the "What each program requires" table on `programs/index.html` (between the `CATALOG:START/END` markers). Edit the data file, rerun, commit all three outputs.
Modelling: fixed courses are `required`; "A or B" alternates are `elective` with group `Choose one`; programs with no rows (CMC-A, MEC-A, MED-A) count any passed course; CMD-A/CML-A list their core plus every other catalog course as `Other courses` electives; PRC-A allows any CLP course as its "Preaching Elective".
Open points in the catalog text (marked `[확인]`): duplicate code CLP2421 in Preaching, the Mission Studies table headed "Discipleship Certificate", which courses count as diploma electives, the IMB general ministry elective. Korean titles are not seeded.

## Admission documents and audit order

`admission_docs` (migration `20270124000000`): the office files what an applicant sends (email, post, messenger) on the applicant's card. Applicants have no account, so only admins read/write; files live in the private bucket `admission-docs` (`<admission id>/<uuid>-<name>`), opened by 60-second signed URLs. The label is free text; which documents are required is the office's decision `[확인]`. There is no applicant-side upload and no automatic pastor-recommendation email yet.
`achievement_audit` (migration `20270125000000`): among certificates, programs with listed courses are filled before open "any 12 hours" ones, so Christian Ministry/Ministry Essentials cannot swallow the courses taken for a specific certificate.

## Instructor applications

Gateway Seminary approves instructors; the center only receives the registration form and forwards it unchanged. `instructor_applications` (+ `instructor_app_files`, private bucket `instructor-docs`; migration `20270126000000`) records who applied, the form files, `sent_on` (forwarded to Gateway), `decided_on` and Gateway's reply. Status: received → sent → approved/declined; office-only RLS; nothing is emailed automatically (email is deferred). The form is Gateway's, so no form fields are modelled. After Gateway approves, the office invites the person as a professor with the existing invite flow.
