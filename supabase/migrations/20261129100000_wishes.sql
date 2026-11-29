-- Wishes: three shelves (Ours, mine and yours) on one list per household,
-- built on the Groceries tables so it gets live sync, the offline outbox and
-- the same security rules for free.
--
-- A wish is a list item with quantity 1 on a list of kind 'wishes'. "Got it"
-- sets `got` to 1, and the existing trigger fills in done_at / done_by.
--
-- Surprises are the one thing that needs care. The rule: you never see
-- anything secret about your own wishes, and the database enforces it.
--   * A secret gift idea is a wish with `secret_from` set. Its row is hidden
--     from that person entirely: reads, live sync and changes all skip it.
--   * "I'll get this" is a row in `wish_claims`, not a column on the wish.
--     Row-level security hides whole rows, not single columns, so a claim
--     kept on the wish would reach the other person's phone with the wish.
--   * Claims aren't sent over Realtime at all. Realtime sends deletes to
--     everyone without checking the rules, and even a bare id would say
--     "there was a claim on this wish". The app fetches claims instead.
--   * Giving a surprise goes through give_wish(), which reveals it in one go.

-- ---------------------------------------------------------------------------
-- New columns on list items
-- ---------------------------------------------------------------------------

alter table public.list_items
  -- Whose wish it is. Empty = Ours, for the home.
  add column wish_for uuid references public.profiles (id) on delete cascade,
  -- Set on a secret gift idea: the person it's hidden from (the one it's for).
  add column secret_from uuid references public.profiles (id) on delete cascade,
  -- The shop page, and the picture read from it (shown straight from the shop).
  add column link text check (char_length(link) <= 500 and link ~ '^https?://'),
  add column image_url text check (char_length(image_url) <= 1000 and image_url ~ '^https://'),
  -- In the currency it was typed in. Converted to NOK only for totals.
  add column price numeric(12, 2) check (price >= 0 and price < 100000000),
  add column currency text check (currency in ('NOK', 'EUR', 'USD')),
  -- Priority: 3 must have, 2 want, 1 nice to have.
  add column love smallint check (love between 1 and 3),
  -- Order inside a priority group. A drag sets it halfway between the two
  -- neighbours, so moving a card changes one row.
  add column rank double precision,
  add constraint list_items_price_currency check (price is null or currency is not null),
  add constraint list_items_secret_for check (secret_from is null or (wish_for is not null and secret_from = wish_for));

create index list_items_wish_for_idx on public.list_items (wish_for);
create index list_items_secret_from_idx on public.list_items (secret_from);

-- ---------------------------------------------------------------------------
-- Every household gets a Wishes list, next to its other lists
-- ---------------------------------------------------------------------------

create or replace function public.create_default_lists()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  insert into public.lists (household_id, kind, name, created_by)
  values (new.id, 'groceries', 'Groceries', null), (new.id, 'todos', 'To-dos', null), (new.id, 'wishes', 'Wishes', null);
  return new;
end;
$$;

insert into public.lists (household_id, kind, name, created_by)
select h.id, 'wishes', 'Wishes', null
from public.households h
where not exists (select 1 from public.lists l where l.household_id = h.id and l.kind = 'wishes');

-- ---------------------------------------------------------------------------
-- Security on list items: secrets stay hidden from the person they're for
-- ---------------------------------------------------------------------------

drop policy "members read household items" on public.list_items;
create policy "members read household items" on public.list_items
  for select to authenticated
  using (
    household_id = (select public.my_household())
    and (secret_from is null or secret_from <> (select auth.uid()))
  );

-- On a new item: "added by" and "for" must be in the household. You add
-- wishes to your own shelf or Ours; on someone else's shelf only a secret
-- idea, which you add yourself and can't hide from yourself.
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
    and (wish_for is null or exists (
      select 1 from public.profiles p where p.id = wish_for and p.household_id = (select public.my_household())
    ))
    and (wish_for is null or wish_for = (select auth.uid()) or secret_from = wish_for)
    and (secret_from is null or (secret_from <> (select auth.uid()) and added_by = (select auth.uid())))
  );

drop policy "members change household items" on public.list_items;
create policy "members change household items" on public.list_items
  for update to authenticated
  using (
    household_id = (select public.my_household())
    and (secret_from is null or secret_from <> (select auth.uid()))
  )
  with check (
    household_id = (select public.my_household())
    and (assigned_to is null or exists (
      select 1 from public.profiles p where p.id = assigned_to and p.household_id = (select public.my_household())
    ))
  );

drop policy "members remove household items" on public.list_items;
create policy "members remove household items" on public.list_items
  for delete to authenticated
  using (
    household_id = (select public.my_household())
    and (secret_from is null or secret_from <> (select auth.uid()))
  );

-- Whose shelf a wish is on, and whether it's secret, are set once when it's
-- added. Only give_wish() changes `secret_from`, when the surprise is out.
grant update (link, image_url, price, currency, love, rank) on public.list_items to authenticated;

