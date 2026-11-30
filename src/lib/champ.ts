// The thinking behind Daily Champ, kept free of React and Supabase so it is
// easy to test: what the database sends, the champion search, the wording of
// a duel, and Riot's Data Dragon (portraits, and the roster we sync from).

export type Match = 'exact' | 'partial' | 'none'

export const TRAITS = ['positions', 'classes', 'damage', 'species', 'ranges', 'resources', 'gender', 'release_year'] as const
/** Region was a tile before Damage type took its place; older guesses still show it. */
export type Trait = (typeof TRAITS)[number] | 'regions'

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
}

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
} as const

export type ListTrait = Exclude<Trait, 'gender' | 'release_year' | 'damage' | 'regions'>
export const LIST_TRAITS: ListTrait[] = ['positions', 'classes', 'species', 'ranges', 'resources']

export interface Tile {
  trait: Trait
  value: string | string[] | number | null
  match: Match
  /** Release year only: the answer came out later or earlier. */
  arrow?: 'later' | 'earlier'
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
  lore: string[]
  ready: boolean
}

export interface ChampRef {
  key: number
  dd_id: string
  name: string
  title: string
}

export type HintKey = 'title' | 'lore' | 'letter'
export const HINTS: { key: HintKey; name: string; after: number }[] = [
  { key: 'title', name: 'Title', after: 5 },
  { key: 'lore', name: 'A lore fact', after: 10 },
  { key: 'letter', name: 'First letter', after: 15 },
]

/** The hint that opens with exactly this many guesses, if one does. */
export const hintOpenedBy = (guesses: number) => HINTS.find((h) => h.after === guesses)

/** One player's side of a day. Before I've solved it, the other's is only started and solved. */
export interface ChampSide {
  player: string
  started: boolean
  solved: boolean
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
  outcome?: ChampOutcome
  /** Once I've found it. */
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
  lore?: string[]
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
  if (tile.value === null || tile.value === undefined) return '?'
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
        : tile.arrow
          ? `not it, it came out ${tile.arrow}`
          : 'not it'
  return `${TRAIT_NAMES[tile.trait]}: ${tileText(tile)}, ${how}`
}

/** The Games card line and badge for Daily Champ. */
export function champMoment(t: ChampToday, me: string, names: Record<string, string>) {
  if (t.state === 'no_champions') return { line: 'No champions ready yet', myTurn: false, done: false }
  const mine = t.me
  const other = t.others?.[0]
  const otherName = other ? (names[other.player] ?? 'Your partner') : null
  if (!mine?.solved) {
    if (other?.solved) return { line: `${otherName} found it. Your turn!`, myTurn: true, done: false }
    if (mine?.started) return { line: `Still hunting, ${guessesWord(mine.guesses ?? 0)} so far`, myTurn: true, done: false }
    return { line: "Guess today's champion", myTurn: true, done: false }
  }
  const got = `Got it in ${guessesWord(mine.guesses ?? 0)}`
  const o = t.outcome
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
}

/** Data Dragon's champion.json, as the rows champ_roster_sync takes. */
export function rosterFrom(json: unknown): RosterEntry[] {
  const data = (json as { data?: Record<string, Partial<RosterEntry>> } | null)?.data
  if (!data || typeof data !== 'object') return []
  return Object.values(data)
    .filter((c): c is RosterEntry => typeof c?.key === 'string' && typeof c.id === 'string' && typeof c.name === 'string')
    .map((c) => ({ key: c.key, id: c.id, name: c.name, title: typeof c.title === 'string' ? c.title : '' }))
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
