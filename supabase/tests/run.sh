#!/usr/bin/env bash
# Build a throwaway database from the migrations and run the RLS tests.
# Usage: DATABASE_URL=postgres://postgres@localhost:5432/postgres supabase/tests/run.sh
# The database must be empty (it gets a stand-in auth/storage schema). CI uses a fresh container.
set -euo pipefail
cd "$(dirname "$0")/../.."
URL="${DATABASE_URL:?set DATABASE_URL to an empty PostgreSQL database}"
psql() { command psql "$URL" -v ON_ERROR_STOP=1 -q "$@"; }
psql -f supabase/tests/supabase_stub.sql
for f in supabase/migrations/*.sql; do psql -f "$f"; done
psql -f supabase/tests/rls_test.sql
psql -f supabase/tests/rls_test_academic.sql
psql -f supabase/tests/rls_test_content.sql
psql -f supabase/tests/rls_test_assignments.sql
psql -f supabase/tests/rls_test_exams.sql
psql -f supabase/tests/rls_test_gradebook.sql
psql -f supabase/tests/rls_test_comms.sql
psql -f supabase/tests/rls_test_admissions.sql
psql -f supabase/tests/rls_test_alerts.sql
psql -f supabase/tests/rls_test_attendance.sql
psql -f supabase/tests/rls_test_cohorts.sql
psql -f supabase/tests/rls_test_protected.sql
psql -f supabase/tests/rls_test_achievements.sql
psql -f supabase/tests/rls_test_syllabi.sql
psql -f supabase/tests/rls_test_fees.sql
psql -f supabase/tests/rls_test_roles.sql
psql -f supabase/tests/rls_test_berea.sql
psql -f supabase/tests/rls_test_graduation.sql
psql -f supabase/tests/rls_test_tracks.sql
psql -f supabase/tests/rls_test_calendar.sql
psql -f supabase/tests/rls_test_audience.sql
psql -f supabase/tests/rls_test_protected_names.sql
psql -f supabase/tests/rls_test_budget.sql
psql -f supabase/tests/rls_test_catalog_seed.sql
psql -f supabase/tests/rls_test_admission_docs.sql
psql -f supabase/tests/rls_test_catalog_audit.sql
psql -f supabase/tests/rls_test_instructor_apps.sql
