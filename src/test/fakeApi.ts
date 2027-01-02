// An in-memory stand-in for src/lib/api.ts, so screen tests run without
// Supabase. It records calls and lets a test log someone in or out.
import type { Session } from '@supabase/supabase-js'
import { vi } from 'vitest'
import type { AdminAction, Api, BuyAnswer, CoinHandlers, ListRow, BookHandlers, GameHandlers, ClaimOp, DeviceRow, LinkInfo, LiveHandlers, MemoryRow, NestData, Occasion, Profile, Rates, WishClaim } from '../lib/api'
import { applyOp, NO_JOB_FIELDS, NO_WISH_FIELDS, SendError, type ListItem, type ListOp } from '../lib/live-list'
import { applyClaimOp } from '../lib/useClaims'
import { applyBookOp, NEW_RECIPE, type Book, type BookOp, type Recipe } from '../lib/recipe-book'
import type { ImportRequest, ImportResult } from '../lib/recipe-import'
import { FIRST_ROOM, priceOf, rowOf, withPaper, withThing, type LivingRoom, type Point, type ThingRow } from '../room/living'
import { paperByKey } from '../room/papers'
import { NO_COINS, type CoinEntry, type CoinJar } from '../lib/coins'
import type { Stroke } from '../lib/doodle'
import type {
  ChampFile,
  ChampGuess,
  ChampGuessResult,
  ChampPeriod,
  ChampStats,
  ChampToday,
  ChampTraits,
  Champion,
  HintKey,
  Match,
  RosterEntry,
  Tile,
} from '../lib/champ'
import { MAX_GUESSES, TRAIT_VALUES } from '../lib/champ'
import { DEFAULT_NOTIFY_HOURS, type NotifyHours, type NotifyLevel, type PushDevice } from '../lib/push'
import {
  MAX_WRONG,
  NO_STATS,
  type DoodleGuess,
  type DoodleStats,
  type DoodleToday,
  type GameKey,
  type Level,
  type OurWord,
  type ResetCounts,
  type ResetWhich,
  type SketchbookPage,
} from '../lib/games'

export const RADEK: Profile = {
  id: 'u-radek',
  household_id: 'hh',
  username: 'radek',
  display_name: 'Radek',
  avatar: 'sparrow',
  role: 'admin',
  pinned_modules: [],
  disabled: false,
}

export const DIDEM: Profile = {
  id: 'u-didem',
  household_id: 'hh',
  username: 'didem',
  display_name: 'Didem',
  avatar: 'robin',
  role: 'member',
  pinned_modules: [],
  disabled: false,
}

/** A fake access token whose payload carries the session id. */
function token(sessionId: string): string {
  const payload = btoa(JSON.stringify({ session_id: sessionId })).replace(/=+$/, '')
  return `header.${payload}.signature`
}

export function sessionFor(user: Profile, sessionId = 'session-1'): Session {
  return { access_token: token(sessionId), user: { id: user.id } } as unknown as Session
}

/** A made-up public push key, shaped like a real one. */
export const PUSH_KEY = 'B' + 'A'.repeat(86)

interface Options {
  me?: Profile
  /** The push key the server hands out; null = push isn't set up yet. */
  pushKey?: string | null
  /** Notification choices already saved. */
  prefs?: Record<string, NotifyLevel>
  hours?: NotifyHours
  loggedIn?: boolean
  enabled?: string[]
  deviceName?: string | null
  password?: string
  loadFails?: boolean
  devices?: DeviceRow[]
  items?: ListItem[]
  /** Our own shopping lists next to the main grocery list. */
  shopping?: ListRow[]
  book?: Partial<Book>
  claims?: WishClaim[]
  occasions?: Occasion[]
  rates?: Rates
  /** What reading a link finds, by link. */
  pages?: Record<string, LinkInfo>
  /** Whether recipe import has its key (default yes), and what each import answers. */
  importReady?: boolean
  importAnswer?: ImportResult
  /** Games: today's Doodle as the server would send it, and the rest of the games "server". */
  doodle?: Partial<DoodleToday>
  /** The secret word, for the fake server to check guesses against. */
  doodleWord?: string
  doodleStrokes?: Stroke[]
  doodleGuesses?: DoodleGuess[]
  gamesOff?: GameKey[]
  sketchbook?: SketchbookPage[]
  doodleStats?: DoodleStats
  ourWords?: OurWord[]
  resetCounts?: ResetCounts
  /** Daily Champ: today as the server would send it, the answer's key, and the roster. */
  champ?: Partial<ChampToday>
  champAnswer?: number
  champions?: Champion[]
  champGuesses?: ChampGuess[]
  champStats?: ChampStats
  /** The newest Data Dragon version the fake Riot server reports. */
  ddVersion?: string
  /** Champions only Riot has so far. */
  riotOnly?: Champion[]
  coins?: CoinJar
  living?: Partial<LivingRoom>
}

const champion = (key: number, dd_id: string, name: string, title: string, t: Partial<Champion>): Champion => ({
  key,
  dd_id,
  name,
  title,
  positions: [],
  classes: [],
  damage: null,
  species: [],
  ranges: [],
  resources: [],
  gender: null,
  release_year: null,
  regions: [],
  difficulty: null,
  skins: null,
  ult_cooldown: null,
  weapons: [],
  size: null,
  mobility: [],
  age: null,
  dd_checked: null,
  lore: [],
  abilities: [],
  ultimate: null,
  ready: true,
  ...t,
})

