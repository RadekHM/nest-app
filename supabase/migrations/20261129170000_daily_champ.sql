-- Daily Champ: one League of Legends champion a day, the same for both of us,
-- guessed in as few tries as we can. Each guess shows how close it was, trait
-- by trait: green (the same), orange (some in common) or red (nothing in
-- common), with an arrow for the release year.
--
-- It follows the rules Doodle set:
--   * Today's champion lives in `champ_answers`, on its own row, so it never
--     reaches a phone while we're still guessing.
--   * Nobody writes to the tables directly. Every move goes through a function
--     here, and the tiles are worked out inside the database.
--   * Rounds are made the first time either of us opens the game that day,
--     and close at midnight in Norway. No scheduled job.
--   * Times come from the database clock. Your timer starts at your first
--     guess.
--
-- Champions are keyed by Riot's own numeric key. Names, titles and new
-- champions come from Riot's Data Dragon through the app (see
-- champ_roster_sync). A new champion joins the daily draw only once its
-- traits are filled in and the admin marks it ready.

-- ---------------------------------------------------------------------------
-- Champions
-- ---------------------------------------------------------------------------

-- The Data Dragon version we last synced, for portraits and new champions.
create table public.champ_meta (
  id boolean primary key default true check (id),
  dd_version text,
  synced_at timestamptz
);
insert into public.champ_meta default values;

create table public.champions (
  -- Riot's numeric champion key ("266" is the first champion in the list).
  key integer primary key check (key > 0),
  -- Data Dragon's id, used for the portrait file name ("MonkeyKing").
  dd_id text not null unique check (dd_id ~ '^[A-Za-z0-9]{1,40}$'),
  name text not null check (char_length(name) between 1 and 40),
  title text not null default '' check (char_length(title) <= 80),
  positions text[] not null default '{}',
  classes text[] not null default '{}',
  regions text[] not null default '{}',
  species text[] not null default '{}',
  ranges text[] not null default '{}',
  resources text[] not null default '{}',
  gender text,
  -- The year the champion first came out (not a later rework).
  release_year smallint,
  -- Facts for the hint after 8 guesses, written without the name.
  lore text[] not null default '{}',
  -- In the daily draw. Only with every trait filled in.
  ready boolean not null default false,
  added_at timestamptz not null default now(),
  constraint champions_known_values check (
    positions <@ array['Top', 'Jungle', 'Mid', 'ADC', 'Support']
    and classes <@ array['Tank', 'Fighter', 'Assassin', 'Mage', 'Marksman', 'Support']
    and regions <@ array['Bandle City', 'Bilgewater', 'Demacia', 'Freljord', 'Ionia', 'Ixtal', 'Noxus',
      'Piltover', 'Shadow Isles', 'Shurima', 'Targon', 'Void', 'Zaun', 'Runeterra']
    and species <@ array['Human', 'Yordle', 'Vastaya', 'Darkin', 'Void-Being', 'Undead', 'Spirit', 'Celestial',
      'Ascended', 'Aspect', 'Golem', 'Iceborn', 'Troll', 'Minotaur', 'Dragon', 'Yeti', 'Brackern', 'Cyborg',
      'Chemically Altered', 'Magically Altered', 'Demon', 'God', 'Plant', 'Magical Cat', 'Unknown']
    and ranges <@ array['Melee', 'Ranged']
    and resources <@ array['Mana', 'Energy', 'Health', 'None', 'Fury', 'Rage', 'Heat', 'Ferocity', 'Blood Well',
      'Flow', 'Courage', 'Shield', 'Grit']
    and (gender is null or gender in ('Male', 'Female', 'Other', 'Unknown'))
    and (release_year is null or release_year between 2009 and 2100)
    and cardinality(lore) <= 3
    and coalesce(array_position(lore, null), 0) = 0
  ),
  constraint champions_ready_means_complete check (
    not ready or (
      cardinality(positions) > 0 and cardinality(classes) > 0 and cardinality(regions) > 0
      and cardinality(species) > 0 and cardinality(ranges) > 0 and cardinality(resources) > 0
      and gender is not null and release_year is not null and cardinality(lore) > 0
      and title <> ''
    )
  )
);

alter table public.champ_meta enable row level security;
alter table public.champions enable row level security;

-- The roster is the same for everyone and isn't a secret: the guess list
-- needs it. Which champion is today's is the secret.
create policy "anyone signed in reads the roster" on public.champions
  for select to authenticated using (true);
