-- Daily Champ, more tiles (Radek, 2027-01-01): Skins, Ultimate cooldown,
-- Weapon, Size and Gets around by, plus Age (Claude's creative extra).
-- Attack range and Move speed go: Radek found them not useful.
--
-- Skins and the ultimate's cooldown come from Riot's Data Dragon (16.24.1;
-- skins leave out the default look and chromas; the cooldown is at rank 1,
-- 0 for an ultimate with none). The phone refreshes them a few champions at
-- a time when Riot releases a new version. Weapon, size, how they get around
-- and age are Claude's calls, like species; the admin can change any of them.

-- ---------------------------------------------------------------------------
-- The new traits
-- ---------------------------------------------------------------------------

alter table public.champions drop constraint champions_more_known_values;

alter table public.champions
  drop column attack_range,
  drop column move_speed,
  add column skins smallint,
  add column ult_cooldown smallint,
  add column weapons text[] not null default '{}',
  add column size text,
  add column mobility text[] not null default '{}',
  add column age text,
  -- When a phone last read this champion's own Data Dragon file.
  add column dd_checked timestamptz,
  add constraint champions_more_known_values check (
    cardinality(abilities) <= 6
    and coalesce(array_position(abilities, null), 0) = 0
    and (ultimate is null or char_length(ultimate) between 1 and 80)
    and (difficulty is null or difficulty between 1 and 10)
    and (skins is null or skins between 0 and 500)
    and (ult_cooldown is null or ult_cooldown between 0 and 1000)
    and weapons <@ array['Sword', 'Axe', 'Blades', 'Polearm', 'Hammer', 'Bow', 'Gun', 'Thrown', 'Magic', 'Claws', 'Fists', 'Whip', 'Shield']
    and (size is null or size in ('Tiny', 'Small', 'Human', 'Big', 'Huge'))
    and mobility <@ array['Dash', 'Blink', 'Speed boost', 'Stealth', 'Teleport', 'None']
    and (age is null or age in ('Child', 'Teen', 'Adult', 'Old', 'Ancient'))
  );

update public.champions c set
  skins = v.skins,
  ult_cooldown = v.ult_cooldown,
  weapons = v.weapons,
  size = v.size,
  mobility = v.mobility,
  age = v.age,
  dd_checked = now()
from (values
  ('Aatrox', 12, 120, array['Sword']::text[], 'Big', array['Dash']::text[], 'Ancient'),
  ('Ahri', 22, 140, array['Magic']::text[], 'Human', array['Dash', 'Speed boost']::text[], 'Adult'),
  ('Akali', 23, 120, array['Blades']::text[], 'Human', array['Dash', 'Stealth']::text[], 'Adult'),
  ('Akshan', 4, 100, array['Gun']::text[], 'Human', array['Dash', 'Stealth', 'Speed boost']::text[], 'Adult'),
  ('Alistar', 16, 120, array['Fists']::text[], 'Big', array['Dash']::text[], 'Adult'),
  ('Ambessa', 2, 130, array['Sword']::text[], 'Human', array['Dash', 'Blink']::text[], 'Adult'),
  ('Amumu', 14, 150, array['Whip']::text[], 'Small', array['Dash']::text[], 'Ancient'),
  ('Anivia', 13, 4, array['Magic']::text[], 'Big', array['None']::text[], 'Ancient'),
  ('Annie', 19, 130, array['Magic']::text[], 'Small', array['Speed boost']::text[], 'Child'),
  ('Aphelios', 7, 120, array['Gun']::text[], 'Human', array['None']::text[], 'Adult'),
  ('Ashe', 20, 100, array['Bow']::text[], 'Human', array['None']::text[], 'Adult'),
  ('AurelionSol', 6, 120, array['Magic']::text[], 'Huge', array['Dash']::text[], 'Ancient'),
  ('Aurora', 3, 140, array['Magic']::text[], 'Small', array['Dash', 'Stealth']::text[], 'Teen'),
  ('Azir', 7, 120, array['Polearm']::text[], 'Big', array['Dash']::text[], 'Ancient'),
  ('Bard', 8, 110, array['Magic']::text[], 'Big', array['Teleport', 'Speed boost']::text[], 'Ancient'),
  ('Belveth', 4, 1, array['Whip']::text[], 'Human', array['Dash']::text[], 'Teen'),
  ('Blitzcrank', 18, 60, array['Fists']::text[], 'Big', array['Speed boost']::text[], 'Adult'),
  ('Brand', 13, 100, array['Magic']::text[], 'Human', array['None']::text[], 'Adult'),
  ('Braum', 9, 130, array['Shield', 'Fists']::text[], 'Big', array['Dash']::text[], 'Adult'),
  ('Briar', 3, 120, array['Claws']::text[], 'Human', array['Dash']::text[], 'Teen'),
  ('Caitlyn', 20, 90, array['Gun']::text[], 'Human', array['Dash']::text[], 'Adult'),
  ('Camille', 8, 140, array['Blades']::text[], 'Human', array['Dash']::text[], 'Adult'),
  ('Cassiopeia', 9, 120, array['Magic']::text[], 'Human', array['Speed boost']::text[], 'Adult'),
  ('Chogath', 11, 80, array['Claws']::text[], 'Huge', array['None']::text[], 'Ancient'),
  ('Corki', 11, 2, array['Gun']::text[], 'Small', array['Dash']::text[], 'Adult'),
  ('Darius', 15, 120, array['Axe']::text[], 'Human', array['None']::text[], 'Adult'),
  ('Diana', 16, 100, array['Sword']::text[], 'Human', array['Dash']::text[], 'Adult'),
  ('DrMundo', 11, 120, array['Thrown']::text[], 'Big', array['Speed boost']::text[], 'Adult'),
  ('Draven', 14, 100, array['Axe', 'Thrown']::text[], 'Human', array['Speed boost']::text[], 'Adult'),
  ('Ekko', 13, 110, array['Hammer']::text[], 'Human', array['Dash', 'Blink']::text[], 'Teen'),
  ('Elise', 9, 3, array['Magic', 'Claws']::text[], 'Human', array['Dash']::text[], 'Ancient'),
  ('Evelynn', 18, 120, array['Whip']::text[], 'Human', array['Stealth', 'Blink']::text[], 'Ancient'),
  ('Ezreal', 22, 120, array['Magic']::text[], 'Human', array['Blink']::text[], 'Adult'),
  ('Fiddlesticks', 12, 140, array['Polearm']::text[], 'Big', array['Blink']::text[], 'Ancient'),
  ('Fiora', 16, 110, array['Sword']::text[], 'Human', array['Dash']::text[], 'Adult'),
  ('Fizz', 13, 120, array['Polearm']::text[], 'Tiny', array['Dash']::text[], 'Adult'),
  ('Galio', 11, 180, array['Fists']::text[], 'Huge', array['Dash', 'Teleport']::text[], 'Ancient'),
  ('Gangplank', 12, 160, array['Sword', 'Gun']::text[], 'Human', array['None']::text[], 'Old'),
  ('Garen', 16, 120, array['Sword']::text[], 'Human', array['Speed boost']::text[], 'Adult'),
  ('Gnar', 10, 90, array['Thrown']::text[], 'Tiny', array['Dash']::text[], 'Ancient'),
  ('Gragas', 14, 100, array['Thrown']::text[], 'Big', array['Dash']::text[], 'Adult'),
  ('Graves', 13, 100, array['Gun']::text[], 'Human', array['Dash']::text[], 'Adult'),
  ('Gwen', 6, 120, array['Blades']::text[], 'Human', array['Dash']::text[], 'Teen'),
  ('Hecarim', 12, 140, array['Polearm']::text[], 'Big', array['Dash', 'Speed boost']::text[], 'Ancient'),
  ('Heimerdinger', 9, 100, array['Gun']::text[], 'Tiny', array['None']::text[], 'Old'),
  ('Hwei', 3, 120, array['Magic']::text[], 'Human', array['Speed boost']::text[], 'Adult'),
  ('Illaoi', 6, 120, array['Hammer']::text[], 'Big', array['None']::text[], 'Adult'),
  ('Irelia', 16, 125, array['Blades']::text[], 'Human', array['Dash']::text[], 'Adult'),
  ('Ivern', 6, 140, array['Magic']::text[], 'Big', array['Dash']::text[], 'Ancient'),
  ('Janna', 17, 130, array['Magic']::text[], 'Human', array['Speed boost']::text[], 'Ancient'),
  ('JarvanIV', 15, 120, array['Polearm']::text[], 'Human', array['Dash']::text[], 'Adult'),
  ('Jax', 17, 110, array['Polearm']::text[], 'Human', array['Dash']::text[], 'Ancient'),
  ('Jayce', 12, 6, array['Hammer', 'Gun']::text[], 'Human', array['Dash', 'Speed boost']::text[], 'Adult'),
  ('Jhin', 13, 120, array['Gun']::text[], 'Human', array['Speed boost']::text[], 'Adult'),
  ('Jinx', 15, 85, array['Gun']::text[], 'Human', array['Speed boost']::text[], 'Adult'),
  ('KSante', 4, 120, array['Shield']::text[], 'Human', array['Dash']::text[], 'Adult'),
  ('Kaisa', 16, 130, array['Magic']::text[], 'Human', array['Dash', 'Speed boost', 'Stealth']::text[], 'Adult'),
  ('Kalista', 6, 160, array['Polearm']::text[], 'Human', array['Dash']::text[], 'Ancient'),
  ('Karma', 15, 40, array['Magic']::text[], 'Human', array['Speed boost']::text[], 'Adult'),
  ('Karthus', 10, 200, array['Magic']::text[], 'Human', array['None']::text[], 'Ancient'),
  ('Kassadin', 9, 5, array['Magic']::text[], 'Human', array['Blink']::text[], 'Old'),
  ('Katarina', 19, 75, array['Blades']::text[], 'Human', array['Blink']::text[], 'Adult'),
  ('Kayle', 18, 140, array['Sword']::text[], 'Human', array['Speed boost']::text[], 'Ancient'),
  ('Kayn', 8, 120, array['Polearm']::text[], 'Human', array['Dash', 'Speed boost']::text[], 'Adult'),
  ('Kennen', 10, 120, array['Thrown']::text[], 'Tiny', array['Speed boost']::text[], 'Adult'),
  ('Khazix', 8, 100, array['Claws']::text[], 'Human', array['Dash', 'Stealth']::text[], 'Adult'),
  ('Kindred', 9, 160, array['Bow']::text[], 'Human', array['Dash']::text[], 'Ancient'),
  ('Kled', 4, 140, array['Gun']::text[], 'Small', array['Dash', 'Speed boost']::text[], 'Old'),
  ('KogMaw', 16, 2, array['Magic']::text[], 'Small', array['None']::text[], 'Adult'),
  ('Leblanc', 14, 45, array['Magic']::text[], 'Human', array['Blink']::text[], 'Ancient'),
  ('LeeSin', 19, 110, array['Fists']::text[], 'Human', array['Dash']::text[], 'Adult'),
  ('Leona', 18, 90, array['Sword', 'Shield']::text[], 'Human', array['Dash']::text[], 'Adult'),
  ('Lillia', 6, 150, array['Magic']::text[], 'Human', array['Speed boost']::text[], 'Teen'),
  ('Lissandra', 9, 120, array['Magic']::text[], 'Human', array['Blink']::text[], 'Ancient'),
  ('Locke', 1, 120, array['Thrown']::text[], 'Human', array['Dash']::text[], 'Adult'),
  ('Lucian', 14, 110, array['Gun']::text[], 'Human', array['Dash']::text[], 'Adult'),
  ('Lulu', 14, 120, array['Magic']::text[], 'Tiny', array['Speed boost']::text[], 'Adult'),
  ('Lux', 22, 60, array['Magic']::text[], 'Human', array['None']::text[], 'Adult'),
  ('Malphite', 14, 130, array['Fists']::text[], 'Huge', array['Dash']::text[], 'Ancient'),
  ('Malzahar', 13, 140, array['Magic']::text[], 'Human', array['None']::text[], 'Adult'),
  ('Maokai', 11, 130, array['Fists']::text[], 'Huge', array['Dash']::text[], 'Ancient'),
  ('MasterYi', 18, 85, array['Sword']::text[], 'Human', array['Blink', 'Speed boost']::text[], 'Adult'),
  ('Mel', 3, 120, array['Magic']::text[], 'Human', array['Speed boost']::text[], 'Adult'),
  ('Milio', 3, 160, array['Magic']::text[], 'Small', array['Speed boost']::text[], 'Child'),
  ('MissFortune', 23, 120, array['Gun']::text[], 'Human', array['Speed boost']::text[], 'Adult'),
  ('MonkeyKing', 9, 130, array['Polearm']::text[], 'Human', array['Dash', 'Stealth']::text[], 'Adult'),
  ('Mordekaiser', 13, 120, array['Hammer']::text[], 'Big', array['None']::text[], 'Ancient'),
  ('Morgana', 17, 120, array['Magic']::text[], 'Human', array['Speed boost']::text[], 'Ancient'),
  ('Naafiri', 4, 110, array['Blades']::text[], 'Small', array['Dash', 'Speed boost']::text[], 'Ancient'),
  ('Nami', 15, 120, array['Magic']::text[], 'Human', array['Speed boost']::text[], 'Adult'),
  ('Nasus', 13, 120, array['Polearm']::text[], 'Big', array['None']::text[], 'Ancient'),
  ('Nautilus', 11, 120, array['Hammer']::text[], 'Big', array['Dash']::text[], 'Ancient'),
  ('Neeko', 10, 120, array['Magic']::text[], 'Small', array['Stealth', 'Speed boost']::text[], 'Teen'),
  ('Nidalee', 16, 3, array['Polearm', 'Claws']::text[], 'Human', array['Dash']::text[], 'Adult'),
  ('Nilah', 3, 110, array['Whip']::text[], 'Human', array['Dash', 'Speed boost']::text[], 'Adult'),
  ('Nocturne', 10, 160, array['Blades']::text[], 'Big', array['Dash', 'Speed boost']::text[], 'Ancient'),
  ('Nunu', 12, 110, array['Thrown', 'Fists']::text[], 'Big', array['Speed boost']::text[], 'Child'),
  ('Olaf', 11, 100, array['Axe']::text[], 'Human', array['Speed boost']::text[], 'Adult'),
  ('Orianna', 13, 110, array['Magic']::text[], 'Human', array['Speed boost']::text[], 'Teen'),
  ('Ornn', 5, 140, array['Hammer']::text[], 'Huge', array['Dash']::text[], 'Ancient'),
  ('Pantheon', 13, 180, array['Polearm', 'Shield']::text[], 'Human', array['Dash', 'Teleport']::text[], 'Adult'),
  ('Poppy', 13, 140, array['Hammer', 'Shield']::text[], 'Tiny', array['Dash', 'Speed boost']::text[], 'Adult'),
  ('Pyke', 12, 100, array['Blades']::text[], 'Human', array['Dash', 'Stealth']::text[], 'Adult'),
  ('Qiyana', 10, 120, array['Blades']::text[], 'Human', array['Dash']::text[], 'Teen'),
  ('Quinn', 7, 3, array['Bow']::text[], 'Human', array['Dash', 'Speed boost']::text[], 'Adult'),
  ('Rakan', 12, 130, array['Thrown']::text[], 'Human', array['Dash', 'Speed boost']::text[], 'Adult'),
  ('Rammus', 12, 120, array['Fists']::text[], 'Small', array['Speed boost']::text[], 'Ancient'),
  ('RekSai', 5, 120, array['Claws']::text[], 'Big', array['Dash']::text[], 'Adult'),
  ('Rell', 4, 120, array['Polearm']::text[], 'Human', array['Dash', 'Speed boost']::text[], 'Adult'),
  ('Renata', 5, 150, array['Gun']::text[], 'Human', array['None']::text[], 'Adult'),
  ('Renekton', 15, 120, array['Sword']::text[], 'Big', array['Dash']::text[], 'Ancient'),
  ('Rengar', 9, 100, array['Blades']::text[], 'Human', array['Dash', 'Stealth']::text[], 'Adult'),
  ('Riven', 18, 120, array['Sword']::text[], 'Human', array['Dash']::text[], 'Adult'),
  ('Rumble', 6, 130, array['Gun']::text[], 'Small', array['Speed boost']::text[], 'Adult'),
  ('Ryze', 14, 180, array['Magic']::text[], 'Human', array['Teleport']::text[], 'Ancient'),
  ('Samira', 6, 5, array['Sword', 'Gun']::text[], 'Human', array['Dash']::text[], 'Adult'),
  ('Sejuani', 13, 120, array['Hammer']::text[], 'Big', array['Dash']::text[], 'Adult'),
  ('Senna', 12, 140, array['Gun']::text[], 'Human', array['Stealth', 'Speed boost']::text[], 'Adult'),
  ('Seraphine', 13, 160, array['Magic']::text[], 'Human', array['Speed boost']::text[], 'Teen'),
  ('Sett', 11, 120, array['Fists']::text[], 'Human', array['Speed boost']::text[], 'Adult'),
  ('Shaco', 16, 100, array['Blades']::text[], 'Human', array['Blink', 'Stealth']::text[], 'Ancient'),
  ('Shen', 13, 200, array['Sword']::text[], 'Human', array['Dash', 'Teleport']::text[], 'Adult'),
  ('Shyvana', 8, 0, array['Claws']::text[], 'Human', array['Dash', 'Speed boost']::text[], 'Adult'),
  ('Singed', 12, 100, array['Thrown']::text[], 'Human', array['Speed boost']::text[], 'Old'),
  ('Sion', 11, 140, array['Axe']::text[], 'Big', array['Dash']::text[], 'Ancient'),
  ('Sivir', 19, 120, array['Thrown']::text[], 'Human', array['Speed boost']::text[], 'Adult'),
  ('Skarner', 6, 120, array['Claws']::text[], 'Huge', array['Dash']::text[], 'Ancient'),
  ('Smolder', 2, 120, array['Magic']::text[], 'Small', array['Dash']::text[], 'Child'),
  ('Sona', 17, 140, array['Magic']::text[], 'Human', array['Speed boost']::text[], 'Adult'),
  ('Soraka', 18, 150, array['Magic']::text[], 'Human', array['None']::text[], 'Ancient'),
  ('Swain', 10, 120, array['Magic']::text[], 'Human', array['None']::text[], 'Old'),
  ('Sylas', 9, 80, array['Whip']::text[], 'Human', array['Dash']::text[], 'Adult'),
  ('Syndra', 13, 120, array['Magic']::text[], 'Human', array['None']::text[], 'Adult'),
  ('TahmKench', 7, 0, array['Whip']::text[], 'Huge', array['Teleport']::text[], 'Ancient'),
  ('Taliyah', 6, 180, array['Magic']::text[], 'Human', array['Speed boost']::text[], 'Teen'),
  ('Talon', 12, 100, array['Blades']::text[], 'Human', array['Dash', 'Stealth']::text[], 'Adult'),
  ('Taric', 7, 180, array['Hammer']::text[], 'Human', array['None']::text[], 'Adult'),
  ('Teemo', 15, 0, array['Thrown']::text[], 'Tiny', array['Speed boost', 'Stealth']::text[], 'Adult'),
  ('Thresh', 16, 120, array['Whip']::text[], 'Human', array['Dash']::text[], 'Ancient'),
  ('Tristana', 18, 100, array['Gun']::text[], 'Tiny', array['Dash']::text[], 'Adult'),
  ('Trundle', 8, 120, array['Hammer']::text[], 'Big', array['Speed boost']::text[], 'Adult'),
  ('Tryndamere', 13, 120, array['Sword']::text[], 'Human', array['Dash']::text[], 'Adult'),
  ('TwistedFate', 16, 170, array['Thrown']::text[], 'Human', array['Teleport']::text[], 'Adult'),
  ('Twitch', 14, 90, array['Bow']::text[], 'Small', array['Stealth', 'Speed boost']::text[], 'Adult'),
  ('Udyr', 6, 6, array['Fists']::text[], 'Human', array['Speed boost']::text[], 'Adult'),
  ('Urgot', 8, 100, array['Gun']::text[], 'Big', array['Dash']::text[], 'Adult'),
  ('Varus', 15, 100, array['Bow']::text[], 'Human', array['None']::text[], 'Ancient'),
  ('Vayne', 19, 100, array['Bow']::text[], 'Human', array['Dash', 'Stealth']::text[], 'Adult'),
  ('Veigar', 16, 120, array['Magic']::text[], 'Tiny', array['None']::text[], 'Adult'),
  ('Velkoz', 7, 100, array['Magic']::text[], 'Big', array['None']::text[], 'Ancient'),
  ('Vex', 4, 140, array['Magic']::text[], 'Tiny', array['Dash']::text[], 'Teen'),
  ('Vi', 13, 140, array['Fists']::text[], 'Human', array['Dash']::text[], 'Adult'),
  ('Viego', 7, 120, array['Sword']::text[], 'Human', array['Dash', 'Stealth']::text[], 'Ancient'),
  ('Viktor', 8, 120, array['Magic']::text[], 'Human', array['None']::text[], 'Adult'),
  ('Vladimir', 14, 120, array['Magic']::text[], 'Human', array['Speed boost']::text[], 'Ancient'),
  ('Volibear', 11, 160, array['Claws']::text[], 'Huge', array['Dash', 'Speed boost']::text[], 'Ancient'),
  ('Warwick', 16, 110, array['Claws']::text[], 'Big', array['Dash', 'Speed boost']::text[], 'Adult'),
  ('Xayah', 12, 140, array['Blades']::text[], 'Human', array['Speed boost']::text[], 'Adult'),
  ('Xerath', 9, 130, array['Magic']::text[], 'Human', array['None']::text[], 'Ancient'),
  ('XinZhao', 12, 120, array['Polearm']::text[], 'Human', array['Dash']::text[], 'Adult'),
  ('Yasuo', 19, 70, array['Sword']::text[], 'Human', array['Dash']::text[], 'Adult'),
  ('Yone', 12, 120, array['Sword']::text[], 'Human', array['Dash']::text[], 'Adult'),
  ('Yorick', 10, 160, array['Hammer']::text[], 'Human', array['None']::text[], 'Old'),
  ('Yunara', 2, 100, array['Bow']::text[], 'Human', array['Dash', 'Speed boost']::text[], 'Adult'),
  ('Yuumi', 10, 120, array['Magic']::text[], 'Tiny', array['Dash']::text[], 'Adult'),
  ('Zaahen', 1, 110, array['Polearm']::text[], 'Big', array['Dash']::text[], 'Ancient'),
  ('Zac', 7, 120, array['Fists']::text[], 'Big', array['Dash']::text[], 'Teen'),
  ('Zed', 14, 120, array['Blades']::text[], 'Human', array['Blink']::text[], 'Adult'),
  ('Zeri', 6, 80, array['Gun']::text[], 'Human', array['Dash', 'Speed boost']::text[], 'Teen'),
  ('Ziggs', 12, 120, array['Thrown']::text[], 'Tiny', array['Dash']::text[], 'Adult'),
  ('Zilean', 8, 120, array['Magic']::text[], 'Human', array['Speed boost']::text[], 'Ancient'),
  ('Zoe', 10, 11, array['Magic']::text[], 'Small', array['Blink']::text[], 'Child'),
  ('Zyra', 12, 110, array['Magic']::text[], 'Human', array['None']::text[], 'Ancient')
) as v(dd_id, skins, ult_cooldown, weapons, size, mobility, age)
where c.dd_id = v.dd_id;

-- In the draw only with the new ones filled in too (skins and the cooldown
-- come from Riot, so they may wait).
alter table public.champions drop constraint champions_ready_means_complete;
alter table public.champions add constraint champions_ready_means_complete check (
  not ready or (
    cardinality(positions) > 0 and cardinality(classes) > 0 and damage is not null
    and cardinality(regions) > 0
    and cardinality(species) > 0 and cardinality(ranges) > 0 and cardinality(resources) > 0
    and gender is not null and release_year is not null and cardinality(lore) > 0
    and title <> '' and cardinality(abilities) > 0
    and cardinality(weapons) > 0 and size is not null and cardinality(mobility) > 0 and age is not null
  )
);

-- ---------------------------------------------------------------------------
-- The tiles: sixteen now
-- ---------------------------------------------------------------------------

-- A tile on a scale (Size: Tiny to Huge; Age: Child to Ancient): green when
-- the same, else an arrow towards the answer.
create or replace function public.champ_rank_tile(trait text, guess text, answer text, scale text[], up text, down text)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'trait', trait,
    'value', to_jsonb(guess),
    'match', case when guess = answer then 'exact' else 'none' end,
    'arrow', case
      when array_position(scale, answer) > array_position(scale, guess) then up
      when array_position(scale, answer) < array_position(scale, guess) then down
    end
  ));
