-- Fee tally (Operations Manual 2025-26 §2.5): the ADVANCE Support Fee is charged per credit for each enrolled student; the center reports it to Gateway.
--  * fee_rates: editable rates (office only). Seeded from the manual; the manual contradicts itself on the per-course cap, so the cap is stored as a rate to confirm.
--  * fee_tally(term): per course, enrolled students x credits x support fee per credit, plus a term total. Office only.
create table public.fee_rates (
  code       text primary key,
  label      text not null,
  label_ko   text,
  amount_usd numeric(10,2) not null check (amount_usd >= 0),
  unit       text not null check (unit in ('credit', 'student', 'course', 'item')),
  note       text
);
alter table public.fee_rates enable row level security;
create policy fee_rates_admin on public.fee_rates for all to authenticated using (public.is_admin()) with check (public.is_admin());
revoke all on public.fee_rates from anon, authenticated;
grant select, insert, update, delete on public.fee_rates to authenticated;
insert into public.fee_rates (code, label, label_ko, amount_usd, unit, note) values
  ('support_fee', 'ADVANCE Support Fee', 'ADVANCE 지원비', 39, 'credit', 'Manual §2.5 [confirm]'),
  ('course_cap', 'Student total cap per 3-credit course', '3학점 과목당 학생 부담 상한', 300, 'course', 'Manual says $300 in one place and $400 in another [confirm]'),
  ('application', 'Application fee', '지원서 접수비', 30, 'student', 'Manual [confirm]'),
  ('printing', 'Printing fee', '인쇄비', 10, 'item', 'Manual [confirm]'),
  ('graduation', 'Graduation fee', '졸업비', 90, 'student', 'Manual [confirm]');

create function public.fee_tally(p_term uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare rate numeric; rows jsonb;
begin
  if not public.is_admin() then raise exception 'office only' using errcode = '42501'; end if;
  select amount_usd into rate from public.fee_rates where code = 'support_fee';
  if rate is null then raise exception 'support fee rate is not set' using errcode = 'GW401'; end if;
  select coalesce(jsonb_agg(r order by r->>'code'), '[]') into rows from (
    select jsonb_build_object('offering_id', o.id, 'code', c.code, 'title', c.title, 'credits', c.credits,
      'students', count(e.student_id), 'fee', round(count(e.student_id) * c.credits * rate, 2)) r
    from public.offerings o join public.courses c on c.id = o.course_id
    left join public.enrollments e on e.offering_id = o.id and e.status = 'enrolled'
    where o.term_id = p_term group by o.id, c.code, c.title, c.credits) x;
  return jsonb_build_object('rate', rate, 'rows', rows,
    'total', (select coalesce(sum((v->>'fee')::numeric), 0) from jsonb_array_elements(rows) v));
end $$;
revoke execute on function public.fee_tally(uuid) from public, anon;
grant execute on function public.fee_tally(uuid) to authenticated;
