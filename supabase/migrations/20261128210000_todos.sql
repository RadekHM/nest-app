-- To-dos: one shared list of jobs per household, built on the Groceries
-- tables so it gets live sync, the offline outbox and the same security
-- rules for free.
--
-- A job is a list item with quantity 1 on a list of kind 'todos'. Ticking it
-- sets `got` to 1, and the existing trigger fills in done_at / done_by. The
-- columns added here are all optional, so grocery items simply leave them
-- empty, and the grocery columns (unit, section) keep their defaults on jobs.
--
-- A repeating job is never marked done: when it's ticked, the app moves
-- `due_on` on to the next date (and swaps `assigned_to` if we take turns) in
-- one change, which also works offline.

-- ---------------------------------------------------------------------------
-- New columns
-- ---------------------------------------------------------------------------

alter table public.list_items
  -- The day it's due. Empty = Someday. A date rather than a time, so a time
  -- zone can never move it to the wrong day.
  add column due_on date,
  -- Who it's for. Empty = either of us.
  add column assigned_to uuid references public.profiles (id) on delete set null,
  -- How often it comes back: every `repeat_every` days, weeks or months.
  add column repeat_every integer check (repeat_every between 1 and 52),
  add column repeat_unit text check (repeat_unit in ('day', 'week', 'month')),
  -- Swap `assigned_to` to the other person each time it's done.
  add column take_turns boolean not null default false,
  add constraint list_items_repeat_whole check ((repeat_every is null) = (repeat_unit is null)),
  add constraint list_items_turns_repeat check (not take_turns or repeat_every is not null);

create index list_items_assigned_to_idx on public.list_items (assigned_to);

-- ---------------------------------------------------------------------------
-- Every household gets a To-dos list, next to its grocery list
-- ---------------------------------------------------------------------------

create or replace function public.create_default_lists()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  insert into public.lists (household_id, kind, name, created_by)
  values (new.id, 'groceries', 'Groceries', null), (new.id, 'todos', 'To-dos', null);
  return new;
end;
$$;

insert into public.lists (household_id, kind, name, created_by)
select h.id, 'todos', 'To-dos', null
from public.households h
where not exists (select 1 from public.lists l where l.household_id = h.id and l.kind = 'todos');

-- ---------------------------------------------------------------------------
-- Security: a job can only be for someone in your own household
-- ---------------------------------------------------------------------------

drop policy "members add household items" on public.list_items;
create policy "members add household items" on public.list_items
  for insert to authenticated
  with check (
    household_id = (select public.my_household())
    and (added_by is null or exists (
      select 1 from public.profiles p where p.id = added_by and p.household_id = (select public.my_household())
    ))
    and (assigned_to is null or exists (
      select 1 from public.profiles p where p.id = assigned_to and p.household_id = (select public.my_household())
    ))
  );

drop policy "members change household items" on public.list_items;
create policy "members change household items" on public.list_items
  for update to authenticated
  using (household_id = (select public.my_household()))
  with check (
    household_id = (select public.my_household())
    and (assigned_to is null or exists (
      select 1 from public.profiles p where p.id = assigned_to and p.household_id = (select public.my_household())
    ))
  );

grant update (due_on, assigned_to, repeat_every, repeat_unit, take_turns) on public.list_items to authenticated;
