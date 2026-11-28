-- Recipes: one shared recipe book per household, built around Didem's own
-- recipes, with one photo each.
--
-- A recipe is one row. Its ingredients and steps are stored as JSON inside
-- it rather than one row per ingredient: a recipe is written by one person
-- and saved as a whole, so one row means one save, a simple offline queue,
-- and an undo that just puts the previous version back. The app loads the
-- whole book and searches it on the phone, which also works offline.
--
-- Ingredients look like this (a heading starts a group):
--   [{"heading": "For the dough"},
--    {"name": "Flour", "amount": 500, "unit": "g", "note": "sifted"},
--    {"name": "Salt"}]
-- Steps are a list of strings.
--
-- Security follows the rest of Nest: you only see and change rows of your
-- own household. Both of us can edit every recipe; the app shows who changed
-- it last.

-- ---------------------------------------------------------------------------
-- Checks for the JSON and the tags
-- ---------------------------------------------------------------------------

create or replace function public.valid_recipe_ingredients(j jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select jsonb_typeof(j) = 'array'
    and jsonb_array_length(j) <= 200
    and not exists (
      select 1 from jsonb_array_elements(j) as e
      -- coalesce: a missing key makes a check unknown, which counts as bad.
      where not coalesce(
        jsonb_typeof(e) = 'object'
        and (
          -- A group heading, and nothing else.
          (
            (select count(*) from jsonb_object_keys(e)) = 1
            and jsonb_typeof(e -> 'heading') = 'string'
            and char_length(btrim(e ->> 'heading')) between 1 and 80
          )
          or
          -- An ingredient: a name, and optionally an amount, unit and note.
          (
            not exists (
              select 1 from jsonb_object_keys(e) as k where k not in ('name', 'amount', 'unit', 'note')
            )
            and jsonb_typeof(e -> 'name') = 'string'
            and char_length(btrim(e ->> 'name')) between 1 and 120
            and (
              not e ? 'amount'
              or case when jsonb_typeof(e -> 'amount') = 'number'
                then (e ->> 'amount')::numeric > 0 and (e ->> 'amount')::numeric < 100000
                else false end
            )
            and (not e ? 'unit' or (jsonb_typeof(e -> 'unit') = 'string' and char_length(e ->> 'unit') between 1 and 20))
            and (not e ? 'note' or (jsonb_typeof(e -> 'note') = 'string' and char_length(e ->> 'note') between 1 and 200))
          )
        ),
        false
      )
    );
$$;

create or replace function public.valid_recipe_steps(j jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select jsonb_typeof(j) = 'array'
    and jsonb_array_length(j) <= 100
    and not exists (
      select 1 from jsonb_array_elements(j) as e
      where jsonb_typeof(e) <> 'string' or char_length(btrim(e #>> '{}')) not between 1 and 2000
    );
$$;

create or replace function public.valid_recipe_tags(tags text[])
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(cardinality(tags), 0) <= 12
    and not exists (select 1 from unnest(tags) as t where t is null or char_length(btrim(t)) not between 1 and 24);
$$;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.recipes (
  -- Made on the phone, so a recipe saved offline already has its final id
  -- and sending it twice does no harm.
  id uuid primary key default gen_random_uuid(),
  -- Filled in by a trigger from the signed-in user. Never sent by the app.
  household_id uuid not null references public.households (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 80),
  -- "Serves 1" is yield 1 servings; "makes 1.2 kg" is yield 1.2 kg. The app
  -- multiplies every amount by (chosen yield / this yield).
  yield_amount numeric not null default 1 check (yield_amount > 0 and yield_amount <= 10000),
  yield_unit text not null default 'servings'
    check (yield_unit in ('servings', 'pieces', 'g', 'kg', 'ml', 'dl', 'l')),
  -- Total time, start to plate.
  minutes integer check (minutes between 1 and 2880),
  ingredients jsonb not null default '[]' check (public.valid_recipe_ingredients(ingredients)),
  steps jsonb not null default '[]' check (public.valid_recipe_steps(steps)),
  notes text check (char_length(notes) <= 4000),
  tags text[] not null default '{}' check (public.valid_recipe_tags(tags)),
  -- Where the photo sits in the recipe-photos bucket:
  -- <household id>/<recipe id>-<anything>.jpg. A new photo gets a new name,
  -- so phones never show an old cached one.
  photo_path text check (char_length(photo_path) <= 200),
  -- Where it came from: "Mum's notebook", a cookbook, a link.
  source text check (char_length(source) <= 300),
  created_by uuid references public.profiles (id) on delete set null,
  updated_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Deleting a recipe archives it, so Undo can bring it back.
  archived_at timestamptz
);

create index recipes_household_idx on public.recipes (household_id);
create index recipes_created_by_idx on public.recipes (created_by);
create index recipes_updated_by_idx on public.recipes (updated_by);

-- A heart from one of us. Two hearts show as a tiny nest.
create table public.recipe_hearts (
  recipe_id uuid not null references public.recipes (id) on delete cascade,
  profile_id uuid not null references public.profiles (id) on delete cascade,
  household_id uuid not null references public.households (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (recipe_id, profile_id)
);

create index recipe_hearts_profile_idx on public.recipe_hearts (profile_id);
create index recipe_hearts_household_idx on public.recipe_hearts (household_id);

-- Every "Done cooking": gives "last made", "made 6 times" and feeds
-- Surprise me.
create table public.recipe_cooked (
  id uuid primary key default gen_random_uuid(),
  recipe_id uuid not null references public.recipes (id) on delete cascade,
  household_id uuid not null references public.households (id) on delete cascade,
  cooked_by uuid references public.profiles (id) on delete set null,
  cooked_at timestamptz not null default now()
);

create index recipe_cooked_recipe_idx on public.recipe_cooked (recipe_id);
create index recipe_cooked_household_idx on public.recipe_cooked (household_id);
create index recipe_cooked_cooked_by_idx on public.recipe_cooked (cooked_by);

-- The "usually at home" memory sits with the food name, which Groceries
-- already remembers along with its shop section.
alter table public.grocery_memory
  add column times_skipped integer not null default 0,
  add column usually_at_home boolean not null default false;

-- ---------------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------------

-- Fills in the household and who made or changed the recipe, so the app
-- never sends them and can't get them wrong. Runs as the user.
create or replace function public.prepare_recipe()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.household_id := public.my_household();
    new.created_by := auth.uid();
    new.created_at := now();
  else
    new.household_id := old.household_id;
    new.created_by := old.created_by;
    new.created_at := old.created_at;
  end if;
  new.updated_by := auth.uid();
  new.updated_at := now();
  return new;
end;
$$;

create trigger recipes_prepare before insert or update on public.recipes
  for each row execute function public.prepare_recipe();

-- Hearts and "Done cooking" rows: the household comes from the recipe (which
-- the user can only find in their own household) and the person is always
-- the signed-in user.
create or replace function public.prepare_recipe_heart()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  select household_id into new.household_id from public.recipes where id = new.recipe_id;
  new.profile_id := auth.uid();
  return new;
end;
$$;

create trigger recipe_hearts_prepare before insert on public.recipe_hearts
  for each row execute function public.prepare_recipe_heart();

create or replace function public.prepare_recipe_cooked()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  select household_id into new.household_id from public.recipes where id = new.recipe_id;
  new.cooked_by := auth.uid();
  return new;
end;
$$;

create trigger recipe_cooked_prepare before insert on public.recipe_cooked
  for each row execute function public.prepare_recipe_cooked();

-- ---------------------------------------------------------------------------
-- "We usually have this": called by the Add to Groceries sheet with the
-- ingredients you tapped off. After three skips an item starts unticked next
-- time. Adding an item never clears the mark; the sheet has its own toggle.
-- ---------------------------------------------------------------------------

create or replace function public.remember_skipped(items jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  hh uuid := public.my_household();
  item jsonb;
  key text;
  sec text;
begin
  if hh is null then
    raise exception 'not signed in to a household';
  end if;
  if jsonb_typeof(items) <> 'array' or jsonb_array_length(items) > 200 then
    raise exception 'items must be a list of at most 200';
  end if;

  for item in select * from jsonb_array_elements(items) loop
    key := lower(regexp_replace(btrim(item ->> 'name'), '\s+', ' ', 'g'));
    continue when key is null or char_length(key) not between 1 and 80;
    sec := coalesce(item ->> 'section', 'other');

    insert into public.grocery_memory as m (household_id, name_key, name, section, times_added, times_skipped)
    values (hh, key, btrim(item ->> 'name'), sec, 0, 1)
    on conflict (household_id, name_key) do update
      set times_skipped = m.times_skipped + 1,
          usually_at_home = m.usually_at_home or m.times_skipped + 1 >= 3;
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- The Recipes on/off switch, straight after Groceries, off until the admin
-- turns it on in Us -> Run the nest.
-- ---------------------------------------------------------------------------

update public.household_modules m
set sort_order = m.sort_order + 1
where m.sort_order > coalesce(
  (select g.sort_order from public.household_modules g where g.household_id = m.household_id and g.module_key = 'groceries'),
  0
);

insert into public.household_modules (household_id, module_key, enabled, sort_order)
select h.id, 'recipes', false,
  coalesce((select g.sort_order from public.household_modules g where g.household_id = h.id and g.module_key = 'groceries'), 0) + 1
from public.households h
on conflict (household_id, module_key) do nothing;

-- The first user's new household gets the switch too: the same function as
-- in the foundation, with Recipes added after Groceries.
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
    values (hh, 'groceries', 1), (hh, 'recipes', 2), (hh, 'todos', 3), (hh, 'wishlists', 4), (hh, 'finances', 5);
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
-- Row-level security
-- ---------------------------------------------------------------------------

alter table public.recipes enable row level security;
alter table public.recipe_hearts enable row level security;
alter table public.recipe_cooked enable row level security;

-- Recipes: everyone in the household reads, adds and edits them. They are
-- archived rather than deleted.
create policy "members read household recipes" on public.recipes
  for select to authenticated using (household_id = (select public.my_household()));
create policy "members add household recipes" on public.recipes
  for insert to authenticated with check (household_id = (select public.my_household()));
create policy "members change household recipes" on public.recipes
  for update to authenticated
  using (household_id = (select public.my_household()))
  with check (household_id = (select public.my_household()));

revoke update, delete on public.recipes from authenticated;
grant update (title, yield_amount, yield_unit, minutes, ingredients, steps, notes, tags, photo_path, source, archived_at)
  on public.recipes to authenticated;

-- Hearts: you see everyone's, and add or remove only your own.
create policy "members read household hearts" on public.recipe_hearts
  for select to authenticated using (household_id = (select public.my_household()));
create policy "members heart household recipes" on public.recipe_hearts
  for insert to authenticated
  with check (household_id = (select public.my_household()) and profile_id = (select auth.uid()));
create policy "members remove their own hearts" on public.recipe_hearts
  for delete to authenticated
  using (household_id = (select public.my_household()) and profile_id = (select auth.uid()));

revoke update on public.recipe_hearts from authenticated;

-- Cooked log: you see everyone's, add your own, and can undo your own.
create policy "members read household cooking" on public.recipe_cooked
  for select to authenticated using (household_id = (select public.my_household()));
create policy "members log their cooking" on public.recipe_cooked
  for insert to authenticated
  with check (household_id = (select public.my_household()) and cooked_by = (select auth.uid()));
create policy "members undo their cooking" on public.recipe_cooked
  for delete to authenticated
  using (household_id = (select public.my_household()) and cooked_by = (select auth.uid()));

revoke update on public.recipe_cooked from authenticated;

-- The sheet's own toggle can clear or set the "usually at home" mark.
grant update (section, usually_at_home) on public.grocery_memory to authenticated;

revoke all on public.recipes, public.recipe_hearts, public.recipe_cooked from anon;

revoke all on function public.prepare_recipe() from public, anon, authenticated;
revoke all on function public.prepare_recipe_heart() from public, anon, authenticated;
revoke all on function public.prepare_recipe_cooked() from public, anon, authenticated;
revoke all on function public.remember_skipped(jsonb) from public, anon;
grant execute on function public.remember_skipped(jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- Photos: a private bucket with a folder per household. Only JPEG and WebP
-- up to 1 MB (the phone shrinks photos to about 300 KB first).
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('recipe-photos', 'recipe-photos', false, 1048576, array['image/jpeg', 'image/webp'])
on conflict (id) do nothing;

create policy "members read household recipe photos" on storage.objects
  for select to authenticated
  using (bucket_id = 'recipe-photos' and (storage.foldername(name))[1] = (select public.my_household())::text);
create policy "members add household recipe photos" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'recipe-photos' and (storage.foldername(name))[1] = (select public.my_household())::text);
create policy "members change household recipe photos" on storage.objects
  for update to authenticated
  using (bucket_id = 'recipe-photos' and (storage.foldername(name))[1] = (select public.my_household())::text)
  with check (bucket_id = 'recipe-photos' and (storage.foldername(name))[1] = (select public.my_household())::text);
create policy "members remove household recipe photos" on storage.objects
  for delete to authenticated
  using (bucket_id = 'recipe-photos' and (storage.foldername(name))[1] = (select public.my_household())::text);

-- ---------------------------------------------------------------------------
-- Live sync: Realtime sends changes on these tables to open phones.
-- ---------------------------------------------------------------------------

alter publication supabase_realtime add table public.recipes, public.recipe_hearts, public.recipe_cooked;
