-- Instructor registration applications. Approval of instructors is done by Gateway Seminary, not by the center: the center only
-- receives the applicant's registration form and forwards it unchanged. This keeps that paper trail — who applied, the form files,
-- when it went to Gateway, and Gateway's answer. Office-only (RLS); no approval logic lives here and nothing is sent automatically.
-- The form itself is Gateway's, so no form fields are modelled: the completed form is stored as files.
create table public.instructor_applications (
  id           uuid primary key default gen_random_uuid(),
  full_name    text not null check (length(btrim(full_name)) between 1 and 120),
  email        text check (email is null or email ~ '^[^\s@]+@[^\s@]+\.[^\s@]+$'),
  phone        text check (phone is null or length(phone) <= 40),
  country      text check (country is null or length(country) <= 80),
  subject_area text check (subject_area is null or length(subject_area) <= 200),
  status       text not null default 'received' check (status in ('received', 'sent', 'approved', 'declined')),
  received_on  date not null default current_date,
  sent_on      date,
  decided_on   date,
  gateway_note text check (gateway_note is null or length(gateway_note) <= 2000),
  note         text check (note is null or length(note) <= 4000),
  created_by   uuid references public.profiles (id),
  created_at   timestamptz not null default now(),
  check (sent_on is null or sent_on >= received_on),
  check (decided_on is null or sent_on is not null)
);
create index instructor_applications_status_idx on public.instructor_applications (status);

create table public.instructor_app_files (
  id             uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.instructor_applications (id) on delete cascade,
  label          text not null check (length(btrim(label)) between 1 and 120),
  file_path      text not null check (length(file_path) between 1 and 400),
  file_name      text check (file_name is null or length(file_name) <= 200),
  file_size      bigint check (file_size is null or file_size >= 0),
  uploaded_by    uuid references public.profiles (id),
  created_at     timestamptz not null default now()
);
create index instructor_app_files_idx on public.instructor_app_files (application_id, created_at);

alter table public.instructor_applications enable row level security;
alter table public.instructor_app_files enable row level security;
create policy instructor_apps_office on public.instructor_applications for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy instructor_app_files_office on public.instructor_app_files for all to authenticated using (public.is_admin()) with check (public.is_admin());
revoke all on public.instructor_applications, public.instructor_app_files from anon, authenticated;
grant select, insert, update, delete on public.instructor_applications, public.instructor_app_files to authenticated;

insert into storage.buckets (id, name, public) values ('instructor-docs', 'instructor-docs', false) on conflict (id) do nothing;
create policy instructor_docs_read on storage.objects for select to authenticated using (bucket_id = 'instructor-docs' and public.is_admin());
create policy instructor_docs_insert on storage.objects for insert to authenticated with check (bucket_id = 'instructor-docs' and public.is_admin());
create policy instructor_docs_update on storage.objects for update to authenticated using (bucket_id = 'instructor-docs' and public.is_admin()) with check (bucket_id = 'instructor-docs' and public.is_admin());
create policy instructor_docs_delete on storage.objects for delete to authenticated using (bucket_id = 'instructor-docs' and public.is_admin());
