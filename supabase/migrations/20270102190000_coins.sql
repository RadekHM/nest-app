-- The coin jar: finishing things in Nest earns coins for our shared living
-- room (step 1 of 4: the room, its shop and the extras come next).
--
-- How it works (Radek, 2 Jan 2027: one jar for both of us):
-- - Every coin is a row in coin_entries. The jar is their sum. Only the
--   database writes them, from triggers on the tables the modules already
--   use, so the modules themselves don't know about coins.
-- - Each thing pays once. Every entry has a `source` ("item:<id>"), unique
--   per household, so a double tap, an offline retry or a tick after an
--   untick adds nothing. An untick takes nothing back.
-- - Each person earns at most 50 a day from one module.
-- - Surprises stay secret: claiming or buying a gift and adding a secret
--   idea pay nothing, because the other person would see the jar grow. The
--   coins come when the gift is given, and go again if that's undone.
-- - The jar starts with 2,000 coins instead of paying for the past.

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

-- What each thing pays. The app shows this list, so the two can't disagree.
create table public.coin_rates (
  reason text primary key check (reason ~ '^[a-z]+\.[a-z_]+$'),
  coins integer not null check (coins between 1 and 100),
  sort_order integer not null
);

insert into public.coin_rates (reason, coins, sort_order) values
  ('groceries.found', 1, 1),
  ('groceries.trip', 10, 2),
  ('todos.done', 10, 3),
  ('recipes.added', 20, 4),
  ('recipes.cooked', 15, 5),
  ('wishlists.added', 3, 6),
  ('wishlists.got', 5, 7),
  ('wishlists.given', 25, 8),
  ('games.doodle', 5, 9),
  ('games.champ', 3, 10),
  ('games.streak', 20, 11);

create table public.coin_entries (
  id bigint generated always as identity primary key,
  household_id uuid not null references public.households (id) on delete cascade,
  -- Who earned it. Empty when it was the two of us together.
  person uuid references public.profiles (id) on delete set null,
  -- A reason from coin_rates, or 'welcome' for the coins we start with.
  reason text not null,
  -- What it was for, so the same thing never pays twice.
  source text not null check (char_length(source) <= 120),
  coins integer not null check (coins <> 0),
  day date not null default public.nest_today(),
  created_at timestamptz not null default now(),
  constraint coin_entries_once unique (household_id, source)
);

create index coin_entries_person_idx on public.coin_entries (person, day);

alter table public.coin_rates enable row level security;
alter table public.coin_entries enable row level security;

create policy "everyone signed in reads the rates" on public.coin_rates
  for select to authenticated using (true);
create policy "members read their jar" on public.coin_entries
  for select to authenticated using (household_id = (select public.my_household()));

revoke all on public.coin_rates, public.coin_entries from anon, authenticated;
grant select on public.coin_rates, public.coin_entries to authenticated;

-- ---------------------------------------------------------------------------
-- earn(): how a trigger puts coins in the jar
-- ---------------------------------------------------------------------------

