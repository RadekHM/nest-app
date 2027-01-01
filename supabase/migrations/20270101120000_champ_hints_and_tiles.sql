-- Daily Champ, round three (Radek, 2027-01-01):
--
--   * The roster sync never worked: Supabase refuses an UPDATE without a
--     WHERE when it comes from the app, and champ_roster_sync ended with one
--     (on champ_meta). So new champions like Locke never arrived. Fixed, and
--     Locke and Zaahen are added here with all their traits.
--   * New hints, none of which give the title away (the old first hint did,
--     and the title could then be found in the guess list): a lore fact
--     after 4 guesses, one of the champion's abilities after 8, and the
--     ultimate after 10. Ability names come from Riot's Data Dragon, leaving
--     out any that repeat the name or a title word.
--   * 15 guesses a day. After the 15th wrong one you're out: the champion
--     is shown, and the other player's solve wins straight away.
--   * Four more tiles to choose from: Region (back from the first version),
--     Difficulty, Attack range and Move speed (the last three from Data
--     Dragon, with an arrow for higher or lower). Each player picks which
--     eight tiles they see; every guess keeps all of them.

-- ---------------------------------------------------------------------------
-- New traits
-- ---------------------------------------------------------------------------

alter table public.champions
  add column abilities text[] not null default '{}',
  add column ultimate text,
  add column difficulty smallint,
  add column attack_range smallint,
  add column move_speed smallint,
  add constraint champions_more_known_values check (
    cardinality(abilities) <= 6
    and coalesce(array_position(abilities, null), 0) = 0
    and (ultimate is null or char_length(ultimate) between 1 and 80)
    and (difficulty is null or difficulty between 1 and 10)
    and (attack_range is null or attack_range between 1 and 2000)
    and (move_speed is null or move_speed between 1 and 1000)
  );

