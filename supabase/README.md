# Supabase — Gateway Asia · ADVANCE

Project **gateway** (ref `gvgduqmqcducfqlzbbei`). A dedicated project — it must never share a database or Auth
with another app (Cornerstone, TCS, …).

- `migrations/` — source of truth, applied in file-name order (SQL Editor → paste → Run, one file at a time).
  - `20270101000000_auth_profiles.sql` — phase 2: `profiles`, three roles, invitation triggers, RLS.
  - `20270102000000_academic_core.sql` — phase 3: programs, terms, courses, offerings (+ meetings), student records (+ private details, status history), enrollments, faculty. No seed data; the office enters every value. Enrolment and status changes go through functions (`enroll_student`, `drop_enrollment`, `set_student_status`, `create_student_record`).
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