/** A small roster for screen tests, with the traits from the real seed. */
export const FAKE_CHAMPIONS: Champion[] = [
  champion(103, 'Ahri', 'Ahri', 'the Nine-Tailed Fox', {
    positions: ['Mid'], classes: ['Mage', 'Assassin'], damage: 'AP', species: ['Vastaya'], ranges: ['Ranged'],
    resources: ['Mana'], gender: 'Female', release_year: 2011,
    lore: ['Can draw out and feed on the memories of others.', 'A fox-like vastaya.', 'Charms with a kiss.'],
    regions: ['Ionia'], difficulty: 5, skins: 22, ult_cooldown: 140,
    weapons: ['Magic'], size: 'Human', mobility: ['Dash', 'Speed boost'], age: 'Adult',
    abilities: ['Essence Theft', 'Orb of Deception', 'Fox-Fire', 'Charm'], ultimate: 'Spirit Rush',
  }),
  champion(238, 'Zed', 'Zed', 'the Master of Shadows', {
    positions: ['Mid', 'Jungle'], classes: ['Assassin'], damage: 'AD', species: ['Human'], ranges: ['Melee'],
    resources: ['Energy'], gender: 'Male', release_year: 2012, lore: ['Creates shadow clones of himself.'],
    regions: ['Ionia'], difficulty: 7, skins: 14, ult_cooldown: 120, abilities: ['Razor Shuriken'], ultimate: 'Death Mark',
    weapons: ['Blades'], size: 'Human', mobility: ['Blink'], age: 'Adult',
  }),
  champion(99, 'Lux', 'Lux', 'the Lady of Luminosity', {
    positions: ['Mid', 'Support'], classes: ['Mage', 'Support'], damage: 'AP', species: ['Human'], ranges: ['Ranged'],
    resources: ['Mana'], gender: 'Female', release_year: 2010, lore: ['Can control light.'],
    regions: ['Demacia'], difficulty: 5, skins: 22, ult_cooldown: 60, abilities: ['Light Binding'], ultimate: 'Final Spark',
    weapons: ['Magic'], size: 'Human', mobility: ['None'], age: 'Adult',
  }),
  champion(86, 'Garen', 'Garen', 'The Might of Demacia', {
    positions: ['Top'], classes: ['Fighter', 'Tank'], damage: 'AD', species: ['Human'], ranges: ['Melee'],
    resources: ['None'], gender: 'Male', release_year: 2010, lore: ['Spins with his sword.'],
    regions: ['Demacia'], difficulty: 5, skins: 16, ult_cooldown: 120, abilities: ['Courage', 'Judgment'],
    weapons: ['Sword'], size: 'Human', mobility: ['Speed boost'], age: 'Adult',
  }),
  champion(145, 'Kaisa', "Kai'Sa", 'Daughter of the Void', {
    positions: ['ADC'], classes: ['Marksman', 'Assassin'], damage: 'Mixed', species: ['Human'], ranges: ['Ranged'],
    resources: ['Mana'], gender: 'Female', release_year: 2018, lore: ['Grew up in the Void.'],
    regions: ['Void'], difficulty: 6, skins: 16, ult_cooldown: 130, abilities: ['Icathian Rain'], ultimate: 'Killer Instinct',
    weapons: ['Magic'], size: 'Human', mobility: ['Dash', 'Speed boost', 'Stealth'], age: 'Adult',
  }),
  champion(222, 'Jinx', 'Jinx', 'the Loose Cannon', {
    positions: ['ADC'], classes: ['Marksman'], damage: 'AD', species: ['Human'], ranges: ['Ranged'],
    resources: ['Mana'], gender: 'Female', release_year: 2013, lore: ['A manic criminal from Zaun.'],
    regions: ['Zaun'], difficulty: 6, skins: 15, ult_cooldown: 85, abilities: ['Zap!'], ultimate: 'Super Mega Death Rocket!',
    weapons: ['Gun'], size: 'Human', mobility: ['Speed boost'], age: 'Adult',
  }),
  champion(990, 'Newcomer', 'Newcomer', 'the Brand New', { ready: false }),
]

function fakeMatch(a: string[], b: string[]): Match {
  const same = a.length === b.length && a.every((x) => b.includes(x))
  return same ? 'exact' : a.some((x) => b.includes(x)) ? 'partial' : 'none'
}

