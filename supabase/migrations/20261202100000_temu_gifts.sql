-- Two more lists for Wishes, both shared by the household with nothing hidden:
--
--   Temu   what we want in our next Temu order. Items stay until someone
--          ticks them bought (done) or removes them. The same Temu item can't
--          be on the list twice while it's still wanted.
--   Gifts  presents for people outside the app, like the Ours list but each
--          one says who it's for ("Mum"), and optionally for which occasion.
--
-- Both reuse list_items, so live sync, the offline outbox and Undo work as
-- for every other list. Bought = the existing done_at / done_by.

create or replace function public.create_default_lists()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  insert into public.lists (household_id, kind, name, created_by)
  values
    (new.id, 'groceries', 'Groceries', null),
    (new.id, 'todos', 'To-dos', null),
    (new.id, 'wishes', 'Wishes', null),
    (new.id, 'temu', 'Temu', null),
    (new.id, 'gifts', 'Gifts', null);
  return new;
end;
$$;

insert into public.lists (household_id, kind, name, created_by)
select h.id, k.kind, k.name, null
from public.households h
cross join (values ('temu', 'Temu'), ('gifts', 'Gifts')) as k (kind, name)
where not exists (select 1 from public.lists l where l.household_id = h.id and l.kind = k.kind);

alter table public.list_items
  -- Temu's own number for the item (the goods id in its links). Digits only.
  add column temu_id text check (temu_id ~ '^[0-9]{6,20}$'),
  -- Who a gift is for: a name, as typed.
  add column gift_for text check (gift_for is null or char_length(btrim(gift_for)) between 1 and 40),
  -- The occasion a gift is for, if any. A removed occasion leaves the gift.
  add column occasion_id uuid references public.occasions (id) on delete set null;

-- The same Temu item only once among what's still wanted. Bought ones don't
-- count, so it can be wanted again later.
create unique index list_items_temu_open_idx on public.list_items (list_id, temu_id)
  where temu_id is not null and done_at is null;

create index list_items_occasion_idx on public.list_items (occasion_id) where occasion_id is not null;

-- Keeps each list's own fields on its own items: an item number only on the
-- Temu list, a name and occasion only on Gifts, and nothing secret on either.
-- The occasion must be one of our own.
create or replace function public.check_list_item_fields()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  list record;
begin
  select l.kind, l.household_id into list from public.lists l where l.id = new.list_id;
  if not found then
    -- prepare_list_item() and the policies turn this away.
    return new;
  end if;
  if new.temu_id is not null and list.kind <> 'temu' then
    raise exception 'Only Temu items have a Temu number' using errcode = '23514';
  end if;
  if (new.gift_for is not null or new.occasion_id is not null) and list.kind <> 'gifts' then
    raise exception 'Only gifts are for someone' using errcode = '23514';
  end if;
  if list.kind in ('temu', 'gifts') and (new.wish_for is not null or new.secret_from is not null) then
    raise exception 'Nothing is secret on this list' using errcode = '23514';
  end if;
  if new.occasion_id is not null and not exists (
    select 1 from public.occasions o where o.id = new.occasion_id and o.household_id = list.household_id
  ) then
    raise exception 'No such occasion' using errcode = '23503';
  end if;
  if new.gift_for is not null then
    new.gift_for := regexp_replace(btrim(new.gift_for), '\s+', ' ', 'g');
  end if;
  return new;
end;
$$;

create trigger list_items_check_fields before insert or update on public.list_items
  for each row execute function public.check_list_item_fields();

grant update (temu_id, gift_for, occasion_id) on public.list_items to authenticated;
