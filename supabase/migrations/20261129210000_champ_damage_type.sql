-- Daily Champ: the Region tile becomes Damage type (AP, AD, Mixed or True
-- Damage), Radek's call on 2026-11-29. Damage type is the kind of damage a
-- champion mostly deals as usually built: Mixed for the ones built either
-- way or that deal both, True Damage for the few whose damage is mostly true
-- damage. The admin can change any of it in Run the nest.
--
-- Mixed shares something with AP and with AD, so that tile shows orange.
--
-- The region column stays, unused, so nothing is lost; guesses made before
-- this keep their Region tile as it was.

alter table public.champions
  add column damage text,
  add constraint champions_damage_known check (damage is null or damage in ('AP', 'AD', 'Mixed', 'True Damage'));

update public.champions set damage = 'AP' where dd_id in (
    'Ahri', 'Akali', 'Alistar', 'Amumu', 'Anivia', 'Annie', 'AurelionSol', 'Aurora', 'Azir', 'Bard',
    'Blitzcrank', 'Brand', 'Braum', 'Cassiopeia', 'Chogath', 'Diana', 'Ekko', 'Elise', 'Evelynn',
    'Fiddlesticks', 'Fizz', 'Galio', 'Gragas', 'Gwen', 'Heimerdinger', 'Hwei', 'Ivern', 'Janna', 'Karma',
    'Karthus', 'Kassadin', 'Kennen', 'Leblanc', 'Leona', 'Lillia', 'Lissandra', 'Lulu', 'Lux', 'Malphite',
    'Malzahar', 'Maokai', 'Mel', 'Milio', 'Mordekaiser', 'Morgana', 'Nami', 'Nautilus', 'Neeko', 'Nidalee',
    'Nunu', 'Orianna', 'Rakan', 'Rammus', 'Rell', 'Renata', 'Rumble', 'Ryze', 'Sejuani', 'Seraphine',
    'Singed', 'Sona', 'Soraka', 'Swain', 'Sylas', 'Syndra', 'TahmKench', 'Taliyah', 'Taric', 'Teemo',
    'Thresh', 'TwistedFate', 'Veigar', 'Velkoz', 'Vex', 'Viktor', 'Vladimir', 'Xerath', 'Yuumi', 'Zac',
    'Ziggs', 'Zilean', 'Zoe', 'Zyra'
);

update public.champions set damage = 'AD' where dd_id in (
    'Aatrox', 'Akshan', 'Ambessa', 'Aphelios', 'Ashe', 'Belveth', 'Briar', 'Caitlyn', 'Darius', 'Draven',
    'Ezreal', 'Gangplank', 'Garen', 'Gnar', 'Graves', 'Hecarim', 'Illaoi', 'Irelia', 'JarvanIV', 'Jayce',
    'Jhin', 'Jinx', 'KSante', 'Kalista', 'Kayn', 'Khazix', 'Kindred', 'Kled', 'LeeSin', 'Lucian',
    'MissFortune', 'MonkeyKing', 'Naafiri', 'Nasus', 'Nilah', 'Nocturne', 'Pantheon', 'Poppy', 'Pyke',
    'Qiyana', 'Quinn', 'RekSai', 'Renekton', 'Rengar', 'Riven', 'Samira', 'Senna', 'Sett', 'Sion', 'Sivir',
    'Skarner', 'Smolder', 'Talon', 'Tristana', 'Trundle', 'Tryndamere', 'Twitch', 'Urgot', 'Varus', 'Vi',
    'Viego', 'Warwick', 'Xayah', 'XinZhao', 'Yasuo', 'Yorick', 'Yunara', 'Zed', 'Zeri'
);

update public.champions set damage = 'Mixed' where dd_id in (
    'Corki', 'DrMundo', 'Jax', 'Kaisa', 'Katarina', 'Kayle', 'KogMaw', 'Ornn', 'Shaco', 'Shen', 'Shyvana',
    'Udyr', 'Volibear', 'Yone'
);

update public.champions set damage = 'True Damage' where dd_id in (
    'Camille', 'Fiora', 'MasterYi', 'Olaf', 'Vayne'
);