create policy "anyone signed in reads the roster version" on public.champ_meta
  for select to authenticated using (true);

revoke all on public.champ_meta, public.champions from anon;
revoke insert, update, delete on public.champ_meta, public.champions from authenticated;

-- ---------------------------------------------------------------------------
-- Today's champion, and how each of us is doing
-- ---------------------------------------------------------------------------

create table public.champ_answers (
  round_id uuid primary key references public.game_rounds (id) on delete cascade,
  household_id uuid not null references public.households (id) on delete cascade,
  -- Follows Riot's key if a sync corrects it.
  champ_key integer not null references public.champions (key) on update cascade,
  -- Which of the champion's lore facts this round's hint shows.
  lore_pick smallint not null default 1 check (lore_pick between 1 and 3)
);

create index champ_answers_household_idx on public.champ_answers (household_id);
create index champ_answers_champ_idx on public.champ_answers (champ_key);

-- One row per player per round, from their first guess.
create table public.champ_plays (
  round_id uuid not null references public.game_rounds (id) on delete cascade,
  household_id uuid not null references public.households (id) on delete cascade,
  player uuid not null references public.profiles (id) on delete cascade,
  -- The timer: from the first guess to the right one, on the database clock.
  started_at timestamptz not null default now(),
  solved_at timestamptz,
  guesses smallint not null default 0,
  -- The hints opened, in order: 'title', 'lore', 'letter'. For the duel card
  -- only; they cost nothing.
  hints text[] not null default '{}' check (hints <@ array['title', 'lore', 'letter']),
  primary key (round_id, player)
);

create index champ_plays_household_idx on public.champ_plays (household_id);
create index champ_plays_player_idx on public.champ_plays (player);

-- Have I found today's champion? Then nothing more can be spoiled for me.
create or replace function public.champ_solved_by_me(round uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.champ_plays
    where round_id = round and player = auth.uid() and solved_at is not null
  );
$$;

alter table public.champ_answers enable row level security;
alter table public.champ_plays enable row level security;

create policy "the answer, once we've found it or the day is over" on public.champ_answers
  for select to authenticated
  using (
    household_id = (select public.my_household())
    and (
      public.champ_solved_by_me(round_id)
      or exists (select 1 from public.game_rounds r where r.id = round_id and r.state = 'closed')
    )
  );

create policy "my own play, and the other's once I've finished" on public.champ_plays
  for select to authenticated
  using (
    household_id = (select public.my_household())
    and (
      player = (select auth.uid())
      or public.champ_solved_by_me(round_id)
      or exists (select 1 from public.game_rounds r where r.id = round_id and r.state = 'closed')
    )
  );

revoke all on public.champ_answers, public.champ_plays from anon;
revoke insert, update, delete on public.champ_answers, public.champ_plays from authenticated;

-- ---------------------------------------------------------------------------
-- The tiles
-- ---------------------------------------------------------------------------

-- Green when the two lists are the same, orange when they share something,
-- red when they share nothing.
create or replace function public.champ_match(guess text[], answer text[])
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when guess @> answer and answer @> guess then 'exact'
    when guess && answer then 'partial'
    else 'none'
  end;
$$;

-- What a guess shows, kept with the guess as it was at the time.
create or replace function public.champ_tiles(g public.champions, a public.champions)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_build_object(
    'key', g.key,
    'dd_id', g.dd_id,
    'name', g.name,
    'tiles', jsonb_build_array(
      jsonb_build_object('trait', 'positions', 'value', to_jsonb(g.positions), 'match', public.champ_match(g.positions, a.positions)),
      jsonb_build_object('trait', 'classes', 'value', to_jsonb(g.classes), 'match', public.champ_match(g.classes, a.classes)),
      jsonb_build_object('trait', 'regions', 'value', to_jsonb(g.regions), 'match', public.champ_match(g.regions, a.regions)),
      jsonb_build_object('trait', 'species', 'value', to_jsonb(g.species), 'match', public.champ_match(g.species, a.species)),
      jsonb_build_object('trait', 'ranges', 'value', to_jsonb(g.ranges), 'match', public.champ_match(g.ranges, a.ranges)),
      jsonb_build_object('trait', 'resources', 'value', to_jsonb(g.resources), 'match', public.champ_match(g.resources, a.resources)),
      jsonb_build_object('trait', 'gender', 'value', to_jsonb(g.gender),
        'match', case when g.gender = a.gender then 'exact' else 'none' end),
      jsonb_strip_nulls(jsonb_build_object('trait', 'release_year', 'value', to_jsonb(g.release_year),
        'match', case when g.release_year = a.release_year then 'exact' else 'none' end,
        'arrow', case
          when a.release_year > g.release_year then 'later'
          when a.release_year < g.release_year then 'earlier'
        end))
    )
  );
