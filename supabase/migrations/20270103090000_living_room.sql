-- The living room's shop and furniture (step 3 of 4): what we own, where it
-- stands, and buying with the coins in our jar.
--
-- How it works:
-- - shop_items is the price list. What a thing looks like lives in the app
--   (src/room/catalog.tsx) under the same key. Price 0 is ours from the start.
-- - room_things holds what a household owns or has moved, one row each. A
--   free thing has no row until someone moves or paints it.
-- - Things with the same `spot` take each other's place: the chalkboard is
--   another look for the pinboard, so only one of them stands in the room.
-- - The app reads the tables and changes them only through the functions
--   below. Buying locks the household, so two phones can't spend the same
--   coins, and giving back returns what was paid.
-- - `room` is here for later rooms (Radek, 2 Jan 2027: maybe a bedroom).

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.shop_items (
  key text primary key check (key ~ '^[a-z][a-z_]{1,30}$'),
  kind text not null check (kind in ('wall', 'ground', 'piece')),
  price integer not null check (price between 0 and 5000),
  spot text,
  -- The months it's sold in, for seasonal things. Empty = all year.
  months integer[]
);

insert into public.shop_items (key, kind, price) values
  -- Ours from the start.
  ('plain', 'wall', 0), ('planks', 'ground', 0), ('sofa', 'piece', 0), ('rug', 'piece', 0), ('ceiling_lamp', 'piece', 0),
  -- Walls and floors.
  ('stripes', 'wall', 80), ('dots', 'wall', 80), ('gingham', 'wall', 100), ('hearts', 'wall', 120), ('stars', 'wall', 120),
  ('leaves', 'wall', 150), ('flowers', 'wall', 150), ('panels', 'wall', 180), ('bricks', 'wall', 200),
  ('herringbone', 'ground', 120), ('tiles', 'ground', 120), ('carpet', 'ground', 100), ('honeycomb', 'ground', 150),
  ('striped_rug', 'piece', 90), ('sheepskin', 'piece', 110), ('heart_rug', 'piece', 130),
  -- Little things.
  ('cactus', 'piece', 50), ('candles', 'piece', 50), ('books', 'piece', 50), ('plant', 'piece', 60), ('vase', 'piece', 60),
  ('bunting', 'piece', 70), ('teddy', 'piece', 70), ('clock', 'piece', 80), ('wall_shelf', 'piece', 80),
  ('fairy_lights', 'piece', 90), ('mirror', 'piece', 90),
  -- Furniture.
  ('pouf', 'piece', 90), ('paper_lantern', 'piece', 90), ('floor_lamp', 'piece', 120), ('coffee_table', 'piece', 150),
  ('birdhouse', 'piece', 180), ('armchair', 'piece', 220), ('record_player', 'piece', 260), ('velvet_sofa', 'piece', 280),
  ('bird_swing', 'piece', 300), ('chandelier', 'piece', 320), ('egg_chair', 'piece', 450), ('aquarium', 'piece', 650),
  ('piano', 'piece', 700), ('fireplace', 'piece', 1000);

-- The shortcuts, the photo of us and the window, each with another look to buy.
insert into public.shop_items (key, kind, price, spot) values
  ('basket', 'piece', 0, 'groceries'), ('trolley', 'piece', 140, 'groceries'),
  ('bookcase', 'piece', 0, 'recipes'), ('dresser', 'piece', 240, 'recipes'),
  ('pinboard', 'piece', 0, 'todos'), ('chalkboard', 'piece', 140, 'todos'),
  ('gifts', 'piece', 0, 'wishlists'), ('treasure_chest', 'piece', 180, 'wishlists'),
  ('tv', 'piece', 0, 'games'), ('retro_tv', 'piece', 260, 'games'),
  ('piggy_bank', 'piece', 0, 'finances'),
  ('photo', 'piece', 0, 'us'), ('heart_frame', 'piece', 80, 'us'),
  ('window', 'piece', 0, 'window'), ('round_window', 'piece', 160, 'window');

insert into public.shop_items (key, kind, price, months) values
  ('pumpkin', 'piece', 60, '{10,11}'), ('winter_tree', 'piece', 300, '{12,1}');

