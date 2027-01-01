// The thinking behind Daily Champ, kept free of React and Supabase so it is
// easy to test: what the database sends, the champion search, the wording of
// a duel, and Riot's Data Dragon (portraits, and the roster we sync from).

export type Match = 'exact' | 'partial' | 'none'

/** Every tile a guess gets, in the database's order. */
export const TRAITS = [
  'positions',
  'classes',
  'damage',
  'species',
  'ranges',
  'resources',
  'gender',
  'release_year',
  'regions',
  'difficulty',
  'skins',
  'ult_cooldown',
  'weapons',
  'size',
  'mobility',
  'age',
] as const
export type Trait = (typeof TRAITS)[number]

/** How many tiles a guess shows; each of us picks which. */
export const TILE_SLOTS = 8
/** The eight we've always had, until someone picks others. */
export const DEFAULT_TILES: Trait[] = TRAITS.slice(0, TILE_SLOTS)

export const TRAIT_NAMES: Record<Trait, string> = {
  positions: 'Position',
  classes: 'Class',
  damage: 'Damage type',
  regions: 'Region',
  species: 'Species',
  ranges: 'Range',
  resources: 'Resource',
  gender: 'Gender',
  release_year: 'Released',
  difficulty: 'Difficulty',
  skins: 'Skins',
  ult_cooldown: 'Ultimate cooldown',
  weapons: 'Weapon',
  size: 'Size',
  mobility: 'Gets around by',
  age: 'Age',
}

/** A line on each tile for the picker, so the new ones make sense. */
export const TRAIT_ABOUT: Record<Trait, string> = {
  positions: 'Top, Jungle, Mid, ADC or Support',
  classes: 'Tank, Fighter, Mage and so on',
  damage: 'AP, AD, Mixed or True Damage',
  regions: 'Where they come from in Runeterra',
  species: 'Human, Yordle, Darkin…',
  ranges: 'Melee or Ranged',
  resources: 'Mana, Energy, Fury…',
  gender: 'Male, Female or other',
  release_year: 'The year they came out, with an arrow',
  difficulty: "Riot's 1 to 10, with an arrow",
  skins: 'How many skins they have (no chromas), with an arrow',
  ult_cooldown: 'Seconds at rank 1, with an arrow',
  weapons: 'Sword, Bow, Magic, Claws…',
  size: 'Tiny to Huge, with an arrow',
  mobility: 'Dash, Blink, Stealth, Speed boost…',
  age: 'Child to Ancient, with an arrow',
}

/** The tiles to show, from a saved pick: known ones only, no repeats, at most eight. */
export function tileChoice(saved: readonly string[] | null | undefined): Trait[] {
  const known = (saved ?? []).filter((t, i, all): t is Trait => (TRAITS as readonly string[]).includes(t) && all.indexOf(t) === i)
  return known.length ? known.slice(0, TILE_SLOTS) : DEFAULT_TILES
}

/** A guess's tiles in the order picked. Guesses from before a tile existed get an empty one. */
export function pickTiles(tiles: Tile[], choice: readonly Trait[]): Tile[] {
  return choice.map((trait) => tiles.find((t) => t.trait === trait) ?? { trait, value: null, match: 'none', missing: true })
}

export const REGIONS = [
  'Bandle City',
  'Bilgewater',
  'Demacia',
  'Freljord',
  'Ionia',
  'Ixtal',
  'Noxus',
  'Piltover',
  'Shadow Isles',
  'Shurima',
  'Targon',
  'Void',
  'Zaun',
  'Runeterra',
] as const

