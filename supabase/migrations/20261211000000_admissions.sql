-- Admissions pipeline (the office's board on the Students page). It follows the school's process:
-- inquiry → free 3-day trial → application → interview (principal or a board member) → enrolled,
-- or declined at any step. Enrolling creates the student record and links it here.
-- Prospective families' contact details: only the office (admin) reads or writes these rows.

create table public.admissions (
  id           uuid primary key default gen_random_uuid(),
  first_name   text not null check (char_length(first_name) between 1 and 80),
  last_name    text not null check (char_length(last_name) between 1 and 80),
  grade        smallint not null check (grade between -1 and 12),          -- -1 = Pre-K, 0 = K
  guardian     text not null check (char_length(guardian) between 1 and 120),
  phone        text check (char_length(phone) <= 40),
  email        text check (char_length(email) <= 200),
  lang         text not null default 'en' check (lang in ('en', 'ko', 'zh', 'es')),
  stage        text not null default 'inquiry' check (stage in ('inquiry', 'trial', 'applied', 'interview', 'enrolled', 'declined')),
  stage_on     date not null default current_date,                          -- the day it reached this stage
  trial_day    smallint check (trial_day between 1 and 3),                  -- free 3-day trial
  interview_on date,
  checklist    text[] not null default '{}'
               check (checklist <@ array['app', 'rec', 'imm', 'scr', 'int', 'reg']),  -- enrollment checklist
  note         text check (char_length(note) <= 500),
  student_id   uuid references public.students (id) on delete set null,   -- set when enrolled
  created_by   uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index admissions_stage on public.admissions (stage);

create trigger admissions_touch before update on public.admissions
  for each row execute function public.touch_updated_at();

revoke all on public.admissions from anon, authenticated;
grant select, insert, update, delete on public.admissions to authenticated;
alter table public.admissions enable row level security;
create policy admissions_admin on public.admissions for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