-- Ready now needs a damage type instead of a region.
alter table public.champions drop constraint champions_ready_means_complete;
alter table public.champions add constraint champions_ready_means_complete check (
  not ready or (
    cardinality(positions) > 0 and cardinality(classes) > 0 and damage is not null
    and cardinality(species) > 0 and cardinality(ranges) > 0 and cardinality(resources) > 0
    and gender is not null and release_year is not null and cardinality(lore) > 0
    and title <> ''
  )
);

-- Green when the same, orange when one is Mixed and the other AP or AD.
create or replace function public.champ_damage_match(guess text, answer text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when guess = answer then 'exact'
    when (guess = 'Mixed' and answer in ('AP', 'AD')) or (answer = 'Mixed' and guess in ('AP', 'AD')) then 'partial'
    else 'none'
  end;
$$;

revoke all on function public.champ_damage_match(text, text) from public, anon, authenticated;

-- What a guess shows, kept with the guess as it was at the time.
create or replace function public.champ_tiles(g public.champions, a public.champions)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_build_object(
    'key', g.key,
    'dd_id', g.dd_id,
    'name', g.name,
    'tiles', jsonb_build_array(
      jsonb_build_object('trait', 'positions', 'value', to_jsonb(g.positions), 'match', public.champ_match(g.positions, a.positions)),
      jsonb_build_object('trait', 'classes', 'value', to_jsonb(g.classes), 'match', public.champ_match(g.classes, a.classes)),
      jsonb_build_object('trait', 'damage', 'value', to_jsonb(g.damage), 'match', public.champ_damage_match(g.damage, a.damage)),
      jsonb_build_object('trait', 'species', 'value', to_jsonb(g.species), 'match', public.champ_match(g.species, a.species)),
      jsonb_build_object('trait', 'ranges', 'value', to_jsonb(g.ranges), 'match', public.champ_match(g.ranges, a.ranges)),
      jsonb_build_object('trait', 'resources', 'value', to_jsonb(g.resources), 'match', public.champ_match(g.resources, a.resources)),
      jsonb_build_object('trait', 'gender', 'value', to_jsonb(g.gender),
        'match', case when g.gender = a.gender then 'exact' else 'none' end),
      jsonb_strip_nulls(jsonb_build_object('trait', 'release_year', 'value', to_jsonb(g.release_year),
        'match', case when g.release_year = a.release_year then 'exact' else 'none' end,
        'arrow', case
          when a.release_year > g.release_year then 'later'
          when a.release_year < g.release_year then 'earlier'
        end))
    )
  );
$$;

-- The admin can set the damage type too.
create or replace function public.champ_save(champ_key integer, traits jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  saved public.champions;
  fact text;
begin
  if not public.is_admin() then
    raise exception 'Only the admin can change champions' using errcode = '42501';
  end if;
  update public.champions set
    title = coalesce(left(btrim(traits->>'title'), 80), title),
    positions = case when traits ? 'positions' then array(select jsonb_array_elements_text(traits->'positions')) else positions end,
    classes = case when traits ? 'classes' then array(select jsonb_array_elements_text(traits->'classes')) else classes end,
    damage = case when traits ? 'damage' then traits->>'damage' else damage end,
    species = case when traits ? 'species' then array(select jsonb_array_elements_text(traits->'species')) else species end,
    ranges = case when traits ? 'ranges' then array(select jsonb_array_elements_text(traits->'ranges')) else ranges end,
    resources = case when traits ? 'resources' then array(select jsonb_array_elements_text(traits->'resources')) else resources end,
    gender = case when traits ? 'gender' then traits->>'gender' else gender end,
    release_year = case when traits ? 'release_year' then (traits->>'release_year')::smallint else release_year end,
    lore = case when traits ? 'lore' then array(
      select btrim(f) from jsonb_array_elements_text(traits->'lore') f where btrim(f) <> ''
    ) else lore end,
    ready = coalesce((traits->>'ready')::boolean, ready)
  where key = champ_key
  returning * into saved;
  if saved.key is null then
    raise exception 'No such champion' using errcode = '22023';
  end if;
  -- Lore mustn't give the name away.
  foreach fact in array saved.lore loop
    if position(lower(saved.name) in lower(fact)) > 0 then
      raise exception 'A lore fact names the champion' using errcode = '22023';
    end if;
  end loop;
  return to_jsonb(saved);
end;
$$;
