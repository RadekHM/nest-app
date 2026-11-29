-- Games: small daily games for the two of us. This adds the parts every game
-- shares, and the first game, Doodle (one draws, the other guesses).
--
-- The rule that shapes all of it: the answer never reaches the guesser's
-- phone while the round is on.
--   * The word lives in `doodle_secrets`, not on the round. Row-level
--     security hides whole rows, not single columns, so a `word` column on
--     `game_rounds` would reach the guesser with the round.
--   * Nobody writes to the game tables directly. Every move goes through a
--     function below, which checks whose turn it is and compares the guess
--     with the word inside the database. Only the result comes back.
--   * Times come from the database clock, and "today" is the date in Norway,
--     so both phones agree on when a day starts and whose turn it is.
--
-- Rounds are made when they're first needed: the first of us to open Doodle
-- on a day creates that day's round. No scheduled job.

-- ---------------------------------------------------------------------------
-- Today, in Norway
-- ---------------------------------------------------------------------------

-- The tests replace this function to move the calendar.
create or replace function public.nest_today()
returns date
language sql
stable
set search_path = ''
as $$
  select (now() at time zone 'Europe/Oslo')::date;
$$;

-- ---------------------------------------------------------------------------
-- The Games module switch, last in the list, off until the admin turns it on
-- ---------------------------------------------------------------------------

insert into public.household_modules (household_id, module_key, enabled, sort_order)
select h.id, 'games', false,
  coalesce((select max(m.sort_order) from public.household_modules m where m.household_id = h.id), 0) + 1
from public.households h
on conflict (household_id, module_key) do nothing;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  hh uuid;
  new_role text := 'member';
  uname text;
begin
  select id into hh from public.households order by created_at limit 1;

  if hh is null then
    insert into public.households default values returning id into hh;
    new_role := 'admin';
    insert into public.household_modules (household_id, module_key, sort_order)
    values (hh, 'groceries', 1), (hh, 'recipes', 2), (hh, 'todos', 3), (hh, 'wishlists', 4), (hh, 'finances', 5),
      (hh, 'games', 6);
  end if;

  uname := lower(coalesce(new.raw_user_meta_data ->> 'username', split_part(new.email, '@', 1)));

  insert into public.profiles (id, household_id, username, display_name, role)
  values (
    new.id,
    hh,
    uname,
    coalesce(new.raw_user_meta_data ->> 'display_name', initcap(uname)),
    new_role
  );
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- A switch per game inside Games
-- ---------------------------------------------------------------------------

create table public.game_switches (
  household_id uuid not null references public.households (id) on delete cascade,
  game text not null check (game in ('doodle', 'champ')),
  enabled boolean not null default true,
  primary key (household_id, game)
);

insert into public.game_switches (household_id, game)
select h.id, g.game
from public.households h cross join (values ('doodle'), ('champ')) as g (game)
on conflict do nothing;

create or replace function public.create_default_game_switches()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  insert into public.game_switches (household_id, game) values (new.id, 'doodle'), (new.id, 'champ');
  return new;
end;
$$;

create trigger households_default_game_switches after insert on public.households
  for each row execute function public.create_default_game_switches();

alter table public.game_switches enable row level security;

create policy "members read game switches" on public.game_switches
  for select to authenticated using (household_id = (select public.my_household()));
create policy "admin turns games on and off" on public.game_switches
  for update to authenticated
  using (household_id = (select public.my_household()) and (select public.is_admin()))
  with check (household_id = (select public.my_household()));

revoke all on public.game_switches from anon;
revoke insert, update, delete on public.game_switches from authenticated;
grant update (enabled) on public.game_switches to authenticated;

create or replace function public.game_enabled(hh uuid, which text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select enabled from public.game_switches where household_id = hh and game = which), true);
$$;

-- ---------------------------------------------------------------------------
-- Rounds and guesses, shared by every game
-- ---------------------------------------------------------------------------