$$;

revoke all on function public.champ_rank_tile(text, text, text, text[], text, text) from public, anon, authenticated;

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
        end)),
      jsonb_build_object('trait', 'regions', 'value', to_jsonb(g.regions), 'match', public.champ_match(g.regions, a.regions)),
      public.champ_number_tile('difficulty', g.difficulty, a.difficulty),
      public.champ_number_tile('skins', g.skins, a.skins),
      public.champ_number_tile('ult_cooldown', g.ult_cooldown, a.ult_cooldown),
      jsonb_build_object('trait', 'weapons', 'value', to_jsonb(g.weapons), 'match', public.champ_match(g.weapons, a.weapons)),
      public.champ_rank_tile('size', g.size, a.size, array['Tiny', 'Small', 'Human', 'Big', 'Huge'], 'bigger', 'smaller'),
      jsonb_build_object('trait', 'mobility', 'value', to_jsonb(g.mobility), 'match', public.champ_match(g.mobility, a.mobility)),
      public.champ_rank_tile('age', g.age, a.age, array['Child', 'Teen', 'Adult', 'Old', 'Ancient'], 'older', 'younger')
    )
  );
$$;

-- Picks with Attack range or Move speed get the first usual tiles they don't
-- have in those places, so everyone still sees as many tiles as before. (The
-- lock on changing mid-round is paused for this one fix.)
alter table public.champ_settings disable trigger champ_settings_before_start;

