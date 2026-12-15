-- The school calendar is public: the website's Student Life calendar and the portal read
-- the same `events` rows, and the office edits them in the portal (admin only).
--   * dates instead of timestamps: a school calendar is a list of days in Bryan, TX
--     (start_time is local Central time when an event has one)
--   * kind colours the day: off (no school) · early (1:00 PM release) · staff (staff days,
--     no classes) · sat (Saturday school) · event · notice (grading notices) · last (last day)
--   * is_public rows are readable without signing in; members also see the others
alter table public.events
  add column starts_on  date,
  add column ends_on    date,
  add column start_time time,
  add column kind       text not null default 'event' check (kind in ('off', 'early', 'staff', 'sat', 'event', 'notice', 'last')),
  add column note       text,
  add column is_public  boolean not null default true,
  add column updated_at timestamptz not null default now();

update public.events set
  starts_on  = (starts_at at time zone 'America/Chicago')::date,
  ends_on    = (ends_at at time zone 'America/Chicago')::date,
  start_time = case when all_day then null else (starts_at at time zone 'America/Chicago')::time end;

alter table public.events
  alter column starts_on set not null,
  drop column starts_at,
  drop column ends_at,
  drop column all_day,
  add constraint events_range check (ends_on is null or ends_on >= starts_on),
  add constraint events_title check (length(trim(title)) between 1 and 200);
create index events_starts_on on public.events (starts_on);
create trigger events_touch before update on public.events for each row execute function public.touch_updated_at();

drop policy events_read on public.events;
create policy events_public on public.events for select to anon, authenticated using (is_public);
create policy events_read on public.events for select to authenticated using (public.my_role() is not null);
grant select on public.events to anon;
