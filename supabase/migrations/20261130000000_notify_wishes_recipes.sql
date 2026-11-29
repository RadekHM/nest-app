-- Push notifications for Wishes and Recipes. Builds on
-- 20261129220000_notification_queue.sql and 20261129230000_notify_groceries_games.sql.
--
-- Wishes (Radek, 29 Nov):
-- - A wish added to your own shelf, or to Ours: the others, in the 22:00
--   summary. Secret gift ideas never notify anyone.
-- - The evening before a special day, in the 22:00 push: the other person's
--   wishes, and for a giver only, how many surprises are still to buy.
--   Nobody hears about their own wishes or their own surprises.
-- - 09:00 on the day: "Happy birthday!" and friends (allowed in quiet hours).
--   It's planned the evening before, along with the line above.
-- Recipes: everything waits for the 22:00 summary.
-- - A new recipe: the others.
-- - A heart on your recipe, or someone cooking it: you, the one who added it.

-- ---------------------------------------------------------------------------
-- Wishes
-- ---------------------------------------------------------------------------

create or replace function public.wishes_notify()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := coalesce(auth.uid(), new.added_by);
  l public.lists;
begin
  -- A secret gift idea stays secret: nobody hears about it.
  if new.secret_from is not null then
    return null;
  end if;
  select * into l from public.lists where id = new.list_id;
  if l.kind is distinct from 'wishes' then
    return null;
  end if;

  if new.wish_for is null then
    perform public.notify(public.household_others(l.household_id, me), 'wishlists', 'ours', 'summary',
      jsonb_build_object('name', new.name), null, null, me);
  elsif new.wish_for = me then
    perform public.notify(public.household_others(l.household_id, me), 'wishlists', 'added', 'summary',
      jsonb_build_object('name', new.name, 'love', coalesce(new.love, 2)), null, null, me);
  end if;
  return null;
end;
$$;

create trigger list_items_wishes_notify
  after insert on public.list_items
  for each row execute function public.wishes_notify();

-- Does an occasion fall on this day? 29 February falls on the 28th in other
-- years, the same way the app shows it.
create or replace function public.occasion_falls_on(p_month smallint, p_day smallint, p_date date)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select (p_month = extract(month from p_date) and p_day = extract(day from p_date))
      or (p_month = 2 and p_day = 29 and extract(month from p_date) = 2 and extract(day from p_date) = 28
          and extract(day from make_date(extract(year from p_date)::int, 3, 1) - 1) = 28)
$$;

-- 22:00: tomorrow's special days. Each person hears about the wishes of whoever
-- the day is for (the other person, on a shared day), and a giver hears how
-- many of their surprises aren't bought yet. Also plans the 09:00 push.
create or replace function public.plan_wishes_evening(p_day date)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  o record;
  member uuid;
  people jsonb;
  surprises integer;
  wish_list uuid;
  nine timestamptz := ((p_day + 1)::timestamp + time '09:00') at time zone 'Europe/Oslo';
begin
  for o in
    select oc.* from public.occasions oc
    join public.household_modules m on m.household_id = oc.household_id and m.module_key = 'wishlists' and m.enabled
    where public.occasion_falls_on(oc.month, oc.day, p_day + 1)
  loop
    select id into wish_list from public.lists where household_id = o.household_id and kind = 'wishes' limit 1;

    foreach member in array public.household_others(o.household_id, null) loop
      -- Nothing the evening before your own day: the wishes are yours.
      continue when member = o.for_person;

      -- Whose wishes to tell this person about: the day's person, or on a
      -- shared day everyone else. Secret ideas and wishes already got don't count.
      select coalesce(jsonb_agg(jsonb_build_object(
               'name', p.display_name,
               'wishes', (select count(*) from public.list_items i
                          where i.list_id = wish_list and i.wish_for = p.id and i.secret_from is null and i.got < i.quantity),
               'must', (select count(*) from public.list_items i
                        where i.list_id = wish_list and i.wish_for = p.id and i.secret_from is null and i.got < i.quantity
                          and i.love = 3)
             ) order by p.display_name), '[]')
      into people
      from public.profiles p
      where p.household_id = o.household_id and not p.disabled and p.id <> member
        and (o.for_person is null or p.id = o.for_person);

      -- This person's own surprises for the day: claimed, not bought yet.
      select count(*) into surprises
      from public.wish_claims c join public.list_items i on i.id = c.item_id
      where c.claimed_by = member and c.state = 'claimed'
        and (c.occasion_id = o.id or (c.occasion_id is null and o.for_person is not null and i.wish_for = o.for_person));

      perform public.notify(array[member], 'wishlists', 'tomorrow', 'summary',
        jsonb_build_object('occasion', o.name, 'people', people, 'surprises', surprises), null, null, null);
    end loop;

    -- 09:00 on the day, for everyone, the day's person too.
    foreach member in array public.household_others(o.household_id, null) loop
      perform public.notify(array[member], 'wishlists', 'today', 'at',
        jsonb_build_object('occasion', o.name, 'occasion_kind', o.kind, 'mine', member = o.for_person),
        'wishlists.today', nine, null);
    end loop;
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Recipes
-- ---------------------------------------------------------------------------

create or replace function public.recipes_notify()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.recipes;
begin
  if tg_table_name = 'recipes' then
    perform public.notify(public.household_others(new.household_id, new.created_by), 'recipes', 'added', 'summary',
      jsonb_build_object('title', new.title), null, null, new.created_by);
    return null;
  end if;

  select * into r from public.recipes where id = new.recipe_id;
  if r.created_by is null then
    return null;
  end if;
  if tg_table_name = 'recipe_hearts' then
    perform public.notify(array[r.created_by], 'recipes', 'hearted', 'summary',
      jsonb_build_object('title', r.title), null, null, new.profile_id);
  else
    perform public.notify(array[r.created_by], 'recipes', 'cooked', 'summary',
      jsonb_build_object('title', r.title), null, null, new.cooked_by);
  end if;
  return null;
end;
$$;

create trigger recipes_notify
  after insert on public.recipes
  for each row execute function public.recipes_notify();
create trigger recipe_hearts_notify
  after insert on public.recipe_hearts
  for each row execute function public.recipes_notify();
create trigger recipe_cooked_notify
  after insert on public.recipe_cooked
  for each row execute function public.recipes_notify();

-- ---------------------------------------------------------------------------
-- The 22:00 run now includes Wishes
-- ---------------------------------------------------------------------------

create or replace function public.notify_plan(p_what text, p_day date, p_now timestamptz)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  case p_what
    when 'morning' then
      perform public.plan_todos_morning(p_day);
      perform public.plan_games_morning(p_day);
    when 'reminder' then
      perform public.plan_doodle_reminder(p_day, p_now);
    when 'evening' then
      perform public.plan_games_evening(p_day);
      perform public.plan_wishes_evening(p_day);
  end case;
end;
$$;

revoke all on function public.wishes_notify() from public, anon, authenticated;
revoke all on function public.recipes_notify() from public, anon, authenticated;
revoke all on function public.plan_wishes_evening(date) from public, anon, authenticated;
revoke all on function public.notify_plan(text, date, timestamptz) from public, anon, authenticated;