-- Does a piece of text give the champion away? Their name or a word of it,
-- or a word of four letters or more from their title (by its first five
-- letters, so "walks" catches "Walker").
create or replace function public.champ_spoils(champ_name text, champ_title text, said text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select position(lower(champ_name) in lower(said)) > 0
    or exists (
      select 1 from regexp_split_to_table(lower(champ_name), '[^a-z]+') w
      where length(w) >= 4 and lower(said) ~ ('\m' || w)
    )
    or exists (
      select 1 from regexp_split_to_table(lower(champ_title), '[^a-z]+') w
      where length(w) >= 4 and lower(said) ~ ('\m' || left(w, 5))
    );
$$;

revoke all on function public.champ_spoils(text, text, text) from public, anon, authenticated;

-- Locke (2026) and Zaahen (2025), the two champions the broken sync missed.
insert into public.champions
  (key, dd_id, name, title, positions, classes, damage, regions, species, ranges, resources, gender, release_year, lore, ready)
values
  (805, 'Locke', 'Locke', 'the Ashen Exorcist', '{Mid}', '{Assassin,Mage}', 'AP', '{Demacia}', '{Human}', '{Melee}',
   '{Mana}', 'Male', 2026, array[
     'His parents belonged to a secret circle of Demacian occultists.',
     'Hunts the darkness that hides inside people''s souls.',
     'Believes demons are not the cause of humanity''s darkness, but its consequence.'
   ], false),
  (904, 'Zaahen', 'Zaahen', 'The Unsundered', '{Top}', '{Fighter}', 'AD', '{Shurima}', '{Darkin}', '{Melee}',
   '{Mana}', 'Male', 2025, array[
     'A fallen god who hunts down his fellow Darkin.',
     'Once chose to be sealed inside his own glaive to keep madness at bay.',
     'Was an eagle-like warrior of ancient Shurima before the fall.'
   ], false)
on conflict (key) do nothing;

-- Abilities, difficulty, attack range and move speed, from Data Dragon 16.24.1.
-- Difficulty is Riot's 1 to 10; Data Dragon has none for Akshan, Rell,
-- Seraphine and Vex, so those four are our own guess.
update public.champions c set
  abilities = v.abilities,
  ultimate = v.ultimate,
  difficulty = v.difficulty,
  attack_range = v.attack_range,
  move_speed = v.move_speed
from (values
  ('Aatrox', array['Deathbringer Stance', 'Infernal Chains', 'Umbral Dash']::text[], 'World Ender', 4, 175, 345),
  ('Ahri', array['Essence Theft', 'Orb of Deception', 'Fox-Fire', 'Charm']::text[], 'Spirit Rush', 5, 550, 330),
  ('Akali', array['Five Point Strike', 'Twilight Shroud', 'Shuriken Flip']::text[], 'Perfect Execution', 7, 125, 345),
  ('Akshan', array['Dirty Fighting', 'Avengerang', 'Heroic Swing']::text[], 'Comeuppance', 7, 500, 330),
  ('Alistar', array['Triumphant Roar', 'Pulverize', 'Headbutt', 'Trample']::text[], 'Unbreakable Will', 7, 125, 335),
  ('Ambessa', array['Drakehound''s Step', 'Cunning Sweep / Sundering Slam', 'Repudiation', 'Lacerate']::text[], 'Public Execution', 10, 125, 335),
  ('Amumu', array['Cursed Touch', 'Bandage Toss', 'Despair', 'Tantrum']::text[], null, 3, 125, 335),
  ('Anivia', array['Rebirth', 'Flash Frost', 'Crystallize', 'Frostbite']::text[], 'Glacial Storm', 10, 600, 325),
  ('Annie', array['Pyromania', 'Disintegrate', 'Incinerate', 'Molten Shield']::text[], 'Summon: Tibbers', 6, 625, 335),
  ('Aphelios', array['The Hitman and the Seer', 'Phase']::text[], 'Moonlight Vigil', 10, 550, 325),
  ('Ashe', array['Ranger''s Focus', 'Volley', 'Hawkshot']::text[], 'Enchanted Crystal Arrow', 4, 600, 325),
  ('AurelionSol', array['Cosmic Creator', 'Breath of Light', 'Astral Flight', 'Singularity']::text[], null, 7, 550, 340),
  ('Aurora', array['Spirit Abjuration', 'Twofold Hex', 'Across the Veil', 'The Weirding']::text[], null, 5, 550, 335),
  ('Azir', array['Shurima''s Legacy', 'Arise!']::text[], null, 9, 550, 330),
  ('Bard', array['Traveler''s Call', 'Cosmic Binding', 'Magical Journey']::text[], 'Tempered Fate', 9, 500, 335),
  ('Belveth', array['Death in Lavender ', 'Above and Below', 'Royal Maelstrom']::text[], 'Endless Banquet', 10, 150, 340),
  ('Blitzcrank', array['Mana Barrier', 'Rocket Grab', 'Overdrive', 'Power Fist']::text[], 'Static Field', 4, 125, 325),
  ('Brand', array['Blaze', 'Sear', 'Pillar of Flame', 'Conflagration']::text[], 'Pyroclasm', 4, 550, 340),
  ('Braum', array['Concussive Blows', 'Winter''s Bite', 'Stand Behind Me', 'Unbreakable']::text[], 'Glacial Fissure', 3, 125, 335),
  ('Briar', array['Crimson Curse', 'Head Rush', 'Blood Frenzy / Snack Attack', 'Chilling Scream']::text[], 'Certain Death', 3, 125, 340),
  ('Caitlyn', array['Headshot', 'Yordle Snap Trap', '90 Caliber Net']::text[], 'Ace in the Hole', 6, 650, 325),
  ('Camille', array['Adaptive Defenses', 'Precision Protocol', 'Tactical Sweep', 'Hookshot']::text[], 'The Hextech Ultimatum', 4, 125, 340),
  ('Cassiopeia', array['Noxious Blast', 'Miasma', 'Twin Fang']::text[], 'Petrifying Gaze', 10, 550, 335),
  ('Chogath', array['Carnivore', 'Rupture', 'Feral Scream', 'Vorpal Spikes']::text[], 'Feast', 5, 125, 345),
  ('Corki', array['Hextech Munitions', 'Phosphorus Bomb', 'Valkyrie', 'Gatling Gun']::text[], 'Missile Barrage', 6, 550, 325),
  ('Darius', array['Hemorrhage', 'Decimate', 'Crippling Strike', 'Apprehend']::text[], 'Noxian Guillotine', 2, 175, 340),
  ('Diana', array['Crescent Strike', 'Pale Cascade', 'Lunar Rush']::text[], null, 4, 150, 345),
  ('DrMundo', array['Goes Where He Pleases', 'Infected Bonesaw', 'Heart Zapper', 'Blunt Force Trauma']::text[], 'Maximum Dosage', 5, 125, 345),
  ('Draven', array['Spinning Axe', 'Blood Rush', 'Stand Aside']::text[], 'Whirling Death', 8, 550, 330),
  ('Ekko', array['Z-Drive Resonance', 'Parallel Convergence', 'Phase Dive']::text[], 'Chronobreak', 8, 125, 340),
  ('Elise', array['Neurotoxin / Venomous Bite', 'Cocoon / Rappel']::text[], null, 9, 550, 330),
  ('Evelynn', array['Demon Shade', 'Hate Spike', 'Allure', 'Whiplash']::text[], 'Last Caress', 10, 125, 335),
  ('Ezreal', array['Rising Spell Force', 'Mystic Shot', 'Essence Flux', 'Arcane Shift']::text[], 'Trueshot Barrage', 7, 550, 325),
  ('Fiddlesticks', array['A Harmless Scarecrow', 'Terrify', 'Bountiful Harvest', 'Reap']::text[], 'Crowstorm', 9, 480, 335),
  ('Fiora', array['Lunge', 'Riposte', 'Bladework']::text[], null, 3, 150, 345),
  ('Fizz', array['Nimble Fighter', 'Urchin Strike', 'Seastone Trident']::text[], 'Chum the Waters', 6, 175, 335),
  ('Galio', array['Winds of War', 'Shield of Durand', 'Justice Punch']::text[], 'Hero''s Entrance', 5, 150, 340),
  ('Gangplank', array['Trial by Fire', 'Parrrley', 'Remove Scurvy', 'Powder Keg']::text[], 'Cannon Barrage', 9, 125, 345),
  ('Garen', array['Perseverance', 'Decisive Strike', 'Courage', 'Judgment']::text[], null, 5, 175, 340),
  ('Gnar', array['Rage Gene', 'Boomerang Throw / Boulder Toss', 'Hyper / Wallop', 'Hop / Crunch']::text[], null, 8, 175, 335),
  ('Gragas', array['Happy Hour', 'Barrel Roll', 'Drunken Rage', 'Body Slam']::text[], 'Explosive Cask', 5, 125, 330),
  ('Graves', array['New Destiny', 'End of the Line', 'Smoke Screen', 'Quickdraw']::text[], 'Collateral Damage', 3, 425, 340),
  ('Gwen', array['A Thousand Cuts', 'Snip Snip!', 'Skip ''n Slash']::text[], 'Needlework', 5, 150, 340),
  ('Hecarim', array['Warpath', 'Rampage', 'Spirit of Dread', 'Devastating Charge']::text[], null, 6, 175, 345),
  ('Heimerdinger', array['Hextech Affinity', 'H-28 G Evolution Turret', 'Hextech Micro-Rockets', 'CH-2 Electron Storm Grenade']::text[], 'UPGRADE!!!', 8, 550, 340),
  ('Hwei', array['Subject: Disaster', 'Subject: Serenity', 'Subject: Torment']::text[], 'Spiraling Despair', 9, 550, 330),
  ('Illaoi', array['Prophet of an Elder God', 'Tentacle Smash', 'Harsh Lesson', 'Test of Spirit']::text[], 'Leap of Faith', 4, 125, 350),
  ('Irelia', array['Ionian Fervor', 'Flawless Duet']::text[], 'Vanguard''s Edge', 5, 200, 335),
  ('Ivern', array['Friend of the Forest', 'Rootcaller', 'Brushmaker', 'Triggerseed']::text[], 'Daisy!', 7, 475, 330),
  ('Janna', array['Tailwind', 'Howling Gale', 'Zephyr']::text[], 'Monsoon', 7, 550, 325),
  ('JarvanIV', array['Martial Cadence', 'Dragon Strike', 'Golden Aegis']::text[], 'Cataclysm', 5, 175, 340),
  ('Jax', array['Relentless Assault', 'Leap Strike', 'Empower', 'Counter Strike']::text[], null, 5, 125, 350),
  ('Jayce', array['Hextech Capacitor', 'To the Skies! / Shock Blast', 'Lightning Field / Hyper Charge', 'Thundering Blow / Acceleration Gate']::text[], 'Mercury Cannon / Mercury Hammer', 7, 125, 335),
  ('Jhin', array['Whisper', 'Dancing Grenade', 'Deadly Flourish', 'Captive Audience']::text[], 'Curtain Call', 6, 550, 330),
  ('Jinx', array['Get Excited!', 'Switcheroo!', 'Zap!', 'Flame Chompers!']::text[], 'Super Mega Death Rocket!', 6, 525, 325),
  ('KSante', array['Dauntless Instinct', 'Ntofo Strikes', 'Path Maker', 'Footwork']::text[], 'All Out', 9, 150, 330),
  ('Kaisa', array['Second Skin', 'Icathian Rain', 'Supercharge']::text[], 'Killer Instinct', 6, 525, 335),
  ('Kalista', array['Martial Poise', 'Pierce', 'Sentinel', 'Rend']::text[], 'Fate''s Call', 7, 525, 330),
  ('Karma', array['Gathering Fire', 'Inner Flame', 'Focused Resolve', 'Inspire']::text[], 'Mantra', 5, 525, 335),
  ('Karthus', array['Lay Waste', 'Wall of Pain', 'Defile']::text[], 'Requiem', 7, 450, 335),
  ('Kassadin', array['Null Sphere', 'Nether Blade', 'Force Pulse']::text[], 'Riftwalk', 8, 150, 335),
  ('Katarina', array['Voracity', 'Preparation', 'Shunpo']::text[], 'Death Lotus', 8, 125, 335),
  ('Kayle', array['Divine Ascent', 'Radiant Blast', 'Celestial Blessing', 'Starfire Spellblade']::text[], 'Divine Judgment', 7, 175, 335),
  ('Kayn', array['The Darkin Scythe', 'Reaping Slash', 'Blade''s Reach']::text[], 'Umbral Trespass', 8, 175, 340),
  ('Kennen', array['Mark of the Storm', 'Thundering Shuriken', 'Electrical Surge', 'Lightning Rush']::text[], 'Slicing Maelstrom', 4, 550, 335),
  ('Khazix', array['Unseen Threat', 'Taste Their Fear', 'Void Spike', 'Leap']::text[], 'Void Assault', 6, 125, 345),
  ('Kindred', array['Dance of Arrows', 'Wolf''s Frenzy', 'Mounting Dread']::text[], 'Lamb''s Respite', 4, 500, 325),
  ('Kled', array['Skaarl, the Cowardly Lizard', 'Bear Trap on a Rope', 'Violent Tendencies', 'Jousting']::text[], 'Chaaaaaaaarge!!!', 7, 125, 345),
  ('KogMaw', array['Icathian Surprise', 'Caustic Spittle', 'Bio-Arcane Barrage', 'Void Ooze']::text[], 'Living Artillery', 6, 500, 330),
  ('Leblanc', array['Mirror Image', 'Sigil of Malice', 'Distortion', 'Ethereal Chains']::text[], 'Mimic', 9, 525, 340),
  ('LeeSin', array['Flurry', 'Sonic Wave / Resonating Strike', 'Safeguard / Iron Will', 'Tempest / Cripple']::text[], 'Dragon''s Rage', 6, 125, 345),
  ('Leona', array['Sunlight', 'Shield of Daybreak', 'Eclipse', 'Zenith Blade']::text[], 'Solar Flare', 4, 125, 335),
  ('Lillia', array['Dream-Laden Bough', 'Watch Out! Eep!', 'Swirlseed']::text[], 'Lilting Lullaby', 8, 325, 330),
  ('Lissandra', array['Iceborn Subjugation', 'Ice Shard', 'Ring of Frost', 'Glacial Path']::text[], 'Frozen Tomb', 6, 550, 325),
  ('Locke', array['Silver Stake', 'Ritual Nails', 'Soul Ignition']::text[], 'Purgatory', 5, 125, 340),
  ('Lucian', array['Lightslinger', 'Piercing Light', 'Ardent Blaze', 'Relentless Pursuit']::text[], 'The Culling', 6, 500, 335),
  ('Lulu', array['Pix, Faerie Companion', 'Glitterlance', 'Whimsy', 'Help, Pix!']::text[], 'Wild Growth', 5, 550, 330),
  ('Lux', array['Illumination', 'Light Binding', 'Prismatic Barrier', 'Lucent Singularity']::text[], 'Final Spark', 5, 550, 330),
  ('Malphite', array['Granite Shield', 'Thunderclap', 'Ground Slam']::text[], 'Unstoppable Force', 2, 125, 335),
  ('Malzahar', array['Malefic Visions']::text[], 'Nether Grasp', 6, 500, 335),
  ('Maokai', array['Sap Magic', 'Bramble Smash', 'Sapling Toss']::text[], 'Nature''s Grasp', 3, 125, 335),
  ('MasterYi', array['Double Strike', 'Alpha Strike', 'Meditate']::text[], 'Highlander', 4, 175, 355),
  ('Mel', array['Searing Brilliance', 'Radiant Barrage', 'Rebuttal', 'Solar Snare']::text[], 'Golden Eclipse', 5, 550, 330),
  ('Milio', array['Fired Up!', 'Ultra Mega Fire Kick', 'Cozy Campfire', 'Warm Hugs']::text[], 'Breath of Life', 5, 525, 330),
  ('MissFortune', array['Love Tap', 'Double Up', 'Strut', 'Make It Rain']::text[], 'Bullet Time', 1, 550, 325),
  ('MonkeyKing', array['Stone Skin', 'Crushing Blow', 'Warrior Trickster', 'Nimbus Strike']::text[], 'Cyclone', 3, 175, 340),
  ('Mordekaiser', array['Darkness Rise', 'Obliterate', 'Indestructible', 'Death''s Grasp']::text[], 'Realm of Death', 4, 175, 335),
  ('Morgana', array['Soul Siphon', 'Dark Binding', 'Tormented Shadow', 'Black Shield']::text[], 'Soul Shackles', 1, 450, 335),
  ('Naafiri', array['We Are More', 'Darkin Daggers', 'The Call of the Pack', 'Eviscerate']::text[], null, 2, 125, 340),
  ('Nami', array['Surging Tides', 'Aqua Prison', 'Ebb and Flow']::text[], 'Tidal Wave', 5, 550, 335),
  ('Nasus', array['Soul Eater', 'Siphoning Strike', 'Wither', 'Spirit Fire']::text[], null, 6, 125, 350),
  ('Nautilus', array['Staggering Blow', 'Dredge Line', 'Riptide']::text[], null, 6, 175, 325),
  ('Neeko', array['Inherent Glamour', 'Blooming Burst', 'Shapesplitter', 'Tangle-Barbs']::text[], 'Pop Blossom', 5, 550, 340),
  ('Nidalee', array['Prowl', 'Javelin Toss / Takedown', 'Bushwhack / Pounce', 'Primal Surge / Swipe']::text[], 'Aspect Of The Cougar', 8, 525, 335),
  ('Nilah', array['Joy Unending', 'Formless Blade', 'Jubilant Veil', 'Slipstream']::text[], 'Apotheosis', 10, 225, 340),
  ('Nocturne', array['Umbra Blades', 'Duskbringer', 'Shroud of Darkness', 'Unspeakable Horror']::text[], 'Paranoia', 4, 125, 345),
  ('Nunu', array['Call of the Freljord', 'Consume', 'Biggest Snowball Ever!', 'Snowball Barrage']::text[], 'Absolute Zero', 4, 125, 345),
  ('Olaf', array['Undertow', 'Tough It Out', 'Reckless Swing']::text[], 'Ragnarok', 3, 125, 350),
  ('Orianna', array['Command: Attack', 'Command: Dissonance', 'Command: Protect']::text[], 'Command: Shockwave', 7, 525, 325),
  ('Ornn', array['Living Forge', 'Volcanic Rupture', 'Bellows Breath', 'Searing Charge']::text[], 'Call of the Forge God', 5, 175, 335),
  ('Pantheon', array['Mortal Will', 'Shield Vault', 'Aegis Assault']::text[], 'Grand Starfall', 4, 175, 345),
  ('Poppy', array['Iron Ambassador', 'Steadfast Presence', 'Heroic Charge']::text[], null, 6, 125, 345),
  ('Pyke', array['Gift of the Drowned Ones', 'Bone Skewer', 'Ghostwater Dive', 'Phantom Undertow']::text[], 'Death From Below', 7, 150, 330),
  ('Qiyana', array['Royal Privilege', 'Terrashape', 'Audacity']::text[], 'Supreme Display of Talent', 8, 150, 335),
  ('Quinn', array['Harrier', 'Blinding Assault', 'Heightened Senses', 'Vault']::text[], 'Behind Enemy Lines', 5, 525, 330),
  ('Rakan', array['Fey Feathers', 'Gleaming Quill', 'Grand Entrance', 'Battle Dance']::text[], 'The Quickness', 5, 300, 335),
  ('Rammus', array['Spiked Shell', 'Powerball', 'Defensive Ball Curl', 'Frenzying Taunt']::text[], 'Soaring Slam', 5, 125, 335),
  ('RekSai', array['Fury of the Xer''Sai', 'Queen''s Wrath / Prey Seeker', 'Furious Bite / Tunnel']::text[], null, 3, 175, 340),
  ('Rell', array['Break the Mold', 'Shattering Strike', 'Ferromancy: Crash Down', 'Full Tilt']::text[], 'Magnet Storm', 4, 175, 315),
  ('Renata', array['Leverage', 'Handshake', 'Bailout', 'Loyalty Program']::text[], 'Hostile Takeover', 8, 550, 330),
  ('Renekton', array['Reign of Anger', 'Cull the Meek', 'Ruthless Predator', 'Slice and Dice']::text[], 'Dominus', 3, 125, 345),
  ('Rengar', array['Unseen Predator', 'Savagery', 'Battle Roar', 'Bola Strike']::text[], 'Thrill of the Hunt', 8, 125, 345),
  ('Riven', array['Runic Blade', 'Broken Wings', 'Ki Burst', 'Valor']::text[], null, 8, 125, 340),
  ('Rumble', array['Junkyard Titan', 'Flamespitter', 'Scrap Shield', 'Electro Harpoon']::text[], 'The Equalizer', 10, 125, 345),
  ('Ryze', array['Arcane Mastery', 'Overload', 'Spell Flux']::text[], 'Realm Warp', 7, 550, 340),
  ('Samira', array['Daredevil Impulse', 'Flair', 'Blade Whirl', 'Wild Rush']::text[], 'Inferno Trigger', 6, 500, 335),
  ('Sejuani', array['Arctic Assault', 'Winter''s Wrath', 'Permafrost']::text[], 'Glacial Prison', 4, 150, 340),
  ('Senna', array['Absolution', 'Piercing Darkness', 'Last Embrace', 'Curse of the Black Mist']::text[], 'Dawning Shadow', 7, 600, 330),
  ('Seraphine', array['Stage Presence', 'High Note', 'Surround Sound', 'Beat Drop']::text[], 'Encore', 3, 525, 330),
  ('Sett', array['Pit Grit', 'Knuckle Down', 'Haymaker', 'Facebreaker']::text[], 'The Show Stopper', 2, 125, 340),
  ('Shaco', array['Backstab', 'Deceive', 'Jack In The Box', 'Two-Shiv Poison']::text[], 'Hallucinate', 9, 125, 345),
  ('Shen', array['Ki Barrier', 'Spirit''s Refuge', 'Shadow Dash']::text[], 'Stand United', 4, 125, 340),
  ('Shyvana', array['Scalemail', 'Emberstrike', 'Inferno Aegis', 'Molten Burst']::text[], null, 4, 150, 350),
  ('Singed', array['Noxious Slipstream', 'Poison Trail', 'Mega Adhesive', 'Fling']::text[], 'Insanity Potion', 5, 125, 345),
  ('Sion', array['Glory in Death', 'Decimating Smash', 'Soul Furnace', 'Roar of the Slayer']::text[], 'Unstoppable Onslaught', 5, 175, 345),
  ('Sivir', array['Fleet of Foot', 'Boomerang Blade', 'Ricochet', 'Spell Shield']::text[], 'On The Hunt', 4, 500, 335),
  ('Skarner', array['Threads of Vibration', 'Shattered Earth / Upheaval', 'Seismic Bastion', 'Ixtal''s Impact']::text[], 'Impale', 5, 150, 335),
  ('Smolder', array['Dragon Practice', 'Super Scorcher Breath', 'Achooo!', 'Flap, Flap, Flap']::text[], 'MMOOOMMMM!', 6, 550, 330),
  ('Sona', array['Power Chord', 'Hymn of Valor', 'Aria of Perseverance', 'Song of Celerity']::text[], 'Crescendo', 4, 550, 325),
  ('Soraka', array['Salvation', 'Astral Infusion', 'Equinox']::text[], 'Wish', 3, 550, 325),
  ('Swain', array['Ravenous Flock', 'Death''s Hand', 'Vision of Empire', 'Nevermove']::text[], 'Demonic Ascension', 8, 525, 330),
  ('Sylas', array['Petricite Burst', 'Chain Lash', 'Kingslayer', 'Abscond / Abduct']::text[], 'Hijack', 5, 175, 340),
  ('Syndra', array['Transcendent', 'Force of Will', 'Scatter the Weak']::text[], 'Unleashed Power', 8, 550, 330),
  ('TahmKench', array['An Acquired Taste', 'Tongue Lash', 'Abyssal Dive', 'Thick Skin']::text[], 'Devour', 5, 175, 335),
  ('Taliyah', array['Rock Surfing', 'Threaded Volley', 'Seismic Shove', 'Unraveled Earth']::text[], 'Weaver''s Wall', 5, 525, 330),
  ('Talon', array['Noxian Diplomacy', 'Rake', 'Assassin''s Path']::text[], null, 7, 125, 335),
  ('Taric', array['Bravado', 'Starlight''s Touch', 'Bastion', 'Dazzle']::text[], 'Cosmic Radiance', 3, 150, 340),
  ('Teemo', array['Guerrilla Warfare', 'Blinding Dart', 'Move Quick', 'Toxic Shot']::text[], 'Noxious Trap', 6, 500, 330),
  ('Thresh', array['Damnation', 'Death Sentence', 'Dark Passage', 'Flay']::text[], 'The Box', 7, 450, 330),
  ('Tristana', array['Draw a Bead', 'Rapid Fire', 'Rocket Jump', 'Explosive Charge']::text[], 'Buster Shot', 4, 550, 325),
  ('Trundle', array['Chomp', 'Frozen Domain', 'Pillar of Ice']::text[], 'Subjugate', 5, 175, 350),
  ('Tryndamere', array['Battle Fury', 'Bloodlust', 'Mocking Shout', 'Spinning Slash']::text[], 'Undying Rage', 5, 175, 345),
  ('TwistedFate', array['Loaded Dice', 'Stacked Deck']::text[], 'Destiny', 9, 525, 330),
  ('Twitch', array['Deadly Venom', 'Ambush', 'Venom Cask', 'Contaminate']::text[], 'Spray and Pray', 6, 550, 330),
  ('Udyr', array['Bridge Between', 'Wilding Claw', 'Iron Mantle', 'Blazing Stampede']::text[], 'Wingborne Storm', 7, 125, 350),
  ('Urgot', array['Echoing Flames', 'Corrosive Charge', 'Purge', 'Disdain']::text[], 'Fear Beyond Death', 8, 350, 330),
  ('Varus', array['Living Vengeance', 'Blighted Quiver']::text[], 'Chain of Corruption', 2, 575, 330),
  ('Vayne', array['Tumble', 'Silver Bolts', 'Condemn']::text[], 'Final Hour', 8, 550, 330),
  ('Veigar', array['Baleful Strike', 'Dark Matter', 'Event Horizon']::text[], 'Primordial Burst', 7, 550, 340),
  ('Velkoz', array['Organic Deconstruction', 'Plasma Fission', 'Tectonic Disruption']::text[], 'Life Form Disintegration Ray', 8, 525, 340),
  ('Vex', array['Mistral Bolt', 'Personal Space', 'Looming Darkness']::text[], 'Shadow Surge', 3, 550, 335),
  ('Vi', array['Blast Shield', 'Vault Breaker', 'Denting Blows', 'Relentless Force']::text[], 'Cease and Desist', 4, 125, 340),
  ('Viego', array['Sovereign''s Domination', 'Spectral Maw', 'Harrowed Path']::text[], 'Heartbreaker', 5, 200, 345),
  ('Viktor', array['Glorious Evolution', 'Siphon Power', 'Gravity Field', 'Hextech Ray']::text[], null, 9, 525, 330),
  ('Vladimir', array['Transfusion', 'Sanguine Pool', 'Tides of Blood']::text[], 'Hemoplague', 7, 450, 330),
  ('Volibear', array['Thundering Smash', 'Frenzied Maul', 'Sky Splitter']::text[], null, 3, 150, 340),
  ('Warwick', array['Eternal Hunger', 'Jaws of the Beast', 'Blood Hunt', 'Primal Howl']::text[], 'Infinite Duress', 3, 125, 335),
  ('Xayah', array['Clean Cuts', 'Double Daggers', 'Deadly Plumage', 'Bladecaller']::text[], 'Featherstorm', 5, 525, 330),
  ('Xerath', array['Mana Surge', 'Arcanopulse', 'Eye of Destruction', 'Shocking Orb']::text[], 'Rite of the Arcane', 8, 525, 340),
  ('XinZhao', array['Determination', 'Three Talon Strike', 'Wind Becomes Lightning', 'Audacious Charge']::text[], 'Crescent Guard', 2, 175, 345),
  ('Yasuo', array['Way of the Wanderer', 'Steel Tempest', 'Wind Wall', 'Sweeping Blade']::text[], 'Last Breath', 10, 175, 345),
  ('Yone', array['Way of the Hunter', 'Mortal Steel', 'Spirit Cleave', 'Soul Unbound']::text[], 'Fate Sealed', 8, 175, 345),
  ('Yorick', array['Last Rites', 'Dark Procession', 'Mourning Mist']::text[], 'Eulogy of the Isles', 6, 175, 340),
  ('Yunara', array['Vow of the First Lands', 'Cultivation of Spirit', 'Arc of Judgment | Arc of Ruin', 'Kanmei''s Steps | Untouchable Shadow']::text[], 'Transcend One''s Self', 4, 575, 325),
  ('Yuumi', array['Feline Friendship', 'Prowling Projectile', 'You and Me!', 'Zoomies']::text[], 'Final Chapter', 2, 425, 330),
  ('Zaahen', array['Cultivation of War', 'The Darkin Glaive', 'Dreaded Return', 'Aureate Rush']::text[], 'Grim Deliverance', 2, 175, 345),
  ('Zac', array['Cell Division', 'Stretching Strikes', 'Unstable Matter', 'Elastic Slingshot']::text[], 'Let''s Bounce!', 8, 175, 340),
  ('Zed', array['Contempt for the Weak', 'Razor Shuriken']::text[], 'Death Mark', 7, 125, 345),
  ('Zeri', array['Living Battery', 'Burst Fire', 'Ultrashock Laser']::text[], 'Lightning Crash', 6, 550, 330),
  ('Ziggs', array['Short Fuse', 'Bouncing Bomb', 'Satchel Charge']::text[], 'Mega Inferno Bomb', 4, 550, 325),
  ('Zilean', array['Time In A Bottle', 'Time Bomb', 'Rewind', 'Time Warp']::text[], null, 6, 550, 335),
  ('Zoe', array['More Sparkles!', 'Paddle Star!', 'Spell Thief', 'Sleepy Trouble Bubble']::text[], 'Portal Jump', 5, 550, 340),
  ('Zyra', array['Deadly Spines', 'Rampant Growth', 'Grasping Roots']::text[], 'Stranglethorns', 7, 575, 340)
) as v(dd_id, abilities, ultimate, difficulty, attack_range, move_speed)
where c.dd_id = v.dd_id;

update public.champions set ready = true where key in (805, 904);

-- A champion in the draw needs abilities for the hints, and a region again
-- now that it can be a tile.
alter table public.champions drop constraint champions_ready_means_complete;
alter table public.champions add constraint champions_ready_means_complete check (
  not ready or (
    cardinality(positions) > 0 and cardinality(classes) > 0 and damage is not null
    and cardinality(regions) > 0
    and cardinality(species) > 0 and cardinality(ranges) > 0 and cardinality(resources) > 0
    and gender is not null and release_year is not null and cardinality(lore) > 0
    and title <> '' and cardinality(abilities) > 0
  )
);

-- ---------------------------------------------------------------------------
-- The tiles: every guess keeps all twelve; each of us picks which to see
-- ---------------------------------------------------------------------------

-- A number tile: green when the same, else an arrow to the answer.
create or replace function public.champ_number_tile(trait text, guess integer, answer integer)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'trait', trait,
    'value', to_jsonb(guess),
    'match', case when guess = answer then 'exact' else 'none' end,
    'arrow', case when answer > guess then 'higher' when answer < guess then 'lower' end
  ));