/** The values each trait may take, as the database allows them. */
export const TRAIT_VALUES = {
  positions: ['Top', 'Jungle', 'Mid', 'ADC', 'Support'],
  classes: ['Tank', 'Fighter', 'Assassin', 'Mage', 'Marksman', 'Support'],
  species: [
    'Human',
    'Yordle',
    'Vastaya',
    'Darkin',
    'Void-Being',
    'Undead',
    'Spirit',
    'Celestial',
    'Ascended',
    'Aspect',
    'Golem',
    'Iceborn',
    'Troll',
    'Minotaur',
    'Dragon',
    'Yeti',
    'Brackern',
    'Cyborg',
    'Chemically Altered',
    'Magically Altered',
    'Demon',
    'God',
    'Plant',
    'Magical Cat',
    'Unknown',
  ],
  ranges: ['Melee', 'Ranged'],
  resources: ['Mana', 'Energy', 'Health', 'None', 'Fury', 'Rage', 'Heat', 'Ferocity', 'Blood Well', 'Flow', 'Courage', 'Shield', 'Grit'],
  gender: ['Male', 'Female', 'Other', 'Unknown'],
  damage: ['AP', 'AD', 'Mixed', 'True Damage'],
  regions: REGIONS,
  weapons: ['Sword', 'Axe', 'Blades', 'Polearm', 'Hammer', 'Bow', 'Gun', 'Thrown', 'Magic', 'Claws', 'Fists', 'Whip', 'Shield'],
  mobility: ['Dash', 'Blink', 'Speed boost', 'Stealth', 'Teleport', 'None'],
  /** Smallest to biggest, youngest to oldest: the arrow follows the order. */
  size: ['Tiny', 'Small', 'Human', 'Big', 'Huge'],
  age: ['Child', 'Teen', 'Adult', 'Old', 'Ancient'],
} as const


export type ListTrait = Extract<
  Trait,
  'positions' | 'classes' | 'regions' | 'species' | 'ranges' | 'resources' | 'weapons' | 'mobility'
>
export const LIST_TRAITS: ListTrait[] = ['positions', 'classes', 'regions', 'species', 'ranges', 'resources', 'weapons', 'mobility']

export interface Tile {
  trait: Trait
  value: string | string[] | number | null
  match: Match
  /**
   * Release year: the answer came out later or earlier. Numbers: it's higher
   * or lower. Size and age: it's bigger or smaller, older or younger.
   */
  arrow?: 'later' | 'earlier' | 'higher' | 'lower' | 'bigger' | 'smaller' | 'older' | 'younger'
  /** The guess is older than this tile, so there's nothing to show. */
  missing?: boolean
}

/** What a guess showed, kept as it was at the time. */
export interface ChampGuessShown {
  key: number
  dd_id: string
  name: string
  tiles: Tile[]
}

export interface Champion {
  key: number
  dd_id: string
  name: string
  title: string
  positions: string[]
  classes: string[]
  damage: string | null
  species: string[]
  ranges: string[]
  resources: string[]
  gender: string | null
  release_year: number | null
  regions: string[]
  difficulty: number | null
  skins: number | null
  ult_cooldown: number | null
  weapons: string[]
  size: string | null
  mobility: string[]
  age: string | null
  /** When a phone last read this champion's own Data Dragon file. */
  dd_checked?: string | null
  lore: string[]
  abilities: string[]
  ultimate: string | null
  ready: boolean
}

export interface ChampRef {
  key: number
  dd_id: string
  name: string
  title: string
}

/** Title and first letter were the hints before 2027; old days still list them. */
export type HintKey = 'lore' | 'ability' | 'ultimate' | 'title' | 'letter'
export const HINT_NAMES: Record<HintKey, string> = {
  lore: 'A lore fact',
  ability: 'An ability',
  ultimate: 'The ultimate',
  title: 'Title',
  letter: 'First letter',
}
export const HINTS: { key: HintKey; name: string; after: number }[] = [
  { key: 'lore', name: HINT_NAMES.lore, after: 4 },
  { key: 'ability', name: HINT_NAMES.ability, after: 8 },
  { key: 'ultimate', name: HINT_NAMES.ultimate, after: 10 },
]

/** Guesses a day. After that you're out and the champion is shown. */
export const MAX_GUESSES = 15

/** The hint that opens with exactly this many guesses, if one does. */
export const hintOpenedBy = (guesses: number) => HINTS.find((h) => h.after === guesses)

