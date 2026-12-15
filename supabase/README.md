# Supabase — Gateway Asia · ADVANCE

Project **gateway** (ref `gvgduqmqcducfqlzbbei`). A dedicated project — it must never share a database or Auth
with another app (Cornerstone, TCS, …).

- `migrations/` — source of truth, applied in file-name order (SQL Editor → paste → Run, one file at a time).
  - `20270101000000_auth_profiles.sql` — phase 2: `profiles`, three roles, invitation triggers, RLS.
  - `20270102000000_academic_core.sql` — phase 3: programs, terms, courses, offerings (+ meetings), student records (+ private details, status history), enrollments, faculty. No seed data; the office enters every value. Enrolment and status changes go through functions (`enroll_student`, `drop_enrollment`, `set_student_status`, `create_student_record`).
  - `20270103000000_course_content.sql` — phase 4: weeks (`modules`), `lessons` (Vimeo / reading / file / link), `lesson_progress` (written only by `record_progress()`), a private Storage bucket `course-materials`, and the `attendance_percent` setting (90 is a placeholder).
  - `20270104000000_assignments.sql` — phase 5: `assignments`, `submissions` (one row per version), `submission_grades` (hidden from the student until released), private bucket `submissions`; submitting, grading and releasing go through `submit_assignment()`, `grade_submission()`, `release_submissions()`. Late penalty has no default [확인].
  - `20270105000000_exams.sql` — phase 6: `questions` + `question_keys` (answer keys: staff only), `assessments` (quiz / midterm / final) + `assessment_items`, `accommodations`, `attempts`, `answers`, `attempt_scores` (hidden until released). Students never read questions or keys; they get the paper from `get_attempt()` and every rule (window, attempts left, server-side deadline, autosave, auto-grading, release levels none / score / full, extra time) lives in `start_attempt()`, `save_answer()`, `submit_attempt()`, `get_attempt_result()`, `grade_answer()`, `release_assessment()`, `grant_extension()`, `sweep_attempts()`. Taken exams are frozen. Time limits, attempts and partial credit are entered by the professor [확인].
  - `20270106000000_gradebook.sql` — phase 7: `grade_scale` (the office's letter table, no defaults [확인]), `grade_weights`, `grade_submissions` + `final_drafts` (professor drafts → submits → the office finalizes into `enrollments`), `grade_history`; functions `gradebook()`, `save_final_draft()`, `init_final_drafts()`, `submit_final_grades()`, `return_final_grades()`, `finalize_grades()`, `correct_grade()`, `transcript()`, `degree_audit()`. Repeated courses: credits once, every attempt in the GPA [확인].
  - `20270107000000_communications.sql` — phase 8a: `announcements` + `events` (audience: all / students / professors / program / offering; the office posts anywhere, a professor only to an offering they teach), `announcement_reads`, `messages` (written only by `send_message()`, which limits who may write to whom), `doc_requests` + private bucket `documents` (folder = student id; the office uploads the issued PDF).
  - `20270108000000_admissions.sql` — phase 8b: `applications` (web form answers, written only by the Edge Function), `admissions` (the board's cards), `admission_events` (stage history), `move_admission()`; admin-only RLS, no anon grants, 30 applications/hour throttle.
  - `20270109000000_learning_alerts.sql` — phase 9a: `learning_alerts(inactive_days, overdue_min)` (office only, read-only; thresholds are typed by the office, no defaults).
  - `20270110000000_lesson_attendance.sql` — phase 11: `record_watch()` (only really-played seconds count; faster-than-real-time claims are refused; resume position stored), `mark_offline_attendance()` (teacher/office mark in-person attendance), `assignments.lesson_id` (homework per lecture). The old `record_progress()` is closed.
- `functions/submit-application/` — the public application form posts here (Turnstile captcha checked server-side, then a service-role insert). Deploy via Dashboard → Via Editor with `supabase/dashboard/submit-application.ts`, **Verify JWT off**; secret `TURNSTILE_SECRET` (Cloudflare Turnstile secret key), optional `ALLOWED_ORIGIN`. Put the Turnstile **site key** (public) in `js/supabase.js` → `turnstileSiteKey`; until then the form shows "not open yet".
- `functions/invite-user/` — the office invites accounts (service-role key stays in the function).
- `templates/` — invite / reset-password emails (ko + en).
- `tests/` — RLS tests: `DATABASE_URL=postgresql:///empty_db supabase/tests/run.sh` (PostgreSQL 16; CI does this).

## Dashboard settings (cannot be set from code)
Authentication → Sign In / Providers: **turn off "Allow new users to sign up"**. URL Configuration: Site URL and redirect URLs as in
`config.toml`. Email templates: paste `templates/invite.html` and `recovery.html`.

## First admin
Invite yourself from the Supabase dashboard (Authentication → Users → Invite user), accept the email, then run in the SQL editor:
```sql
update auth.users set raw_app_meta_data = raw_app_meta_data || '{"role":"admin"}' where email = 'you@example.org';
```
The trigger creates the admin profile. Later accounts are invited from the portal (Faculty & accounts → Invite).

## Deploy the invite function
```bash
supabase functions deploy invite-user --project-ref gvgduqmqcducfqlzbbei
supabase secrets set PORTAL_URL=https://koreayjk.github.io/gateway/portal/ --project-ref gvgduqmqcducfqlzbbei
```

## Deploy the invite function without a terminal
Dashboard → Edge Functions → **Deploy a new function** → **Via Editor**: name it `invite-user`, paste the whole of `supabase/dashboard/invite-user.ts`, Deploy. Then Edge Functions → Secrets: add `PORTAL_URL` (e.g. `https://koreayjk.github.io/gateway/portal/` — [확인]). `SUPABASE_URL`, `SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY` are provided by Supabase; never paste the service-role key anywhere. The file is generated: after editing `functions/invite-user/*`, run `node supabase/build-dashboard-function.mjs`.