$$;

revoke all on function public.champ_number_tile(text, integer, integer) from public, anon, authenticated;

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
      public.champ_number_tile('attack_range', g.attack_range, a.attack_range),
      public.champ_number_tile('move_speed', g.move_speed, a.move_speed)
    )
  );
$$;

-- Which tiles each of us sees, in order. No row: the first eight.
create table public.champ_settings (
  player uuid primary key default auth.uid() references public.profiles (id) on delete cascade,
  tiles text[] not null check (
    cardinality(tiles) between 1 and 8
    and coalesce(array_position(tiles, null), 0) = 0
    and tiles <@ array['positions', 'classes', 'damage', 'species', 'ranges', 'resources', 'gender', 'release_year',
      'regions', 'difficulty', 'attack_range', 'move_speed']
  ),
  updated_at timestamptz not null default now()
);

alter table public.champ_settings enable row level security;

create policy "people read their own tile choice" on public.champ_settings
  for select to authenticated using (player = (select auth.uid()));
create policy "people make their own tile choice" on public.champ_settings
  for insert to authenticated with check (player = (select auth.uid()));
create policy "people change their own tile choice" on public.champ_settings
  for update to authenticated
  using (player = (select auth.uid()))
  with check (player = (select auth.uid()));

revoke all on public.champ_settings from anon, authenticated;
grant select, insert, update on public.champ_settings to authenticated;