create table public.game_rounds (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  game text not null check (game in ('doodle', 'champ')),
  day date not null,
  -- Doodle: whose turn it is to draw.
  drawer uuid references public.profiles (id) on delete set null,
  -- Doodle: drawing -> guessing -> won | lost, or missed when the day ends
  -- first. Daily Champ: open -> closed.
  state text not null,
  -- Doodle: what a win was worth (the word's level, 1 to 3).
  points smallint check (points between 1 and 3),
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  finished_at timestamptz,
  -- One round per game per day, however many phones ask at once.
  constraint game_rounds_one_a_day unique (household_id, game, day),
  constraint game_rounds_state check (
    case game
      when 'doodle' then state in ('drawing', 'guessing', 'won', 'lost', 'missed')
      else state in ('open', 'closed')
    end
  )
);

create index game_rounds_drawer_idx on public.game_rounds (drawer);

create table public.game_guesses (
  -- Made on the phone, so a double tap or a retry after a lost connection
  -- lands once.
  id uuid primary key,
  round_id uuid not null references public.game_rounds (id) on delete cascade,
  household_id uuid not null references public.households (id) on delete cascade,
  player uuid not null references public.profiles (id) on delete cascade,
  guess text not null check (char_length(guess) between 1 and 60),
  -- The guess as it's compared: lower case, letters and digits only.
  norm text not null,
  correct boolean not null,
  -- What the guess showed at the time (hints, clue tiles), kept as it was
  -- even if the game's data changes later.
  result jsonb not null default '{}',
  created_at timestamptz not null default now(),
  -- The same guess twice counts once.
  constraint game_guesses_once unique (round_id, player, norm)
);

create index game_guesses_household_idx on public.game_guesses (household_id);
create index game_guesses_player_idx on public.game_guesses (player);

-- Doodle guesses are open to both of us (the drawer watches them come in).
-- In other games you see your own guesses, and the other person's once
-- you've solved it yourself or the round has closed, so nothing is spoiled.
create or replace function public.game_guess_visible(round uuid, guesser uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select r.game = 'doodle'
      or guesser = auth.uid()
      or r.state = 'closed'
      or exists (
        select 1 from public.game_guesses g
        where g.round_id = r.id and g.player = auth.uid() and g.correct
      )
    from public.game_rounds r
    where r.id = round
  ), false);
$$;

alter table public.game_rounds enable row level security;
alter table public.game_guesses enable row level security;

create policy "members read household rounds" on public.game_rounds
  for select to authenticated using (household_id = (select public.my_household()));
create policy "members read the guesses they may see" on public.game_guesses
  for select to authenticated
  using (household_id = (select public.my_household()) and public.game_guess_visible(round_id, player));

revoke all on public.game_rounds, public.game_guesses from anon;
revoke insert, update, delete on public.game_rounds, public.game_guesses from authenticated;

-- ---------------------------------------------------------------------------
-- Doodle: words
-- ---------------------------------------------------------------------------

-- The word list, the same for every household. Filled by the next migration.
create table public.doodle_words (
  id integer generated always as identity primary key,
  word text not null unique check (word = lower(word) and char_length(word) between 2 and 30),
  -- 1 easy, 2 medium, 3 hard. Also the points a win is worth.
  level smallint not null check (level between 1 and 3),
  category text not null check (category in ('Kitchen', 'Animals', 'Home', 'Outdoors', 'Doing things', 'Places', 'Things')),
  -- Other names that count as right ("bunny" for rabbit).
  aliases text[] not null default '{}'
);