$$;

-- ---------------------------------------------------------------------------
-- Hints: the title after 5 guesses, a lore fact after 8, the first letter
-- after 11. Opening one is free; the duel card just shows it.
-- ---------------------------------------------------------------------------

create or replace function public.champ_hint_after(which text)
returns integer
language sql
immutable
set search_path = ''
as $$
  select case which when 'title' then 5 when 'lore' then 8 when 'letter' then 11 end;
$$;

create or replace function public.champ_hint_text(round uuid, which text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case which
    when 'title' then c.title
    when 'lore' then c.lore[least(a.lore_pick, cardinality(c.lore))]
    when 'letter' then upper(left(c.name, 1))
  end
  from public.champ_answers a
  join public.champions c on c.key = a.champ_key
  where a.round_id = round;
$$;

-- ---------------------------------------------------------------------------
-- Who won a day
-- ---------------------------------------------------------------------------

-- Fewer guesses wins, then the quicker time; the same on both is a draw.
-- If only one of us solved it, they win once the day is over, as long as the
-- other one started. If only one of us played, nobody wins that day.
create or replace function public.champ_outcome(round uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  r public.game_rounds;
  a public.champ_plays;
  b public.champ_plays;
  plays integer;
  a_time interval;
  b_time interval;
begin
  select * into r from public.game_rounds where id = round;
  select count(*) into plays from public.champ_plays where round_id = round;
  if plays < 2 then
    return jsonb_build_object('result', case
      when r.state = 'open' then 'playing'
      when plays = 0 then 'skipped'
      else 'solo'
    end);
  end if;

  -- The better of the two first.
  select * into a from public.champ_plays where round_id = round
  order by solved_at is null, guesses, solved_at - started_at, player limit 1;
  select * into b from public.champ_plays where round_id = round and player <> a.player
  order by player limit 1;

  if a.solved_at is null then
    return jsonb_build_object('result', case when r.state = 'closed' then 'nobody' else 'playing' end);
  end if;
  if b.solved_at is null then
    if r.state = 'closed' then
      return jsonb_build_object('result', 'won', 'winner', a.player);
    end if;
    return jsonb_build_object('result', 'playing');
  end if;

  a_time := a.solved_at - a.started_at;
  b_time := b.solved_at - b.started_at;
  if a.guesses = b.guesses and a_time = b_time then
    return jsonb_build_object('result', 'draw');
  end if;
  return jsonb_build_object('result', 'won', 'winner', a.player);
end;
$$;

-- ---------------------------------------------------------------------------
-- The day's round
-- ---------------------------------------------------------------------------

-- A ready champion we haven't had for a while.
create or replace function public.champ_draw(hh uuid)
returns integer
language sql
volatile
security definer
set search_path = ''
as $$
  select c.key
  from public.champions c
  where c.ready
  order by exists (
    select 1 from public.champ_answers a
    join public.game_rounds r on r.id = a.round_id
    where a.household_id = hh and a.champ_key = c.key and r.day > public.nest_today() - 120
  ), random()
  limit 1;
$$;

-- Yesterday's (and older) rounds close when the day ends.
create or replace function public.settle_champ(hh uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.game_rounds
  set state = 'closed', finished_at = coalesce(finished_at, now())
  where household_id = hh and game = 'champ' and state = 'open' and day < public.nest_today();
$$;

-- One player's side of a round, as the caller may see it.
create or replace function public.champ_side(round uuid, who uuid, full_view boolean)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when p.player is null then jsonb_build_object('player', who, 'started', false, 'solved', false)
    when full_view then jsonb_strip_nulls(jsonb_build_object(
      'player', who,
      'started', true,
      'solved', p.solved_at is not null,
      'guesses', p.guesses,
      'seconds', extract(epoch from p.solved_at - p.started_at)::integer,
      'started_at', p.started_at,
      'hints', to_jsonb(p.hints)
    ))
    else jsonb_build_object('player', who, 'started', true, 'solved', p.solved_at is not null)
  end
  from (select 1) one
  left join public.champ_plays p on p.round_id = round and p.player = who;
$$;

-- The champion, for a finished round.
create or replace function public.champ_reveal(round uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('key', c.key, 'dd_id', c.dd_id, 'name', c.name, 'title', c.title)
  from public.champ_answers a join public.champions c on c.key = a.champ_key
  where a.round_id = round;
$$;

-- Today's Daily Champ for whoever asks: makes the round on first look, and
-- sends my own progress and hints, the other player's (only whether they've
-- started and finished, until I've solved it), and yesterday's result.
create or replace function public.champ_today()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  hh uuid := public.my_household();
  today date := public.nest_today();
  r public.game_rounds;
  y public.game_rounds;
  mine public.champ_plays;
  drawn integer;
  done boolean;
  others jsonb;
  hints jsonb;
  version text;
begin
  if hh is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  if not public.game_enabled(hh, 'champ') then
    raise exception 'Daily Champ is switched off' using errcode = '42501';
  end if;
  select dd_version into version from public.champ_meta;

  perform public.settle_champ(hh);

  select * into r from public.game_rounds where household_id = hh and game = 'champ' and day = today;
  if not found then
    drawn := public.champ_draw(hh);
    if drawn is null then
      return jsonb_strip_nulls(jsonb_build_object('state', 'no_champions', 'day', today, 'dd_version', version));
    end if;
    insert into public.game_rounds (household_id, game, day, state)
    values (hh, 'champ', today, 'open')
    on conflict on constraint game_rounds_one_a_day do nothing
    returning * into r;
    if r.id is not null then
      insert into public.champ_answers (round_id, household_id, champ_key, lore_pick)
      values (r.id, hh, drawn, 1 + floor(random() * 3)::integer);
    else
      select * into r from public.game_rounds where household_id = hh and game = 'champ' and day = today;
    end if;
  end if;

  select * into mine from public.champ_plays where round_id = r.id and player = me;
  done := mine.solved_at is not null;

  select coalesce(jsonb_agg(public.champ_side(r.id, p.id, done) order by p.created_at, p.id), '[]')
  into others
  from public.profiles p
  where p.household_id = hh and p.id <> me and (not p.disabled or exists (
    select 1 from public.champ_plays cp where cp.round_id = r.id and cp.player = p.id
  ));

  -- Hints I've opened, with their text.
  select coalesce(jsonb_object_agg(h, public.champ_hint_text(r.id, h)), '{}')
  into hints
  from unnest(coalesce(mine.hints, '{}')) h;

  select * into y from public.game_rounds where household_id = hh and game = 'champ' and day = today - 1;

  return jsonb_strip_nulls(jsonb_build_object(
    'round_id', r.id,
    'day', r.day,
    'state', r.state,
    'dd_version', version,
    'me', public.champ_side(r.id, me, true),
    'others', others,
    'hints', hints,
    'outcome', public.champ_outcome(r.id),
    'champion', case when done then public.champ_reveal(r.id) end,
    'yesterday', case when y.id is not null then jsonb_build_object(
      'round_id', y.id,
      'day', y.day,
      'champion', public.champ_reveal(y.id),
      'outcome', public.champ_outcome(y.id),
      'sides', (
        select coalesce(jsonb_agg(public.champ_side(y.id, cp.player, true) order by cp.started_at), '[]')
        from public.champ_plays cp where cp.round_id = y.id
      )
    ) end
  ));
end;
$$;

-- A guess: a champion's key, with an id made on the phone. Answers with the
-- tiles. Retrying with the same id, or guessing the same champion twice,
-- counts once.
create or replace function public.champ_guess(round uuid, guess_id uuid, champ_key integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  r public.game_rounds;
  earlier public.game_guesses;
  mine public.champ_plays;
  g public.champions;
  a public.champions;
  right_answer boolean;
  tiles jsonb;
begin
  -- One guess at a time per round.
  select * into r from public.game_rounds
  where id = round and household_id = public.my_household() and game = 'champ'
  for update;
  if not found then
    raise exception 'No such round' using errcode = '42501';
  end if;

  select * into earlier from public.game_guesses where id = guess_id;
  if found and (earlier.player <> me or earlier.round_id <> round) then
    raise exception 'That guess id is taken' using errcode = '23505';
  end if;

  if not found then
    if r.day <> public.nest_today() or r.state <> 'open' then
      raise exception 'That day is over, today''s champion is waiting' using errcode = '55000';
    end if;
    select * into mine from public.champ_plays where round_id = round and player = me;
    if mine.solved_at is not null then
      raise exception 'You''ve already found today''s champion' using errcode = '55000';
    end if;
    select * into g from public.champions c where c.key = champ_key and c.ready;
    if not found then
      raise exception 'That isn''t a champion we can guess' using errcode = '22023';
    end if;

    select * into earlier from public.game_guesses
    where round_id = round and player = me and norm = champ_key::text;
    if not found then
      select c.* into a from public.champ_answers x join public.champions c on c.key = x.champ_key
      where x.round_id = round;
      right_answer := g.key = a.key;
      tiles := public.champ_tiles(g, a);

      insert into public.game_guesses (id, round_id, household_id, player, guess, norm, correct, result)
      values (guess_id, round, r.household_id, me, g.name, champ_key::text, right_answer, tiles);

      insert into public.champ_plays (round_id, household_id, player, guesses, solved_at)
      values (round, r.household_id, me, 1, case when right_answer then now() end)
      on conflict (round_id, player) do update
      set guesses = public.champ_plays.guesses + 1,
        solved_at = case when right_answer then now() else public.champ_plays.solved_at end;

      if right_answer then
        -- Touch the round so the other phone hears about it.
        update public.game_rounds set finished_at = now() where id = round;
      end if;
      select * into earlier from public.game_guesses where id = guess_id;
    end if;
  end if;

  select * into mine from public.champ_plays where round_id = round and player = me;
  return jsonb_strip_nulls(jsonb_build_object(
    'guess_id', earlier.id,
    'correct', earlier.correct,
    'result', earlier.result,
    'guesses', mine.guesses,
    'solved', mine.solved_at is not null,
    'seconds', extract(epoch from mine.solved_at - mine.started_at)::integer,
    'champion', case when mine.solved_at is not null then public.champ_reveal(round) end
  ));
end;
$$;

-- Opens a hint once it's unlocked. Free; it's only shown on the duel card.
create or replace function public.champ_hint(round uuid, which text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  r public.game_rounds;
  mine public.champ_plays;
begin
  select * into r from public.game_rounds
  where id = round and household_id = public.my_household() and game = 'champ';
  if not found then
    raise exception 'No such round' using errcode = '42501';
  end if;
  if public.champ_hint_after(which) is null then
    raise exception 'No such hint' using errcode = '22023';
  end if;
  select * into mine from public.champ_plays where round_id = round and player = me;
  if coalesce(mine.guesses, 0) < public.champ_hint_after(which) then
    raise exception 'That hint opens after % guesses', public.champ_hint_after(which) using errcode = '55000';
  end if;
  if mine.solved_at is null and r.state = 'open' and not which = any(mine.hints) then
    update public.champ_plays set hints = hints || which where round_id = round and player = me;
  end if;
  return public.champ_hint_text(round, which);
end;
$$;

-- ---------------------------------------------------------------------------
-- The head-to-head dashboard
-- ---------------------------------------------------------------------------

-- For 'all', 'month' (since the 1st) or 'week' (since Monday): per player,
-- wins, average guesses, longest and current win streak, perfect guesses
-- (right within 2), fastest solve, and how many days we played. Streaks count
-- the days we both played; a day only one of us played doesn't break them.
create or replace function public.champ_stats(period text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  hh uuid := public.my_household();
  today date := public.nest_today();
  since date;
  players uuid[];
  p uuid;
  rec record;
  outcome jsonb;
  run integer;
  best integer;
  result jsonb := '[]';
  settled jsonb := '[]';
  draws integer := 0;
  days integer := 0;
begin
  if hh is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  since := case period
    when 'all' then date '2000-01-01'
    when 'month' then date_trunc('month', today)::date
    when 'week' then date_trunc('week', today)::date
  end;
  if since is null then
    raise exception 'No such period' using errcode = '22023';
  end if;
  perform public.settle_champ(hh);

  players := array(
    select pr.id from public.profiles pr
    where pr.household_id = hh and (not pr.disabled or exists (
      select 1 from public.champ_plays cp where cp.player = pr.id
    ))
    order by pr.created_at, pr.id
  );

  -- Days that are settled: closed, or both of us have solved. Oldest first.
  for rec in
    select r.id, r.day from public.game_rounds r
    where r.household_id = hh and r.game = 'champ' and r.day >= since
    order by r.day
  loop
    outcome := public.champ_outcome(rec.id);
    if outcome->>'result' in ('won', 'draw', 'nobody') then
      settled := settled || jsonb_build_array(outcome);
    end if;
  end loop;
  days := jsonb_array_length(settled);
  select count(*) into draws from jsonb_array_elements(settled) d where d->>'result' = 'draw';

  foreach p in array players loop
    run := 0;
    best := 0;
    for outcome in select value from jsonb_array_elements(settled) loop
      if outcome->>'winner' = p::text then
        run := run + 1;
        best := greatest(best, run);
      else
        run := 0;
      end if;
    end loop;

    result := result || jsonb_build_array(jsonb_build_object(
      'player', p,
      'wins', (select count(*) from jsonb_array_elements(settled) d where d->>'winner' = p::text),
      'played', (
        select count(*) from public.champ_plays cp join public.game_rounds r on r.id = cp.round_id
        where cp.player = p and r.household_id = hh and r.game = 'champ' and r.day >= since
      ),
      'solved', (
        select count(*) from public.champ_plays cp join public.game_rounds r on r.id = cp.round_id
        where cp.player = p and r.household_id = hh and r.game = 'champ' and r.day >= since and cp.solved_at is not null
      ),
      'average_guesses', (
        select round(avg(cp.guesses), 1) from public.champ_plays cp join public.game_rounds r on r.id = cp.round_id
        where cp.player = p and r.household_id = hh and r.game = 'champ' and r.day >= since and cp.solved_at is not null
      ),
      'perfect', (
        select count(*) from public.champ_plays cp join public.game_rounds r on r.id = cp.round_id
        where cp.player = p and r.household_id = hh and r.game = 'champ' and r.day >= since
          and cp.solved_at is not null and cp.guesses <= 2
      ),
      'fastest_seconds', (
        select min(extract(epoch from cp.solved_at - cp.started_at))::integer
        from public.champ_plays cp join public.game_rounds r on r.id = cp.round_id
        where cp.player = p and r.household_id = hh and r.game = 'champ' and r.day >= since and cp.solved_at is not null
      ),
      'longest_streak', best,
      'current_streak', run
    ));
  end loop;

  return jsonb_build_object('period', period, 'since', since, 'days', days, 'draws', draws, 'players', result);
end;
$$;

-- ---------------------------------------------------------------------------
-- Keeping the roster up to date
-- ---------------------------------------------------------------------------

-- The app reads Data Dragon on the phone (this database can't reach it) and,
-- when the version is newer than ours, sends the list here: each champion's
-- key, id, name and title. Names and titles follow Riot's; a champion we
-- don't know yet is added but stays out of the draw until the admin fills in
-- its traits. If a key we seeded was wrong, Riot's id finds the champion and
-- its key is corrected. Anyone signed in may send it; only names change.
create or replace function public.champ_roster_sync(version text, roster jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  item jsonb;
  k integer;
  ddid text;
  nm text;
  ttl text;
  added integer := 0;
begin
  if public.my_household() is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  if version !~ '^[0-9]+(\.[0-9]+){1,3}$' or jsonb_typeof(roster) <> 'array' or jsonb_array_length(roster) > 400 then
    raise exception 'That doesn''t look like a Data Dragon roster' using errcode = '22023';
  end if;
  -- Only ever forward.
  if (select string_to_array(dd_version, '.')::integer[] from public.champ_meta) >= string_to_array(version, '.')::integer[] then
    return jsonb_build_object('version', (select dd_version from public.champ_meta), 'added', 0);
  end if;

  for item in select value from jsonb_array_elements(roster) loop
    begin
      k := (item->>'key')::integer;
    exception when others then
      continue;
    end;
    ddid := item->>'id';
    nm := left(btrim(coalesce(item->>'name', '')), 40);
    ttl := left(btrim(coalesce(item->>'title', '')), 80);
    if k is null or k <= 0 or ddid is null or ddid !~ '^[A-Za-z0-9]{1,40}$' or nm = '' then
      continue;
    end if;

    if exists (select 1 from public.champions where key = k) then
      update public.champions set dd_id = ddid, name = nm, title = case when ttl <> '' then ttl else title end
      where key = k and (dd_id, name, title) is distinct from (ddid, nm, case when ttl <> '' then ttl else title end)
        and not exists (select 1 from public.champions o where o.dd_id = ddid and o.key <> k);
    elsif exists (select 1 from public.champions where dd_id = ddid) then
      update public.champions set key = k, name = nm, title = case when ttl <> '' then ttl else title end
      where dd_id = ddid;
    else
      insert into public.champions (key, dd_id, name, title) values (k, ddid, nm, ttl);
      added := added + 1;
    end if;
  end loop;

  update public.champ_meta set dd_version = version, synced_at = now();
  return jsonb_build_object('version', version, 'added', added);
end;
$$;

-- The admin fills in (or fixes) a champion's traits, and puts it in or takes
-- it out of the daily draw.
create or replace function public.champ_save(champ_key integer, traits jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  saved public.champions;
  fact text;
begin
  if not public.is_admin() then
    raise exception 'Only the admin can change champions' using errcode = '42501';
  end if;
  update public.champions set
    title = coalesce(left(btrim(traits->>'title'), 80), title),
    positions = case when traits ? 'positions' then array(select jsonb_array_elements_text(traits->'positions')) else positions end,
    classes = case when traits ? 'classes' then array(select jsonb_array_elements_text(traits->'classes')) else classes end,
    regions = case when traits ? 'regions' then array(select jsonb_array_elements_text(traits->'regions')) else regions end,
    species = case when traits ? 'species' then array(select jsonb_array_elements_text(traits->'species')) else species end,
    ranges = case when traits ? 'ranges' then array(select jsonb_array_elements_text(traits->'ranges')) else ranges end,
    resources = case when traits ? 'resources' then array(select jsonb_array_elements_text(traits->'resources')) else resources end,
    gender = case when traits ? 'gender' then traits->>'gender' else gender end,
    release_year = case when traits ? 'release_year' then (traits->>'release_year')::smallint else release_year end,
    lore = case when traits ? 'lore' then array(
      select btrim(f) from jsonb_array_elements_text(traits->'lore') f where btrim(f) <> ''
    ) else lore end,
    ready = coalesce((traits->>'ready')::boolean, ready)
  where key = champ_key
  returning * into saved;
  if saved.key is null then
    raise exception 'No such champion' using errcode = '22023';
  end if;
  -- Lore mustn't give the name away.
  foreach fact in array saved.lore loop
    if position(lower(saved.name) in lower(fact)) > 0 then
      raise exception 'A lore fact names the champion' using errcode = '22023';
    end if;
  end loop;
  return to_jsonb(saved);
end;
$$;

-- ---------------------------------------------------------------------------
-- Who may call what
-- ---------------------------------------------------------------------------

revoke all on function public.champ_solved_by_me(uuid) from public, anon;
grant execute on function public.champ_solved_by_me(uuid) to authenticated;
revoke all on function public.champ_match(text[], text[]) from public, anon, authenticated;
revoke all on function public.champ_tiles(public.champions, public.champions) from public, anon, authenticated;
revoke all on function public.champ_hint_after(text) from public, anon, authenticated;
revoke all on function public.champ_hint_text(uuid, text) from public, anon, authenticated;
revoke all on function public.champ_outcome(uuid) from public, anon, authenticated;
revoke all on function public.champ_draw(uuid) from public, anon, authenticated;
revoke all on function public.settle_champ(uuid) from public, anon, authenticated;
revoke all on function public.champ_side(uuid, uuid, boolean) from public, anon, authenticated;
revoke all on function public.champ_reveal(uuid) from public, anon, authenticated;

revoke all on function public.champ_today() from public, anon;
revoke all on function public.champ_guess(uuid, uuid, integer) from public, anon;
revoke all on function public.champ_hint(uuid, text) from public, anon;
revoke all on function public.champ_stats(text) from public, anon;
revoke all on function public.champ_roster_sync(text, jsonb) from public, anon;
revoke all on function public.champ_save(integer, jsonb) from public, anon;
grant execute on function public.champ_today() to authenticated;
grant execute on function public.champ_guess(uuid, uuid, integer) to authenticated;
grant execute on function public.champ_hint(uuid, text) to authenticated;
grant execute on function public.champ_stats(text) to authenticated;
grant execute on function public.champ_roster_sync(text, jsonb) to authenticated;
grant execute on function public.champ_save(integer, jsonb) to authenticated;
