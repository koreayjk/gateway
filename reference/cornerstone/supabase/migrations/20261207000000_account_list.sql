-- The office's Accounts page: every portal account with whether it has been used yet.
-- profiles has no sign-in data and auth.users is not exposed to the browser, so this
-- SECURITY DEFINER function joins them, and only for office staff (others get no rows).
create function public.account_list()
returns table (id uuid, role text, full_name text, email text, lang text,
               invited_at timestamptz, last_sign_in_at timestamptz, students uuid[])
language sql stable security definer set search_path = public as $$
  select p.id, p.role, p.full_name, p.email, p.lang,
         coalesce(u.invited_at, u.created_at), u.last_sign_in_at,
         coalesce((select array_agg(g.student_id order by g.student_id) from public.guardians g where g.parent_id = p.id), '{}')
  from public.profiles p
  join auth.users u on u.id = p.id
  where public.is_admin()
  order by p.role, p.full_name
$$;
revoke execute on function public.account_list() from public, anon;
grant execute on function public.account_list() to authenticated;