-- Words the two of us add ourselves.
create table public.our_words (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null default public.my_household() references public.households (id) on delete cascade,
  word text not null check (char_length(btrim(word)) between 2 and 30),
  level smallint not null default 2 check (level between 1 and 3),
  aliases text[] not null default '{}' check (cardinality(aliases) <= 5),
  added_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create unique index our_words_once on public.our_words (household_id, lower(word));
create index our_words_added_by_idx on public.our_words (added_by);

alter table public.doodle_words enable row level security;
alter table public.our_words enable row level security;

create policy "anyone signed in reads the word list" on public.doodle_words
  for select to authenticated using (true);

create policy "members read our words" on public.our_words
  for select to authenticated using (household_id = (select public.my_household()));
create policy "members add our words" on public.our_words
  for insert to authenticated with check (household_id = (select public.my_household()));
create policy "members change our words" on public.our_words
  for update to authenticated
  using (household_id = (select public.my_household()))
  with check (household_id = (select public.my_household()));
create policy "members remove our words" on public.our_words
  for delete to authenticated using (household_id = (select public.my_household()));

revoke all on public.doodle_words, public.our_words from anon;
revoke insert, update, delete on public.doodle_words from authenticated;
revoke update on public.our_words from authenticated;
grant update (word, level, aliases) on public.our_words to authenticated;

-- ---------------------------------------------------------------------------
-- Doodle: the secret word and the drawing
-- ---------------------------------------------------------------------------

create table public.doodle_secrets (
  round_id uuid primary key references public.game_rounds (id) on delete cascade,
  household_id uuid not null references public.households (id) on delete cascade,
  -- The three words offered: [{word, level, category, aliases}], easy first.
  choices jsonb not null check (jsonb_typeof(choices) = 'array'),
  -- The one the drawer picked (0, 1 or 2), copied out below.
  pick smallint check (pick between 0 and 2),
  word text,
  level smallint check (level between 1 and 3),
  category text,
  aliases text[] not null default '{}',
  constraint doodle_secrets_picked check ((pick is null) = (word is null))
);

create index doodle_secrets_household_idx on public.doodle_secrets (household_id);

create table public.doodle_drawings (
  round_id uuid primary key references public.game_rounds (id) on delete cascade,
  household_id uuid not null references public.households (id) on delete cascade,
  -- The strokes, in order, on a 1000 x 1000 board. The app owns the format;
  -- the database only checks that it's a list and not huge.
  strokes jsonb not null check (jsonb_typeof(strokes) = 'array' and pg_column_size(strokes) <= 262144),
  created_at timestamptz not null default now()
);

create index doodle_drawings_household_idx on public.doodle_drawings (household_id);

alter table public.doodle_secrets enable row level security;
alter table public.doodle_drawings enable row level security;

-- The drawer sees the word. The guesser sees it only once the round is over.
create policy "the drawer, or both of us once it's over, read the word" on public.doodle_secrets
  for select to authenticated
  using (
    household_id = (select public.my_household())
    and exists (
      select 1 from public.game_rounds r
      where r.id = round_id
        and (r.drawer = (select auth.uid()) or r.state in ('won', 'lost', 'missed'))
    )
  );
create policy "members read household drawings" on public.doodle_drawings
  for select to authenticated using (household_id = (select public.my_household()));

revoke all on public.doodle_secrets, public.doodle_drawings from anon;
revoke insert, update, delete on public.doodle_secrets, public.doodle_drawings from authenticated;

-- ---------------------------------------------------------------------------
-- Doodle: the streak and its pillows
-- ---------------------------------------------------------------------------

create table public.doodle_streaks (
  household_id uuid primary key references public.households (id) on delete cascade,
  current integer not null default 0 check (current >= 0),
  best integer not null default 0 check (best >= 0),
  -- Saved up, at most 3. One is earned for every 7 won days.
  pillows smallint not null default 0 check (pillows between 0 and 3),
  won_toward_pillow smallint not null default 0 check (won_toward_pillow between 0 and 6),
  -- The last day whose result has been counted.
  settled_through date not null,
  -- The last counted day was missed and a pillow already covers it, so the
  -- rest of that run of missed days is free.
  pillow_in_use boolean not null default false
);

alter table public.doodle_streaks enable row level security;

create policy "members read the household streak" on public.doodle_streaks
  for select to authenticated using (household_id = (select public.my_household()));

revoke all on public.doodle_streaks from anon;
revoke insert, update, delete on public.doodle_streaks from authenticated;

-- Counts every finished day since the last time, up to yesterday. Runs
-- whenever one of us opens Doodle, so days nobody opened the app are
-- counted later rather than by a scheduled job.
--   won:    streak +1, and every 7th win earns a pillow (3 at most)
--   lost:   the streak breaks, pillows or not
--   missed: a pillow keeps the streak as it is; one pillow covers a whole
--           run of missed days in a row. No pillow: the streak breaks.
create or replace function public.settle_doodle(hh uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  today date := public.nest_today();
  s public.doodle_streaks;
  d date;
  outcome text;
begin
  select * into s from public.doodle_streaks where household_id = hh for update;
  if not found then
    insert into public.doodle_streaks (household_id, settled_through) values (hh, today - 1)
    on conflict (household_id) do nothing;
    return;
  end if;
  if s.settled_through >= today - 1 then
    return;
  end if;

  -- A round left open when its day ended is missed.
  update public.game_rounds
  set state = 'missed', finished_at = now()
  where household_id = hh and game = 'doodle' and day < today and state in ('drawing', 'guessing');

  if public.game_enabled(hh, 'doodle') then
    d := s.settled_through + 1;
    while d < today loop
      select r.state into outcome from public.game_rounds r
      where r.household_id = hh and r.game = 'doodle' and r.day = d;

      if outcome = 'won' then
        s.current := s.current + 1;
        s.best := greatest(s.best, s.current);
        s.pillow_in_use := false;
        if s.won_toward_pillow = 6 then
          s.won_toward_pillow := 0;
          s.pillows := least(s.pillows + 1, 3);
        else
          s.won_toward_pillow := s.won_toward_pillow + 1;
        end if;
      elsif outcome = 'lost' then
        s.current := 0;
        s.won_toward_pillow := 0;
        s.pillow_in_use := false;
      elsif s.pillow_in_use or s.current = 0 then
        -- Already covered, or no streak to save.
        null;
      elsif s.pillows > 0 then
        s.pillows := s.pillows - 1;
        s.pillow_in_use := true;
      else
        s.current := 0;
        s.won_toward_pillow := 0;
      end if;
      d := d + 1;
    end loop;
  end if;
  -- (While Doodle is switched off its streak is frozen: the days just pass.)

  update public.doodle_streaks
  set current = s.current, best = s.best, pillows = s.pillows, won_toward_pillow = s.won_toward_pillow,
    pillow_in_use = s.pillow_in_use, settled_through = today - 1
  where household_id = hh;
end;
$$;

-- Switching Doodle off counts the days up to then; switching it back on
-- starts counting again from today, so the days in between never cost a
-- pillow.
create or replace function public.game_switch_changed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.game = 'doodle' and old.enabled and not new.enabled then
    perform public.settle_doodle(new.household_id);
  elsif new.game = 'doodle' and not old.enabled and new.enabled then
    update public.doodle_streaks
    set settled_through = greatest(settled_through, public.nest_today() - 1), pillow_in_use = false
    where household_id = new.household_id;
  end if;
  return new;
end;
$$;

-- Before the change, so the days up to now are counted as "on".
create trigger game_switches_changed before update of enabled on public.game_switches
  for each row execute function public.game_switch_changed();

-- ---------------------------------------------------------------------------
-- Doodle: comparing guesses
-- ---------------------------------------------------------------------------

-- "The Cake!" -> "cake". Lower case, letters, digits and single spaces,
-- without a leading a / an / the.
create or replace function public.doodle_norm(t text)
returns text
language sql
immutable
set search_path = ''
as $$
  select regexp_replace(
    btrim(regexp_replace(regexp_replace(lower(coalesce(t, '')), '[^a-z0-9 ]+', '', 'g'), '\s+', ' ', 'g')),
    '^(a|an|the) ', ''
  );
$$;

-- How many letters to add, remove or swap to turn one word into the other.
create or replace function public.nest_edit_distance(a text, b text)
returns integer
language plpgsql
immutable
set search_path = ''
as $$
declare
  la integer := char_length(a);
  lb integer := char_length(b);
  prev integer[];
  cur integer[];
  i integer;
  j integer;
begin
  if la = 0 then return lb; end if;
  if lb = 0 then return la; end if;
  prev := array(select generate_series(0, lb));
  for i in 1..la loop
    cur := array[i];
    for j in 1..lb loop
      cur := cur || least(
        prev[j + 1] + 1,
        cur[j] + 1,
        prev[j] + case when substr(a, i, 1) = substr(b, j, 1) then 0 else 1 end
      );
    end loop;
    prev := cur;
  end loop;
  return prev[lb + 1];
end;
$$;

-- Right if it's the word or one of its other names, ignoring spaces
-- ("ice cream" = "icecream"). A word of 5 letters or more also forgives one
-- typo ("spagetti"); shorter words don't, or "cat" would count for "car".
create or replace function public.doodle_matches(guess text, word text, aliases text[])
returns boolean
language sql
immutable
set search_path = ''
as $$
  select exists (
    select 1
    from unnest(array[word] || coalesce(aliases, '{}')) as t (answer)
    cross join lateral (
      select replace(public.doodle_norm(guess), ' ', '') as g, replace(public.doodle_norm(t.answer), ' ', '') as w
    ) n
    where n.g = n.w
      or (char_length(n.w) >= 5 and public.nest_edit_distance(n.g, n.w) <= 1)
  );
$$;

-- What the guesser has earned after this many wrong guesses: the letter
-- pattern after 3, the first letter after 5, the category after 7.
create or replace function public.doodle_hint(word text, category text, wrong integer)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'pattern', case when wrong >= 3 then regexp_replace(word, '[a-zA-Z0-9]', '_', 'g') end,
    'first', case when wrong >= 5 then upper(left(word, 1)) end,
    'category', case when wrong >= 7 then category end
  ));