/** One player's side of a day. Before I've solved it, the other's is only started and solved. */
export interface ChampSide {
  player: string
  started: boolean
  solved: boolean
  /** Used every guess without finding it. */
  out?: boolean
  guesses?: number
  seconds?: number
  hints?: HintKey[]
}

export type ChampResult = 'playing' | 'won' | 'draw' | 'nobody' | 'solo' | 'skipped'

export interface ChampOutcome {
  result: ChampResult
  winner?: string
}

export interface ChampToday {
  state: 'open' | 'closed' | 'no_champions'
  day: string
  round_id?: string
  dd_version?: string
  me?: ChampSide
  others?: ChampSide[]
  /** The hints I've opened, with their text. */
  hints?: Partial<Record<HintKey, string>>
  /** A hint that isn't what it's usually called: "Another ability" when the ultimate would give it away. */
  hint_names?: Partial<Record<HintKey, string>>
  max_guesses?: number
  /** The tiles I picked, if I have. */
  tiles?: string[]
  outcome?: ChampOutcome
  /** Once I've found it or run out of guesses. */
  champion?: ChampRef
  yesterday?: {
    round_id: string
    day: string
    champion: ChampRef
    outcome: ChampOutcome
    sides: ChampSide[]
  }
}

export interface ChampGuess {
  id: string
  player: string
  correct: boolean
  result: ChampGuessShown
  created_at: string
}

export interface ChampGuessResult {
  guess_id: string
  correct: boolean
  result: ChampGuessShown
  guesses: number
  solved: boolean
  out?: boolean
  seconds?: number
  champion?: ChampRef
}

export type ChampPeriod = 'all' | 'month' | 'week'
export const PERIOD_NAMES: Record<ChampPeriod, string> = { all: 'All time', month: 'This month', week: 'This week' }

export interface ChampPlayerStats {
  player: string
  wins: number
  played: number
  solved: number
  average_guesses: number | null
  perfect: number
  fastest_seconds: number | null
  longest_streak: number
  current_streak: number
}

export interface ChampStats {
  period: ChampPeriod
  days: number
  draws: number
  players: ChampPlayerStats[]
}

export interface ChampTraits {
  title?: string
  positions?: string[]
  classes?: string[]
  damage?: string | null
  species?: string[]
  ranges?: string[]
  resources?: string[]
  gender?: string | null
  release_year?: number | null
  regions?: string[]
  difficulty?: number | null
  skins?: number | null
  ult_cooldown?: number | null
  weapons?: string[]
  size?: string | null
  mobility?: string[]
  age?: string | null
  lore?: string[]
  abilities?: string[]
  ultimate?: string | null
  ready?: boolean
}

// ---------------------------------------------------------------------------
// Words
// ---------------------------------------------------------------------------

/** "1:05", "12 s", "1 h 02 min". */
export function duration(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined) return '–'
  const s = Math.max(0, Math.round(seconds))
  if (s < 60) return `${s} s`
  if (s < 3600) return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
  const h = Math.floor(s / 3600)
  return `${h} h ${String(Math.floor((s % 3600) / 60)).padStart(2, '0')} min`
}

const guessesWord = (n: number) => `${n} ${n === 1 ? 'guess' : 'guesses'}`

/** The text on a tile. */
export function tileText(tile: Tile): string {
  if (tile.missing) return '–'
  if (tile.value === null || tile.value === undefined) return '?'
  if (tile.trait === 'ult_cooldown' && typeof tile.value === 'number') return tile.value === 0 ? 'None' : `${tile.value} s`
  if (Array.isArray(tile.value)) return tile.value.join(', ')
  return String(tile.value)
}

/** How a tile reads to a screen reader: "Region: Ionia, the same". */
export function tileLabel(tile: Tile): string {
  const how =
    tile.match === 'exact'
      ? 'the same'
      : tile.match === 'partial'
        ? 'some in common'
        : tile.arrow === 'later' || tile.arrow === 'earlier'
          ? `not it, it came out ${tile.arrow}`
          : tile.arrow
            ? `not it, the answer is ${tile.arrow}`
            : 'not it'
  if (tile.missing) return `${TRAIT_NAMES[tile.trait]}: not on this guess`
  return `${TRAIT_NAMES[tile.trait]}: ${tileText(tile)}, ${how}`
}

