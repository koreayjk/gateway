# CLAUDE.md — Gateway Asia Bible Institute · ADVANCE Program

> Read this file and `docs/01`–`05` at the start of every session.

## 1. Project

- **What**: public website + integrated academic system (LMS + student information system) for the
  ADVANCE program of Gateway Seminary, run by the official ADVANCE center **Gateway Asia Bible Institute (center P2, South Korea; contact Hyeok Kim)**, as listed at gs.edu/academics/advance-programs/advance-students/.
- **Owner / developer**: Moses Yu (INTO Study Abroad Center / IM Mission Foundation Group Corp).
- **Origin**: started from the Cornerstone Christian Academy project (`koreayjk/cornerstone`,
  Dec 2026). Its code is the base; `docs/03-재사용지도.md` says what to keep, adapt or drop, and
  `docs/reference-cornerstone-CLAUDE.md` explains how each reused feature behaves.
- **Decisions so far**: video hosting = **Vimeo** (ID stored per lesson, Player SDK for watch %). Public site and portal were rebuilt
  fresh (static, bilingual `<k>/<e>`, no framework); Cornerstone code is kept in `reference/cornerstone/` for reuse. Portal currently runs in
  demo mode (`js/portal/core.js` seeds fake data); phases 2+ in `docs/04` replace it with Supabase.
- **Status**: design proposal until Gateway approves. Keep a "Design proposal — not the official
  website" banner and `<meta name="robots" content="noindex,nofollow">` until then. Do not use the
  Gateway name or logo as official before approval.

**Naming and wording rules (Gateway ADVANCE Local Center Operations Manual 2025-26, see `docs/06`)**: a center may not use "college", "university" or "seminary" in its name — use **Gateway Asia Bible Institute**. ADVANCE is a *non-accredited* program; centers are *not* satellite campuses; students get "ADVANCE certificates/diplomas from Gateway Seminary". Logo and photos need advance@gs.edu approval before publishing. Official certificates/transcripts come from Gateway (JOSEPH); ours are center copies.

## 2. Roles

`student`, `professor`, `admin` (academic office). There are **no parents**. Invitation only; no
public sign-up. Students watch lectures, submit reports, take quizzes and exams, and see their
grades, credits and records. Professors build course content, set and grade assignments and exams,
and keep the gradebook. The office runs admissions, student records, terms, catalog, offerings,
enrollment, final grades, transcripts, degree audit, documents, notices, calendar and accounts.
Feature list: `docs/01-기능명세.md`. Data model and RLS: `docs/02-data-model.md`.

## 3. Architecture (same as Cornerstone)

- Static site on **GitHub Pages** (relative asset paths; the site is served under a subpath), no
  build step, no framework. Ask Moses before adding one.
- **Supabase** (Auth, Postgres, Storage, Realtime, Edge Functions) called from the browser with the
  publishable key; every table has **Row Level Security**. A **new** Supabase project — never the
  Cornerstone one. Only the URL and publishable key go in `js/supabase.js`; the service-role key
  never goes in the repo.
- Exam answer keys live in a table students can never read; grading and time limits are enforced by
  SECURITY DEFINER functions, never in the browser.
- Private Storage buckets for submissions, course materials and issued documents; downloads via
  short signed URLs.
- Migrations in `supabase/migrations` are the source of truth; RLS tests per role in
  `supabase/tests` (run in CI on PostgreSQL 16).
- Demo mode: every role can be tried with fake in-memory data (Cornerstone's `demoSb` pattern).

## 4. Design

Keep Cornerstone's system unless Moses decides otherwise: Apple-style, cinematic, photos as part of
the screen, minimal text; Inter Tight / Inter (self-hosted), Pretendard for Korean; dark and light
sections alternating; one accent colour (Gateway's, `[confirm]`); pill buttons; 22–28px radii;
mobile first at 390px with a bottom tab bar in the portal; no emoji icons, no busy cards. Printed
documents use one letterhead. Respect `prefers-reduced-motion`. Accessibility: axe-core clean.

## 5. Languages

Korean and English at least `[confirm others]`. Dictionaries per language with identical keys
(`js/i18n/<lang>.json`, `js/portal/i18n/<lang>.json`). Store codes, translate at render time.
Official documents are issued in English `[confirm: Korean copies too?]`.

## 6. Facts

Nothing about Gateway is confirmed yet. **Never invent** names, faculty, credits, tuition, dates,
accreditation or history. Put `[확인]` / `<!-- VERIFY -->` placeholders and list open items from
`docs/05-확인할질문.md` in the report. Use clearly fake demo data; never real student data.

## 7. Build plan

Follow `docs/04-진행계획.md` (steps 0–10). One PR per step; demo and live both work at the end of
each step; add tests with each feature (`npx playwright test`, desktop 1440 and mobile 390).

## 8. Working rules

- Answer and summarize for Moses **in Korean**, concisely. Code, comments and commits in English.
- Before large changes (schema, framework, new dependency, video hosting), state the plan in 3–5
  lines and wait for approval.
- Do related changes together in one pass instead of asking item by item.
- Check desktop (1440px) and mobile (390px) after UI changes.
- Never commit `.env`, service-role keys or credentials.
- After each step report: what changed, how to test it, what is next.
- **Merge automatically** once a step is finished and tested (commit, push, PR to `main`, merge after
  green CI), then report the PR link — unless Moses says otherwise for this project.
