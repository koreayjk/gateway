-- Admission documents: the office files what an applicant sends (by email, post or messenger) on the applicant's card.
-- Applicants have no account yet, so only the office uploads, reads and deletes. Files live in a private bucket
-- ('admission-docs', path '<admission id>/<uuid>-<name>') and are opened through short signed URLs.
-- The label is free text ("Pastor's recommendation", "ID copy", …): which documents are required is the office's decision [확인].
create table public.admission_docs (
  id           uuid primary key default gen_random_uuid(),
  admission_id uuid not null references public.admissions (id) on delete cascade,
  label        text not null check (length(btrim(label)) between 1 and 120),
  file_path    text not null check (length(file_path) between 1 and 400),
  file_name    text check (file_name is null or length(file_name) <= 200),
  file_size    bigint check (file_size is null or file_size >= 0),
  uploaded_by  uuid references public.profiles (id),
  created_at   timestamptz not null default now()
);
create index admission_docs_idx on public.admission_docs (admission_id, created_at);
alter table public.admission_docs enable row level security;
create policy admission_docs_office on public.admission_docs for all to authenticated using (public.is_admin()) with check (public.is_admin());
revoke all on public.admission_docs from anon, authenticated;
grant select, insert, update, delete on public.admission_docs to authenticated;

insert into storage.buckets (id, name, public) values ('admission-docs', 'admission-docs', false) on conflict (id) do nothing;
create policy admission_docs_files_read on storage.objects for select to authenticated using (bucket_id = 'admission-docs' and public.is_admin());
create policy admission_docs_files_insert on storage.objects for insert to authenticated with check (bucket_id = 'admission-docs' and public.is_admin());
create policy admission_docs_files_update on storage.objects for update to authenticated using (bucket_id = 'admission-docs' and public.is_admin()) with check (bucket_id = 'admission-docs' and public.is_admin());
create policy admission_docs_files_delete on storage.objects for delete to authenticated using (bucket_id = 'admission-docs' and public.is_admin());