-- ---------------------------------------------------------------------------
-- 15 guesses a day
-- ---------------------------------------------------------------------------

create or replace function public.champ_max_guesses()
returns integer
language sql
immutable
set search_path = ''
as $$
  select 15;
$$;

revoke all on function public.champ_max_guesses() from public, anon, authenticated;

-- Am I done with this round: found it, or out of guesses? Then nothing more
-- can be spoiled for me. (The name is older than running out of guesses;
-- the read rules on the answer and the other's play use it.)
create or replace function public.champ_solved_by_me(round uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.champ_plays
    where round_id = round and player = auth.uid()
      and (solved_at is not null or guesses >= public.champ_max_guesses())
  );
$$;

-- Fewer guesses wins, then the quicker time; the same on both is a draw.
-- If only one of us solved it, they win once the other is out of guesses or
-- the day is over (as long as the other started). If only one of us played,
-- nobody wins that day.
create or replace function public.champ_outcome(round uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  r public.game_rounds;
  a public.champ_plays;
  b public.champ_plays;
  plays integer;
  a_time interval;
  b_time interval;
  most integer := public.champ_max_guesses();
begin
  select * into r from public.game_rounds where id = round;
  select count(*) into plays from public.champ_plays where round_id = round;
  if plays < 2 then
    return jsonb_build_object('result', case
      when r.state = 'open' then 'playing'
      when plays = 0 then 'skipped'
      else 'solo'
    end);
  end if;

  -- The better of the two first.
  select * into a from public.champ_plays where round_id = round
  order by solved_at is null, guesses, solved_at - started_at, player limit 1;
  select * into b from public.champ_plays where round_id = round and player <> a.player
  order by player limit 1;

  if a.solved_at is null then
    return jsonb_build_object('result', case
      when r.state = 'closed' or (a.guesses >= most and b.guesses >= most) then 'nobody'
      else 'playing'
    end);
  end if;
  if b.solved_at is null then
    if r.state = 'closed' or b.guesses >= most then
      return jsonb_build_object('result', 'won', 'winner', a.player);
    end if;
    return jsonb_build_object('result', 'playing');
  end if;

  a_time := a.solved_at - a.started_at;
  b_time := b.solved_at - b.started_at;
  if a.guesses = b.guesses and a_time = b_time then
    return jsonb_build_object('result', 'draw');
  end if;
  return jsonb_build_object('result', 'won', 'winner', a.player);
end;
$$;

-- One player's side of a round, as the caller may see it. `out` (only when
-- true): used all 15 guesses without finding it.
create or replace function public.champ_side(round uuid, who uuid, full_view boolean)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when p.player is null then jsonb_build_object('player', who, 'started', false, 'solved', false)
    when full_view then jsonb_strip_nulls(jsonb_build_object(
      'player', who,
      'started', true,
      'solved', p.solved_at is not null,
      'out', case when p.solved_at is null and p.guesses >= public.champ_max_guesses() then true end,
      'guesses', p.guesses,
      'seconds', extract(epoch from p.solved_at - p.started_at)::integer,
      'started_at', p.started_at,
      'hints', to_jsonb(p.hints)
    ))
    else jsonb_strip_nulls(jsonb_build_object(
      'player', who,
      'started', true,
      'solved', p.solved_at is not null,
      'out', case when p.solved_at is null and p.guesses >= public.champ_max_guesses() then true end
    ))
  end
  from (select 1) one
  left join public.champ_plays p on p.round_id = round and p.player = who;
$$;

-- ---------------------------------------------------------------------------
-- Hints: a lore fact after 4 guesses, an ability after 8, the ultimate after
-- 10. Rounds from before keep showing the title and first letter they opened.
-- ---------------------------------------------------------------------------

alter table public.champ_plays drop constraint champ_plays_hints_check;
alter table public.champ_plays add constraint champ_plays_hints_check
  check (hints <@ array['title', 'lore', 'letter', 'ability', 'ultimate']);

create or replace function public.champ_hint_after(which text)
returns integer
language sql
immutable
set search_path = ''
as $$
  select case which when 'lore' then 4 when 'ability' then 8 when 'ultimate' then 10 end;
$$;

create or replace function public.champ_hint_text(round uuid, which text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case which
    when 'title' then c.title
    when 'lore' then c.lore[least(a.lore_pick, cardinality(c.lore))]
    -- The round's pick decides which ability; the ultimate falls back to
    -- another ability, then another lore fact, if its name gives it away.
    when 'ability' then coalesce(
      c.abilities[1 + (a.lore_pick - 1) % greatest(cardinality(c.abilities), 1)],
      c.lore[1 + a.lore_pick % greatest(cardinality(c.lore), 1)])
    when 'ultimate' then coalesce(
      c.ultimate,
      case when cardinality(c.abilities) > 1 then c.abilities[1 + a.lore_pick % cardinality(c.abilities)] end,
      c.lore[1 + (a.lore_pick + 1) % greatest(cardinality(c.lore), 1)])
    when 'letter' then upper(left(c.name, 1))
  end
  from public.champ_answers a
  join public.champions c on c.key = a.champ_key
  where a.round_id = round;
$$;

-- What a hint is called, when it isn't what the app calls it: a champion
-- whose ultimate gives them away ("Demacian Justice") gets another ability.
create or replace function public.champ_hint_name(round uuid, which text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when which = 'ability' and cardinality(c.abilities) = 0 then 'Another lore fact'
    when which = 'ultimate' and c.ultimate is null then
      case when cardinality(c.abilities) > 1 then 'Another ability' else 'Another lore fact' end
  end
  from public.champ_answers a
  join public.champions c on c.key = a.champ_key
  where a.round_id = round;
$$;

revoke all on function public.champ_hint_name(uuid, text) from public, anon, authenticated;

-- Opens a hint once it's unlocked. Free; it's only shown on the duel card.
create or replace function public.champ_hint(round uuid, which text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  r public.game_rounds;
  mine public.champ_plays;
begin
  select * into r from public.game_rounds
  where id = round and household_id = public.my_household() and game = 'champ';
  if not found then
    raise exception 'No such round' using errcode = '42501';
  end if;
  if public.champ_hint_after(which) is null then
    raise exception 'No such hint' using errcode = '22023';
  end if;
  select * into mine from public.champ_plays where round_id = round and player = me;
  if coalesce(mine.guesses, 0) < public.champ_hint_after(which) then
    raise exception 'That hint opens after % guesses', public.champ_hint_after(which) using errcode = '55000';
  end if;
  if mine.solved_at is null and mine.guesses < public.champ_max_guesses() and r.state = 'open'
    and not which = any(mine.hints) then
    update public.champ_plays set hints = hints || which where round_id = round and player = me;
  end if;
  return public.champ_hint_text(round, which);
end;
$$;

-- ---------------------------------------------------------------------------
-- The day and a guess, with the 15-guess limit
-- ---------------------------------------------------------------------------

create or replace function public.champ_today()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  hh uuid := public.my_household();
  today date := public.nest_today();
  r public.game_rounds;
  y public.game_rounds;
  mine public.champ_plays;
  drawn integer;
  done boolean;
  others jsonb;
  hints jsonb;
  hint_names jsonb;
  version text;
  tiles text[];
begin
  if hh is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  if not public.game_enabled(hh, 'champ') then
    raise exception 'Daily Champ is switched off' using errcode = '42501';
  end if;
  select dd_version into version from public.champ_meta;
  select s.tiles into tiles from public.champ_settings s where s.player = me;

  perform public.settle_champ(hh);

  select * into r from public.game_rounds where household_id = hh and game = 'champ' and day = today;
  if not found then
    drawn := public.champ_draw(hh);
    if drawn is null then
      return jsonb_strip_nulls(jsonb_build_object('state', 'no_champions', 'day', today, 'dd_version', version));
    end if;
    insert into public.game_rounds (household_id, game, day, state)
    values (hh, 'champ', today, 'open')
    on conflict on constraint game_rounds_one_a_day do nothing
    returning * into r;
    if r.id is not null then
      insert into public.champ_answers (round_id, household_id, champ_key, lore_pick)
      values (r.id, hh, drawn, 1 + floor(random() * 3)::integer);
    else
      select * into r from public.game_rounds where household_id = hh and game = 'champ' and day = today;
    end if;
  end if;

  select * into mine from public.champ_plays where round_id = r.id and player = me;
  done := mine.solved_at is not null or coalesce(mine.guesses, 0) >= public.champ_max_guesses();

  select coalesce(jsonb_agg(public.champ_side(r.id, p.id, done) order by p.created_at, p.id), '[]')
  into others
  from public.profiles p
  where p.household_id = hh and p.id <> me and (not p.disabled or exists (
    select 1 from public.champ_plays cp where cp.round_id = r.id and cp.player = p.id
  ));

  -- Hints I've opened, with their text, and a name for any that isn't what
  -- it usually is.
  select coalesce(jsonb_object_agg(h, public.champ_hint_text(r.id, h)), '{}'),
    coalesce(jsonb_object_agg(h, public.champ_hint_name(r.id, h)) filter (where public.champ_hint_name(r.id, h) is not null), '{}')
  into hints, hint_names
  from unnest(coalesce(mine.hints, '{}')) h;

  select * into y from public.game_rounds where household_id = hh and game = 'champ' and day = today - 1;

  return jsonb_strip_nulls(jsonb_build_object(
    'round_id', r.id,
    'day', r.day,
    'state', r.state,
    'dd_version', version,
    'max_guesses', public.champ_max_guesses(),
    'tiles', to_jsonb(tiles),
    'me', public.champ_side(r.id, me, true),
    'others', others,
    'hints', hints,
    'hint_names', case when hint_names <> '{}' then hint_names end,
    'outcome', public.champ_outcome(r.id),
    'champion', case when done then public.champ_reveal(r.id) end,
    'yesterday', case when y.id is not null then jsonb_build_object(
      'round_id', y.id,
      'day', y.day,
      'champion', public.champ_reveal(y.id),
      'outcome', public.champ_outcome(y.id),
      'sides', (
        select coalesce(jsonb_agg(public.champ_side(y.id, cp.player, true) order by cp.started_at), '[]')
        from public.champ_plays cp where cp.round_id = y.id
      )
    ) end
  ));
end;
$$;

-- A guess: a champion's key, with an id made on the phone. Answers with the
-- tiles. Retrying with the same id, or guessing the same champion twice,
-- counts once. After 15 wrong guesses you're out for the day.
create or replace function public.champ_guess(round uuid, guess_id uuid, champ_key integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  r public.game_rounds;
  earlier public.game_guesses;
  mine public.champ_plays;
  g public.champions;
  a public.champions;
  right_answer boolean;
  tiles jsonb;
  most integer := public.champ_max_guesses();
begin
  -- One guess at a time per round.
  select * into r from public.game_rounds
  where id = round and household_id = public.my_household() and game = 'champ'
  for update;
  if not found then
    raise exception 'No such round' using errcode = '42501';
  end if;

  select * into earlier from public.game_guesses where id = guess_id;
  if found and (earlier.player <> me or earlier.round_id <> round) then
    raise exception 'That guess id is taken' using errcode = '23505';
  end if;

  if not found then
    if r.day <> public.nest_today() or r.state <> 'open' then
      raise exception 'That day is over, today''s champion is waiting' using errcode = '55000';
    end if;
    select * into mine from public.champ_plays where round_id = round and player = me;
    if mine.solved_at is not null then
      raise exception 'You''ve already found today''s champion' using errcode = '55000';
    end if;
    if coalesce(mine.guesses, 0) >= most then
      raise exception 'That was your last guess for today' using errcode = '55000';
    end if;
    select * into g from public.champions c where c.key = champ_key and c.ready;
    if not found then
      raise exception 'That isn''t a champion we can guess' using errcode = '22023';
    end if;

    select * into earlier from public.game_guesses
    where round_id = round and player = me and norm = champ_key::text;
    if not found then
      select c.* into a from public.champ_answers x join public.champions c on c.key = x.champ_key
      where x.round_id = round;
      right_answer := g.key = a.key;
      tiles := public.champ_tiles(g, a);

      insert into public.game_guesses (id, round_id, household_id, player, guess, norm, correct, result)
      values (guess_id, round, r.household_id, me, g.name, champ_key::text, right_answer, tiles);

      insert into public.champ_plays (round_id, household_id, player, guesses, solved_at)
      values (round, r.household_id, me, 1, case when right_answer then now() end)
      on conflict (round_id, player) do update
      set guesses = public.champ_plays.guesses + 1,
        solved_at = case when right_answer then now() else public.champ_plays.solved_at end
      returning * into mine;

      if right_answer or mine.guesses >= most then
        -- Touch the round so the other phone hears about it.
        update public.game_rounds set finished_at = now() where id = round;
      end if;
      select * into earlier from public.game_guesses where id = guess_id;
    end if;
  end if;

  select * into mine from public.champ_plays where round_id = round and player = me;
  return jsonb_strip_nulls(jsonb_build_object(
    'guess_id', earlier.id,
    'correct', earlier.correct,
    'result', earlier.result,
    'guesses', mine.guesses,
    'solved', mine.solved_at is not null,
    'out', case when mine.solved_at is null and mine.guesses >= most then true end,
    'seconds', extract(epoch from mine.solved_at - mine.started_at)::integer,
    'champion', case when mine.solved_at is not null or mine.guesses >= most then public.champ_reveal(round) end
  ));
end;
$$;

-- ---------------------------------------------------------------------------
-- Keeping the roster up to date (now it can actually save)
-- ---------------------------------------------------------------------------

-- As before, plus: each entry may carry Data Dragon's difficulty, attack
-- range and move speed, which are kept up to date for every champion, and a
-- new champion may carry its ability names (the phone reads those from its
-- own Data Dragon file), keeping only the ones that don't give it away.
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
  reach smallint;
  speed smallint;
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
      reach := round((item->>'attack_range')::numeric);
    exception when others then
      reach := null;
    end;
    begin
      speed := round((item->>'move_speed')::numeric);
    exception when others then
      speed := null;
    end;
    ddid := item->>'id';
    nm := left(btrim(coalesce(item->>'name', '')), 40);
    ttl := left(btrim(coalesce(item->>'title', '')), 80);
    if k is null or k <= 0 or ddid is null or ddid !~ '^[A-Za-z0-9]{1,40}$' or nm = '' then
      continue;
    end if;
    if diff not between 1 and 10 then diff := null; end if;
    if reach not between 1 and 2000 then reach := null; end if;
    if speed not between 1 and 1000 then speed := null; end if;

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

    update public.champions set
      difficulty = coalesce(diff, difficulty),
      attack_range = coalesce(reach, attack_range),
      move_speed = coalesce(speed, move_speed)
    where key = k
      and (difficulty, attack_range, move_speed) is distinct from
        (coalesce(diff, difficulty), coalesce(reach, attack_range), coalesce(speed, move_speed));
  end loop;

  -- The app's requests may not update a table without a WHERE; this is the
  -- line that used to stop every sync.
  update public.champ_meta set dd_version = version, synced_at = now() where id;
  return jsonb_build_object('version', version, 'added', added);
end;
$$;

-- The admin fills in (or fixes) a champion, and puts it in or takes it out
-- of the daily draw. Now with region, abilities and the three numbers too.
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
    attack_range = case when traits ? 'attack_range' then (traits->>'attack_range')::smallint else attack_range end,
    move_speed = case when traits ? 'move_speed' then (traits->>'move_speed')::smallint else move_speed end,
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