/** The Games card line and badge for Daily Champ. */
export function champMoment(t: ChampToday, me: string, names: Record<string, string>) {
  if (t.state === 'no_champions') return { line: 'No champions ready yet', myTurn: false, done: false }
  const mine = t.me
  const other = t.others?.[0]
  const otherName = other ? (names[other.player] ?? 'Your partner') : null
  const o = t.outcome
  if (mine?.out) {
    const line = "Out of guesses today"
    if (o?.result === 'won') return { line: `${line}. ${o.winner === me ? 'You' : otherName} won`, myTurn: false, done: true }
    if (o?.result === 'nobody') return { line: `${line}. Nobody found it`, myTurn: false, done: true }
    if (otherName && !other?.solved && !other?.out) return { line: `${line}. Waiting for ${otherName}`, myTurn: false, done: true }
    return { line, myTurn: false, done: true }
  }
  if (!mine?.solved) {
    if (other?.solved) return { line: `${otherName} found it. Your turn!`, myTurn: true, done: false }
    if (other?.out) return { line: `${otherName} ran out of guesses. Find it and you win!`, myTurn: true, done: false }
    if (mine?.started) return { line: `Still hunting, ${guessesWord(mine.guesses ?? 0)} so far`, myTurn: true, done: false }
    return { line: "Guess today's champion", myTurn: true, done: false }
  }
  const got = `Got it in ${guessesWord(mine.guesses ?? 0)}`
  if (o?.result === 'won') return { line: o.winner === me ? `${got}. You won today!` : `${got}. ${otherName} won today`, myTurn: false, done: true }
  if (o?.result === 'draw') return { line: `${got}. A draw!`, myTurn: false, done: true }
  if (otherName) return { line: `${got}. Waiting for ${otherName}`, myTurn: false, done: true }
  return { line: got, myTurn: false, done: true }
}

/** The headline of a duel card. */
export function outcomeLine(o: ChampOutcome | undefined, me: string, names: Record<string, string>): string {
  switch (o?.result) {
    case 'won':
      return o.winner === me ? 'You won!' : `${names[o.winner ?? ''] ?? 'They'} won`
    case 'draw':
      return 'A draw: same guesses, same time'
    case 'nobody':
      return 'Nobody found it'
    case 'solo':
      return 'Only one of us played, so no winner'
    case 'skipped':
      return 'Nobody played'
    default:
      return 'Still playing'
  }
}

// ---------------------------------------------------------------------------
// Finding a champion as you type
// ---------------------------------------------------------------------------

/** Lower case, no accents, letters and digits only: "Kai'Sa" -> "kaisa". */
export function champNorm(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
}

/**
 * Champions whose name starts with what's typed (first), then those with a
 * word that does, then the rest that contain it. Leaves out ones already
 * guessed.
 */
export function searchChampions<C extends { key: number; name: string }>(
  all: C[],
  typed: string,
  guessed: Set<number>,
  limit = 8,
): C[] {
  const q = champNorm(typed)
  if (!q) return []
  const scored: [number, C][] = []
  for (const c of all) {
    if (guessed.has(c.key)) continue
    const n = champNorm(c.name)
    const words = c.name.split(/[\s&.'-]+/).map(champNorm)
    const score = n.startsWith(q) ? 0 : words.some((w) => w.startsWith(q)) ? 1 : n.includes(q) ? 2 : -1
    if (score >= 0) scored.push([score, c])
  }
  scored.sort((a, b) => a[0] - b[0] || a[1].name.localeCompare(b[1].name))
  return scored.slice(0, limit).map(([, c]) => c)
}

// ---------------------------------------------------------------------------
// Riot's Data Dragon
// ---------------------------------------------------------------------------

export const DDRAGON = 'https://ddragon.leagueoflegends.com'

/** A fallback version while we haven't synced yet. */
export const DD_FALLBACK = '15.24.1'

/** The square portrait, from Riot's own servers. */
export const portraitUrl = (version: string | undefined, ddId: string) =>
  `${DDRAGON}/cdn/${version || DD_FALLBACK}/img/champion/${ddId}.png`

/** "15.24.1" is newer than "15.9.1". */
export function newerVersion(a: string, b: string | undefined | null): boolean {
  if (!b) return true
  const x = a.split('.').map(Number)
  const y = b.split('.').map(Number)
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0)
    if (d) return d > 0
  }
  return false
}

