-- Push notifications for Groceries and Games, plus a 21:00 run for the
-- Doodle reminder. Builds on 20261129220000_notification_queue.sql.
--
-- Groceries (Radek, 29 Nov):
-- - Done shopping tells the other person what was found and what wasn't.
-- - Things added while someone is shopping reach the shopper right away.
--   A trip is someone ticking things off; it ends with Done shopping, or
--   after an hour without a tick.
-- - Things added when nobody is shopping are gathered: one push after 10
--   quiet minutes.
-- Games:
-- - A drawing for you to guess, your drawing guessed, your partner solved
--   Daily Champ (and you haven't): bundled.
-- - 10:00: whose turn it is to draw, and that a new champion is up.
-- - 21:00: a reminder to whoever has the next move, if today's Doodle isn't
--   finished (the streak breaks at midnight).
-- - 22:00: who won Daily Champ, once both of you have played. Never during
--   the game, so nothing is spoiled, and never the answer itself.

-- ---------------------------------------------------------------------------
-- Tidy: pg_net belongs in the extensions schema, not public
-- ---------------------------------------------------------------------------

do $$
begin
  if exists (
    select 1 from pg_extension e join pg_namespace n on n.oid = e.extnamespace
    where e.extname = 'pg_net' and n.nspname = 'public'
  ) and exists (select 1 from pg_namespace where nspname = 'extensions') then
    drop extension pg_net;
    create extension pg_net with schema extensions;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- The fixed runs: 10:00 morning, 21:00 reminder, 22:00 evening
-- ---------------------------------------------------------------------------

alter table public.notification_runs drop constraint notification_runs_what_check;
alter table public.notification_runs
  add constraint notification_runs_what_check check (what in ('morning', 'reminder', 'evening'));

-- Today's reminder shouldn't fire late if it's past 21:00 already.
insert into public.notification_runs (day, what)
select (now() at time zone 'Europe/Oslo')::date, 'reminder'
where (now() at time zone 'Europe/Oslo')::time >= time '21:00'
on conflict do nothing;

-- Is a fixed run due? Only inside its window, so a job that was down for a
-- while doesn't send this morning's push at teatime.
create or replace function public.notify_run_due(p_now timestamptz, p_what text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (p_now at time zone 'Europe/Oslo')::time between w.starts and w.ends
     and not exists (
       select 1 from public.notification_runs r
       where r.day = (p_now at time zone 'Europe/Oslo')::date and r.what = p_what
     )
  from (values
    ('morning', time '10:00', time '11:59'),
    ('reminder', time '21:00', time '21:59'),
    ('evening', time '22:00', time '23:59')
  ) as w (what, starts, ends)
  where w.what = p_what
$$;

create or replace function public.notify_due(p_now timestamptz default now())
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.notify_run_due(p_now, 'morning')
      or public.notify_run_due(p_now, 'reminder')
      or public.notify_run_due(p_now, 'evening')
      or exists (select 1 from public.notification_events e
                 where e.taken_at is null and e.mode = 'at' and e.send_at <= p_now)
      or exists (select 1 from public.notify_ready_groups(p_now))
$$;

-- Each module's part of a fixed run. Later modules add their planners here.
create or replace function public.notify_plan(p_what text, p_day date, p_now timestamptz)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  case p_what
    when 'morning' then
      perform public.plan_todos_morning(p_day);
      perform public.plan_games_morning(p_day);
    when 'reminder' then
      perform public.plan_doodle_reminder(p_day, p_now);
    when 'evening' then
      perform public.plan_games_evening(p_day);
  end case;
end;
$$;

-- The same as before, with the 21:00 run and notify_plan() in place of the
-- To-dos planner. See 20261129220000_notification_queue.sql for the rules.
create or replace function public.take_notifications(p_now timestamptz default now())
returns table (log_id bigint, recipient uuid, push_kind text, topic text, events jsonb)
language plpgsql
security definer
set search_path = ''
as $$
declare
  today date := (p_now at time zone 'Europe/Oslo')::date;
  g record;
  lid bigint;
  open_ids uuid[];
begin
  perform pg_advisory_xact_lock(hashtext('nest.take_notifications'));

  select coalesce(array_agg(user_id), '{}') into open_ids
  from public.app_presence where seen_at > p_now - interval '2 minutes';

  -- 10:00: plan each module's "today" lines, then everything that waited
  -- (overnight, or over the daily limit) goes in one push.
  if public.notify_run_due(p_now, 'morning') then
    insert into public.notification_runs (day, what) values (today, 'morning');
    perform public.notify_plan('morning', today, p_now);
    for g in
      select e.recipient as who, array_agg(e.id order by e.id) as ids
      from public.notification_events e
      where e.taken_at is null and e.mode in ('now', 'bundled', 'gather', 'morning') and e.created_at <= p_now
      group by e.recipient
    loop
      insert into public.notification_log (recipient, push_kind, topic, events, counts, outcome, created_at)
      values (g.who, 'morning', 'morning', cardinality(g.ids), false,
              case when g.who = any (open_ids) then 'seen' else 'pending' end, p_now)
      returning id into lid;
      update public.notification_events set taken_at = p_now, log_id = lid where id = any (g.ids);
    end loop;
  end if;

  -- 21:00: reminders, queued as "at" events for right now (sent below).
  if public.notify_run_due(p_now, 'reminder') then
    insert into public.notification_runs (day, what) values (today, 'reminder');
    perform public.notify_plan('reminder', today, p_now);
  end if;

  -- 22:00: the day's summary events.
  if public.notify_run_due(p_now, 'evening') then
    insert into public.notification_runs (day, what) values (today, 'evening');
    perform public.notify_plan('evening', today, p_now);
    for g in
      select e.recipient as who, array_agg(e.id order by e.id) as ids
      from public.notification_events e
      where e.taken_at is null and e.mode = 'summary' and e.created_at <= p_now
      group by e.recipient
    loop
      insert into public.notification_log (recipient, push_kind, topic, events, counts, outcome, created_at)
      values (g.who, 'evening', 'evening', cardinality(g.ids), false,
              case when g.who = any (open_ids) then 'seen' else 'pending' end, p_now)
      returning id into lid;
      update public.notification_events set taken_at = p_now, log_id = lid where id = any (g.ids);
    end loop;
  end if;

  -- Fixed-time events, one push each topic.
  for g in
    select e.recipient as who, e.topic as t, array_agg(e.id order by e.id) as ids
    from public.notification_events e
    where e.taken_at is null and e.mode = 'at' and e.send_at <= p_now
    group by e.recipient, e.topic
  loop
    insert into public.notification_log (recipient, push_kind, topic, events, counts, outcome, created_at)
    values (g.who, 'at', g.t, cardinality(g.ids), false, case when g.who = any (open_ids) then 'seen' else 'pending' end, p_now)
    returning id into lid;
    update public.notification_events set taken_at = p_now, log_id = lid where id = any (g.ids);
  end loop;

  -- Bundles that are ready.
  for g in select r.recipient as who, r.topic as t, r.ids from public.notify_ready_groups(p_now) r loop
    -- Several bundles can be ready at once: the 10th is the last one today.
    continue when (
      select count(*) from public.notification_log l
      where l.recipient = g.who and l.counts and l.outcome <> 'seen'
        and l.created_at >= public.notify_day_start(p_now)
    ) >= 10;
    insert into public.notification_log (recipient, push_kind, topic, events, counts, outcome, created_at)
    values (g.who, 'bundle', g.t, cardinality(g.ids), true, case when g.who = any (open_ids) then 'seen' else 'pending' end, p_now)
    returning id into lid;
    update public.notification_events set taken_at = p_now, log_id = lid where id = any (g.ids);
  end loop;

  -- Tidy up: 30 days of history is plenty.
  delete from public.notification_events where created_at < p_now - interval '30 days';
  delete from public.notification_log where created_at < p_now - interval '30 days';
  delete from public.notification_runs where day < today - 30;

  return query
    select l.id, l.recipient, l.push_kind, l.topic,
           jsonb_agg(jsonb_build_object(
             'module', e.module, 'kind', e.kind, 'actor', a.display_name,
             'data', e.data, 'at', e.created_at
           ) order by e.id)
    from public.notification_log l
    join public.notification_events e on e.log_id = l.id
    left join public.profiles a on a.id = e.actor
    where l.outcome = 'pending' and e.taken_at = p_now
    group by l.id, l.recipient, l.push_kind, l.topic
    order by l.id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Groceries
-- ---------------------------------------------------------------------------

-- Who is out shopping with which list right now.
create table public.shopping_trips (
  list_id uuid primary key references public.lists (id) on delete cascade,
  household_id uuid not null references public.households (id) on delete cascade,
  shopper uuid not null references public.profiles (id) on delete cascade,
  last_tick_at timestamptz not null default now()
);

create index shopping_trips_household_idx on public.shopping_trips (household_id);
create index shopping_trips_shopper_idx on public.shopping_trips (shopper);

alter table public.shopping_trips enable row level security;
revoke all on public.shopping_trips from anon, authenticated;

create or replace function public.groceries_notify()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  l public.lists;
  trip public.shopping_trips;
  item jsonb;
begin
  select * into l from public.lists where id = new.list_id;
  if l.kind not in ('groceries', 'shopping') then
    return null;
  end if;

  -- A tick: someone is shopping with this list.
  if tg_op = 'UPDATE' then
    if new.got > old.got and me is not null then
      insert into public.shopping_trips (list_id, household_id, shopper, last_tick_at)
      values (l.id, l.household_id, me, now())
      on conflict (list_id) do update set shopper = excluded.shopper, last_tick_at = excluded.last_tick_at;
    end if;
    return null;
  end if;

  -- Something new on the list.
  item := jsonb_build_object('name', new.name, 'list', l.name, 'list_id', l.id, 'kind', l.kind);
  select * into trip from public.shopping_trips
  where list_id = l.id and last_tick_at > now() - interval '1 hour' and shopper is distinct from me;
  if found then
    perform public.notify(array[trip.shopper], 'groceries', 'while_shopping', 'now', item);
  end if;
  perform public.notify(
    array(select unnest(public.household_others(l.household_id, me)) except select trip.shopper where trip.shopper is not null),
    'groceries', 'added', 'gather', item
  );
  return null;
end;
$$;

revoke all on function public.groceries_notify() from public, anon, authenticated;

create trigger list_items_groceries_notify
  after insert or update on public.list_items
  for each row execute function public.groceries_notify();

-- Done shopping, as before (found things go, part-found ones keep what's
-- still missing), and now it tells the others what came home.
create or replace function public.finish_shopping(target uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  l public.lists;
  found_n integer;
  missing text[];
begin
  select * into l from public.lists where id = target and household_id = public.my_household();
  -- Not ours: do nothing, as before (the old version ran under RLS).
  if not found then
    return;
  end if;

  select coalesce(sum(got), 0),
         coalesce(array_agg(name order by created_at) filter (where got < quantity), '{}')
  into found_n, missing
  from public.list_items where list_id = target;

  delete from public.list_items where list_id = target and got >= quantity;
  update public.list_items set quantity = quantity - got, got = 0 where list_id = target and got > 0;
  delete from public.shopping_trips where list_id = target;

  if found_n > 0 then
    perform public.notify(public.household_others(l.household_id, auth.uid()), 'groceries', 'done', 'bundled',
      jsonb_build_object('list', l.name, 'kind', l.kind, 'found', found_n, 'missing', to_jsonb(missing[1:10]),
                         'missing_count', cardinality(missing)));
  end if;
end;
$$;

revoke all on function public.finish_shopping(uuid) from public, anon;
grant execute on function public.finish_shopping(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Games
-- ---------------------------------------------------------------------------

-- Everyone who plays, in the order Doodle hands out turns.
create or replace function public.game_players(hh uuid)
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(p.id order by p.created_at, p.id), '{}')
  from public.profiles p where p.household_id = hh and not p.disabled
$$;

-- Whose turn it is to draw on a day: today's round if there is one, else
-- the same rule doodle_today() uses when it makes the round.
create or replace function public.doodle_drawer_on(hh uuid, p_day date)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select drawer from public.game_rounds where household_id = hh and game = 'doodle' and day = p_day),
    (select ps[1 + mod(p_day - date '2026-01-01', cardinality(ps))]
     from (select public.game_players(hh) as ps) x where cardinality(ps) >= 2)
  )
$$;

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
    perform public.notify(public.household_others(new.household_id, new.drawer), 'games', 'drawing', 'bundled', '{}');
  -- The round is over: tell the drawer how it went.
  elsif old.state = 'guessing' and new.state in ('won', 'lost') and new.drawer is not null then
    select count(*) into tries from public.game_guesses where round_id = new.id;
    perform public.notify(array[new.drawer], 'games', 'guessed', 'bundled',
      jsonb_build_object('won', new.state = 'won', 'tries', tries));
  end if;
  return null;
end;
$$;

revoke all on function public.doodle_notify() from public, anon, authenticated;

create trigger game_rounds_notify
  after update of state on public.game_rounds
  for each row execute function public.doodle_notify();

-- Your partner found today's champion, and you haven't yet.
create or replace function public.champ_notify()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- A first-try solve arrives as an insert, later ones as an update.
  if new.solved_at is not null and (tg_op = 'INSERT' or old.solved_at is null) then
    perform public.notify(
      array(
        select p from unnest(public.household_others(new.household_id, new.player)) as p
        where not exists (
          select 1 from public.champ_plays c
          where c.round_id = new.round_id and c.player = p and c.solved_at is not null
        )
      ),
      'games', 'champ_solved', 'bundled', jsonb_build_object('guesses', new.guesses)
    );
  end if;
  return null;
end;
$$;

revoke all on function public.champ_notify() from public, anon, authenticated;

create trigger champ_plays_notify
  after insert or update of solved_at on public.champ_plays
  for each row execute function public.champ_notify();

-- 10:00: whose turn it is to draw, and that there's a new champion.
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
begin
  for h in
    select m.household_id as id from public.household_modules m
    where m.module_key = 'games' and m.enabled and cardinality(public.game_players(m.household_id)) >= 2
  loop
    doodle_on := public.game_enabled(h.id, 'doodle');
    champ_on := public.game_enabled(h.id, 'champ');
    continue when not doodle_on and not champ_on;
    drawer := case when doodle_on then public.doodle_drawer_on(h.id, p_day) end;
    foreach p in array public.game_players(h.id) loop
      perform public.notify(array[p], 'games', 'today', 'morning',
        jsonb_build_object('draw', p = drawer, 'champ', champ_on), null, null, null);
    end loop;
  end loop;
end;
$$;

-- 21:00: today's Doodle isn't finished. Tell whoever has the next move.
create or replace function public.plan_doodle_reminder(p_day date, p_now timestamptz)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  h record;
  r public.game_rounds;
  who uuid[];
  streak integer;
begin
  for h in
    select m.household_id as id from public.household_modules m
    where m.module_key = 'games' and m.enabled and cardinality(public.game_players(m.household_id)) >= 2
  loop
    continue when not public.game_enabled(h.id, 'doodle');
    select * into r from public.game_rounds where household_id = h.id and game = 'doodle' and day = p_day;
    if r.id is null or r.state = 'drawing' then
      who := array[public.doodle_drawer_on(h.id, p_day)];
    elsif r.state = 'guessing' then
      who := public.household_others(h.id, r.drawer);
    else
      continue;
    end if;
    select current into streak from public.doodle_streaks where household_id = h.id;
    perform public.notify(who, 'games', 'reminder', 'at',
      jsonb_build_object('move', case when r.state = 'guessing' then 'guess' else 'draw' end,
                         'streak', coalesce(streak, 0) > 0),
      null, p_now, null);
  end loop;
end;
$$;

-- 22:00: who won today's Daily Champ, once both of you have found it.
create or replace function public.plan_games_evening(p_day date)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  outcome jsonb;
  pl record;
  other record;
begin
  for r in
    select g.id, g.household_id from public.game_rounds g
    where g.game = 'champ' and g.day = p_day
      and (select count(*) from public.champ_plays x where x.round_id = g.id and x.solved_at is not null) >= 2
  loop
    outcome := public.champ_outcome(r.id);
    continue when outcome ->> 'result' not in ('won', 'draw');
    for pl in select * from public.champ_plays where round_id = r.id and solved_at is not null loop
      select cp.guesses, p.display_name into other
      from public.champ_plays cp join public.profiles p on p.id = cp.player
      where cp.round_id = r.id and cp.player <> pl.player and cp.solved_at is not null
      limit 1;
      perform public.notify(array[pl.player], 'games', 'champ_result', 'summary',
        jsonb_build_object(
          'result', case when outcome ->> 'result' = 'draw' then 'draw'
                         when (outcome ->> 'winner')::uuid = pl.player then 'won' else 'lost' end,
          'mine', pl.guesses, 'theirs', other.guesses, 'other', other.display_name
        ), null, null, null);
    end loop;
  end loop;
end;
$$;

revoke all on function public.notify_plan(text, date, timestamptz) from public, anon, authenticated;
revoke all on function public.game_players(uuid) from public, anon, authenticated;
revoke all on function public.doodle_drawer_on(uuid, date) from public, anon, authenticated;
revoke all on function public.plan_games_morning(date) from public, anon, authenticated;
revoke all on function public.plan_doodle_reminder(date, timestamptz) from public, anon, authenticated;
revoke all on function public.plan_games_evening(date) from public, anon, authenticated;
