-- Fills the academic calendar for one term from data the office already entered (idempotent: an event with the same title and start is not added twice).
--  * term start / term end (all day, everyone)
--  * syllabus deadline (term start - 42 days, same rule as syllabus_due) for professors
--  * each offering's intensive week (Korean track), for that offering's audience
-- Office only. Returns the number of events added.
create function public.seed_term_events(p_term uuid) returns int
language plpgsql security definer set search_path = public as $$
declare t public.terms%rowtype; n int := 0; r record; c int;
begin
  if not public.is_admin() then raise exception 'office only' using errcode = '42501'; end if;
  select * into t from public.terms where id = p_term;
  if not found then raise exception 'unknown term' using errcode = '22023'; end if;

  insert into public.events (title, kind, starts_at, all_day, audience, created_by)
  select x.title, x.kind, x.d::timestamptz, true, x.aud, auth.uid()
    from (values ('Term starts · ' || t.name, 'academic', t.starts_on, 'all'), ('Term ends · ' || t.name, 'academic', t.ends_on, 'all'),
                 ('Syllabus deadline · ' || t.name, 'deadline', t.starts_on - 42, 'professors')) as x(title, kind, d, aud)
   where x.d is not null and not exists (select 1 from public.events e where e.title = x.title and e.starts_at = x.d::timestamptz);
  get diagnostics c = row_count; n := n + c;

  for r in select o.id, o.session_start, o.session_end, o.section, k.code from public.offerings o join public.courses k on k.id = o.course_id
            where o.term_id = p_term and o.session_start is not null loop
    insert into public.events (title, kind, starts_at, ends_at, all_day, audience, offering_id, created_by)
    select r.code || ' intensive week', 'academic', r.session_start::timestamptz, coalesce(r.session_end, r.session_start)::timestamptz, true, 'offering', r.id, auth.uid()
     where not exists (select 1 from public.events e where e.offering_id = r.id and e.title = r.code || ' intensive week' and e.starts_at = r.session_start::timestamptz);
    get diagnostics c = row_count; n := n + c;
  end loop;
  return n;
end $$;
revoke all on function public.seed_term_events(uuid) from public, anon;
grant execute on function public.seed_term_events(uuid) to authenticated;
