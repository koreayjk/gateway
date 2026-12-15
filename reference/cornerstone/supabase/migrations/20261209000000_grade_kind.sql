-- Grades 6-12 weigh major grades 60% and teacher-discretion (daily) grades 40% (the school's
-- grading policy, 2026-12). Each assignment row says which kind it is; grades K-5 use a plain
-- average, so their rows stay 'major'.
alter table public.grades add column kind text not null default 'major' check (kind in ('major', 'daily'));
