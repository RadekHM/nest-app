-- Daily Champ hints, round two (Radek, 2026-11-30):
--   * they open after 5, 10 and 15 guesses (were 6, 12 and 18);
--   * every lore fact is rewritten from the champions' official biographies,
--     short and without the name or any word from the title (the old ones
--     sometimes just repeated the title, like "walks into the Void" for the
--     Void Walker);
--   * saving a champion refuses a lore fact that repeats a title word.

create or replace function public.champ_hint_after(which text)
returns integer
language sql
immutable
set search_path = ''
as $$
  select case which when 'title' then 5 when 'lore' then 10 when 'letter' then 15 end;
$$;

update public.champions c set lore = f.lore
from (values
  ('Aatrox', array['Once fought to protect an ancient desert empire from a dark invasion.', 'Spent centuries imprisoned before breaking free.', 'Takes over the body of whoever is unlucky enough to hold him.']),
  ('Ahri', array['Feeds on the life essence of others, though it troubles her conscience.', 'Can see the memories of those whose essence she takes.', 'Plays with the feelings of her prey before striking.']),
  ('Akali', array['Walked away from a secretive order to fight on her own terms.', 'Was trained by the leader of the order she later left.', 'Fights wrapped in a cloud of smoke.']),
  ('Akshan', array['Carries a relic weapon that can bring back the wrongly killed.', 'Swings around corners on a grappling hook.', 'Joined a group that fights the undead, then went his own way.']),
  ('Alistar', array['His clan was wiped out by an expanding empire.', 'Was enslaved and forced to fight as a gladiator.', 'Has a ring through his nose and a famous temper.']),
  ('Ambessa', array['Head of a powerful family from Noxus with roots on the Shuriman coast.', 'Lives by a saying about being the wolf, never the lamb.', 'Sent her daughter away to a city of inventors.']),
  ('Amumu', array['Comes from ancient Shurima, cursed to be alone forever.', 'His touch is said to be deadly, however kind he means it.', 'Wrapped in bandages and always crying.']),
  ('Anivia', array['Lives through endless cycles of death and rebirth.', 'A winged spirit who watches over the frozen north.', 'Returns as an egg when she falls.']),
  ('Annie', array['Grew up in the mountains north of Noxus.', 'Her gift for fire showed up very early in life.', 'Never goes anywhere without her favourite toy.']),
  ('Aphelios', array['Drinks a poison that takes away his voice.', 'Is guided in battle by his twin sister from the spirit world.', 'Fights for a moon-worshipping order on a sacred mountain.']),
  ('Ashe', array['Leads the largest tribe in the frozen north.', 'Dreams of uniting the people of the ice in peace.', 'Her bow is made of an ice that never melts.']),
  ('AurelionSol', array['Was tricked into serving a space-faring empire.', 'Created whole constellations with his own power.', 'An enormous celestial being who is very proud of his work.']),
  ('Aurora', array['A Freljordian vastaya who sees and talks to spirits.', 'Grew up as an outcast in her own village.', 'Helps lost spirits find their way home.']),
  ('Azir', array['Was murdered at the moment of his greatest triumph.', 'Came back to life eager to rebuild his ancient homeland.', 'Commands soldiers made of desert dust.']),
  ('Bard', array['A traveller from beyond the stars who keeps the world in balance.', 'Followed everywhere by little floating creatures called meeps.', 'Never speaks, only chimes.']),
  ('Belveth', array['Came from a dark place and the memories of a lost city.', 'Wants to remake the whole world in her own image.', 'Grows stronger the more she devours.']),
  ('Blitzcrank', array['Built to clean up hazardous waste.', 'Changed his own design to better protect the poorest people of Zaun.', 'A huge robot who grabs things from far away.']),
  ('Brand', array['Was once a Freljord tribesman who betrayed his friends.', 'Was consumed by the power he stole from a World Rune.', 'A walking inferno full of hatred.']),
  ('Braum', array['A beloved hero whose strength is toasted in every mead hall.', 'Said to have punched a mountain into rubble.', 'Carries a huge door as a shield.']),
  ('Briar', array['Was made by a secret Noxian group as a living weapon.', 'Is kept in a wooden pillory so her appetite stays in check.', 'Cheerful and curious, as long as she has eaten.']),
  ('Caitlyn', array['The finest peacekeeper of a city of progress.', 'Usually works with a hot-headed partner.', 'A sharp detective who never misses a shot.']),
  ('Camille', array['A noble spy who keeps a city of inventors running smoothly.', 'Replaced parts of her body with precise machinery.', 'Has blade-like legs and a cold, elegant manner.']),
  ('Cassiopeia', array['Youngest daughter of a noble family from Noxus.', 'Was cursed while searching tombs beneath the desert.', 'Her gaze can turn people to stone.']),
  ('Chogath', array['Grows bigger every time it eats.', 'A creature driven only by endless hunger.', 'Its huge body is covered in spikes.']),
  ('Corki', array['A yordle pilot who settled in Piltover.', 'Loves flying and his glamorous moustache.', 'Delivers packages in his flying machine.']),
  ('Darius', array['Rose from humble roots to lead the armies of an empire.', 'Cuts down anyone weak, even those on his own side.', 'His younger brother is a famous showman in the arenas.']),
  ('Diana', array['A warrior of a faith that was nearly wiped out on a sacred mountain.', 'Her armour shines like snow at night.', 'Fights the sun worshippers who rule her homeland.']),
  ('DrMundo', array['A purple brute from the undercity who calls himself a doctor.', 'Speaks of himself in the third person.', 'Goes where he pleases, which is usually wherever there is pain.']),
  ('Draven', array['Became a celebrity in the arenas of Noxus.', 'Loves the crowd almost as much as he loves himself.', 'Spins his axes in the air before every throw.']),
  ('Ekko', array['A young genius from the rough streets of Zaun.', 'Built a device that can turn back the clock.', 'Leads a band of kids who look out for each other.']),
  ('Elise', array['Lives in a dark palace in the oldest city of Noxus.', 'Stays young by luring victims to a monstrous god.', 'Was once the head of a powerful noble house.']),
  ('Evelynn', array['A demon who lures victims with a beautiful disguise.', 'Feeds on the pain she causes.', 'Hides in plain sight until it is too late.']),
  ('Ezreal', array['A cocky adventurer who raids lost tombs.', 'Found a magical gauntlet deep beneath the desert.', 'Prefers to improvise rather than plan.']),
  ('Fiddlesticks', array['An old horror that feeds on terror.', 'Hides among scarecrows in the fields.', 'Carries a jagged scythe and talks in borrowed voices.']),
  ('Fiora', array['The most feared swordswoman in Valoran.', 'Took over her noble family after a scandal.', 'Fights with a rapier and settles every quarrel one on one.']),
  ('Fizz', array['An amphibious yordle who lives in the reefs around Bilgewater.', 'Returns offerings thrown into the sea by sailors.', 'Fights with a magical trident.']),
  ('Galio', array['A giant stone statue that guards Demacia.', 'Wakes up only when strong magic is nearby.', 'Loves a good fight and is sad when it ends.']),
  ('Gangplank', array['Used to rule a port city, until he was overthrown.', 'Feared far and wide for being unpredictable and brutal.', 'Lost his ship in a huge explosion.']),
  ('Garen', array['A proud soldier from a respected family.', 'His little sister secretly has magic.', 'Spins into battle shouting.']),
  ('Gnar', array['A prehistoric yordle who was frozen in ice for thousands of years.', 'Throws a boomerang made of bone.', 'Gets angry and grows into a giant beast.']),
  ('Gragas', array['A huge, rowdy brewer on a quest for the perfect drink.', 'Searches the Freljord for rare ingredients.', 'Rolls barrels at his enemies.']),
  ('Graves', array['A mercenary, gambler and thief wanted everywhere.', 'Has a strict sense of honour among criminals.', 'Fights with a huge shotgun and a cigar in his mouth.']),
  ('Gwen', array['A doll brought to life by magic in a cursed land.', 'Was made with love by a kind woman long ago.', 'Fights with giant magic scissors.']),
  ('Hecarim', array['Was once a proud knight, now a spectral beast.', 'Rides with a ghostly cavalry.', 'Half man, half horse.']),
  ('Heimerdinger', array['A brilliant yordle scientist from Piltover.', 'Builds little turrets to protect himself.', 'An eccentric professor with a famously big moustache.']),
  ('Hwei', array['A troubled Ionian painter.', 'Turns his emotions into paintings that come to life.', 'Hunts a killer who shattered his peaceful life.']),
  ('Illaoi', array['A prophet of the sea goddess in Bilgewater.', 'Uses a huge golden idol to rip out spirits.', 'Fights with tentacles that rise from the ground.']),
  ('Irelia', array['Turned a graceful art from her province into a way to fight.', 'Became a hero of the resistance against Noxus.', 'Floats several sharp weapons around her at once.']),
  ('Ivern', array['Half man, half tree, friend to everything that grows.', 'Was once a cruel warlord before he changed his ways.', 'Has a rock companion called Daisy.']),
  ('Janna', array['A wind spirit who protects the poor of Zaun.', 'Some say she was born from the prayers of sailors.', 'Brings gentle winds and calming tornadoes.']),
  ('JarvanIV', array['The crown prince of a proud kingdom.', 'Wants to fight on the front line, not sit on a throne.', 'Carries a banner into battle.']),
  ('Jax', array['The last weapons master of a fallen land.', 'Famous for his biting sarcasm.', 'Swore to protect what little remained of his homeland.']),
  ('Jayce', array['A brilliant inventor who protects a city of progress.', 'His hammer turns into a cannon.', 'Has a rivalry with an old friend who chose a darker path.']),
  ('Jhin', array['A killer who believes murder is art.', 'Obsessed with the number four.', 'Was freed from prison to work for a secret council.']),
  ('Jinx', array['A manic criminal from Zaun.', 'Has a rocket launcher shaped like a shark.', 'Her older sister is now an enforcer.']),
  ('KSante', array['A proud monster hunter who protects a city in Shurima.', 'Fights with two huge shields made from a monster.', 'Struggles to trust others to help him.']),
  ('Kaisa', array['Was taken by a dark force when she was a child.', 'Wears a living suit that adapts to her needs.', 'Her father was an adventurer from Shurima.']),
  ('Kalista', array['An undying spirit summoned from the Shadow Isles.', 'Hunts down traitors for those who have been betrayed.', 'Was betrayed by her own king.']),
  ('Karma', array['The latest life of an ancient soul.', 'Carries the memories of all her past lives.', 'A spiritual leader who wants to protect her homeland.']),
  ('Karthus', array['A lich who finds beauty in being undead.', 'Sings haunting songs before he strikes.', 'Keeps casting spells for a while after he dies.']),
  ('Kassadin', array['A Shuriman guide and adventurer who lost his village.', 'Knows his days are numbered and fights anyway.', 'Searches for the daughter he lost.']),
  ('Katarina', array['A Noxian assassin of the highest calibre.', 'Eldest daughter of a legendary general.', 'Her younger sister is a snake-like woman.']),
  ('Kayle', array['Born to a celestial Aspect during the Rune Wars.', 'Her twin sister is her greatest rival.', 'Fights with a flaming sword and wings.']),
  ('Kayn', array['Carries a living weapon that wants to take him over.', 'Was a child soldier found by a master of an Ionian order.', 'Can walk through walls.']),
  ('Kennen', array['The only yordle in a secretive Ionian order.', 'Throws shuriken and moves at the speed of lightning.', 'Small and furry but very eager to fight.']),
  ('Khazix', array['Keeps evolving to kill stronger prey.', 'Grows wings and new claws as it hunts.', 'Has a fierce rival who wants its head as a trophy.']),
  ('Kindred', array['Two beings who are never apart.', 'One gives a calm end, the other chases those who run.', 'A lamb with a bow and a wolf.']),
  ('Kled', array['A yordle soldier beloved by the Noxian army.', 'Claims to have fought in every battle the empire has had.', 'Rides a cowardly lizard into battle.']),
  ('KogMaw', array['Crawled out of the Void in the wastelands of Icathia.', 'Needs to chew on things to understand them.', 'Spits acid and drools a lot.']),
  ('Leblanc', array['Pulls the strings of a secret group in Noxus.', 'Has used many names and faces over the centuries.', 'Makes copies of herself to confuse people.']),
  ('LeeSin', array['Lost his sight many years ago.', 'Channels the spirit of the dragon.', 'Masters ancient martial arts and fights with his fists.']),
  ('Leona', array['A holy warrior of a sun-worshipping faith.', 'Her skin shimmers with the light of the sun.', 'Carries a sun-shaped shield and a sword.']),
  ('Lillia', array['A shy fawn who wanders the forests of Ionia.', 'Looks after the dreams of others.', 'Puts people to sleep with a magic branch.']),
  ('Lissandra', array['An ancient queen of the north who serves dark beings.', 'Uses black ice that never melts.', 'Hides the true history of the Freljord.']),
  ('Lucian', array['Hunts undying spirits with two relic pistols.', 'His wife was taken by a cruel wraith.', 'A grim soldier from an order that fights the undead.']),
  ('Lulu', array['A yordle mage who conjures dreamlike illusions.', 'Travels with a fairy companion.', 'Can turn her enemies into small animals.']),
  ('Lux', array['Hid her magic in a land that fears mages.', 'Her older brother is a famous soldier.', 'Bends light to her will.']),
  ('Malphite', array['A huge creature of living stone.', 'Wants order in a chaotic world.', 'Becomes unstoppable when he charges.']),
  ('Malzahar', array['A seer who believes a dark force will save the world.', 'Followed voices in his head to a dead city.', 'Summons small creatures to swarm his enemies.']),
  ('Maokai', array['A huge tree spirit who fights the undead.', 'Turned into a force of vengeance after his home was destroyed.', 'Throws saplings that explode.']),
  ('MasterYi', array['The last teacher of an ancient sword style.', 'His village was destroyed during the war with Noxus.', 'Wears special goggles to see more clearly.']),
  ('Mel', array['The presumed heir of a powerful Noxian family.', 'A skilled politician who makes it her business to know everyone.', 'Woke up magical powers that her family tried to hide.']),
  ('Milio', array['A young boy from Ixtal who wants to be a great healer.', 'Travels with his little fire friends.', 'Uses a warm fire to protect his friends.']),
  ('MissFortune', array['A Bilgewater captain famous for her looks and ruthlessness.', 'Saw her family murdered when she was a child.', 'Took her revenge on the man who once ruled her city.']),
  ('MonkeyKing', array['A vastaya trickster who confuses his enemies.', 'The last student of an ancient sword style.', 'Fights with a staff that can grow.']),
  ('Mordekaiser', array['A warlord killed twice and reborn three times.', 'Wants to rule the world of the dead.', 'Wears heavy spiked armour and fights with a mace.']),
  ('Morgana', array['Bound her wings to live among humans.', 'Her twin sister is her greatest rival.', 'Fights for truth from the shadows.']),
  ('Naafiri', array['A darkin trapped in a dagger, now in the body of a pack of animals.', 'Is always looking for more members for her pack.', 'Wants to hunt with others, never alone.']),
  ('Nami', array['The first of her ocean tribe to walk on land.', 'Set out to save her people from a mission gone wrong.', 'Calls in tidal waves.']),
  ('Nasus', array['A jackal-headed being from ancient Shurima.', 'Guards knowledge and history.', 'His brother was driven mad after being locked away.']),
  ('Nautilus', array['A lonely armoured giant older than the docks of Bilgewater.', 'Swings a huge anchor.', 'Was once a diver who was betrayed and left to drown.']),
  ('Neeko', array['Comes from a long-lost vastaya tribe.', 'Can take on the look of anyone she likes.', 'Speaks of herself in the third person.']),
  ('Nidalee', array['Grew up in the deepest jungle.', 'Can turn into a cougar.', 'Throws spears and sets traps.']),
  ('Nilah', array['Joined forces with a demon of happiness.', 'Hunts demons with a whip made of water.', 'Is always smiling, whatever the danger.']),
  ('Nocturne', array['A demon born from the bad dreams of everyone who sleeps.', 'A faceless shadow with cold eyes and sharp blades.', 'Can turn off the lights for everyone else.']),
  ('Nunu', array['A boy who wanted to slay a monster and found a friend instead.', 'Rolls an enormous snowball.', 'A boy and his big furry companion share a love of snowballs.']),
  ('Olaf', array['Wants nothing more than to die in glorious battle.', 'Was told he would die peacefully, which horrified him.', 'Throws axes and can ignore crowd control.']),
  ('Orianna', array['Was once a girl of flesh and blood from Zaun.', 'Her father rebuilt her after she became ill.', 'Controls a floating ball.']),
  ('Ornn', array['A spirit of craftsmanship who works in a volcano.', 'Prefers to be left alone with his forge.', 'Can upgrade his allies'' gear in the middle of a fight.']),
  ('Pantheon', array['Was the host of a celestial being, then survived when it died.', 'Learned to embrace being mortal.', 'Jumps from the sky onto his enemies.']),
  ('Poppy', array['A small yordle searching for a great hero.', 'Does not believe she could be the hero herself.', 'Carries a weapon twice her size.']),
  ('Pyke', array['A harpooner who should have died inside a giant fish.', 'Hunts down the people who wronged him.', 'Can see the names of people who deserve to die.']),
  ('Qiyana', array['Plots to become the ruler of a hidden jungle city.', 'Last in line for the throne, and not happy about it.', 'Uses water, stone and grass in battle.']),
  ('Quinn', array['An elite ranger who goes on missions deep in enemy land.', 'Has a loyal eagle as her partner.', 'Fights with a crossbow and her bird.']),
  ('Rakan', array['A vastaya troublemaker and the greatest battle dancer of his tribe.', 'Partner and lover of a feathered rebel.', 'Loves a good party and an audience.']),
  ('Rammus', array['A mysterious creature that rolls around in a spiked shell.', 'Nobody knows if he is a god, an oracle or an animal.', 'Rarely says more than a word at a time.']),
  ('RekSai', array['A predator that tunnels under the desert.', 'Feels its prey through the ground.', 'Has terrorised traders and merchants in Shurima.']),
  ('Rell', array['Was experimented on by a secret group in Noxus.', 'Can control metal with her magic.', 'Rides a horse made of metal.']),
  ('Renata', array['Runs a huge business empire in Zaun.', 'Lost her parents in a lab accident as a child.', 'Can make enemies turn on their own allies.']),
  ('Renekton', array['A rage-filled crocodile-headed warrior from ancient Shurima.', 'Was locked in a tomb for millennia with a mad mage.', 'Blames his brother for everything that went wrong.']),
  ('Rengar', array['A vastaya trophy hunter who lives for the hunt.', 'Lost an eye to an enemy he still chases.', 'Leaps out of the bushes at his prey.']),
  ('Riven', array['Was once a swordmaster in the Noxian army.', 'Shattered her own runic blade after a terrible battle.', 'Now lives in the land she once tried to conquer.']),
  ('Rumble', array['A young yordle inventor with a temper.', 'Built a huge mech suit from scrap.', 'Has a crush on a yordle gunner.']),
  ('Ryze', array['An ancient wizard with a heavy burden.', 'Hunts for powerful fragments of how the world was made.', 'Carries a scroll on his back and has glowing tattoos.']),
  ('Samira', array['Her Shuriman home was destroyed when she was a child.', 'A daredevil who seeks thrills in Noxus.', 'Fights with a sword and a pistol in style.']),
  ('Sejuani', array['The brutal leader of a feared Freljord tribe.', 'Rides a huge boar into battle.', 'Grew up as rivals with another tribal leader.']),
  ('Senna', array['Was haunted by a black mist from childhood.', 'Was trapped inside a lantern by a cruel wraith.', 'Her husband is a gunslinger who hunts the undead.']),
  ('Seraphine', array['Can hear the souls of everything around her.', 'Born in Piltover to parents from Zaun.', 'A singer who wants to bring two cities together.']),
  ('Sett', array['Leads the criminal underworld in Ionia.', 'Started out as a fighter in the pits of Navori.', 'Loves his mother very much.']),
  ('Shaco', array['Was made long ago as a toy for a lonely prince.', 'Finds pleasure only in the misery of others.', 'Leaves boxes that pop out at you.']),
  ('Shen', array['The leader of a secretive Ionian order.', 'Tries to stay free of emotion.', 'Can teleport to an ally anywhere.']),
  ('Shyvana', array['Saved the life of a crown prince.', 'Has a rune shard burning in her heart.', 'Breathes fire.']),
  ('Singed', array['A brilliant alchemist from Zaun.', 'Has paid for his knowledge with his own sanity.', 'Leaves a trail of poison gas behind him.']),
  ('Sion', array['Was famed for strangling a king with his bare hands.', 'Was brought back from death to keep fighting for Noxus.', 'A huge zombie warrior with an axe.']),
  ('Sivir', array['A famous mercenary captain of the desert.', 'Fights with a jewelled cross-shaped blade.', 'Found out she descends from the old rulers of Shurima.']),
  ('Skarner', array['A giant crystal scorpion from a hidden valley.', 'Comes from an ancient race known for wisdom.', 'Carries life crystals that hold the souls of his kin.']),
  ('Smolder', array['A young dragon from Camavor who is still learning.', 'Wants to make his mother proud.', 'Grows stronger the more he practises.']),
  ('Sona', array['The finest musician in Demacia.', 'Cannot speak, so she talks through music.', 'Was adopted by a noble family.']),
  ('Soraka', array['Gave up her immortality to protect mortals.', 'Spreads mercy and compassion to everyone she meets.', 'A gentle healer with a horn on her head.']),
  ('Swain', array['Rules an expansionist empire.', 'Lost his left arm in the war with Ionia.', 'Is always followed by ravens.']),
  ('Sylas', array['Grew up in one of the poorer parts of Demacia.', 'Was locked away for years for having magic.', 'Steals the magic of others.']),
  ('Syndra', array['A powerful Ionian mage whose magic scared her village.', 'Found out her teacher was holding her back.', 'Floats spheres of magic around herself.']),
  ('TahmKench', array['A demon who travels the waterways of Runeterra.', 'Loves to make deals with desperate people.', 'Swallows allies and enemies whole.']),
  ('Taliyah', array['A teenage mage from a nomadic Shuriman tribe.', 'Crossed most of Valoran to learn about her powers.', 'Rides on walls of rock she raises from the ground.']),
  ('Talon', array['A killer who grew up on the streets of Noxus.', 'Was taken in by a famous general.', 'Can leap over walls.']),
  ('Taric', array['A guardian of life, love and beauty.', 'Was exiled from his homeland after failing his duty.', 'Has a shining personality and loves gems.']),
  ('Teemo', array['A cheerful yordle with a strong sense of right and wrong.', 'Follows a strict code of conduct.', 'Is far more dangerous than his cute looks suggest.']),
  ('Thresh', array['A cruel spirit who collects souls in a lantern.', 'Was once a keeper of arcane secrets.', 'Enjoys breaking his victims slowly.']),
  ('Tristana', array['Small but inspired by the stories of great warriors.', 'Has a huge cannon.', 'Rocket jumps into battle.']),
  ('Trundle', array['A huge and devious creature with a vicious streak.', 'Wields a club made of ice.', 'Steals the strength of his enemies.']),
  ('Tryndamere', array['Fuelled by fury, he challenges the strongest in the north.', 'His clan was slaughtered by a monster.', 'Married to the leader of the largest Freljord tribe.']),
  ('TwistedFate', array['A famous swindler from Bilgewater.', 'Has a complicated past with a gunslinger partner.', 'Can teleport anywhere he likes.']),
  ('Twitch', array['A rat from Zaun who loves dirt and filth.', 'Wants to bring the filth of the streets to the city above.', 'Fights with a chem-powered crossbow.']),
  ('Udyr', array['Can channel the power of four animals.', 'Trains with a monastery in the Freljord.', 'Fights barehanded.']),
  ('Urgot', array['Was betrayed by the empire he served as an executioner.', 'Spent years chained in a prison mine beneath Zaun.', 'Walks on six mechanical legs.']),
  ('Varus', array['An ancient darkin who loved tormenting his enemies.', 'Shares a body with two lovers.', 'Fires a corrupted bow.']),
  ('Vayne', array['Devoted her life to finding the demon who killed her family.', 'Tracks down dark magic in Demacia with a heart full of vengeance.', 'Rolls before she shoots her crossbow.']),
  ('Veigar', array['A yordle who turned to dark magic.', 'Wants to be feared, but is mostly just adorable.', 'Grows stronger with every enemy he defeats.']),
  ('Velkoz', array['A cruel and calculating creature that wants to understand everything.', 'Dissects everything it meets to learn more.', 'Fires a disintegrating laser beam.']),
  ('Vex', array['A yordle who hates happiness.', 'Has a shadow that is her only friend.', 'Wants everyone to just leave her alone.']),
  ('Vi', array['Grew up all but alone on the streets of Zaun.', 'Wears huge metal gauntlets.', 'Her little sister became a criminal.']),
  ('Viego', array['A ruler who brought ruin to a whole land.', 'Is desperate to bring back his dead wife.', 'Can possess the bodies of his enemies.']),
  ('Viktor', array['Wants to lift people up through technology.', 'Replaced parts of his own body with machines.', 'Fires lasers and creates gravity fields.']),
  ('Vladimir', array['A blood mage who has been alive since the early days of Noxus.', 'Uses blood to heal and control people.', 'Can turn into a pool of blood.']),
  ('Volibear', array['A demigod bear of the Freljord.', 'Existed before people walked the tundra.', 'Lightning crashes wherever he goes.']),
  ('Warwick', array['A monster who hunts the alleys of a city of chemicals.', 'Was transformed by painful experiments.', 'Can smell blood from far away.']),
  ('Xayah', array['A vastaya revolutionary fighting to save her people.', 'Throws razor-sharp feathers.', 'Fights alongside her partner and lover.']),
  ('Xerath', array['An ancient Shuriman mage made of pure arcane energy.', 'Was once a slave who betrayed his master.', 'Was trapped beneath the desert for thousands of years.']),
  ('XinZhao', array['Was once a gladiator in the fighting pits of Noxus.', 'Loyal to a royal family that freed him.', 'Fights with a spear.']),
  ('Yasuo', array['Was falsely accused of murdering his master.', 'Had to fight his own brother.', 'Controls the wind with his sword.']),
  ('Yone', array['Was killed by his brother.', 'Wears a mask taken from a demon.', 'Fights with two swords from the spirit world.']),
  ('Yorick', array['The last survivor of a forgotten religious order.', 'Digs tombs on the Shadow Isles.', 'Raises the dead with his shovel.']),
  ('Yunara', array['Trained for centuries in the spirit realm.', 'Swore a vow to rid the land of strife.', 'Carries a legendary relic of an Ionian order.']),
  ('Yuumi', array['Was the familiar of a yordle enchantress who disappeared.', 'Travels through portals in a talking book.', 'Rides on her allies.']),
  ('Zac', array['Was born from a toxic spill in Zaun.', 'Is made of a squishy green goo.', 'Bounces and stretches.']),
  ('Zed', array['Leads a secretive Ionian order he created himself.', 'Unlocked a forbidden magic during the war with Noxus.', 'Was once a student alongside the leader of a rival order.']),
  ('Zeri', array['A young girl from the undercity who has electric powers.', 'Fights with a gun her grandmother made.', 'Loves her family and her neighbourhood.']),
  ('Ziggs', array['A yordle inventor who loves bombs.', 'Became friends with a blue-haired criminal.', 'Throws bouncing bombs.']),
  ('Zilean', array['A mage who saw his homeland destroyed by the Void.', 'Obsessed with the passing of the hours.', 'Can bring allies back to life.']),
  ('Zoe', array['A cosmic messenger from Mount Targon.', 'Embodies mischief, imagination and change.', 'Bounces around and finds lost items.']),
  ('Zyra', array['Was born in an ancient magical catastrophe.', 'Half human, half plant.', 'Grows plants that attack enemies.'])
) as f(dd_id, lore)
where c.dd_id = f.dd_id;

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
    -- Nor the title: "the Void Walker" mustn't be hinted at with "walks into the Void".
    if exists (
      select 1 from regexp_split_to_table(lower(saved.title), '[^a-z]+') w
      where length(w) >= 4 and lower(fact) ~ ('\m' || left(w, 5))
    ) then
      raise exception 'A lore fact repeats the title' using errcode = '22023';
    end if;
  end loop;
  return to_jsonb(saved);
end;
$$;