$$;

-- ---------------------------------------------------------------------------
-- Doodle: playing
-- ---------------------------------------------------------------------------

-- Three words for the drawer: one easy, one medium, one hard. A word isn't
-- offered again until every word of its level has been drawn. Half the
-- time, a word of our own takes the slot if one is waiting.
create or replace function public.doodle_choices(hh uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  result jsonb := '[]';
  lvl integer;
  choice jsonb;
begin
  for lvl in 1..3 loop
    choice := null;
    if random() < 0.5 then
      select jsonb_build_object('word', lower(btrim(o.word)), 'level', lvl, 'category', 'Our words', 'aliases', to_jsonb(o.aliases))
      into choice
      from public.our_words o
      where o.household_id = hh and o.level = lvl
        and not exists (
          select 1 from public.doodle_secrets s where s.household_id = hh and s.word = lower(btrim(o.word))
        )
      order by random()
      limit 1;
    end if;
    if choice is null then
      select jsonb_build_object('word', w.word, 'level', w.level, 'category', w.category, 'aliases', to_jsonb(w.aliases))
      into choice
      from public.doodle_words w
      where w.level = lvl
      order by exists (select 1 from public.doodle_secrets s where s.household_id = hh and s.word = w.word), random()
      limit 1;
    end if;
    if choice is not null then
      result := result || jsonb_build_array(choice);
    end if;
  end loop;
  return result;
end;
$$;

-- Today's Doodle as the caller sees it, creating the round if it's the
-- first look today. The drawer gets the three words (or the one picked);
-- the guesser gets the hints earned so far, and the word once it's over.
create or replace function public.doodle_today()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  hh uuid := public.my_household();
  today date := public.nest_today();
  players uuid[];
  r public.game_rounds;
  s public.doodle_secrets;
  st public.doodle_streaks;
  wrong integer;
  over boolean;
begin
  if hh is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  if not public.game_enabled(hh, 'doodle') then
    raise exception 'Doodle is switched off' using errcode = '42501';
  end if;

  perform public.settle_doodle(hh);
  select * into st from public.doodle_streaks where household_id = hh;

  players := array(
    select p.id from public.profiles p
    where p.household_id = hh and not p.disabled
    order by p.created_at, p.id
  );
  if coalesce(array_length(players, 1), 0) < 2 then
    return jsonb_build_object('state', 'need_two', 'day', today);
  end if;

  -- Turns swap every day.
  insert into public.game_rounds (household_id, game, day, drawer, state)
  values (hh, 'doodle', today, players[1 + mod(today - date '2026-01-01', array_length(players, 1))], 'drawing')
  on conflict on constraint game_rounds_one_a_day do nothing
  returning * into r;
  if r.id is not null then
    insert into public.doodle_secrets (round_id, household_id, choices)
    values (r.id, hh, public.doodle_choices(hh));
  else
    select * into r from public.game_rounds where household_id = hh and game = 'doodle' and day = today;
  end if;

  select * into s from public.doodle_secrets where round_id = r.id;
  select count(*) into wrong from public.game_guesses where round_id = r.id and not correct;
  over := r.state in ('won', 'lost', 'missed');

  return jsonb_strip_nulls(jsonb_build_object(
    'round_id', r.id,
    'day', r.day,
    'state', r.state,
    'drawer', r.drawer,
    'points', r.points,
    'wrong', wrong,
    'choices', case when r.drawer = me and r.state = 'drawing' then s.choices end,
    'pick', case when r.drawer = me then s.pick end,
    'word', case when r.drawer = me or over then s.word end,
    'level', case when r.drawer = me or over then s.level end,
    'hint', case when r.drawer <> me and r.state = 'guessing' then public.doodle_hint(s.word, s.category, wrong) end,
    'streak', jsonb_build_object(
      'current', st.current, 'best', st.best, 'pillows', st.pillows, 'won_toward_pillow', st.won_toward_pillow
    )
  ));
end;
$$;

-- The drawer picks one of the three words (and may change their mind until
-- the drawing is sent).
create or replace function public.doodle_pick(round uuid, choice integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.game_rounds;
  c jsonb;
begin
  select * into r from public.game_rounds
  where id = round and household_id = public.my_household() and game = 'doodle'
  for update;
  if not found or r.drawer is distinct from auth.uid() then
    raise exception 'Not your turn to draw' using errcode = '42501';
  end if;
  if r.day <> public.nest_today() or r.state <> 'drawing' then
    raise exception 'This drawing is already sent' using errcode = '55000';
  end if;

  select choices -> choice into c from public.doodle_secrets where round_id = round;
  if c is null then
    raise exception 'No such word' using errcode = '22023';
  end if;
  update public.doodle_secrets
  set pick = choice, word = c ->> 'word', level = (c ->> 'level')::smallint, category = c ->> 'category',
    aliases = array(select jsonb_array_elements_text(coalesce(c -> 'aliases', '[]')))
  where round_id = round;
  return c;
end;
$$;

-- Sends the finished drawing. From here on it can only be guessed.
create or replace function public.doodle_send(round uuid, strokes jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.game_rounds;
begin
  select * into r from public.game_rounds
  where id = round and household_id = public.my_household() and game = 'doodle'
  for update;
  if not found or r.drawer is distinct from auth.uid() then
    raise exception 'Not your turn to draw' using errcode = '42501';
  end if;
  if r.day <> public.nest_today() or r.state <> 'drawing' then
    raise exception 'This drawing is already sent' using errcode = '55000';
  end if;
  if not exists (select 1 from public.doodle_secrets where round_id = round and word is not null) then
    raise exception 'Pick a word first' using errcode = '55000';
  end if;
  if jsonb_typeof(strokes) is distinct from 'array' or jsonb_array_length(strokes) = 0 then
    raise exception 'The drawing is empty' using errcode = '22023';
  end if;

  insert into public.doodle_drawings (round_id, household_id, strokes) values (round, r.household_id, strokes);
  update public.game_rounds set state = 'guessing', sent_at = now() where id = round;
end;
$$;

-- One guess. `guess_id` is made on the phone: sending the same one again
-- (a double tap, a retry) gives back the first answer and counts once. The
-- same words twice count once too.
create or replace function public.doodle_guess(round uuid, guess_id uuid, guess text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  r public.game_rounds;
  s public.doodle_secrets;
  earlier public.game_guesses;
  n text := public.doodle_norm(guess);
  right_answer boolean;
  wrong integer;
  over boolean;
begin
  -- One guess at a time per round, so two phones can't both finish it.
  select * into r from public.game_rounds
  where id = round and household_id = public.my_household() and game = 'doodle'
  for update;
  if not found then
    raise exception 'No such round' using errcode = '42501';
  end if;

  select * into earlier from public.game_guesses where id = guess_id;
  if found and (earlier.player <> me or earlier.round_id <> round) then
    raise exception 'That guess id is taken' using errcode = '23505';
  end if;

  if not found then
    if r.drawer = me then
      raise exception 'You drew this one' using errcode = '42501';
    end if;
    if r.day <> public.nest_today() then
      raise exception 'That round is over, today''s is waiting' using errcode = '55000';
    end if;
    if r.state <> 'guessing' then
      raise exception 'This round isn''t open for guessing' using errcode = '55000';
    end if;
    if n = '' then
      raise exception 'Type a guess' using errcode = '22023';
    end if;

    select * into earlier from public.game_guesses where round_id = round and player = me and norm = n;
    if not found then
      select * into s from public.doodle_secrets where round_id = round;
      right_answer := public.doodle_matches(n, s.word, s.aliases);
      select count(*) + (not right_answer)::integer into wrong
      from public.game_guesses where round_id = round and not correct;

      insert into public.game_guesses (id, round_id, household_id, player, guess, norm, correct, result)
      values (guess_id, round, r.household_id, me, left(btrim(guess), 60), n, right_answer,
        jsonb_build_object('wrong', wrong));

      if right_answer then
        update public.game_rounds set state = 'won', points = s.level, finished_at = now() where id = round
        returning * into r;
      elsif wrong >= 10 then
        update public.game_rounds set state = 'lost', finished_at = now() where id = round
        returning * into r;
      end if;
      select * into earlier from public.game_guesses where id = guess_id;
    end if;
  end if;

  select * into s from public.doodle_secrets where round_id = round;
  select count(*) into wrong from public.game_guesses where round_id = round and not correct;
  over := r.state in ('won', 'lost', 'missed');
  return jsonb_strip_nulls(jsonb_build_object(
    'guess_id', earlier.id,
    'correct', earlier.correct,
    'state', r.state,
    'wrong', wrong,
    'points', r.points,
    'hint', case when not over then public.doodle_hint(s.word, s.category, wrong) end,
    'word', case when over then s.word end
  ));
end;
$$;

-- ---------------------------------------------------------------------------
-- Admin: starting over
-- ---------------------------------------------------------------------------

-- What a reset of 'doodle', 'champ' or 'all' would delete, for the warning.
create or replace function public.games_reset_preview(which text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  hh uuid := public.my_household();
  result jsonb;
begin
  if not public.is_admin() then
    raise exception 'Only the admin can reset games' using errcode = '42501';
  end if;
  if which not in ('doodle', 'champ', 'all') then
    raise exception 'No such game' using errcode = '22023';
  end if;

  select jsonb_build_object(
    'rounds', (select count(*) from public.game_rounds r where r.household_id = hh and (which = 'all' or r.game = which)),
    'guesses', (
      select count(*) from public.game_guesses g join public.game_rounds r on r.id = g.round_id
      where r.household_id = hh and (which = 'all' or r.game = which)
    ),
    'drawings', case when which in ('doodle', 'all') then
      (select count(*) from public.doodle_drawings d where d.household_id = hh) else 0 end,
    'streak', case when which in ('doodle', 'all') then
      coalesce((select current from public.doodle_streaks where household_id = hh), 0) else 0 end,
    'pillows', case when which in ('doodle', 'all') then
      coalesce((select pillows from public.doodle_streaks where household_id = hh), 0) else 0 end
  ) into result;
  return result;
end;
$$;

-- Deletes the rounds, guesses, drawings, streak and pillows of one game or
-- both. Keeps the word lists and settings. Can't be undone. Returns what it
-- deleted.
create or replace function public.games_reset(which text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  hh uuid := public.my_household();
  deleted jsonb;
begin
  deleted := public.games_reset_preview(which);
  delete from public.game_rounds where household_id = hh and (which = 'all' or game = which);
  if which in ('doodle', 'all') then
    update public.doodle_streaks
    set current = 0, best = 0, pillows = 0, won_toward_pillow = 0, pillow_in_use = false,
      settled_through = public.nest_today() - 1
    where household_id = hh;
  end if;
  return deleted;
end;
$$;

-- ---------------------------------------------------------------------------
-- Who may call what
-- ---------------------------------------------------------------------------

-- Helpers the policies and functions use, not for the app.
revoke all on function public.game_enabled(uuid, text) from public, anon, authenticated;
revoke all on function public.settle_doodle(uuid) from public, anon, authenticated;
revoke all on function public.doodle_choices(uuid) from public, anon, authenticated;
revoke all on function public.game_switch_changed() from public, anon, authenticated;
revoke all on function public.game_guess_visible(uuid, uuid) from public, anon;
grant execute on function public.game_guess_visible(uuid, uuid) to authenticated;

-- The app's moves.
revoke all on function public.doodle_today() from public, anon;
revoke all on function public.doodle_pick(uuid, integer) from public, anon;
revoke all on function public.doodle_send(uuid, jsonb) from public, anon;
revoke all on function public.doodle_guess(uuid, uuid, text) from public, anon;
revoke all on function public.games_reset_preview(text) from public, anon;
revoke all on function public.games_reset(text) from public, anon;
grant execute on function public.doodle_today() to authenticated;
grant execute on function public.doodle_pick(uuid, integer) to authenticated;
grant execute on function public.doodle_send(uuid, jsonb) to authenticated;
grant execute on function public.doodle_guess(uuid, uuid, text) to authenticated;
grant execute on function public.games_reset_preview(text) to authenticated;
grant execute on function public.games_reset(text) to authenticated;

-- Live updates: the drawer watches guesses arrive, the guesser sees the
-- drawing land. Both follow the same read rules as above.
alter publication supabase_realtime add table public.game_rounds, public.game_guesses;
