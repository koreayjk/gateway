-- Gateway Asia · ADVANCE — phase 8b: admissions board and online applications.
-- • The website's application is filed by the Edge Function `submit-application` (captcha first, then the service role
--   inserts into `applications`). The tables below have NO grant for anon, so the captcha cannot be skipped.
-- • Every application becomes a card on the office's board at stage "applied" (or moves an open inquiry with the same email).
-- • Only the office (admin) reads or writes any of this. Stages are the office's workflow, not a rule of the school [확인].

create table public.applications (
  id         uuid primary key default gen_random_uuid(),
  answers    jsonb not null check (
               jsonb_typeof(answers) = 'object'
               and octet_length(answers::text) <= 30000
               and length(btrim(coalesce(answers ->> 'full_name', ''))) > 0
               and (answers ->> 'email') ~ '^[^\s@]+@[^\s@]+\.[^\s@]+$'
               and not (answers ?| array['password', 'card', 'routing', 'account'])),
  lang       text not null default 'ko' check (lang in ('ko', 'en')),
  created_at timestamptz not null default now()
);

create table public.admissions (
  id             uuid primary key default gen_random_uuid(),
  full_name      text not null check (length(btrim(full_name)) between 1 and 120),
  email          text check (email is null or email ~ '^[^\s@]+@[^\s@]+\.[^\s@]+$'),
  phone          text check (phone is null or length(phone) <= 40),
  country        text check (country is null or length(country) <= 80),
  church         text check (church is null or length(church) <= 200),
  ministry_area  text check (ministry_area is null or length(ministry_area) <= 60),
  lang           text not null default 'ko' check (lang in ('ko', 'en')),
  stage          text not null default 'inquiry' check (stage in ('inquiry', 'applied', 'docs', 'interview', 'admitted', 'enrolled', 'declined')),
  stage_on       date not null default current_date,
  note           text check (note is null or length(note) <= 4000),
  application_id uuid references public.applications (id) on delete set null,
  created_by     uuid references public.profiles (id),
  created_at     timestamptz not null default now()
);
create index admissions_stage_idx on public.admissions (stage);
create index admissions_email_idx on public.admissions (lower(email));

create table public.admission_events (
  id           uuid primary key default gen_random_uuid(),
  admission_id uuid not null references public.admissions (id) on delete cascade,
  from_stage   text,
  to_stage     text not null,
  note         text,
  changed_by   uuid references public.profiles (id),
  changed_at   timestamptz not null default now()
);
create index admission_events_idx on public.admission_events (admission_id, changed_at);

-- a brake on floods (a small school receives a few a week)
create function public.applications_throttle() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from public.applications where created_at > now() - interval '1 hour') >= 30 then
    raise exception 'too many applications, try again later' using errcode = '54000';
  end if;
  return new;
end $$;
create trigger applications_throttle before insert on public.applications for each row execute function public.applications_throttle();

create function public.applications_to_admissions() returns trigger
language plpgsql security definer set search_path = public as $$
declare a jsonb := new.answers; hit uuid; adm uuid; mail text := lower(btrim(a ->> 'email'));
begin
  select id into hit from public.admissions where application_id is null and stage = 'inquiry' and lower(email) = mail order by created_at desc limit 1;
  if hit is not null then
    update public.admissions set stage = 'applied', stage_on = current_date, application_id = new.id,
      phone = coalesce(phone, left(nullif(btrim(a ->> 'phone'), ''), 40)), country = coalesce(country, left(nullif(btrim(a ->> 'country'), ''), 80)),
      church = coalesce(church, left(nullif(btrim(a ->> 'church'), ''), 200)), ministry_area = coalesce(ministry_area, left(nullif(btrim(a ->> 'ministry_area'), ''), 60))
     where id = hit;
    insert into public.admission_events (admission_id, from_stage, to_stage, note) values (hit, 'inquiry', 'applied', 'Online application received');
  else
    insert into public.admissions (full_name, email, phone, country, church, ministry_area, lang, stage, application_id)
    values (left(btrim(a ->> 'full_name'), 120), mail, left(nullif(btrim(a ->> 'phone'), ''), 40), left(nullif(btrim(a ->> 'country'), ''), 80), left(nullif(btrim(a ->> 'church'), ''), 200),
            left(nullif(btrim(a ->> 'ministry_area'), ''), 60), new.lang, 'applied', new.id) returning id into adm;
    insert into public.admission_events (admission_id, from_stage, to_stage, note) values (adm, null, 'applied', 'Online application received');
  end if;
  return new;
end $$;
create trigger applications_to_admissions after insert on public.applications for each row execute function public.applications_to_admissions();

-- moving a card always leaves a trace
create function public.move_admission(p_id uuid, p_stage text, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare old_stage text;
begin
  if not public.is_admin() then raise exception 'office only' using errcode = '42501'; end if;
  if p_stage not in ('inquiry', 'applied', 'docs', 'interview', 'admitted', 'enrolled', 'declined') then raise exception 'unknown stage' using errcode = '22023'; end if;
  select stage into old_stage from public.admissions where id = p_id for update;
  if not found then raise exception 'unknown card' using errcode = '22023'; end if;
  if old_stage = p_stage then return; end if;
  update public.admissions set stage = p_stage, stage_on = current_date where id = p_id;
  insert into public.admission_events (admission_id, from_stage, to_stage, note, changed_by) values (p_id, old_stage, p_stage, nullif(btrim(p_note), ''), auth.uid());
end $$;

-- ---------------------------------------------------------------- RLS: the office only
alter table public.applications enable row level security;
alter table public.admissions enable row level security;
alter table public.admission_events enable row level security;
create policy applications_office on public.applications for select to authenticated using (public.is_admin());
create policy applications_delete on public.applications for delete to authenticated using (public.is_admin());
create policy admissions_office on public.admissions for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy admission_events_office on public.admission_events for select to authenticated using (public.is_admin());

revoke all on public.applications, public.admissions, public.admission_events from anon, authenticated;
grant select, delete on public.applications to authenticated;
grant select on public.admission_events to authenticated;
grant select, delete on public.admissions to authenticated;
grant insert (full_name, email, phone, country, church, ministry_area, lang, note, created_by), update (full_name, email, phone, country, church, ministry_area, note) on public.admissions to authenticated;
-- stage changes only through move_admission(); applications are inserted only by the Edge Function (service role).

revoke execute on function public.applications_throttle(), public.applications_to_admissions() from public, anon, authenticated;
revoke execute on function public.move_admission(uuid, text, text) from public, anon;
grant execute on function public.move_admission(uuid, text, text) to authenticated;
