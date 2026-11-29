-- Daily Champ hints open later: the title after 6 guesses, a lore fact after
-- 12, the first letter after 18 (they were 5, 8 and 11, which felt too early).
-- Replacing the function keeps its grants, so it stays private to the
-- database.

create or replace function public.champ_hint_after(which text)
returns integer
language sql
immutable
set search_path = ''
as $$
  select case which when 'title' then 6 when 'lore' then 12 when 'letter' then 18 end;
$$;
