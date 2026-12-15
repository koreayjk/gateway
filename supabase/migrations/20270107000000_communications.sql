-- Gateway Asia · ADVANCE — phase 8a: notices, academic calendar, messages, certificate requests.
-- • announcements / events share one audience model: all · students · professors · program · offering.
--   The office posts to anyone; a professor posts only to an offering they teach. A future published_at schedules a notice.
-- • messages: written only by send_message(), which enforces who may write to whom
--   (the office ↔ anyone; a professor ↔ the students they teach). Nobody reads other people's messages.
-- • doc_requests: a student asks for a certificate/transcript; the office processes it and uploads the issued PDF to the
--   private bucket `documents` (folder = the student's id). Error codes: GW301 an open request of that kind already exists.

-- ---------------------------------------------------------------- audience helper
create function public.can_see_audience(aud text, prog uuid, off uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.my_role() is not null and (
    public.is_admin()
    or aud = 'all'
    or (aud = 'students' and public.my_role() = 'student')
    or (aud = 'professors' and public.my_role() = 'professor')
    or (aud = 'program' and exists (select 1 from public.student_records r where r.student_id = auth.uid() and r.program_id = prog))
    or (aud = 'offering' and (public.is_enrolled(off) or public.teaches(off))))
$$;
create function public.can_post_audience(aud text, off uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_admin() or (public.is_professor() and aud = 'offering' and public.teaches(off))
$$;

-- ---------------------------------------------------------------- tables
create table public.announcements (
  id           uuid primary key default gen_random_uuid(),
  title        text not null check (length(btrim(title)) > 0),
  body         text not null check (length(btrim(body)) > 0),
  audience     text not null check (audience in ('all', 'students', 'professors', 'program', 'offering')),
  program_id   uuid references public.programs (id) on delete cascade,
  offering_id  uuid references public.offerings (id) on delete cascade,
  pinned       boolean not null default false,
  published_at timestamptz not null default now(),
  created_by   uuid not null default auth.uid() references public.profiles (id),
  created_at   timestamptz not null default now(),
  check ((audience = 'program') = (program_id is not null) and (audience = 'offering') = (offering_id is not null))
);
create index announcements_pub_idx on public.announcements (published_at desc);

create table public.announcement_reads (
  announcement_id uuid not null references public.announcements (id) on delete cascade,
  user_id         uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  read_at         timestamptz not null default now(),
  primary key (announcement_id, user_id)
);

create table public.events (
  id          uuid primary key default gen_random_uuid(),
  title       text not null check (length(btrim(title)) > 0),
  kind        text not null check (kind in ('academic', 'exam', 'deadline', 'holiday', 'other')),
  starts_at   timestamptz not null,
  ends_at     timestamptz,
  all_day     boolean not null default false,
  place       text,
  note        text,
  audience    text not null check (audience in ('all', 'students', 'professors', 'program', 'offering')),
  program_id  uuid references public.programs (id) on delete cascade,
  offering_id uuid references public.offerings (id) on delete cascade,
  created_by  uuid not null default auth.uid() references public.profiles (id),
  check (ends_at is null or ends_at >= starts_at),
  check ((audience = 'program') = (program_id is not null) and (audience = 'offering') = (offering_id is not null))
);
create index events_start_idx on public.events (starts_at);

create table public.messages (
  id           uuid primary key default gen_random_uuid(),
  sender_id    uuid not null references public.profiles (id) on delete cascade,
  recipient_id uuid not null references public.profiles (id) on delete cascade,
  subject      text not null check (length(btrim(subject)) between 1 and 200),
  body         text not null check (length(btrim(body)) between 1 and 20000),
  created_at   timestamptz not null default now(),
  read_at      timestamptz,
  check (sender_id <> recipient_id)
);
create index messages_recipient_idx on public.messages (recipient_id, created_at desc);
create index messages_sender_idx on public.messages (sender_id, created_at desc);

create table public.doc_requests (
  id            uuid primary key default gen_random_uuid(),
  student_id    uuid not null references public.student_records (student_id) on delete cascade,
  kind          text not null check (kind in ('enrollment', 'transcript', 'graduation', 'other')),
  note          text,
  status        text not null default 'requested' check (status in ('requested', 'processing', 'issued', 'rejected')),
  requested_at  timestamptz not null default now(),
  handled_by    uuid references public.profiles (id),
  handled_at    timestamptz,
  issued_path   text,
  reject_reason text,
  check (status <> 'issued' or issued_path is not null),
  check (status <> 'rejected' or length(btrim(coalesce(reject_reason, ''))) > 0)
);
create index doc_requests_student_idx on public.doc_requests (student_id);
create unique index doc_requests_one_open on public.doc_requests (student_id, kind) where status in ('requested', 'processing');

-- ---------------------------------------------------------------- RLS
alter table public.announcements enable row level security;
alter table public.announcement_reads enable row level security;
alter table public.events enable row level security;
alter table public.messages enable row level security;
alter table public.doc_requests enable row level security;

create policy ann_read on public.announcements for select to authenticated
  using (public.can_see_audience(audience, program_id, offering_id) and (published_at <= now() or created_by = auth.uid() or public.is_admin()));
create policy ann_insert on public.announcements for insert to authenticated with check (created_by = auth.uid() and public.can_post_audience(audience, offering_id));
create policy ann_update on public.announcements for update to authenticated
  using (public.is_admin() or (created_by = auth.uid() and public.can_post_audience(audience, offering_id)))
  with check (public.can_post_audience(audience, offering_id) and (public.is_admin() or created_by = auth.uid()));
create policy ann_delete on public.announcements for delete to authenticated using (public.is_admin() or (created_by = auth.uid() and public.can_post_audience(audience, offering_id)));

create policy reads_own on public.announcement_reads for select to authenticated using (user_id = auth.uid());
create policy reads_insert on public.announcement_reads for insert to authenticated
  with check (user_id = auth.uid() and exists (select 1 from public.announcements a where a.id = announcement_id));

create policy ev_read on public.events for select to authenticated using (public.can_see_audience(audience, program_id, offering_id) or created_by = auth.uid());
create policy ev_insert on public.events for insert to authenticated with check (created_by = auth.uid() and public.can_post_audience(audience, offering_id));
create policy ev_update on public.events for update to authenticated
  using (public.is_admin() or (created_by = auth.uid() and public.can_post_audience(audience, offering_id)))
  with check (public.can_post_audience(audience, offering_id) and (public.is_admin() or created_by = auth.uid()));
create policy ev_delete on public.events for delete to authenticated using (public.is_admin() or (created_by = auth.uid() and public.can_post_audience(audience, offering_id)));

create policy msg_read on public.messages for select to authenticated using (public.my_role() is not null and (sender_id = auth.uid() or recipient_id = auth.uid()));
create policy docreq_read on public.doc_requests for select to authenticated using (public.my_role() is not null and (student_id = auth.uid() or public.is_admin()));

revoke all on public.announcements, public.announcement_reads, public.events, public.messages, public.doc_requests from anon, authenticated;
grant select on public.announcements, public.announcement_reads, public.events, public.messages, public.doc_requests to authenticated;
grant insert (title, body, audience, program_id, offering_id, pinned, published_at, created_by), update (title, body, audience, program_id, offering_id, pinned, published_at), delete on public.announcements to authenticated;
grant insert (announcement_id) on public.announcement_reads to authenticated;
grant insert (title, kind, starts_at, ends_at, all_day, place, note, audience, program_id, offering_id, created_by), update (title, kind, starts_at, ends_at, all_day, place, note, audience, program_id, offering_id), delete on public.events to authenticated;
-- messages, doc_requests: no direct writes — the functions below.

-- ---------------------------------------------------------------- messages
-- who the caller may write to
create function public.message_contacts() returns table (id uuid, role text, full_name text, full_name_ko text)
language sql stable security definer set search_path = public as $$
  select p.id, p.role, p.full_name, p.full_name_ko from public.profiles p
   where p.active and p.id <> auth.uid() and public.my_role() is not null and (
     public.is_admin()
     or p.role = 'admin'
     or (public.my_role() = 'professor' and p.role = 'student' and public.teaches_student(p.id))
     or (public.my_role() = 'student' and p.role = 'professor' and exists (
           select 1 from public.enrollments e join public.offerings o on o.id = e.offering_id where e.student_id = auth.uid() and e.status = 'enrolled' and o.professor_id = p.id)))
$$;
create function public.send_message(p_recipient uuid, p_subject text, p_body text) returns uuid
language plpgsql security definer set search_path = public as $$
declare new_id uuid;
begin
  if public.my_role() is null then raise exception 'not allowed' using errcode = '42501'; end if;
  if not exists (select 1 from public.message_contacts() c where c.id = p_recipient) then raise exception 'you cannot write to this person' using errcode = '42501'; end if;
  insert into public.messages (sender_id, recipient_id, subject, body) values (auth.uid(), p_recipient, btrim(p_subject), btrim(p_body)) returning id into new_id;
  return new_id;
end $$;
create function public.mark_message_read(p_message uuid) returns void
language sql security definer set search_path = public as $$
  update public.messages set read_at = coalesce(read_at, now()) where id = p_message and recipient_id = auth.uid() and public.my_role() is not null
$$;

-- ---------------------------------------------------------------- certificate requests
insert into storage.buckets (id, name, public) values ('documents', 'documents', false) on conflict (id) do nothing;
create policy documents_read on storage.objects for select to authenticated
  using (bucket_id = 'documents' and public.my_role() is not null and (public.is_admin() or (storage.foldername(name))[1] = auth.uid()::text));
create policy documents_insert on storage.objects for insert to authenticated with check (bucket_id = 'documents' and public.is_admin());
create policy documents_update on storage.objects for update to authenticated using (bucket_id = 'documents' and public.is_admin()) with check (bucket_id = 'documents' and public.is_admin());
create policy documents_delete on storage.objects for delete to authenticated using (bucket_id = 'documents' and public.is_admin());

create function public.request_document(p_kind text, p_note text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare new_id uuid;
begin
  if public.my_role() is distinct from 'student' or not exists (select 1 from public.student_records where student_id = auth.uid()) then raise exception 'students only' using errcode = '42501'; end if;
  if p_kind not in ('enrollment', 'transcript', 'graduation', 'other') then raise exception 'unknown kind' using errcode = '22023'; end if;
  if exists (select 1 from public.doc_requests where student_id = auth.uid() and kind = p_kind and status in ('requested', 'processing')) then raise exception 'you already have an open request of this kind' using errcode = 'GW301'; end if;
  insert into public.doc_requests (student_id, kind, note) values (auth.uid(), p_kind, nullif(btrim(p_note), '')) returning id into new_id;
  return new_id;
end $$;

create function public.handle_document_request(p_id uuid, p_status text, p_file_path text default null, p_reason text default null) returns void
language plpgsql security definer set search_path = public as $$
declare r public.doc_requests%rowtype;
begin
  if not public.is_admin() then raise exception 'office only' using errcode = '42501'; end if;
  select * into r from public.doc_requests where id = p_id;
  if not found then raise exception 'unknown request' using errcode = '22023'; end if;
  if r.status in ('issued', 'rejected') then raise exception 'already closed' using errcode = '22023'; end if;
  if p_status not in ('processing', 'issued', 'rejected') then raise exception 'bad status' using errcode = '22023'; end if;
  if p_status = 'issued' then
    if p_file_path is null or split_part(p_file_path, '/', 1) <> r.student_id::text then raise exception 'the file must be in the student''s folder' using errcode = '22023'; end if;
    if not exists (select 1 from storage.objects where bucket_id = 'documents' and name = p_file_path) then raise exception 'file was not uploaded' using errcode = '22023'; end if;
  end if;
  if p_status = 'rejected' and length(btrim(coalesce(p_reason, ''))) = 0 then raise exception 'a reason is required' using errcode = '22023'; end if;
  update public.doc_requests set status = p_status, handled_by = auth.uid(), handled_at = now(), issued_path = case when p_status = 'issued' then p_file_path end,
    reject_reason = case when p_status = 'rejected' then btrim(p_reason) end where id = p_id;
end $$;

-- ---------------------------------------------------------------- hardening
revoke execute on function public.can_see_audience(text, uuid, uuid), public.can_post_audience(text, uuid), public.message_contacts(), public.send_message(uuid, text, text),
  public.mark_message_read(uuid), public.request_document(text, text), public.handle_document_request(uuid, text, text, text) from public, anon;
grant execute on function public.can_see_audience(text, uuid, uuid), public.can_post_audience(text, uuid), public.message_contacts(), public.send_message(uuid, text, text),
  public.mark_message_read(uuid), public.request_document(text, text), public.handle_document_request(uuid, text, text, text) to authenticated;
