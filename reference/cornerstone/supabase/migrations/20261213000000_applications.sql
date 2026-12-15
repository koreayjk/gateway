-- Online applications. The website's Application for Admission (forms/) is saved here when a family
-- submits it, so the office no longer depends on the family emailing the PDF. Anyone may submit
-- (insert only); only the office (admin) reads or deletes them. Bank numbers are never stored.
-- Each student on an application becomes a card on the admissions board at the "applied" stage
-- (or moves an open inquiry/trial card with the same name there), linked by application_id.

create table public.applications (
  id         uuid primary key default gen_random_uuid(),
  answers    jsonb not null check (
               jsonb_typeof(answers) = 'object'
               and octet_length(answers::text) <= 60000
               and jsonb_typeof(answers -> 'stu') = 'array'
               and jsonb_array_length(answers -> 'stu') between 1 and 4
               and not (answers ?| array['routing', 'account'])),       -- bank numbers stay off the server
  lang       text not null default 'en' check (lang in ('en', 'ko', 'zh', 'es')),
  created_at timestamptz not null default now()
);

alter table public.admissions
  add column application_id uuid references public.applications (id) on delete set null,
  add column app_index smallint check (app_index between 0 and 3);     -- which student on the application

revoke all on public.applications from anon, authenticated;
grant insert on public.applications to anon, authenticated;
grant select, delete on public.applications to authenticated;
alter table public.applications enable row level security;
create policy applications_submit on public.applications for insert to anon, authenticated with check (true);
create policy applications_admin_read on public.applications for select to authenticated using (public.is_admin());
create policy applications_admin_delete on public.applications for delete to authenticated using (public.is_admin());

-- a simple brake on floods of submissions (a small school receives a few a week)
create function public.applications_throttle() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from public.applications where created_at > now() - interval '1 hour') >= 30 then
    raise exception 'too many applications, try again later' using errcode = '54000';
  end if;
  return new;
end $$;
create trigger applications_throttle before insert on public.applications
  for each row execute function public.applications_throttle();

-- one admissions card per student on the application
create function public.applications_to_admissions() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  s jsonb; i bigint; g text; v_grade smallint; v_first text; v_last text; hit uuid;
  a jsonb := new.answers;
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
      update public.admissions ad set stage = 'applied', stage_on = current_date, grade = v_grade,
        application_id = new.id, app_index = i, phone = coalesce(ad.phone, v_phone), email = coalesce(ad.email, v_email),
        checklist = array(select distinct c from unnest(ad.checklist || array['app']) c)
      where ad.id = hit;
    else
      insert into public.admissions (first_name, last_name, grade, guardian, phone, email, lang, stage, checklist, application_id, app_index, created_by)
      values (v_first, v_last, v_grade, v_guardian, v_phone, v_email, new.lang, 'applied', array['app'], new.id, i, null);
    end if;
  end loop;
  return new;
end $$;
create trigger applications_to_admissions after insert on public.applications
  for each row execute function public.applications_to_admissions();

revoke execute on function public.applications_throttle() from public, anon, authenticated;
revoke execute on function public.applications_to_admissions() from public, anon, authenticated;
