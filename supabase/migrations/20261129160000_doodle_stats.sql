-- The numbers on Doodle's dashboard, worked out from the finished rounds
-- each time, so they can never drift from what actually happened.
--   won:            rounds guessed, by the word's level (easy, medium, hard)
--   lost, missed:   rounds not guessed in 10 tries, and days that ran out
--   points:         the levels of every won word, added up
--   average_guesses: guesses it took on a won round, wrong ones included
--   drawings:       drawings in the Sketchbook
-- The streak and pillows come with doodle_today().
create or replace function public.doodle_stats()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with mine as (
    select r.id, r.state, r.points
    from public.game_rounds r
    where r.household_id = public.my_household() and r.game = 'doodle'
  ),
  won_guesses as (
    select count(*)::numeric as n
    from mine m join public.game_guesses g on g.round_id = m.id
    where m.state = 'won'
    group by m.id
  )
  select jsonb_build_object(
    'won', jsonb_build_array(
      (select count(*) from mine where state = 'won' and points = 1),
      (select count(*) from mine where state = 'won' and points = 2),
      (select count(*) from mine where state = 'won' and points = 3)
    ),
    'lost', (select count(*) from mine where state = 'lost'),
    'missed', (select count(*) from mine where state = 'missed'),
    'points', (select coalesce(sum(points), 0) from mine where state = 'won'),
    'average_guesses', (select round(avg(n), 1) from won_guesses),
    'drawings', (select count(*) from public.doodle_drawings d join mine m on m.id = d.round_id)
  );
$$;

revoke all on function public.doodle_stats() from public, anon;
grant execute on function public.doodle_stats() to authenticated;
