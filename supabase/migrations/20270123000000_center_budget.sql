-- Center budget plan (Operations Manual: country tuition, expected students, instructor honoraria, income - expense balance).
-- One row per budget line for a term. Amounts are in USD [confirm]. Everyone in the office reads; only the Center Director writes.
create table public.budget_lines (
  id           uuid primary key default gen_random_uuid(),
  term_id      uuid not null references public.terms (id) on delete cascade,
  kind         text not null check (kind in ('income', 'expense')),
  label        text not null check (length(btrim(label)) > 0),
  country_code text check (country_code is null or country_code ~ '^[A-Z]{2}$'),   -- NULL = the whole center
  qty          numeric(10,2) not null default 1 check (qty >= 0),                   -- e.g. expected students, or courses
  unit_usd     numeric(10,2) not null default 0 check (unit_usd >= 0),
  note         text,
  created_at   timestamptz not null default now()
);
create index budget_lines_term_idx on public.budget_lines (term_id);
alter table public.budget_lines enable row level security;
create policy budget_read  on public.budget_lines for select to authenticated using (public.is_admin());
create policy budget_write on public.budget_lines for all    to authenticated using (public.is_director()) with check (public.is_director());
revoke all on public.budget_lines from anon, authenticated;
grant select on public.budget_lines to authenticated;
grant insert (term_id, kind, label, country_code, qty, unit_usd, note), update (kind, label, country_code, qty, unit_usd, note), delete on public.budget_lines to authenticated;
