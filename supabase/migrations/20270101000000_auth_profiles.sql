-- Gateway Asia · ADVANCE — phase 2: accounts.
-- Roles: student | professor | admin (academic office). No parents. Invitation only.
-- The role comes from auth `app_metadata.role`, which only the service role can set
-- (inside the invite-user Edge Function). Public sign-up must be disabled in Auth settings;
-- even if it were on, a user without a role gets no profile and RLS shows them nothing.

create table public.profiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  role         text not null check (role in ('student', 'professor', 'admin')),
  full_name    text not null,
  full_name_ko text,
  email        text not null,
  lang         text not null default 'ko' check (lang in ('ko', 'en')),
  active       boolean not null default true,
  created_at   timestamptz not null default now()
);
alter table public.profiles enable row level security;

-- ---------------------------------------------------------------- helpers (answer only about the caller)
create function public.my_role() returns text
language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = auth.uid() and active
$$;
create function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.my_role() = 'admin', false)
$$;
create function public.is_professor() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.my_role() = 'professor', false)
$$;

-- ---------------------------------------------------------------- triggers
-- invite flow: inviteUserByEmail creates the user, THEN the Edge Function sets app_metadata.role.
-- Both paths create / sync the profile. Only the service role can change app_metadata.
create function public.sync_profile_from_auth() returns trigger
language plpgsql security definer set search_path = public as $$
declare r text := new.raw_app_meta_data ->> 'role';
begin
  if r is null or r not in ('student', 'professor', 'admin') then return new; end if;
  insert into public.profiles (id, role, full_name, full_name_ko, email, lang)
  values (new.id, r,
          coalesce(nullif(new.raw_user_meta_data ->> 'full_name', ''), new.email),
          nullif(new.raw_user_meta_data ->> 'full_name_ko', ''),
          new.email,
          case when new.raw_user_meta_data ->> 'lang' = 'en' then 'en' else 'ko' end)
  on conflict (id) do update set role = excluded.role
    where public.profiles.role is distinct from excluded.role;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.sync_profile_from_auth();
create trigger on_auth_user_role_changed after update of raw_app_meta_data on auth.users
  for each row when (old.raw_app_meta_data ->> 'role' is distinct from new.raw_app_meta_data ->> 'role')
  execute function public.sync_profile_from_auth();

-- ---------------------------------------------------------------- RLS
-- read (active accounts only): yourself; the office reads everyone; members see the faculty/office directory.
create policy profiles_select on public.profiles for select to authenticated
  using (public.my_role() is not null and (id = auth.uid() or public.is_admin() or role in ('professor', 'admin')));
-- write: only your own display language / Korean name. Role, email and active are NOT writable
-- from the API (column grants below); the office deactivates accounts via set_account_active().
create policy profiles_update_own on public.profiles for update to authenticated
  using (id = auth.uid() and active) with check (id = auth.uid());
revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (lang, full_name_ko) on public.profiles to authenticated;

create function public.set_account_active(target uuid, make_active boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'only the office can do this' using errcode = '42501'; end if;
  if target = auth.uid() then raise exception 'you cannot deactivate yourself' using errcode = '22023'; end if;
  update public.profiles set active = make_active where id = target;
end $$;

-- ---------------------------------------------------------------- hardening
revoke execute on function public.sync_profile_from_auth() from public, anon, authenticated;
revoke execute on function public.my_role(), public.is_admin(), public.is_professor() from public, anon;
grant execute on function public.my_role(), public.is_admin(), public.is_professor() to authenticated;
revoke execute on function public.set_account_active(uuid, boolean) from public, anon;
grant execute on function public.set_account_active(uuid, boolean) to authenticated;
