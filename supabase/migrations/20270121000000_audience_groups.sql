-- Bulk notices and calendar events to a group: a cohort, a track or a Berea.
--  * announcements / events gain audience 'cohort' | 'track' | 'berea' (with cohort_id / track_id / berea_id).
--  * The office posts to any group; a Berea Leader posts only to the Berea they lead.
--  * Students see notices for their own cohort, their cohort's track and their own Berea; a Berea Leader also sees their Berea's.
-- The old 3-argument helpers stay; policies move to the new 6-argument ones.

do $$ declare r record; begin
  for r in select c.conrelid::regclass as t, c.conname from pg_constraint c
            where c.contype = 'c' and c.conrelid in ('public.announcements'::regclass, 'public.events'::regclass) and pg_get_constraintdef(c.oid) like '%audience%'
  loop execute format('alter table %s drop constraint %I', r.t, r.conname); end loop;
end $$;

alter table public.announcements add column cohort_id uuid references public.cohorts (id) on delete cascade, add column track_id uuid references public.tracks (id) on delete cascade, add column berea_id uuid references public.bereas (id) on delete cascade;
alter table public.events        add column cohort_id uuid references public.cohorts (id) on delete cascade, add column track_id uuid references public.tracks (id) on delete cascade, add column berea_id uuid references public.bereas (id) on delete cascade;

alter table public.announcements add constraint announcements_aud_ck check (
  audience in ('all', 'students', 'professors', 'program', 'offering', 'cohort', 'track', 'berea')
  and (audience = 'program') = (program_id is not null) and (audience = 'offering') = (offering_id is not null)
  and (audience = 'cohort') = (cohort_id is not null) and (audience = 'track') = (track_id is not null) and (audience = 'berea') = (berea_id is not null));
alter table public.events add constraint events_aud_ck check (
  audience in ('all', 'students', 'professors', 'program', 'offering', 'cohort', 'track', 'berea')
  and (audience = 'program') = (program_id is not null) and (audience = 'offering') = (offering_id is not null)
  and (audience = 'cohort') = (cohort_id is not null) and (audience = 'track') = (track_id is not null) and (audience = 'berea') = (berea_id is not null));

create function public.can_see_audience(aud text, prog uuid, off uuid, coh uuid, trk uuid, ber uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.can_see_audience(aud, prog, off) or (public.my_role() is not null and (
       (aud = 'cohort' and exists (select 1 from public.student_records r where r.student_id = auth.uid() and r.cohort_id = coh))
    or (aud = 'track'  and exists (select 1 from public.student_records r join public.cohorts c on c.id = r.cohort_id where r.student_id = auth.uid() and c.track_id = trk))
    or (aud = 'berea'  and (public.my_berea() = ber or public.leads_berea(ber)))))
$$;
create function public.can_post_audience(aud text, off uuid, ber uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.can_post_audience(aud, off) or (aud = 'berea' and ber is not null and public.leads_berea(ber))
$$;
revoke execute on function public.can_see_audience(text, uuid, uuid, uuid, uuid, uuid), public.can_post_audience(text, uuid, uuid) from public, anon;
grant execute on function public.can_see_audience(text, uuid, uuid, uuid, uuid, uuid), public.can_post_audience(text, uuid, uuid) to authenticated;

drop policy ann_read on public.announcements; drop policy ann_insert on public.announcements; drop policy ann_update on public.announcements; drop policy ann_delete on public.announcements;
drop policy ev_read on public.events; drop policy ev_insert on public.events; drop policy ev_update on public.events; drop policy ev_delete on public.events;

create policy ann_read on public.announcements for select to authenticated
  using (public.can_see_audience(audience, program_id, offering_id, cohort_id, track_id, berea_id) and (published_at <= now() or created_by = auth.uid() or public.is_admin()));
create policy ann_insert on public.announcements for insert to authenticated with check (created_by = auth.uid() and public.can_post_audience(audience, offering_id, berea_id));
create policy ann_update on public.announcements for update to authenticated
  using (public.is_admin() or (created_by = auth.uid() and public.can_post_audience(audience, offering_id, berea_id)))
  with check (public.can_post_audience(audience, offering_id, berea_id) and (public.is_admin() or created_by = auth.uid()));
create policy ann_delete on public.announcements for delete to authenticated using (public.is_admin() or (created_by = auth.uid() and public.can_post_audience(audience, offering_id, berea_id)));

create policy ev_read on public.events for select to authenticated using (public.can_see_audience(audience, program_id, offering_id, cohort_id, track_id, berea_id) or created_by = auth.uid());
create policy ev_insert on public.events for insert to authenticated with check (created_by = auth.uid() and public.can_post_audience(audience, offering_id, berea_id));
create policy ev_update on public.events for update to authenticated
  using (public.is_admin() or (created_by = auth.uid() and public.can_post_audience(audience, offering_id, berea_id)))
  with check (public.can_post_audience(audience, offering_id, berea_id) and (public.is_admin() or created_by = auth.uid()));
create policy ev_delete on public.events for delete to authenticated using (public.is_admin() or (created_by = auth.uid() and public.can_post_audience(audience, offering_id, berea_id)));

grant insert (cohort_id, track_id, berea_id), update (cohort_id, track_id, berea_id) on public.announcements, public.events to authenticated;
