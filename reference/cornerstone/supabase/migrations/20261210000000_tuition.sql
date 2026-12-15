-- Tuition & billing (the office's Tuition page and a parent's read-only balance).
-- Amounts follow the school's 2026-27 tuition sheet; the rates themselves live in
-- billing_settings (one row per school year, edited by the office). Balances are not stored:
-- the portal computes them from the account setup, the extra charges and the payments
-- (payments are applied to the oldest charge first). School year = the year it starts in August.
--   * the office (admin) reads and writes everything
--   * a parent reads only their own children's accounts, charges and payments
--   * every signed-in account may read the rate table (it is published on the website anyway)

create table public.billing_settings (
  school_year int primary key check (school_year between 2000 and 2100),
  cfg         jsonb not null,                 -- rates, due day, discount % and fees (see js/portal/finance.js)
  updated_at  timestamptz not null default now()
);

create table public.tuition_accounts (
  student_id       uuid not null references public.students (id) on delete cascade,
  school_year      int not null check (school_year between 2000 and 2100),
  plan             text not null check (plan in ('I', 'II', 'III')),
  classes          smallint not null default 1 check (classes between 1 and 8),   -- Plan III: classes taken
  schedule         text not null check (schedule in ('m10', 'm12', 'sem', 'year')),
  starts_on        date,                     -- joined mid-year: billed from this month on
  sibling_discount boolean not null default true,
  discounts        jsonb not null default '[]' check (jsonb_typeof(discounts) = 'array'),  -- [{kind: pct|amt, value, note}]
  updated_at       timestamptz not null default now(),
  primary key (student_id, school_year)
);

create table public.tuition_charges (
  id          uuid primary key default gen_random_uuid(),
  student_id  uuid not null references public.students (id) on delete cascade,
  school_year int not null check (school_year between 2000 and 2100),
  kind        text not null check (kind in ('ec', 'late', 'nsf', 'sat', 'det', 'other')),
  charged_on  date not null,
  amount      numeric(10, 2) not null check (amount > 0),
  note        text check (char_length(note) <= 200),
  created_by  uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at  timestamptz not null default now()
);
create index tuition_charges_student on public.tuition_charges (student_id, school_year);

create table public.payments (
  id          uuid primary key default gen_random_uuid(),
  student_id  uuid not null references public.students (id) on delete cascade,
  school_year int not null check (school_year between 2000 and 2100),
  paid_on     date not null,
  amount      numeric(10, 2) not null check (amount > 0),
  method      text not null check (method in ('draft', 'card', 'check', 'cash')),
  note        text check (char_length(note) <= 200),
  created_by  uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at  timestamptz not null default now()
);
create index payments_student on public.payments (student_id, school_year);

create trigger tuition_accounts_touch before update on public.tuition_accounts
  for each row execute function public.touch_updated_at();
create trigger billing_settings_touch before update on public.billing_settings
  for each row execute function public.touch_updated_at();

-- grants: everyone signed in may select (RLS decides rows); writes exist only for the office's policies
revoke all on public.billing_settings, public.tuition_accounts, public.tuition_charges, public.payments from anon, authenticated;
grant select on public.billing_settings, public.tuition_accounts, public.tuition_charges, public.payments to authenticated;
grant insert, update, delete on public.billing_settings, public.tuition_accounts, public.tuition_charges, public.payments to authenticated;

alter table public.billing_settings enable row level security;
alter table public.tuition_accounts enable row level security;
alter table public.tuition_charges  enable row level security;
alter table public.payments         enable row level security;

create policy billing_settings_read on public.billing_settings for select to authenticated using (true);
create policy billing_settings_admin on public.billing_settings for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy tuition_accounts_read on public.tuition_accounts for select to authenticated
  using (public.is_admin() or public.is_guardian_of(student_id));
create policy tuition_accounts_admin on public.tuition_accounts for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy tuition_charges_read on public.tuition_charges for select to authenticated
  using (public.is_admin() or public.is_guardian_of(student_id));
create policy tuition_charges_admin on public.tuition_charges for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy payments_read on public.payments for select to authenticated
  using (public.is_admin() or public.is_guardian_of(student_id));
create policy payments_admin on public.payments for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