create table public.rooms (
  household_id uuid not null references public.households (id) on delete cascade,
  room text not null default 'living' check (room in ('living')),
  wall text not null default 'plain' references public.shop_items (key),
  -- Colours are '#rrggbb'. Empty = the one the app draws it in.
  wall_colour text check (wall_colour ~ '^#[0-9a-f]{6}$'),
  ground text not null default 'planks' references public.shop_items (key),
  ground_colour text check (ground_colour ~ '^#[0-9a-f]{6}$'),
  primary key (household_id, room)
);

create table public.room_things (
  household_id uuid not null references public.households (id) on delete cascade,
  item text not null references public.shop_items (key),
  room text not null default 'living' check (room in ('living')),
  -- The middle of its bottom edge. The room is 400 wide (src/room/view.ts).
  x integer not null default 200 check (x between 0 and 400),
  y integer not null default 500 check (y between 0 and 700),
  -- One colour for each part that can be painted.
  colours text[] not null default '{}' check (coalesce(array_length(colours, 1), 0) <= 3),
  -- In the room, or put away.
  out boolean not null default true,
  -- What it cost, so giving it back returns the same.
  paid integer not null default 0 check (paid >= 0),
  bought_by uuid references public.profiles (id) on delete set null,
  bought_at timestamptz not null default now(),
  primary key (household_id, item)
);

alter table public.shop_items enable row level security;
alter table public.rooms enable row level security;
alter table public.room_things enable row level security;

create policy "everyone signed in reads the price list" on public.shop_items
  for select to authenticated using (true);
create policy "members see their rooms" on public.rooms
  for select to authenticated using (household_id = (select public.my_household()));
create policy "members see their things" on public.room_things
  for select to authenticated using (household_id = (select public.my_household()));

revoke all on public.shop_items, public.rooms, public.room_things from anon, authenticated;
grant select on public.shop_items, public.rooms, public.room_things to authenticated;

-- ---------------------------------------------------------------------------
-- Reading
-- ---------------------------------------------------------------------------

create or replace function public.on_sale(p_months integer[])
returns boolean
language sql
stable
set search_path = ''
as $$
  select p_months is null or extract(month from public.nest_today())::integer = any (p_months)
$$;

-- Everything the app needs to draw the room and the shop, in one go.
create or replace function public.living_room()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'wall', coalesce(r.wall, 'plain'),
    'wall_colour', r.wall_colour,
    'ground', coalesce(r.ground, 'planks'),
    'ground_colour', r.ground_colour,
    'things', coalesce((
      select jsonb_agg(jsonb_build_object(
        'item', t.item, 'x', t.x, 'y', t.y, 'colours', t.colours, 'out', t.out, 'paid', t.paid) order by t.item)
      from public.room_things t where t.household_id = h.id and t.room = 'living'
    ), '[]'::jsonb),
    'shop', (
      select jsonb_agg(jsonb_build_object('item', s.key, 'price', s.price) order by s.price, s.key)
      from public.shop_items s where s.price > 0 and public.on_sale(s.months)
    )
  )
  from (select public.my_household() as id) h
  left join public.rooms r on r.household_id = h.id and r.room = 'living'
  where h.id is not null
$$;

-- ---------------------------------------------------------------------------
-- Changing
-- ---------------------------------------------------------------------------

-- Only one thing of a spot stands in the room.
create or replace function public.clear_spot(p_household uuid, p_item text)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.room_things t set out = false
  from public.shop_items mine, public.shop_items other
  where mine.key = p_item and other.spot = mine.spot and other.key <> mine.key
    and t.household_id = p_household and t.item = other.key and t.out
$$;