-- ---------------------------------------------------------------------------
-- Claims: "I'll get this"
-- ---------------------------------------------------------------------------

create table public.wish_claims (
  -- One claim per wish. Goes when the wish goes.
  item_id uuid primary key references public.list_items (id) on delete cascade,
  -- Copied from the wish by a trigger. Never sent by the app.
  household_id uuid not null references public.households (id) on delete cascade,
  claimed_by uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  -- claimed -> bought -> given. Given only through give_wish().
  state text not null default 'claimed' check (state in ('claimed', 'bought', 'given')),
  -- Whether it was a secret idea when it was given, so Undo can hide it again.
  was_secret boolean not null default false,
  given_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint wish_claims_given_at check ((state = 'given') = (given_at is not null))
);

create index wish_claims_household_idx on public.wish_claims (household_id);
create index wish_claims_claimed_by_idx on public.wish_claims (claimed_by);

-- Fills in the household from the wish, and refuses a claim on something
-- that isn't a wish you can see, or on your own wish. Runs as the user, so a
-- wish hidden from you can't be found.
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
  return new;
end;
$$;

create trigger wish_claims_prepare before insert or update on public.wish_claims
  for each row execute function public.prepare_wish_claim();

alter table public.wish_claims enable row level security;

-- You see a claim if it's yours, if it's on a wish that isn't yours (Ours,
-- or the other person's when you're both getting them something), or once
-- it has been given. The wish check runs with your own rules, so a claim on
-- a secret idea for you stays hidden too.
create policy "members read claims they may know about" on public.wish_claims
  for select to authenticated
  using (
    household_id = (select public.my_household())
    and (
      claimed_by = (select auth.uid())
      or state = 'given'
      or exists (
        select 1 from public.list_items i
        where i.id = item_id and i.wish_for is distinct from (select auth.uid())
      )
    )
  );

create policy "members claim for themselves" on public.wish_claims
  for insert to authenticated
  with check (
    household_id = (select public.my_household())
    and claimed_by = (select auth.uid())
    and state <> 'given'
  );

create policy "members move their own claims on" on public.wish_claims
  for update to authenticated
  using (claimed_by = (select auth.uid()) and state <> 'given')
  with check (claimed_by = (select auth.uid()) and state <> 'given');

create policy "members drop their own claims" on public.wish_claims
  for delete to authenticated
  using (claimed_by = (select auth.uid()) and state <> 'given');

revoke all on public.wish_claims from anon;
revoke update on public.wish_claims from authenticated;
grant update (state) on public.wish_claims to authenticated;

-- ---------------------------------------------------------------------------
-- Giving: the surprise is out
-- ---------------------------------------------------------------------------

-- Marks your claim given and ticks the wish. A secret idea becomes a normal
-- wish the other person can see, in their Gifts.
create or replace function public.give_wish(target uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  secret boolean;
begin
  select i.secret_from is not null into secret
  from public.list_items i join public.wish_claims c on c.item_id = i.id
  where i.id = target
    and c.claimed_by = auth.uid()
    and c.household_id = public.my_household()
    and c.state <> 'given';
  if not found then
    raise exception 'Not your surprise to give' using errcode = '42501';
  end if;

  update public.wish_claims
  set state = 'given', given_at = now(), was_secret = secret
  where item_id = target;
  update public.list_items set secret_from = null, got = quantity where id = target;
end;
$$;

-- Undo for give_wish(): back to bought, unticked, and hidden again if it
-- was a secret idea.
create or replace function public.ungive_wish(target uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  secret boolean;
begin
  select c.was_secret into secret
  from public.wish_claims c
  where c.item_id = target
    and c.claimed_by = auth.uid()
    and c.household_id = public.my_household()
    and c.state = 'given';
  if not found then
    raise exception 'Not your gift to take back' using errcode = '42501';
  end if;

  update public.wish_claims set state = 'bought', given_at = null, was_secret = false where item_id = target;
  update public.list_items
  set got = 0, secret_from = case when secret then wish_for else null end
  where id = target;
end;
$$;

revoke all on function public.prepare_wish_claim() from public, anon, authenticated;
revoke all on function public.give_wish(uuid) from public, anon;
revoke all on function public.ungive_wish(uuid) from public, anon;
grant execute on function public.give_wish(uuid) to authenticated;
grant execute on function public.ungive_wish(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Exchange rates for the Ours total
-- ---------------------------------------------------------------------------

-- How many kroner one euro or dollar is, from Norges Bank. Filled in by the
-- read-link Edge Function at most once a day; everyone signed in can read it.
create table public.exchange_rates (
  currency text primary key check (currency in ('EUR', 'USD')),
  nok numeric(12, 6) not null check (nok > 0),
  rate_date date not null,
  fetched_at timestamptz not null default now()
);

alter table public.exchange_rates enable row level security;

create policy "signed in people read rates" on public.exchange_rates
  for select to authenticated using (true);

revoke all on public.exchange_rates from anon;
revoke insert, update, delete on public.exchange_rates from authenticated;
