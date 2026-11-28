-- Groceries: one shared shopping list per household, kept in sync live.
--
-- `lists` and `list_items` are written to be reused by later list modules
-- (To-dos, Wishes): a list has a `kind`, and the grocery-flavoured item
-- columns (quantity, got, unit, section) simply keep their defaults there.
-- `grocery_memory` remembers everything we've ever added, for suggestions,
-- "usuals" and learned shop sections.
--
-- Security follows the foundation: you only see and change rows of your own
-- household. Realtime sends list changes to every open phone, and checks the
-- same rules before it does.

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.lists (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  kind text not null check (kind ~ '^[a-z][a-z0-9_]{1,31}$'),
  name text not null check (char_length(btrim(name)) between 1 and 40),
  sort_order integer not null default 0,
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  archived_at timestamptz
);

create index lists_household_idx on public.lists (household_id, kind);
create index lists_created_by_idx on public.lists (created_by);

-- `section` is the shop section. The app shows them in the order you walk
-- through a Norwegian supermarket, and holds the names shown on screen.
create table public.list_items (
  -- Made on the phone, so an item added offline already has its final id
  -- and sending it twice does no harm.
  id uuid primary key default gen_random_uuid(),
  list_id uuid not null references public.lists (id) on delete cascade,
  -- Copied from the list by a trigger, so the security rule and the Realtime
  -- filter are one simple check. Never sent by the app.
  household_id uuid not null references public.households (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  -- How many we need, and how many have been found in the shop so far. Each
  -- tick adds one to `got`; the item is done when got reaches quantity.
  quantity integer not null default 1 check (quantity between 1 and 99),
  got integer not null default 0 check (got between 0 and quantity),
  unit text check (char_length(unit) <= 20),
  note text check (char_length(note) <= 200),
  section text not null default 'other' check (section in (
    'fruit_veg', 'bread', 'meat_fish', 'dairy', 'dry_goods', 'frozen', 'drinks', 'household', 'other'
  )),
  added_by uuid default auth.uid() references public.profiles (id) on delete set null,
  -- Set by a trigger when everything is found, cleared again on an untick.
  done_at timestamptz,
  done_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index list_items_list_idx on public.list_items (list_id);
create index list_items_household_idx on public.list_items (household_id);
create index list_items_added_by_idx on public.list_items (added_by);
create index list_items_done_by_idx on public.list_items (done_by);

create table public.grocery_memory (
  household_id uuid not null references public.households (id) on delete cascade,
  -- The name in lower case without extra spaces, so "Milk" and " milk" match.
  name_key text not null check (char_length(name_key) between 1 and 80),
  -- The name as last typed, shown in suggestions.
  name text not null check (char_length(name) between 1 and 80),
  section text not null default 'other' check (section in (
    'fruit_veg', 'bread', 'meat_fish', 'dairy', 'dry_goods', 'frozen', 'drinks', 'household', 'other'
  )),
  times_added integer not null default 1,
  last_added_at timestamptz not null default now(),
  primary key (household_id, name_key)
);

-- ---------------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------------

-- Every new household gets its grocery list.
create or replace function public.create_default_lists()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  insert into public.lists (household_id, kind, name, created_by)
  values (new.id, 'groceries', 'Groceries', null);
  return new;
end;
$$;

create trigger households_default_lists after insert on public.households
  for each row execute function public.create_default_lists();

insert into public.lists (household_id, kind, name, created_by)
select id, 'groceries', 'Groceries', null from public.households;

-- Fills in the household from the list, keeps `got` within `quantity`, and
-- keeps done_at / done_by in step with the ticks. Runs as the user, so a list
-- from another household can't be found and the insert fails.
create or replace function public.prepare_list_item()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' or new.list_id is distinct from old.list_id then
    select household_id into new.household_id from public.lists where id = new.list_id;
  end if;

  new.got := least(new.got, new.quantity);

  if new.got >= new.quantity then
    if tg_op = 'INSERT' or old.done_at is null then
      new.done_at := coalesce(new.done_at, now());
      new.done_by := coalesce(new.done_by, auth.uid());
    end if;
  else
    new.done_at := null;
    new.done_by := null;
  end if;

  if tg_op = 'UPDATE' then
    new.updated_at := now();
  end if;
  return new;
end;
$$;

create trigger list_items_prepare before insert or update on public.list_items
  for each row execute function public.prepare_list_item();

-- Remembers grocery items as they are added, and the section they end up in.
-- A new item gets created_at = now() (the start of this transaction). An item
-- put back by Undo keeps its old created_at, so it isn't counted again.
create or replace function public.remember_grocery()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  key text := lower(regexp_replace(btrim(new.name), '\s+', ' ', 'g'));
begin
  if not exists (select 1 from public.lists where id = new.list_id and kind = 'groceries') then
    return new;
  end if;

  if tg_op = 'INSERT' then
    insert into public.grocery_memory as m (household_id, name_key, name, section)
    values (new.household_id, key, btrim(new.name), new.section)
    on conflict (household_id, name_key) do update
      set name = excluded.name,
          section = excluded.section,
          times_added = m.times_added + case when new.created_at >= now() then 1 else 0 end,
          last_added_at = greatest(m.last_added_at, new.created_at);
  elsif new.section is distinct from old.section or new.name is distinct from old.name then
    insert into public.grocery_memory as m (household_id, name_key, name, section, times_added)
    values (new.household_id, key, btrim(new.name), new.section, 0)
    on conflict (household_id, name_key) do update
      set name = excluded.name, section = excluded.section;
  end if;
  return new;
end;
$$;

create trigger list_items_remember after insert or update on public.list_items
  for each row execute function public.remember_grocery();

-- ---------------------------------------------------------------------------
-- "Done shopping": what was found leaves the list, the rest stays for next
-- time. A part-found item keeps what's still missing (found 2 of 3 milk, so
-- 1 milk stays). Runs as the user, so the normal rules apply.
-- ---------------------------------------------------------------------------

create or replace function public.finish_shopping(target uuid)
returns void
language sql
security invoker
set search_path = ''
as $$
  delete from public.list_items where list_id = target and got >= quantity;
  update public.list_items set quantity = quantity - got, got = 0 where list_id = target and got > 0;
$$;

-- ---------------------------------------------------------------------------
-- Row-level security
-- ---------------------------------------------------------------------------

alter table public.lists enable row level security;
alter table public.list_items enable row level security;
alter table public.grocery_memory enable row level security;

-- Lists: everyone in the household reads, adds and renames them. They are
-- archived rather than deleted, so a stray tap can't wipe a whole list.
create policy "members read household lists" on public.lists
  for select to authenticated using (household_id = (select public.my_household()));
create policy "members add household lists" on public.lists
  for insert to authenticated with check (household_id = (select public.my_household()));
create policy "members change household lists" on public.lists
  for update to authenticated
  using (household_id = (select public.my_household()))
  with check (household_id = (select public.my_household()));

revoke update, delete on public.lists from authenticated;
grant update (name, sort_order, archived_at) on public.lists to authenticated;

-- Items: everyone in the household can add, tick, change and remove them.
-- "Added by" must be someone in the household: yourself for a new item, or
-- the original person when Undo puts an item back.
create policy "members read household items" on public.list_items
  for select to authenticated using (household_id = (select public.my_household()));
create policy "members add household items" on public.list_items
  for insert to authenticated
  with check (
    household_id = (select public.my_household())
    and (added_by is null or exists (
      select 1 from public.profiles p where p.id = added_by and p.household_id = (select public.my_household())
    ))
  );
create policy "members change household items" on public.list_items
  for update to authenticated
  using (household_id = (select public.my_household()))
  with check (household_id = (select public.my_household()));
create policy "members remove household items" on public.list_items
  for delete to authenticated using (household_id = (select public.my_household()));

revoke update on public.list_items from authenticated;
grant update (name, quantity, got, unit, note, section) on public.list_items to authenticated;

-- Memory: filled by the trigger. You can read it, fix a section, or forget
-- an item so it stops being suggested.
create policy "members read household memory" on public.grocery_memory
  for select to authenticated using (household_id = (select public.my_household()));
create policy "members change household memory" on public.grocery_memory
  for update to authenticated
  using (household_id = (select public.my_household()))
  with check (household_id = (select public.my_household()));
create policy "members forget household memory" on public.grocery_memory
  for delete to authenticated using (household_id = (select public.my_household()));

revoke insert, update on public.grocery_memory from authenticated;
grant update (section) on public.grocery_memory to authenticated;

revoke all on public.lists, public.list_items, public.grocery_memory from anon;

revoke all on function public.create_default_lists() from public, anon, authenticated;
revoke all on function public.prepare_list_item() from public, anon, authenticated;
revoke all on function public.remember_grocery() from public, anon, authenticated;
revoke all on function public.finish_shopping(uuid) from public, anon;
grant execute on function public.finish_shopping(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Live sync: Realtime sends changes on these tables to open phones.
-- ---------------------------------------------------------------------------

alter publication supabase_realtime add table public.lists, public.list_items;
