-- Catalog seed (supabase/seed, loaded by hand — never by migrations, so other tests start with an empty catalog): courses, programs and requirements are loaded, shaped as intended, and loading twice changes nothing.
\set ON_ERROR_STOP on
begin;
\i supabase/seed/catalog_seed.sql
do $$ begin
  assert (select count(*) from public.programs) = 26, 'programs seeded';
  assert (select count(*) from public.programs where level = 'certificate') = 23, '23 certificates';
  assert (select count(*) from public.programs where level = 'diploma') = 2, '2 diplomas';
  assert (select count(*) from public.programs where level = 'leadership_diploma') = 1, '1 leadership diploma';
  assert (select count(*) from public.courses) = 63, 'courses seeded';
  assert (select count(*) from public.courses where credits <> 3) = 0, 'all 3-credit';
  assert (select count(*) from public.program_requirements r join public.programs p on p.id = r.program_id where p.code = 'ICS-A' and r.kind = 'required') = 3, 'ICS: three required';
  assert (select count(*) from public.program_requirements r join public.programs p on p.id = r.program_id where p.code = 'ICS-A' and r.kind = 'elective' and r.group_label = 'Choose one') = 2, 'ICS: theology I or II';
  assert not exists (select 1 from public.program_requirements r join public.programs p on p.id = r.program_id where p.code in ('MEC-A', 'MED-A', 'CMC-A')), 'open programs have no rows';
  assert (select total_credits from public.programs where code = 'CML-A') = 48, 'leadership 48';
end $$;
-- running the generated seed a second time must not add or change anything
\i supabase/seed/catalog_seed.sql
do $$ begin
  assert (select count(*) from public.programs) = 26 and (select count(*) from public.courses) = 63, 'idempotent';
end $$;
rollback;
