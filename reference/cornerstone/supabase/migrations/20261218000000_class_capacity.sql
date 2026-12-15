-- A class's capacity (the most students it takes). Empty means no limit. The office's schedule
-- tools show each class's enrollment against it and ask before going over; nothing blocks it here,
-- because the office may decide to take one more.
alter table public.classes add column capacity smallint check (capacity between 1 and 500);