export interface RosterEntry {
  key: string
  id: string
  name: string
  title: string
  difficulty?: number
  /** From the champion's own file, read for a few champions each new version. */
  skins?: number
  ult_cooldown?: number
  /** For a champion we don't have yet: their ability names, from their own file. */
  abilities?: string[]
  ultimate?: string
}

interface DdChampion {
  key?: unknown
  id?: unknown
  name?: unknown
  title?: unknown
  info?: { difficulty?: unknown }
}

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined)

/** Data Dragon's champion.json, as the rows champ_roster_sync takes. */
export function rosterFrom(json: unknown): RosterEntry[] {
  const data = (json as { data?: Record<string, DdChampion> } | null)?.data
  if (!data || typeof data !== 'object') return []
  return Object.values(data)
    .filter((c) => typeof c?.key === 'string' && typeof c.id === 'string' && typeof c.name === 'string')
    .map((c) => {
      const entry: RosterEntry = { key: c.key as string, id: c.id as string, name: c.name as string, title: typeof c.title === 'string' ? c.title : '' }
      const difficulty = num(c.info?.difficulty)
      if (difficulty !== undefined) entry.difficulty = difficulty
      return entry
    })
}

export interface ChampFile {
  abilities: string[]
  ultimate?: string
  skins?: number
  ult_cooldown?: number
}

interface DdChampionFile {
  passive?: { name?: unknown }
  spells?: { name?: unknown; cooldown?: unknown }[]
  skins?: { num?: unknown; parentSkin?: unknown }[]
}

/**
 * One champion's own Data Dragon file: the passive and first three ability
 * names, the ultimate and its cooldown at rank 1, and how many skins they
 * have (leaving out the default look and chromas, which point to a parent
 * skin). The database leaves out any ability name that gives the champion away.
 */
export function champFileFrom(json: unknown, id: string): ChampFile {
  const c = (json as { data?: Record<string, DdChampionFile> } | null)?.data?.[id]
  const name = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : undefined)
  const spells = Array.isArray(c?.spells) ? c.spells : []
  const out: ChampFile = {
    abilities: [name(c?.passive?.name), ...spells.slice(0, 3).map((s) => name(s?.name))].filter((n): n is string => !!n),
  }
  const ultimate = name(spells[3]?.name)
  if (ultimate) out.ultimate = ultimate
  const cooldowns = spells[3]?.cooldown
  const cooldown = Array.isArray(cooldowns) ? num(cooldowns[0]) : undefined
  if (cooldown !== undefined) out.ult_cooldown = Math.round(cooldown)
  if (Array.isArray(c?.skins)) out.skins = c.skins.filter((s) => s?.num !== 0 && s?.parentSkin === undefined).length
  return out
}

/** The notice Riot asks fan projects to show. */
export const RIOT_NOTICE =
  "Daily Champ isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties. Riot Games, and all associated properties are trademarks or registered trademarks of Riot Games, Inc."

// Data Dragon is checked once per app start, from the Daily Champ screen.
let rosterChecked = false

/** True the first time it's asked after the app starts. */
export function firstRosterCheck(): boolean {
  if (rosterChecked) return false
  rosterChecked = true
  return true
}

/** For tests: as if the app had just started. */
export function forgetRosterCheck() {
  rosterChecked = false
}