/** The tiles, worked out the way the database does. */
export function fakeTiles(g: Champion, a: Champion): Tile[] {
  const list = (trait: 'positions' | 'classes' | 'species' | 'ranges' | 'resources' | 'regions' | 'weapons' | 'mobility'): Tile => ({
    trait,
    value: g[trait],
    match: fakeMatch(g[trait], a[trait]),
  })
  const mixed = (x: string | null, y: string | null) => x === 'Mixed' && (y === 'AP' || y === 'AD')
  const damage: Match = g.damage === a.damage ? 'exact' : mixed(g.damage, a.damage) || mixed(a.damage, g.damage) ? 'partial' : 'none'
  const year = g.release_year ?? 0
  const answerYear = a.release_year ?? 0
  const number = (trait: 'difficulty' | 'skins' | 'ult_cooldown'): Tile => {
    const x = g[trait] ?? 0
    const y = a[trait] ?? 0
    return {
      trait,
      value: g[trait],
      match: x === y ? 'exact' : 'none',
      ...(y > x ? { arrow: 'higher' as const } : y < x ? { arrow: 'lower' as const } : {}),
    }
  }
  const rank = <T extends 'size' | 'age'>(trait: T, up: NonNullable<Tile['arrow']>, down: NonNullable<Tile['arrow']>): Tile => {
    const scale: readonly string[] = TRAIT_VALUES[trait]
    const x = scale.indexOf(g[trait] ?? '')
    const y = scale.indexOf(a[trait] ?? '')
    return {
      trait,
      value: g[trait],
      match: x === y ? 'exact' : 'none',
      ...(x >= 0 && y > x ? { arrow: up } : x >= 0 && y >= 0 && y < x ? { arrow: down } : {}),
    }
  }
  return [
    list('positions'),
    list('classes'),
    { trait: 'damage', value: g.damage, match: damage },
    list('species'),
    list('ranges'),
    list('resources'),
    { trait: 'gender', value: g.gender, match: g.gender === a.gender ? 'exact' : 'none' },
    {
      trait: 'release_year',
      value: g.release_year,
      match: year === answerYear ? 'exact' : 'none',
      ...(answerYear > year ? { arrow: 'later' as const } : answerYear < year ? { arrow: 'earlier' as const } : {}),
    },
    list('regions'),
    number('difficulty'),
    number('skins'),
    number('ult_cooldown'),
    list('weapons'),
    rank('size', 'bigger', 'smaller'),
    list('mobility'),
    rank('age', 'older', 'younger'),
  ]
}

export const LIST_ID = 'list-1'
export const TEMU_LIST_ID = 'list-temu'
export const GIFT_LIST_ID = 'list-gifts'

/** A grocery item as the server would send it. */
export function itemRow(name: string, extra: Partial<ListItem> = {}): ListItem {
  return {
    id: `item-${name.toLowerCase()}`,
    list_id: LIST_ID,
    name,
    quantity: 1,
    got: 0,
    unit: null,
    note: null,
    section: 'other',
    added_by: 'u-didem',
    done_at: null,
    done_by: null,
    created_at: '2026-11-28T10:00:00Z',
    updated_at: '2026-11-28T10:00:00Z',
    ...NO_JOB_FIELDS,
    ...NO_WISH_FIELDS,
    ...extra,
  }
}

/** A claim as the server would send it. */
export function claimRow(itemId: string, extra: Partial<WishClaim> = {}): WishClaim {
  return {
    item_id: itemId,
    claimed_by: 'u-radek',
    state: 'claimed',
    was_secret: false,
    given_at: null,
    created_at: '2026-11-28T10:00:00Z',
    occasion_id: null,
    ...extra,
  }
}

/** An occasion as the server would send it. */
export function occasionRow(name: string, extra: Partial<Occasion> = {}): Occasion {
  return {
    id: `occasion-${name.toLowerCase().replace(/\W+/g, '-')}`,
    name,
    kind: 'other',
    for_person: null,
    month: 1,
    day: 1,
    ...extra,
  }
}

/** A recipe as the server would send it. */
export function recipeRow(title: string, extra: Partial<Recipe> = {}): Recipe {
  return {
    ...NEW_RECIPE,
    id: `recipe-${title.toLowerCase().replace(/\W+/g, '-')}`,
    title,
    created_by: 'u-didem',
    updated_by: 'u-didem',
    created_at: '2026-11-28T10:00:00Z',
    updated_at: '2026-11-28T10:00:00Z',
    archived_at: null,
    ...extra,
  }
}

export const DEVICES: DeviceRow[] = [
  {
    session_id: 'session-1',
    user_id: 'u-radek',
    name: "Radek's iPhone",
    user_agent: 'iPhone',
    created_at: '2026-11-27T20:00:00Z',
    last_seen_at: '2026-11-28T08:00:00Z',
    is_current: true,
  },
  {
    session_id: 'session-2',
    user_id: 'u-didem',
    name: "Didem's phone",
    user_agent: 'Android',
    created_at: '2026-11-27T21:00:00Z',
    last_seen_at: '2026-11-28T07:00:00Z',
    is_current: false,
  },
]

