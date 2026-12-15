-- Form I-20 documents for international (F-1) applicants.
-- The online application asks whether a student needs a Form I-20; those admissions are marked
-- `i20`. The office invites the parent to the Family Portal before enrollment (admissions.parent_id),
-- and the parent uploads each document on the checklist there. Files go to the private Storage
-- bucket `i20` at <admission_id>/<item>-<random>.<ext>; the office reviews each one (accepted, or
-- "please upload again" with a note) and then issues the I-20 through SEVIS.
-- RLS: the office sees everything; a parent sees only the admissions linked to their account.

alter table public.admissions
  add column i20 boolean not null default false,
  add column parent_id uuid references public.profiles (id) on delete set null;   -- family account before enrollment

-- the parent linked to this I-20 admission?
create function public.i20_family(aid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admissions where id = aid and parent_id = auth.uid() and i20 and stage <> 'declined')
$$;

create table public.i20_docs (
  id           uuid primary key default gen_random_uuid(),
  admission_id uuid not null references public.admissions (id) on delete cascade,
  item         text not null check (item in ('passport', 'funds', 'sponsor', 'records', 'immun', 'transfer')),
  file_path    text not null check (char_length(file_path) <= 300),
  file_name    text not null check (char_length(file_name) between 1 and 200),
  status       text not null default 'uploaded' check (status in ('uploaded', 'accepted', 'redo')),
  note         text check (char_length(note) <= 300),                   -- the office's reason for "upload again"
  uploaded_by  uuid references public.profiles (id) on delete set null default auth.uid(),
  uploaded_at  timestamptz not null default now(),
  reviewed_at  timestamptz,
  unique (admission_id, item),
  check (file_path like admission_id::text || '/%')
);

-- a family's upload (new or replaced) always waits for the office's review again
create function public.i20_docs_family() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then
    new.status := 'uploaded'; new.note := null; new.reviewed_at := null;
    new.uploaded_at := now(); new.uploaded_by := auth.uid();
    if tg_op = 'UPDATE' then new.admission_id := old.admission_id; new.item := old.item; end if;
  end if;
  return new;
end $$;
create trigger i20_docs_family before insert or update on public.i20_docs
  for each row execute function public.i20_docs_family();
revoke execute on function public.i20_docs_family() from public, anon, authenticated;

revoke all on public.i20_docs from anon, authenticated;
grant select, insert, update, delete on public.i20_docs to authenticated;
alter table public.i20_docs enable row level security;
create policy i20_docs_read on public.i20_docs for select to authenticated
  using (public.is_admin() or public.i20_family(admission_id));
create policy i20_docs_add on public.i20_docs for insert to authenticated
  with check (public.is_admin() or public.i20_family(admission_id));
create policy i20_docs_change on public.i20_docs for update to authenticated
  using (public.is_admin() or (public.i20_family(admission_id) and status <> 'accepted'))
  with check (public.is_admin() or public.i20_family(admission_id));
create policy i20_docs_remove on public.i20_docs for delete to authenticated
  using (public.is_admin() or (public.i20_family(admission_id) and status <> 'accepted'));

-- what a parent may know about their I-20 admissions (the admissions table itself stays office only)
create function public.my_i20()
returns table (admission_id uuid, first_name text, last_name text, grade smallint, stage text)
language sql stable security definer set search_path = public as $$
  select id, first_name, last_name, grade, stage from public.admissions
  where parent_id = auth.uid() and i20 and stage <> 'declined' order by created_at
$$;
revoke execute on function public.my_i20() from public, anon;
grant execute on function public.my_i20() to authenticated;
revoke execute on function public.i20_family(uuid) from public, anon;
grant execute on function public.i20_family(uuid) to authenticated;

-- private bucket: <admission_id>/<file>; 10 MB, PDF or photos
insert into storage.buckets (id, name, public) values ('i20', 'i20', false) on conflict (id) do nothing;
do $$ begin
  if exists (select 1 from information_schema.columns where table_schema = 'storage' and table_name = 'buckets' and column_name = 'allowed_mime_types') then
    execute $q$update storage.buckets set file_size_limit = 10485760,
      allowed_mime_types = array['application/pdf', 'image/jpeg', 'image/png', 'image/heic', 'image/heif', 'image/webp'] where id = 'i20'$q$;
  end if;
end $$;
create policy i20_files_read on storage.objects for select to authenticated
  using (bucket_id = 'i20' and (public.is_admin() or public.i20_family(((storage.foldername(name))[1])::uuid)));
create policy i20_files_add on storage.objects for insert to authenticated
  with check (bucket_id = 'i20' and (public.is_admin() or public.i20_family(((storage.foldername(name))[1])::uuid)));
create policy i20_files_remove on storage.objects for delete to authenticated
  using (bucket_id = 'i20' and (public.is_admin() or public.i20_family(((storage.foldername(name))[1])::uuid)));

-- the online application's "needs a Form I-20" answer marks its students' cards
create or replace function public.applications_to_admissions() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  s jsonb; i bigint; g text; v_grade smallint; v_first text; v_last text; hit uuid;
  a jsonb := new.answers;
  v_i20 boolean := coalesce(a ->> 'intl', '') = 'true';
  v_guardian text := left(coalesce(nullif(trim(a ->> 'moName'), ''), nullif(trim(a ->> 'faName'), ''), 'Parent / guardian'), 120);
  v_phone text := left(nullif(trim(coalesce(nullif(a ->> 'cell', ''), a ->> 'homePhone')), ''), 40);
  v_email text := left(nullif(lower(trim(a ->> 'email')), ''), 200);
begin
  for s, i in select x.e, x.n - 1 from jsonb_array_elements(a -> 'stu') with ordinality as x(e, n) loop
    v_first := left(trim(coalesce(s ->> 'first', '')), 80);
    v_last := left(trim(coalesce(s ->> 'last', '')), 80);
    if v_first = '' or v_last = '' then raise exception 'student name missing' using errcode = '23514'; end if;
    g := upper(trim(coalesce(s ->> 'grade', '')));
    v_grade := case when g = 'PK' then -1 when g = 'K' then 0 when g ~ '^\d{1,2}$' and g::int between 1 and 12 then g::smallint end;
    if v_grade is null then raise exception 'grade missing' using errcode = '23514'; end if;
    select ad.id into hit from public.admissions ad
      where ad.application_id is null and ad.stage in ('inquiry', 'trial')
        and lower(ad.first_name) = lower(v_first) and lower(ad.last_name) = lower(v_last)
      order by ad.created_at desc limit 1;
    if hit is not null then
      update public.admissions ad set stage = 'applied', stage_on = current_date, grade = v_grade, i20 = ad.i20 or v_i20,
        application_id = new.id, app_index = i, phone = coalesce(ad.phone, v_phone), email = coalesce(ad.email, v_email),
        checklist = array(select distinct c from unnest(ad.checklist || array['app']) c)
      where ad.id = hit;
    else
      insert into public.admissions (first_name, last_name, grade, guardian, phone, email, lang, stage, checklist, application_id, app_index, i20, created_by)
      values (v_first, v_last, v_grade, v_guardian, v_phone, v_email, new.lang, 'applied', array['app'], new.id, i, v_i20, null);
    end if;
  end loop;
  return new;
end $$;
revoke execute on function public.applications_to_admissions() from public, anon, authenticated;
