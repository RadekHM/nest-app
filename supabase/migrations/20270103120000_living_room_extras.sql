-- Extras for the living room: frames for our own doodles, more things that
-- are only sold in their season, and a fresh start for the admin.

alter table public.shop_items add column frame boolean not null default false;
comment on column public.shop_items.frame is 'Shows a drawing from our Sketchbook (room_things.picture).';

insert into public.shop_items (key, kind, price, frame) values
  ('doodle_tape', 'piece', 40, true), ('doodle_frame', 'piece', 100, true), ('doodle_gold', 'piece', 200, true);

insert into public.shop_items (key, kind, price, months) values
  ('heart_balloons', 'piece', 90, '{2}'), ('egg_nest', 'piece', 70, '{3,4}'), ('sunflowers', 'piece', 80, '{6,7,8}');

-- The Doodle round whose drawing hangs in the frame. A games reset empties it.
alter table public.room_things add column picture uuid references public.game_rounds (id) on delete set null;
create index room_things_picture_idx on public.room_things (picture);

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
        'item', t.item, 'x', t.x, 'y', t.y, 'colours', t.colours, 'out', t.out, 'paid', t.paid,
        'picture', t.picture) order by t.item)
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

-- Hangs one of our drawings in a frame that's ours. Only drawings of rounds
-- that are over: today's would give the word away.
create or replace function public.hang_picture(p_item text, p_round uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  home uuid := public.my_household();
begin
  if not exists (
    select 1 from public.doodle_drawings d join public.game_rounds g on g.id = d.round_id
    where d.round_id = p_round and g.household_id = home and g.state in ('won', 'lost', 'missed')
  ) then
    raise exception 'no such drawing';
  end if;
  update public.room_things t set picture = p_round
  where t.household_id = home and t.item = p_item
    and exists (select 1 from public.shop_items s where s.key = p_item and s.frame);
  if not found then
    raise exception 'not ours';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- A fresh start, for the admin
-- ---------------------------------------------------------------------------

-- What a reset would touch: how many bought things, what they cost, and
-- what's in the jar.
create or replace function public.living_reset_preview()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  home uuid := public.my_household();
begin
  if not public.is_admin() then
    raise exception 'Only the admin can reset the living room' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'things', (select count(*) from public.room_things where household_id = home and paid > 0),
    'paid', (select coalesce(sum(paid), 0) from public.room_things where household_id = home),
    'coins', (select coalesce(sum(coins), 0) from public.coin_entries where household_id = home)
  );
end;
$$;

-- Gives everything in the room back and puts the free furniture where it
-- was. With p_coins the jar starts over too, with the 2,000 coins we began
-- with. Returns what the preview said.
create or replace function public.living_reset(p_coins boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  home uuid := public.my_household();
  before jsonb := public.living_reset_preview();
begin
  perform 1 from public.households where id = home for update;
  if p_coins then
    delete from public.coin_entries where household_id = home;
    insert into public.coin_entries (household_id, person, reason, source, coins)
    values (home, null, 'welcome', 'welcome', 2000);
  else
    insert into public.coin_entries (household_id, person, reason, source, coins)
    select home, auth.uid(), 'shop.returned', 'returned:all:' || gen_random_uuid(), sum(paid)
    from public.room_things where household_id = home having sum(paid) > 0;
  end if;
  delete from public.room_things where household_id = home;
  delete from public.rooms where household_id = home;
  return before;
end;
$$;

revoke all on function public.hang_picture(text, uuid) from public, anon;
revoke all on function public.living_reset_preview() from public, anon;
revoke all on function public.living_reset(boolean) from public, anon;
grant execute on function public.hang_picture(text, uuid) to authenticated;
grant execute on function public.living_reset_preview() to authenticated;
grant execute on function public.living_reset(boolean) to authenticated;
