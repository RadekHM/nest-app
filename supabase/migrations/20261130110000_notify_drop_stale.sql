-- Don't send news that's no longer true. A push held back overnight (quiet
-- hours end at 10:00) could arrive after you'd already done the thing:
-- "Didem drew something for you" after you guessed it at midnight.
--
-- - A drawing to guess: dropped once the round is over.
-- - "Solved Daily Champ before you": dropped once you've solved it too.
-- - A job for you, or your turn: dropped once the job is done, moved to
--   someone else, or removed.
-- - The 10:00 games line only says what's still to do today: no "your turn
--   to draw" once it's drawn, no "a new champion is up" once you've found it.

-- Forget waiting events that match. Only ones not yet sent.
create or replace function public.notify_drop(
  p_household uuid,
  p_module text,
  p_kinds text[],
  p_match jsonb default '{}',
  p_recipient uuid default null
)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.notification_events
  where taken_at is null
    and household_id = p_household
    and module = p_module
    and kind = any (p_kinds)
    and data @> p_match
    and (p_recipient is null or recipient = p_recipient)
$$;

-- ---------------------------------------------------------------------------
-- Doodle
-- ---------------------------------------------------------------------------

create or replace function public.doodle_notify()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  tries integer;
begin
  if new.game <> 'doodle' then
    return null;
  end if;
  -- The drawing is sent: the others can guess.
  if old.state = 'drawing' and new.state = 'guessing' then
    perform public.notify(public.household_others(new.household_id, new.drawer), 'games', 'drawing', 'bundled',
      jsonb_build_object('round', new.id));
  elsif old.state = 'guessing' and new.state <> 'guessing' then
    -- Nothing left to guess.
    perform public.notify_drop(new.household_id, 'games', array['drawing'], jsonb_build_object('round', new.id));
    -- The round is over: tell the drawer how it went.
    if new.state in ('won', 'lost') and new.drawer is not null then
      select count(*) into tries from public.game_guesses where round_id = new.id;
      perform public.notify(array[new.drawer], 'games', 'guessed', 'bundled',
        jsonb_build_object('won', new.state = 'won', 'tries', tries));
    end if;
  end if;
  return null;
end;
$$;

-- ---------------------------------------------------------------------------
-- Daily Champ
-- ---------------------------------------------------------------------------

create or replace function public.champ_notify()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- A first-try solve arrives as an insert, later ones as an update.
  if new.solved_at is not null and (tg_op = 'INSERT' or old.solved_at is null) then
    -- You've found it yourself: "solved before you" is old news.
    perform public.notify_drop(new.household_id, 'games', array['champ_solved'], jsonb_build_object('round', new.round_id), new.player);
    perform public.notify(
      array(
        select p from unnest(public.household_others(new.household_id, new.player)) as p
        where not exists (
          select 1 from public.champ_plays c
          where c.round_id = new.round_id and c.player = p and c.solved_at is not null
        )
      ),
      'games', 'champ_solved', 'bundled', jsonb_build_object('guesses', new.guesses, 'round', new.round_id)
    );
  end if;
  return null;
end;
$$;

-- 10:00: whose turn it is to draw, and that there's a new champion. Only
-- what's still to do: a round drawn overnight, or a champion found after
-- midnight, isn't news.
create or replace function public.plan_games_morning(p_day date)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  h record;
  p uuid;
  drawer uuid;
  doodle_on boolean;
  champ_on boolean;
  draw boolean;
  champ boolean;
begin
  for h in
    select m.household_id as id from public.household_modules m
    where m.module_key = 'games' and m.enabled and cardinality(public.game_players(m.household_id)) >= 2
  loop
    doodle_on := public.game_enabled(h.id, 'doodle');
    champ_on := public.game_enabled(h.id, 'champ');
    continue when not doodle_on and not champ_on;
    drawer := case
      when doodle_on and not exists (
        select 1 from public.game_rounds r
        where r.household_id = h.id and r.game = 'doodle' and r.day = p_day and r.state <> 'drawing'
      ) then public.doodle_drawer_on(h.id, p_day)
    end;
    foreach p in array public.game_players(h.id) loop
      draw := coalesce(p = drawer, false);
      champ := champ_on and not exists (
        select 1 from public.game_rounds r join public.champ_plays c on c.round_id = r.id
        where r.household_id = h.id and r.game = 'champ' and r.day = p_day and c.player = p and c.solved_at is not null
      );
      continue when not draw and not champ;
      perform public.notify(array[p], 'games', 'today', 'morning',
        jsonb_build_object('draw', draw, 'champ', champ), null, null, null);
    end loop;
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- To-dos
-- ---------------------------------------------------------------------------

create or replace function public.todos_notify()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  job jsonb;
begin
  if not exists (select 1 from public.lists l where l.id = new.list_id and l.kind = 'todos') then
    return null;
  end if;
  job := jsonb_build_object('item', new.id, 'name', new.name, 'due_on', new.due_on);

  if tg_op = 'INSERT' then
    if new.assigned_to is not null then
      perform public.notify(array[new.assigned_to], 'todos', 'assigned', 'now', job);
    else
      perform public.notify(public.household_others(new.household_id, me), 'todos', 'added', 'summary', job);
    end if;
    return null;
  end if;

  -- Moved away from someone, or done: their "a job for you" isn't news any more.
  if old.assigned_to is not null and new.assigned_to is distinct from old.assigned_to then
    perform public.notify_drop(new.household_id, 'todos', array['assigned', 'turn'],
      jsonb_build_object('item', new.id), old.assigned_to);
  end if;
  if old.done_at is null and new.done_at is not null then
    perform public.notify_drop(new.household_id, 'todos', array['assigned', 'turn', 'added'], jsonb_build_object('item', new.id));
  end if;

  if new.assigned_to is not null and new.assigned_to is distinct from old.assigned_to then
    if new.take_turns and new.due_on is distinct from old.due_on then
      perform public.notify(array[new.assigned_to], 'todos', 'turn', 'now', job);
    else
      perform public.notify(array[new.assigned_to], 'todos', 'assigned', 'now', job);
    end if;
  end if;

  if old.done_at is null and new.done_at is not null and new.added_by is not null then
    perform public.notify(array[new.added_by], 'todos', 'finished', 'summary', job);
  end if;
  return null;
end;
$$;

-- A removed job takes its waiting news with it.
create or replace function public.todos_notify_removed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.notify_drop(old.household_id, 'todos', array['assigned', 'turn', 'added'], jsonb_build_object('item', old.id));
  return null;
end;
$$;

create trigger list_items_todos_notify_removed
  after delete on public.list_items
  for each row execute function public.todos_notify_removed();

revoke all on function public.notify_drop(uuid, text, text[], jsonb, uuid) from public, anon, authenticated;
revoke all on function public.todos_notify_removed() from public, anon, authenticated;