update public.champ_settings s set tiles = (
  select (array_agg(z.t order by z.o))[1:cardinality(s.tiles)]
  from (
    select x.t, x.o from unnest(s.tiles) with ordinality as x(t, o)
    where x.t not in ('attack_range', 'move_speed')
    union all
    select y.t, 100 + y.o
    from unnest(array['positions', 'classes', 'damage', 'species', 'ranges', 'resources', 'gender', 'release_year'])
      with ordinality as y(t, o)
    where not y.t = any(s.tiles)
  ) z
)
where s.tiles && array['attack_range', 'move_speed'];

alter table public.champ_settings enable trigger champ_settings_before_start;

alter table public.champ_settings drop constraint champ_settings_tiles_check;
alter table public.champ_settings add constraint champ_settings_tiles_check check (
  cardinality(tiles) between 1 and 8
  and coalesce(array_position(tiles, null), 0) = 0
  and tiles <@ array['positions', 'classes', 'damage', 'species', 'ranges', 'resources', 'gender', 'release_year',
      'regions', 'difficulty', 'skins', 'ult_cooldown', 'weapons', 'size', 'mobility', 'age']
);

-- ---------------------------------------------------------------------------
-- Keeping Riot's numbers up to date
-- ---------------------------------------------------------------------------

-- As before, minus attack range and move speed. An entry may now carry the
-- skins and ultimate cooldown from the champion's own Data Dragon file: the
-- phone reads a few of those each new version, oldest first.
create or replace function public.champ_roster_sync(version text, roster jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  item jsonb;
  k integer;
  ddid text;
  nm text;
  ttl text;
  diff smallint;
  skin_count smallint;
  cooldown smallint;
  found_abilities text[];
  ult text;
  added integer := 0;
begin
  if public.my_household() is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  if version !~ '^[0-9]+(\.[0-9]+){1,3}$' or jsonb_typeof(roster) <> 'array' or jsonb_array_length(roster) > 400 then
    raise exception 'That doesn''t look like a Data Dragon roster' using errcode = '22023';
  end if;
  -- Only ever forward.
  if (select string_to_array(dd_version, '.')::integer[] from public.champ_meta) >= string_to_array(version, '.')::integer[] then
    return jsonb_build_object('version', (select dd_version from public.champ_meta), 'added', 0);
  end if;

  for item in select value from jsonb_array_elements(roster) loop
    begin
      k := (item->>'key')::integer;
    exception when others then
      continue;
    end;
    -- The numbers are extras: a strange one is left out, not the champion.
    begin
      diff := nullif(round((item->>'difficulty')::numeric), 0);
    exception when others then
      diff := null;
    end;
    begin
      skin_count := round((item->>'skins')::numeric);
    exception when others then
      skin_count := null;
    end;
    begin
      cooldown := round((item->>'ult_cooldown')::numeric);
    exception when others then
      cooldown := null;
    end;
    ddid := item->>'id';
    nm := left(btrim(coalesce(item->>'name', '')), 40);
    ttl := left(btrim(coalesce(item->>'title', '')), 80);
    if k is null or k <= 0 or ddid is null or ddid !~ '^[A-Za-z0-9]{1,40}$' or nm = '' then
      continue;
    end if;
    if diff not between 1 and 10 then diff := null; end if;
    if skin_count not between 0 and 500 then skin_count := null; end if;
    if cooldown not between 0 and 1000 then cooldown := null; end if;

    if exists (select 1 from public.champions where key = k) then
      update public.champions set dd_id = ddid, name = nm, title = case when ttl <> '' then ttl else title end
      where key = k and (dd_id, name, title) is distinct from (ddid, nm, case when ttl <> '' then ttl else title end)
        and not exists (select 1 from public.champions o where o.dd_id = ddid and o.key <> k);
    elsif exists (select 1 from public.champions where dd_id = ddid) then
      update public.champions set key = k, name = nm, title = case when ttl <> '' then ttl else title end
      where dd_id = ddid;
    else
      found_abilities := array(
        select left(btrim(a), 80) from jsonb_array_elements_text(
          case when jsonb_typeof(item->'abilities') = 'array' then item->'abilities' else '[]' end
        ) a
        where btrim(a) <> '' and not public.champ_spoils(nm, ttl, a)
        limit 6
      );
      ult := left(btrim(item->>'ultimate'), 80);
      if ult = '' or public.champ_spoils(nm, ttl, ult) then
        ult := null;
      end if;
      insert into public.champions (key, dd_id, name, title, abilities, ultimate)
      values (k, ddid, nm, ttl, found_abilities, ult);
      added := added + 1;
    end if;

    if diff is not null then
      update public.champions set difficulty = diff where key = k and difficulty is distinct from diff;
    end if;
    if skin_count is not null or cooldown is not null then
      update public.champions set
        skins = coalesce(skin_count, skins),
        ult_cooldown = coalesce(cooldown, ult_cooldown),
        dd_checked = now()
      where key = k;
    end if;
  end loop;

  -- The app's requests may not update a table without a WHERE.
  update public.champ_meta set dd_version = version, synced_at = now() where id;
  return jsonb_build_object('version', version, 'added', added);
end;
$$;

-- The admin's champion sheet, with the new traits.
create or replace function public.champ_save(champ_key integer, traits jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  saved public.champions;
  said text;
begin
  if not public.is_admin() then
    raise exception 'Only the admin can change champions' using errcode = '42501';
  end if;
  update public.champions set
    title = coalesce(left(btrim(traits->>'title'), 80), title),
    positions = case when traits ? 'positions' then array(select jsonb_array_elements_text(traits->'positions')) else positions end,
    classes = case when traits ? 'classes' then array(select jsonb_array_elements_text(traits->'classes')) else classes end,
    damage = case when traits ? 'damage' then traits->>'damage' else damage end,
    regions = case when traits ? 'regions' then array(select jsonb_array_elements_text(traits->'regions')) else regions end,
    species = case when traits ? 'species' then array(select jsonb_array_elements_text(traits->'species')) else species end,
    ranges = case when traits ? 'ranges' then array(select jsonb_array_elements_text(traits->'ranges')) else ranges end,
    resources = case when traits ? 'resources' then array(select jsonb_array_elements_text(traits->'resources')) else resources end,
    gender = case when traits ? 'gender' then traits->>'gender' else gender end,
    release_year = case when traits ? 'release_year' then (traits->>'release_year')::smallint else release_year end,
    difficulty = case when traits ? 'difficulty' then (traits->>'difficulty')::smallint else difficulty end,
    skins = case when traits ? 'skins' then (traits->>'skins')::smallint else skins end,
    ult_cooldown = case when traits ? 'ult_cooldown' then (traits->>'ult_cooldown')::smallint else ult_cooldown end,
    weapons = case when traits ? 'weapons' then array(select jsonb_array_elements_text(traits->'weapons')) else weapons end,
    size = case when traits ? 'size' then traits->>'size' else size end,
    mobility = case when traits ? 'mobility' then array(select jsonb_array_elements_text(traits->'mobility')) else mobility end,
    age = case when traits ? 'age' then traits->>'age' else age end,
    lore = case when traits ? 'lore' then array(
      select btrim(f) from jsonb_array_elements_text(traits->'lore') f where btrim(f) <> ''
    ) else lore end,
    abilities = case when traits ? 'abilities' then array(
      select btrim(f) from jsonb_array_elements_text(traits->'abilities') f where btrim(f) <> ''
    ) else abilities end,
    ultimate = case when traits ? 'ultimate' then nullif(btrim(traits->>'ultimate'), '') else ultimate end,
    ready = coalesce((traits->>'ready')::boolean, ready)
  where key = champ_key
  returning * into saved;
  if saved.key is null then
    raise exception 'No such champion' using errcode = '22023';
  end if;
  -- Hints mustn't give the name or the title away.
  foreach said in array saved.lore loop
    if public.champ_spoils(saved.name, saved.title, said) then
      raise exception 'A lore fact gives the name or title away' using errcode = '22023';
    end if;
  end loop;
  foreach said in array saved.abilities || coalesce(saved.ultimate, '') loop
    if said <> '' and public.champ_spoils(saved.name, saved.title, said) then
      raise exception 'An ability gives the name or title away' using errcode = '22023';
    end if;
  end loop;
  return to_jsonb(saved);
end;
$$;