-- Pays the rate for a reason, once per source. With a person, at most 50 a
-- day per module (the word before the dot). Nothing is locked for that
-- count, so two phones at the very same moment could go a coin or two over;
-- that's fine, and it means coins can never hold up a tick.
create or replace function public.earn(p_household uuid, p_person uuid, p_reason text, p_source text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  rate integer;
  earned integer;
begin
  select coins into rate from public.coin_rates where reason = p_reason;
  if rate is null or p_household is null then
    return;
  end if;
  if p_person is not null then
    select coalesce(sum(coins), 0) into earned
    from public.coin_entries
    where person = p_person and day = public.nest_today()
      and split_part(reason, '.', 1) = split_part(p_reason, '.', 1);
    rate := least(rate, 50 - earned);
    if rate <= 0 then
      return;
    end if;
  end if;
  insert into public.coin_entries (household_id, person, reason, source, coins)
  values (p_household, p_person, p_reason, p_source, rate)
  on conflict (household_id, source) do nothing;
end;
$$;

-- ---------------------------------------------------------------------------
-- Lists: Groceries, To-dos, Wishes, Temu and Gifts
-- ---------------------------------------------------------------------------

-- A repeating job is never marked done, it only moves to its next day. From
-- the database that looks the same as someone picking another day, so the
-- app now also says when it was last done.
alter table public.list_items add column last_done_at timestamptz;
grant update (last_done_at) on public.list_items to authenticated;

create or replace function public.coins_for_items()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  list_kind text;
  just_done boolean;
begin
  -- Changes the database makes by itself earn nothing.
  if me is null then
    return null;
  end if;
  select kind into list_kind from public.lists where id = new.list_id;

  if tg_op = 'INSERT' then
    -- A secret idea stays silent: the jar would give it away.
    if list_kind in ('wishes', 'temu', 'gifts') and new.secret_from is null then
      perform public.earn(new.household_id, me, 'wishlists.added', 'added:' || new.id);
    end if;
    return null;
  end if;

  just_done := old.done_at is null and new.done_at is not null;
  if just_done and list_kind in ('groceries', 'shopping') then
    perform public.earn(new.household_id, me, 'groceries.found', 'item:' || new.id);
  elsif just_done and list_kind = 'todos' then
    perform public.earn(new.household_id, me, 'todos.done', 'item:' || new.id);
  elsif just_done and list_kind in ('wishes', 'temu', 'gifts') and new.wish_for is null and new.secret_from is null
    -- Given through a claim: that pays as a gift instead.
    and not exists (select 1 from public.wish_claims c where c.item_id = new.id and c.state = 'given') then
    perform public.earn(new.household_id, me, 'wishlists.got', 'item:' || new.id);
  elsif list_kind = 'todos' and new.last_done_at is not null
    and (old.last_done_at is null or new.last_done_at > old.last_done_at) then
    -- Once for each day it was due, however often that day is ticked.
    perform public.earn(new.household_id, me, 'todos.done',
      'chore:' || new.id || ':' || coalesce(old.due_on::text, 'someday'));
  end if;
  return null;
end;
$$;

create trigger list_items_coins after insert or update on public.list_items
  for each row execute function public.coins_for_items();

-- A surprise is given: now the jar may know. Undo hides it again.
create or replace function public.coins_for_gifts()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.state = 'given' and old.state <> 'given' then
    perform public.earn(new.household_id, new.claimed_by, 'wishlists.given', 'gift:' || new.item_id);
  elsif old.state = 'given' and new.state <> 'given' then
    delete from public.coin_entries
    where household_id = new.household_id and source = 'gift:' || new.item_id;
  end if;
  return null;
end;
$$;

create trigger wish_claims_coins after update of state on public.wish_claims
  for each row execute function public.coins_for_gifts();

-- Done shopping: exactly as before, plus the last line but one: a trip that
-- brought something home pays, once a day for each list.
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
    perform public.earn(l.household_id, auth.uid(), 'groceries.trip', 'trip:' || l.id || ':' || public.nest_today());
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Recipes
-- ---------------------------------------------------------------------------

create or replace function public.coins_for_recipes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_table_name = 'recipes' then
    perform public.earn(new.household_id, new.created_by, 'recipes.added', 'recipe:' || new.id);
  else
    -- The same recipe pays once a day.
    perform public.earn(new.household_id, new.cooked_by, 'recipes.cooked',
      'cooked:' || new.recipe_id || ':' || public.nest_today());
  end if;
  return null;
end;
$$;

create trigger recipes_coins after insert on public.recipes
  for each row execute function public.coins_for_recipes();
create trigger recipe_cooked_coins after insert on public.recipe_cooked
  for each row execute function public.coins_for_recipes();

-- ---------------------------------------------------------------------------
-- Games
-- ---------------------------------------------------------------------------

-- A guessed Doodle pays everyone who plays: one drew it, one guessed it.
create or replace function public.coins_for_doodle()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  player uuid;
begin
  if new.game = 'doodle' and new.state = 'won' and old.state <> 'won' then
    foreach player in array public.game_players(new.household_id) loop
      perform public.earn(new.household_id, player, 'games.doodle', 'doodle:' || new.id || ':' || player);
    end loop;
  end if;
  return null;
end;
$$;

create trigger game_rounds_coins after update of state on public.game_rounds
  for each row execute function public.coins_for_doodle();

-- Every seventh day of a Doodle streak, for the two of us together. The
-- streak is counted when one of us opens Doodle, sometimes days at once.
create or replace function public.coins_for_streak()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  for week in (old.current / 7) + 1 .. new.current / 7 loop
    perform public.earn(new.household_id, null, 'games.streak', 'streak:' || new.settled_through || ':' || week);
  end loop;
  return null;
end;
$$;

create trigger doodle_streaks_coins after update on public.doodle_streaks
  for each row execute function public.coins_for_streak();

create or replace function public.coins_for_champ()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- A first-try solve arrives as an insert, later ones as an update.
  if new.solved_at is not null and (tg_op = 'INSERT' or old.solved_at is null) then
    perform public.earn(new.household_id, new.player, 'games.champ', 'champ:' || new.round_id || ':' || new.player);
  end if;
  return null;
end;
$$;

create trigger champ_plays_coins after insert or update of solved_at on public.champ_plays
  for each row execute function public.coins_for_champ();

-- ---------------------------------------------------------------------------
-- What the app asks
-- ---------------------------------------------------------------------------

-- The jar, who filled it (person null = together, and the coins we started
-- with are nobody's), and what pays what. Runs
-- with the caller's own rules, so it only ever counts your own household.
create or replace function public.coin_jar()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'coins', (select coalesce(sum(coins), 0) from public.coin_entries),
    'people', (
      select coalesce(jsonb_agg(jsonb_build_object('person', p.person, 'coins', p.coins, 'week', p.week)), '[]')
      from (
        select person, sum(coins) as coins,
          coalesce(sum(coins) filter (where day >= date_trunc('week', public.nest_today())::date), 0) as week
        from public.coin_entries where coins > 0 and reason <> 'welcome'
        group by person
      ) p
    ),
    'rates', (
      select jsonb_agg(jsonb_build_object('reason', reason, 'coins', coins) order by sort_order) from public.coin_rates
    )
  )
$$;

revoke all on function public.earn(uuid, uuid, text, text) from public, anon, authenticated;
revoke all on function public.coins_for_items() from public, anon, authenticated;
revoke all on function public.coins_for_gifts() from public, anon, authenticated;
revoke all on function public.coins_for_recipes() from public, anon, authenticated;
revoke all on function public.coins_for_doodle() from public, anon, authenticated;
revoke all on function public.coins_for_streak() from public, anon, authenticated;
revoke all on function public.coins_for_champ() from public, anon, authenticated;
revoke all on function public.coin_jar() from public, anon;
grant execute on function public.coin_jar() to authenticated;

-- The jar fills on both phones at once. Realtime checks the read rule above.
alter publication supabase_realtime add table public.coin_entries;

-- ---------------------------------------------------------------------------
-- Something to start with
-- ---------------------------------------------------------------------------

-- 2,000 coins (Radek, 2 Jan 2027): enough for one basic thing from every
-- shelf of the shop. What we did before the jar existed isn't paid.
create or replace function public.welcome_coins()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.coin_entries (household_id, person, reason, source, coins)
  values (new.id, null, 'welcome', 'welcome', 2000);
  return new;
end;
$$;

create trigger households_welcome_coins after insert on public.households
  for each row execute function public.welcome_coins();

revoke all on function public.welcome_coins() from public, anon, authenticated;

insert into public.coin_entries (household_id, person, reason, source, coins)
select id, null, 'welcome', 'welcome', 2000 from public.households;