-- Puts up wallpaper or lays a floor that's ours. An empty colour is the
-- colour the app draws it in.
create or replace function public.paper_room(p_item text, p_colour text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  home uuid := public.my_household();
  item public.shop_items;
begin
  select * into item from public.shop_items s where s.key = p_item and s.kind in ('wall', 'ground')
    and (s.price = 0 or exists (select 1 from public.room_things t where t.household_id = home and t.item = s.key));
  if home is null or item.key is null then
    raise exception 'not ours';
  end if;
  insert into public.rooms (household_id) values (home) on conflict do nothing;
  if item.kind = 'wall' then
    update public.rooms set wall = item.key, wall_colour = p_colour where household_id = home and room = 'living';
  else
    update public.rooms set ground = item.key, ground_colour = p_colour where household_id = home and room = 'living';
  end if;
end;
$$;

-- Moves, paints, puts out or puts away a thing that's ours.
create or replace function public.place_thing(p_item text, p_x integer, p_y integer, p_colours text[], p_out boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  home uuid := public.my_household();
begin
  if home is null or not exists (
    select 1 from public.shop_items s where s.key = p_item and s.kind = 'piece'
      and (s.price = 0 or exists (select 1 from public.room_things t where t.household_id = home and t.item = s.key))
  ) then
    raise exception 'not ours';
  end if;
  if exists (select 1 from unnest(p_colours) c where c is null or c !~ '^#[0-9a-f]{6}$') then
    raise exception 'not a colour';
  end if;
  insert into public.room_things (household_id, item, x, y, colours, out)
  values (home, p_item, p_x, p_y, p_colours, p_out)
  on conflict (household_id, item) do update
    set x = excluded.x, y = excluded.y, colours = excluded.colours, out = excluded.out;
  if p_out then
    perform public.clear_spot(home, p_item);
  end if;
end;
$$;

-- Buys a thing and puts it in the room. Answers 'bought', 'ours' (someone
-- was first, nothing is paid), 'not_enough' or 'not_for_sale'.
create or replace function public.buy_thing(p_item text, p_x integer, p_y integer)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  home uuid := public.my_household();
  item public.shop_items;
begin
  -- One purchase at a time in a household.
  perform 1 from public.households where id = home for update;
  if not found then
    raise exception 'not signed in';
  end if;
  select * into item from public.shop_items s where s.key = p_item and s.price > 0;
  if item.key is null then
    return 'not_for_sale';
  end if;
  if exists (select 1 from public.room_things where household_id = home and room_things.item = p_item) then
    return 'ours';
  end if;
  if not public.on_sale(item.months) then
    return 'not_for_sale';
  end if;
  if (select coalesce(sum(coins), 0) from public.coin_entries where household_id = home) < item.price then
    return 'not_enough';
  end if;
  insert into public.coin_entries (household_id, person, reason, source, coins)
  values (home, auth.uid(), 'shop.bought', 'bought:' || p_item || ':' || gen_random_uuid(), -item.price);
  insert into public.room_things (household_id, item, x, y, paid, bought_by)
  values (home, p_item, p_x, p_y, item.price, auth.uid());
  if item.kind = 'piece' then
    perform public.clear_spot(home, p_item);
  else
    perform public.paper_room(p_item);
  end if;
  return 'bought';
end;
$$;

-- Gives a thing back for the full price. Does nothing when it's already gone.
create or replace function public.return_thing(p_item text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  home uuid := public.my_household();
  refund integer;
begin
  perform 1 from public.households where id = home for update;
  delete from public.room_things where household_id = home and item = p_item and paid > 0 returning paid into refund;
  if refund is null then
    return;
  end if;
  insert into public.coin_entries (household_id, person, reason, source, coins)
  values (home, auth.uid(), 'shop.returned', 'returned:' || p_item || ':' || gen_random_uuid(), refund);
  update public.rooms set wall = 'plain', wall_colour = null where household_id = home and wall = p_item;
  update public.rooms set ground = 'planks', ground_colour = null where household_id = home and ground = p_item;
end;
$$;

-- "Who earned it" counts only what the rates pay, not the shop giving back.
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
        from public.coin_entries where coins > 0 and reason in (select r.reason from public.coin_rates r)
        group by person
      ) p
    ),
    'rates', (
      select jsonb_agg(jsonb_build_object('reason', reason, 'coins', coins) order by sort_order) from public.coin_rates
    )
  )
$$;

revoke all on function public.on_sale(integer[]) from public, anon, authenticated;
revoke all on function public.clear_spot(uuid, text) from public, anon, authenticated;
revoke all on function public.living_room() from public, anon;
revoke all on function public.paper_room(text, text) from public, anon;
revoke all on function public.place_thing(text, integer, integer, text[], boolean) from public, anon;
revoke all on function public.buy_thing(text, integer, integer) from public, anon;
revoke all on function public.return_thing(text) from public, anon;
grant execute on function public.living_room() to authenticated;
grant execute on function public.paper_room(text, text) to authenticated;
grant execute on function public.place_thing(text, integer, integer, text[], boolean) to authenticated;
grant execute on function public.buy_thing(text, integer, integer) to authenticated;
grant execute on function public.return_thing(text) to authenticated;

-- A piece moved on one phone moves on the other. Realtime checks the read rules.
alter publication supabase_realtime add table public.rooms, public.room_things;
