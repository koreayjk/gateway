-- The office's extended student record: guardian phone, authorized pick-up, health notes,
-- the six-item enrollment checklist and withdrawn status. Health information is sensitive:
-- only the office (admin) reads or writes these rows (Moses, 2026-12-05). Teachers and parents
-- keep seeing the basic `students` row only.

create table public.student_records (
  student_id   uuid primary key references public.students (id) on delete cascade,
  phone        text check (char_length(phone) <= 40),                 -- guardian phone
  pickup       text check (char_length(pickup) <= 500),               -- authorized pick-up
  health       text check (char_length(health) <= 1000),              -- allergies, medication, needs
  checklist    text[] not null default '{}'
               check (checklist <@ array['app', 'rec', 'imm', 'scr', 'int', 'reg']),
  withdrawn    boolean not null default false,
  withdrawn_on date,
  updated_by   uuid references public.profiles (id) on delete set null default auth.uid(),
  updated_at   timestamptz not null default now()
);

create trigger student_records_touch before update on public.student_records
  for each row execute function public.touch_updated_at();

revoke all on public.student_records from anon, authenticated;
grant select, insert, update, delete on public.student_records to authenticated;
alter table public.student_records enable row level security;
create policy student_records_admin on public.student_records for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
