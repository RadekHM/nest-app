-- Occasions for Wishes: birthdays, our anniversary, Christmas. Each comes
-- back every year on the same day, and a surprise can be planned for one.
--
-- The dates themselves aren't secret, so both of us see every occasion.
-- Which gift is planned for which occasion is kept on the claim, which the
-- other person already can't see.

create table public.occasions (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null default public.my_household() references public.households (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 40),
  kind text not null default 'other' check (kind in ('birthday', 'anniversary', 'christmas', 'other')),
  -- Whose day it is: a birthday is one person's, an anniversary is ours (empty).
  for_person uuid references public.profiles (id) on delete cascade,
  month smallint not null check (month between 1 and 12),
  day smallint not null check (day between 1 and 31),
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  -- 31 April and friends aren't days. 29 February is, and falls on the 28th
  -- in other years.
  constraint occasions_real_day check (
    day <= case when month = 2 then 29 when month in (4, 6, 9, 11) then 30 else 31 end
  )
);

create index occasions_household_idx on public.occasions (household_id);
create index occasions_for_person_idx on public.occasions (for_person);
create index occasions_created_by_idx on public.occasions (created_by);

alter table public.occasions enable row level security;

create policy "members read household occasions" on public.occasions
  for select to authenticated using (household_id = (select public.my_household()));
create policy "members add household occasions" on public.occasions
  for insert to authenticated
  with check (
    household_id = (select public.my_household())
    and (for_person is null or exists (
      select 1 from public.profiles p where p.id = for_person and p.household_id = (select public.my_household())
    ))
  );
create policy "members change household occasions" on public.occasions
  for update to authenticated
  using (household_id = (select public.my_household()))
  with check (
    household_id = (select public.my_household())
    and (for_person is null or exists (
      select 1 from public.profiles p where p.id = for_person and p.household_id = (select public.my_household())
    ))
  );
create policy "members remove household occasions" on public.occasions
  for delete to authenticated using (household_id = (select public.my_household()));

revoke all on public.occasions from anon;
revoke update on public.occasions from authenticated;
grant update (name, kind, for_person, month, day) on public.occasions to authenticated;

-- Every household starts with Christmas Eve, the Norwegian Christmas.
create or replace function public.create_default_occasions()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  insert into public.occasions (household_id, name, kind, month, day, created_by)
  values (new.id, 'Christmas', 'christmas', 12, 24, null);
  return new;
end;
$$;

create trigger households_default_occasions after insert on public.households
  for each row execute function public.create_default_occasions();

insert into public.occasions (household_id, name, kind, month, day, created_by)
select h.id, 'Christmas', 'christmas', 12, 24, null
from public.households h
where not exists (select 1 from public.occasions o where o.household_id = h.id and o.kind = 'christmas');

revoke all on function public.create_default_occasions() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- A surprise can be planned for an occasion
-- ---------------------------------------------------------------------------

alter table public.wish_claims
  add column occasion_id uuid references public.occasions (id) on delete set null;

create index wish_claims_occasion_idx on public.wish_claims (occasion_id);

-- The occasion must be one of our own.
create or replace function public.prepare_wish_claim()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  wish record;
begin
  if tg_op = 'INSERT' then
    select i.household_id, i.wish_for, l.kind into wish
    from public.list_items i join public.lists l on l.id = i.list_id
    where i.id = new.item_id;
    if not found or wish.kind <> 'wishes' then
      raise exception 'No such wish' using errcode = '23503';
    end if;
    if wish.wish_for = new.claimed_by then
      raise exception 'You can''t claim your own wish' using errcode = '42501';
    end if;
    new.household_id := wish.household_id;
  else
    new.updated_at := now();
  end if;
  if new.occasion_id is not null and not exists (
    select 1 from public.occasions o where o.id = new.occasion_id and o.household_id = new.household_id
  ) then
    raise exception 'No such occasion' using errcode = '23503';
  end if;
  return new;
end;
$$;

grant update (state, occasion_id) on public.wish_claims to authenticated;