export function fakeApi(opts: Options = {}) {
  const me = { ...(opts.me ?? RADEK) }
  let session: Session | null = opts.loggedIn ? sessionFor(me) : null
  let listener: ((s: Session | null) => void) | null = null
  let deviceName = opts.deviceName === undefined ? "Radek's iPhone" : opts.deviceName
  const enabled = new Set(opts.enabled ?? [])
  const others: Profile[] = [RADEK, DIDEM].filter((p) => p.id !== me.id).map((p) => ({ ...p }))
  let householdName = 'Nest'
  let devices = (opts.devices ?? DEVICES).map((d) => ({ ...d }))
  let pushDevices: string[] = []
  const prefs: Record<string, NotifyLevel> = { ...opts.prefs }
  let hours: NotifyHours = { ...DEFAULT_NOTIFY_HOURS, ...opts.hours }

  // The grocery list "on the server", and a switch to pretend there's no signal.
  const list = {
    items: (opts.items ?? []).map((i) => ({ ...i })),
    memory: [] as MemoryRow[],
    offline: false,
    live: null as LiveHandlers | null,
    sent: [] as ListOp[],
    skipped: [] as string[],
    claims: (opts.claims ?? []).map((c) => ({ ...c })),
    claimsSent: [] as ClaimOp[],
    occasions: (opts.occasions ?? []).map((o) => ({ ...o })),
    rates: { ...(opts.rates ?? {}) } as Rates,
    shopping: (opts.shopping ?? []).map((l) => ({ ...l })),
    archived: [] as ListRow[],
  }

  // The recipe book "on the server".
  const book = {
    data: {
      recipes: (opts.book?.recipes ?? []).map((r) => ({ ...r })),
      hearts: (opts.book?.hearts ?? []).map((h) => ({ ...h })),
      cooked: (opts.book?.cooked ?? []).map((c) => ({ ...c })),
    } as Book,
    offline: false,
    live: null as BookHandlers | null,
    sent: [] as BookOp[],
    photos: new Map<string, Blob>(),
  }

  // The games "server". Guesses are checked against `word`, like the real one.
  const games = {
    switches: { doodle: !opts.gamesOff?.includes('doodle'), champ: !opts.gamesOff?.includes('champ') } as Record<GameKey, boolean>,
    today: {
      state: 'drawing',
      day: '2026-12-01',
      round_id: 'round-1',
      drawer: 'u-radek',
      wrong: 0,
      streak: { current: 3, best: 5, pillows: 1, won_toward_pillow: 3 },
      ...opts.doodle,
    } as DoodleToday,
    word: opts.doodleWord ?? 'cactus',
    strokes: (opts.doodleStrokes ?? []).map((s) => ({ ...s })),
    guesses: (opts.doodleGuesses ?? []).map((g) => ({ ...g })),
    sketchbook: opts.sketchbook ?? [],
    stats: opts.doodleStats ?? NO_STATS,
    ourWords: (opts.ourWords ?? []).map((w) => ({ ...w })),
    resets: [] as ResetWhich[],
    live: null as GameHandlers | null,
    offline: false,
  }

  // The Daily Champ "server", checking guesses against `answer`.
  const champ = {
    answer: opts.champAnswer ?? 103,
    roster: (opts.champions ?? FAKE_CHAMPIONS).map((c) => ({ ...c })),
    today: {
      state: 'open',
      day: '2026-12-01',
      round_id: 'champ-1',
      dd_version: '15.24.1',
      me: { player: (opts.me ?? RADEK).id, started: false, solved: false },
      others: [{ player: (opts.me ?? RADEK).id === DIDEM.id ? RADEK.id : DIDEM.id, started: false, solved: false }],
      hints: {},
      outcome: { result: 'playing' },
      ...opts.champ,
    } as ChampToday,
    guesses: (opts.champGuesses ?? []).map((g) => ({ ...g })),
    stats: opts.champStats ?? ({ period: 'all', days: 0, draws: 0, players: [] } as ChampStats),
    periods: [] as ChampPeriod[],
    ddVersion: opts.ddVersion ?? '15.24.1',
    synced: [] as { version: string; roster: RosterEntry[] }[],
    /** Champions Riot has and we don't yet. */
    riotOnly: (opts.riotOnly ?? []).map((c) => ({ ...c })),
    tiles: opts.champ?.tiles ? [...opts.champ.tiles] : (null as string[] | null),
    saved: [] as { key: number; traits: ChampTraits }[],
    offline: false,
  }

  // The coin jar. `earn` is a coin arriving live, from either phone.
  const coins = {
    jar: opts.coins ?? NO_COINS,
    live: null as CoinHandlers | null,
    earn(entry: Omit<CoinEntry, 'id'>) {
      coins.jar = { ...coins.jar, coins: coins.jar.coins + entry.coins }
      coins.live?.onEarned({ id: Date.now(), ...entry })
    },
  }

  // Our living room. `change` is the other phone changing something.
  const room = {
    living: { ...FIRST_ROOM, ...opts.living } as LivingRoom,
    live: null as (() => void) | null,
    change(next: LivingRoom) {
      room.living = next
      room.live?.()
    },
  }

  const setSession = (s: Session | null) => {
    session = s
    listener?.(s)
  }

  const data = (): NestData => ({
    me: { ...me },
    members: [{ ...me }, ...others.map((p) => ({ ...p }))].sort((a, b) => (a.id === RADEK.id ? -1 : b.id === RADEK.id ? 1 : 0)),
    household: { id: 'hh', name: householdName, currency: 'NOK' },
    modules: ['groceries', 'recipes', 'todos', 'wishlists', 'finances', 'games'].map((key, i) => ({
      module_key: key,
      enabled: enabled.has(key),
      sort_order: i + 1,
    })),
  })

  const api = {
    getSession: vi.fn(async () => session),
    onSessionChange: vi.fn((cb: (s: Session | null) => void) => {
      listener = cb
      return () => {
        listener = null
      }
    }),
    signIn: vi.fn(async (username: string, password: string) => {
      const ok = username.trim().toLowerCase() === me.username && password === (opts.password ?? 'correct horse')
      if (ok) setSession(sessionFor(me))
      return ok
    }),
    signOut: vi.fn(async () => setSession(null)),
    changePassword: vi.fn(async () => null as string | null),
    load: vi.fn(async () => {
      if (opts.loadFails) throw new Error('offline')
      return data()
    }),
    updateMe: vi.fn(async (_id: string, patch: Partial<Profile>) => {
      Object.assign(me, patch)
    }),
    deviceName: vi.fn(async () => deviceName),
    nameDevice: vi.fn(async (_me: Profile, _sessionId: string, name: string) => {
      deviceName = name
    }),
    renameHousehold: vi.fn(async (_hh: string, name: string) => {
      householdName = name
    }),
    setModule: vi.fn(async (_hh: string, key: string, on: boolean) => {
      if (on) enabled.add(key)
      else enabled.delete(key)
    }),
    listDevices: vi.fn(async () => devices.map((d) => ({ ...d }))),
    endSession: vi.fn(async (id: string) => {
      devices = devices.filter((d) => d.session_id !== id)
    }),
    endUserSessions: vi.fn(async (userId: string) => {
      devices = devices.filter((d) => d.user_id !== userId)
    }),
    groceryList: vi.fn(async () => ({ id: LIST_ID, name: 'Groceries' })),
    // One list on the fake server is enough: a test opens one module at a time.
    todoList: vi.fn(async () => ({ id: LIST_ID, name: 'To-dos' })),
    wishList: vi.fn(async () => ({ id: LIST_ID, name: 'Wishes' })),
    temuList: vi.fn(async () => ({ id: TEMU_LIST_ID, name: 'Temu' })),
    giftList: vi.fn(async () => ({ id: GIFT_LIST_ID, name: 'Gifts' })),
    wishClaims: vi.fn(async () => {
      if (list.offline) throw new Error('offline')
      return list.claims.map((c) => ({ ...c }))
    }),
    sendClaimOp: vi.fn(async (op: ClaimOp) => {
      if (list.offline) throw new SendError('Failed to fetch', true)
      list.claimsSent.push(op)
      list.claims = applyClaimOp(list.claims, op, me.id)
      if (op.kind === 'give' || op.kind === 'ungive') {
        list.items = applyOp(list.items, { kind: 'change', id: op.item_id, patch: { got: op.kind === 'give' ? 1 : 0 } }, me.id)
      }
    }),
    occasions: vi.fn(async () => {
      if (list.offline) throw new Error('offline')
      return list.occasions.map((o) => ({ ...o }))
    }),
    saveOccasion: vi.fn(async (o: Omit<Occasion, 'id'> & { id?: string }) => {
      if (list.offline) throw new Error('offline')
      const saved = { ...o, id: o.id ?? `occasion-${list.occasions.length + 1}` } as Occasion
      list.occasions = [...list.occasions.filter((x) => x.id !== saved.id), saved]
      return { ...saved }
    }),
    removeOccasion: vi.fn(async (id: string) => {
      if (list.offline) throw new Error('offline')
      list.occasions = list.occasions.filter((o) => o.id !== id)
      list.claims = list.claims.map((c) => (c.occasion_id === id ? { ...c, occasion_id: null } : c))
    }),
    exchangeRates: vi.fn(async () => ({ ...list.rates })),
    refreshRates: vi.fn(async () => {}),
    readLink: vi.fn(async (url: string): Promise<LinkInfo | null> => (list.offline ? null : (opts.pages?.[url] ?? null))),
    recipeImportReady: vi.fn(async (): Promise<boolean | null> => (list.offline ? null : (opts.importReady ?? true))),
    importRecipe: vi.fn(async (_request: ImportRequest): Promise<ImportResult> => {
      if (list.offline) return { ok: false, reason: 'offline' }
      return opts.importAnswer ?? { ok: false, reason: 'no_recipe' }
    }),
    listItems: vi.fn(async (listId: string) => {
      if (list.offline) throw new Error('offline')
      return list.items.filter((i) => i.list_id === listId).map((i) => ({ ...i }))
    }),
    openItems: vi.fn(async (listId: string) => {
      if (list.offline) throw new Error('offline')
      return list.items.filter((i) => i.list_id === listId && !i.done_at).map((i) => ({ ...i }))
    }),
    shoppingLists: vi.fn(async () => list.shopping.map((l) => ({ ...l }))),
    createShoppingList: vi.fn(async (_hh: string, id: string, name: string) => {
      list.shopping.push({ id, name })
    }),
    renameList: vi.fn(async (id: string, name: string) => {
      for (const l of list.shopping) if (l.id === id) l.name = name
    }),
    archiveList: vi.fn(async (id: string, archived: boolean) => {
      if (archived) {
        list.archived.push(...list.shopping.filter((l) => l.id === id))
        list.shopping = list.shopping.filter((l) => l.id !== id)
      } else {
        list.shopping.push(...list.archived.filter((l) => l.id === id))
        list.archived = list.archived.filter((l) => l.id !== id)
      }
    }),
    countsToGet: vi.fn(async (ids: string[]) =>
      Object.fromEntries(ids.map((id) => [id, list.items.filter((i) => i.list_id === id && i.got < i.quantity).length])),
    ),
    groceryMemory: vi.fn(async () => list.memory.map((m) => ({ ...m }))),
    forgetGrocery: vi.fn(async (key: string) => {
      list.memory = list.memory.filter((m) => m.name_key !== key)
    }),
    rememberSkipped: vi.fn(async (items: { name: string; section: MemoryRow['section'] }[]) => {
      for (const item of items) {
        const key = item.name.trim().toLowerCase()
        const row = list.memory.find((m) => m.name_key === key)
        if (row) row.usually_at_home = row.usually_at_home || false
        else list.memory.push({ name_key: key, name: item.name, section: item.section, times_added: 0, last_added_at: '2026-11-28T10:00:00Z' })
      }
      list.skipped.push(...items.map((i) => i.name))
    }),
    setUsuallyAtHome: vi.fn(async (key: string, atHome: boolean) => {
      const row = list.memory.find((m) => m.name_key === key)
      if (row) row.usually_at_home = atHome
    }),
    sendListOp: vi.fn(async (op: ListOp) => {
      if (list.offline) throw new SendError('Failed to fetch', true)
      list.sent.push(op)
      list.items = applyOp(list.items, op, me.id)
      return op.kind === 'change' ? list.items.find((i) => i.id === op.id)?.updated_at : undefined
    }),
    subscribeList: vi.fn((_listId: string, _userId: string, handlers: LiveHandlers) => {
      list.live = handlers
      handlers.onStatus(true)
      return {
        stop: () => {
          list.live = null
        },
        announce: vi.fn(),
      }
    }),
    recipeBook: vi.fn(async (): Promise<Book> => {
      if (book.offline) throw new Error('offline')
      return structuredClone({ ...book.data, recipes: book.data.recipes.filter((r) => !r.archived_at) })
    }),
    recipeCount: vi.fn(async () => {
      if (book.offline) throw new Error('offline')
      return book.data.recipes.filter((r) => !r.archived_at).length
    }),
    sendBookOp: vi.fn(async (op: BookOp) => {
      if (book.offline) throw new SendError('Failed to fetch', true)
      book.sent.push(op)
      book.data = applyBookOp(book.data, op, me.id)
      return op.kind === 'update' ? book.data.recipes.find((r) => r.id === op.id)?.updated_at : undefined
    }),
    subscribeBook: vi.fn((handlers: BookHandlers) => {
      book.live = handlers
      handlers.onStatus(true)
      return () => {
        book.live = null
      }
    }),
    uploadRecipePhoto: vi.fn(async (path: string, photo: Blob) => {
      if (book.offline) throw new Error('offline')
      book.photos.set(path, photo)
    }),
    removeRecipePhoto: vi.fn(async (path: string) => {
      book.photos.delete(path)
    }),
    gameSwitches: vi.fn(async () =>
      (Object.entries(games.switches) as [GameKey, boolean][]).map(([game, enabled]) => ({ game, enabled })),
    ),
    setGameSwitch: vi.fn(async (game: GameKey, enabled: boolean) => {
      games.switches[game] = enabled
    }),
    doodleToday: vi.fn(async () => {
      if (games.offline) throw new Error('offline')
      if (!games.switches.doodle) throw new Error('Doodle is switched off')
      return structuredClone(games.today)
    }),
    doodlePick: vi.fn(async (_round: string, choice: number) => {
      const c = games.today.choices?.[choice]
      if (!c) throw new SendError('No such word', false)
      games.today = { ...games.today, pick: choice, word: c.word, level: c.level }
      games.word = c.word
    }),
    doodleSend: vi.fn(async (_round: string, strokes: Stroke[]) => {
      if (games.offline) throw new SendError('offline', true)
      games.strokes = strokes
      const { choices: _choices, ...rest } = games.today
      games.today = { ...rest, state: 'guessing' }
    }),
    doodleGuess: vi.fn(async (round: string, guessId: string, text: string) => {
      if (games.offline) throw new SendError('offline', true)
      const earlier = games.guesses.find((g) => g.id === guessId || g.guess.toLowerCase() === text.trim().toLowerCase())
      if (!earlier) {
        const correct = text.trim().toLowerCase() === games.word
        const guess: DoodleGuess = { id: guessId, round_id: round, player: me.id, guess: text.trim(), correct, created_at: new Date().toISOString() }
        games.guesses.push(guess)
        const wrong = games.guesses.filter((g) => !g.correct).length
        const level = (games.today.level ?? 2) as Level
        games.today = {
          ...games.today,
          wrong,
          state: correct ? 'won' : wrong >= MAX_WRONG ? 'lost' : 'guessing',
          points: correct ? level : undefined,
          word: correct || wrong >= MAX_WRONG ? games.word : undefined,
          hint: wrong >= 3 ? { pattern: games.word.replace(/[a-z]/g, '_') } : {},
        }
      }
      const t = games.today
      const over = t.state !== 'guessing'
      return {
        guess_id: earlier?.id ?? guessId,
        correct: (earlier ?? games.guesses[games.guesses.length - 1]).correct,
        state: t.state,
        wrong: t.wrong ?? 0,
        points: t.points,
        hint: over ? undefined : t.hint,
        word: over ? games.word : undefined,
      }
    }),
    doodleGuesses: vi.fn(async () => games.guesses.map((g) => ({ ...g }))),
    doodleDrawing: vi.fn(async () => games.strokes.map((s) => ({ ...s }))),
    sketchbook: vi.fn(async () => games.sketchbook.map((p) => ({ ...p }))),
    doodleStats: vi.fn(async () => ({ ...games.stats })),
    subscribeGames: vi.fn((handlers: GameHandlers) => {
      games.live = handlers
      handlers.onStatus(true)
      return () => {
        games.live = null
      }
    }),
    ourWords: vi.fn(async () => games.ourWords.map((w) => ({ ...w }))),
    addOurWord: vi.fn(async (word: string, level: Level) => {
      if (games.ourWords.some((w) => w.word.toLowerCase() === word.toLowerCase())) return false
      games.ourWords.push({ id: `word-${games.ourWords.length + 1}`, word, level })
      return true
    }),
    removeOurWord: vi.fn(async (id: string) => {
      games.ourWords = games.ourWords.filter((w) => w.id !== id)
    }),
    gamesResetPreview: vi.fn(async () => ({ ...(opts.resetCounts ?? { rounds: 0, guesses: 0, drawings: 0, streak: 0, pillows: 0 }) })),
    gamesReset: vi.fn(async (which: ResetWhich) => {
      games.resets.push(which)
      return { ...(opts.resetCounts ?? { rounds: 0, guesses: 0, drawings: 0, streak: 0, pillows: 0 }) }
    }),
    champToday: vi.fn(async () => {
      if (champ.offline) throw new Error('offline')
      if (!games.switches.champ) throw new Error('Daily Champ is switched off')
      return structuredClone(champ.today)
    }),
    champGuess: vi.fn(async (_round: string, guessId: string, key: number): Promise<ChampGuessResult> => {
      if (champ.offline) throw new SendError('offline', true)
      const g = champ.roster.find((c) => c.key === key && c.ready)
      if (!g) throw new SendError("That isn't a champion we can guess", false)
      const a = champ.roster.find((c) => c.key === champ.answer)!
      let earlier = champ.guesses.find((x) => x.id === guessId || (x.player === me.id && x.result.key === key))
      if (!earlier) {
        earlier = {
          id: guessId,
          player: me.id,
          correct: key === champ.answer,
          result: { key: g.key, dd_id: g.dd_id, name: g.name, tiles: fakeTiles(g, a) },
          created_at: new Date().toISOString(),
        }
        if (champ.today.me?.solved) throw new SendError("You've already found today's champion", false)
        if ((champ.today.me?.guesses ?? 0) >= MAX_GUESSES) throw new SendError('That was your last guess for today', false)
        champ.guesses.push(earlier)
        const mine = champ.guesses.filter((x) => x.player === me.id)
        const solved = mine.some((x) => x.correct)
        const out = !solved && mine.length >= MAX_GUESSES
        champ.today = {
          ...champ.today,
          me: { ...champ.today.me!, started: true, solved, guesses: mine.length, ...(solved ? { seconds: 75 } : {}), ...(out ? { out } : {}) },
          ...(solved || out ? { champion: { key: a.key, dd_id: a.dd_id, name: a.name, title: a.title } } : {}),
        }
      }
      const me2 = champ.today.me!
      return {
        guess_id: earlier.id,
        correct: earlier.correct,
        result: structuredClone(earlier.result),
        guesses: me2.guesses ?? 0,
        solved: me2.solved,
        ...(me2.out ? { out: true } : {}),
        ...(me2.seconds !== undefined ? { seconds: me2.seconds } : {}),
        ...(champ.today.champion ? { champion: { ...champ.today.champion } } : {}),
      }
    }),
    champGuesses: vi.fn(async () =>
      champ.guesses.filter((g) => g.player === me.id || champ.today.me?.solved || champ.today.me?.out).map((g) => structuredClone(g)),
    ),
    champHint: vi.fn(async (_round: string, which: HintKey) => {
      const a = champ.roster.find((c) => c.key === champ.answer)!
      const text =
        which === 'lore' ? a.lore[0] : which === 'ability' ? a.abilities[0] : which === 'ultimate' ? (a.ultimate ?? a.abilities[1]) : a.title
      const hints = champ.today.me?.hints ?? []
      champ.today = {
        ...champ.today,
        me: { ...champ.today.me!, hints: hints.includes(which) ? hints : [...hints, which] },
        hints: { ...champ.today.hints, [which]: text },
      }
      return text
    }),
    champions: vi.fn(async () => champ.roster.map((c) => ({ ...c }))),
    champStats: vi.fn(async (period: ChampPeriod) => {
      champ.periods.push(period)
      return structuredClone({ ...champ.stats, period })
    }),
    champSave: vi.fn(async (key: number, traits: ChampTraits) => {
      champ.saved.push({ key, traits })
      const c = champ.roster.find((x) => x.key === key)!
      Object.assign(c, traits)
      return { ...c }
    }),
    ddragonVersion: vi.fn(async () => champ.ddVersion),
    ddragonRoster: vi.fn(async () =>
      [...champ.roster, ...champ.riotOnly].map((c) => ({ key: String(c.key), id: c.dd_id, name: c.name, title: c.title })),
    ),
    ddragonChampion: vi.fn(async (_version: string, id: string): Promise<ChampFile> => {
      const c = [...champ.riotOnly, ...champ.roster].find((x) => x.dd_id === id)
      if (!c) return { abilities: [] }
      return {
        abilities: c.abilities,
        ...(c.ultimate ? { ultimate: c.ultimate } : {}),
        ...(c.skins !== null ? { skins: c.skins } : {}),
        ...(c.ult_cooldown !== null ? { ult_cooldown: c.ult_cooldown } : {}),
      }
    }),
    champTiles: vi.fn(async () => (champ.tiles ? [...champ.tiles] : null)),
    setChampTiles: vi.fn(async (tiles: string[]) => {
      if (champ.offline) throw new SendError('offline', true)
      if (champ.today.me?.started) {
        throw new SendError('Your tiles are set for today. You can change them before your first guess tomorrow', false)
      }
      champ.tiles = [...tiles]
      champ.today = { ...champ.today, tiles: [...tiles] }
    }),
    champRosterSync: vi.fn(async (version: string, roster: RosterEntry[]) => {
      champ.synced.push({ version, roster })
      champ.today = { ...champ.today, dd_version: version }
      return { version, added: 0 }
    }),
    recipePhotoLinks: vi.fn(async (paths: string[]) => Object.fromEntries(paths.map((p) => [p, `https://photos.test/${p}`]))),
    pushKey: vi.fn(async () => (opts.pushKey === undefined ? PUSH_KEY : opts.pushKey)),
    savePushSubscription: vi.fn(async (sub: PushDevice) => {
      pushDevices = [...pushDevices.filter((d) => d !== sub.endpoint), sub.endpoint]
    }),
    removePushSubscription: vi.fn(async (endpoint: string) => {
      pushDevices = pushDevices.filter((d) => d !== endpoint)
    }),
    sendTestPush: vi.fn(async (endpoint: string) =>
      pushDevices.includes(endpoint) ? null : "This phone isn't set up for notifications yet.",
    ),
    nestIsOpen: vi.fn(async () => undefined),
    notificationPrefs: vi.fn(async () => ({ ...prefs })),
    setNotificationPref: vi.fn(async (scope: string, level: NotifyLevel) => {
      prefs[scope] = level
    }),
    notificationHours: vi.fn(async () => ({ ...hours })),
    setNotificationHours: vi.fn(async (next: NotifyHours) => {
      hours = { ...next }
    }),
    coinJar: vi.fn(async () => structuredClone(coins.jar)),
    subscribeCoins: vi.fn((handlers: CoinHandlers) => {
      coins.live = handlers
      return () => {
        coins.live = null
      }
    }),
    livingRoom: vi.fn(async () => structuredClone(room.living)),
    subscribeRoom: vi.fn((onChange: () => void) => {
      room.live = onChange
      return () => {
        room.live = null
      }
    }),
    paperRoom: vi.fn(async (item: string, colour: string | null) => room.change(withPaper(room.living, item, colour))),
    placeThing: vi.fn(async (row: ThingRow) => room.change(withThing(room.living, row.item, row))),
    buyThing: vi.fn(async (item: string, at: Point): Promise<BuyAnswer> => {
      const price = priceOf(room.living, item)
      if (rowOf(room.living, item)) return 'ours'
      if (price === undefined) return 'not_for_sale'
      if (coins.jar.coins < price) return 'not_enough'
      const row = { item, ...at, colours: [], out: true, paid: price }
      room.change(
        paperByKey(item)
          ? withPaper({ ...room.living, things: [...room.living.things, row] }, item, null)
          : withThing(room.living, item, row),
      )
      coins.earn({ person: me.id, reason: 'shop.bought', coins: -price })
      return 'bought'
    }),
    hangPicture: vi.fn(async (item: string, round: string) => room.change(withThing(room.living, item, { picture: round }))),
    roomResetPreview: vi.fn(async () => ({
      things: room.living.things.filter((t) => t.paid).length,
      paid: room.living.things.reduce((sum, t) => sum + t.paid, 0),
      coins: coins.jar.coins,
    })),
    roomReset: vi.fn(async (_coins: boolean) => room.change({ ...FIRST_ROOM, shop: room.living.shop })),
    returnThing: vi.fn(async (item: string) => {
      const row = rowOf(room.living, item)
      if (!row?.paid) return
      const { living } = room
      room.change({
        ...living,
        things: living.things.filter((t) => t !== row),
        ...(living.wall === item && { wall: 'plain', wall_colour: null }),
        ...(living.ground === item && { ground: 'planks', ground_colour: null }),
      })
      coins.earn({ person: me.id, reason: 'shop.returned', coins: row.paid })
    }),
    admin: vi.fn(async (body: AdminAction): Promise<string | null> => {
      switch (body.action) {
        case 'create_user':
          if ([me, ...others].some((p) => p.username === body.username)) return 'A user with this email address has already been registered'
          others.push({ ...DIDEM, id: `u-${body.username}`, username: body.username, display_name: body.display_name, avatar: 'sparrow' })
          return null
        case 'rename_user': {
          const p = others.find((o) => o.id === body.user_id)
          if (p) p.display_name = body.display_name
          return null
        }
        case 'set_password':
          return null
        case 'set_disabled': {
          const p = others.find((o) => o.id === body.user_id)
          if (p) p.disabled = body.disabled
          if (body.disabled) devices = devices.filter((d) => d.user_id !== body.user_id)
          return null
        }
      }
    }),
  } satisfies Api

  return { api, setSession, list, book, games, champ, coins, room }
}
