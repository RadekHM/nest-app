// An in-memory stand-in for src/lib/api.ts, so screen tests run without
// Supabase. It records calls and lets a test log someone in or out.
import type { Session } from '@supabase/supabase-js'
import { vi } from 'vitest'
import type { AdminAction, Api, BookHandlers, GameHandlers, ClaimOp, DeviceRow, LinkInfo, LiveHandlers, MemoryRow, NestData, Occasion, Profile, Rates, WishClaim } from '../lib/api'
import { applyOp, NO_JOB_FIELDS, NO_WISH_FIELDS, SendError, type ListItem, type ListOp } from '../lib/live-list'
import { applyClaimOp } from '../lib/useClaims'
import { applyBookOp, NEW_RECIPE, type Book, type BookOp, type Recipe } from '../lib/recipe-book'
import type { ImportRequest, ImportResult } from '../lib/recipe-import'
import type { Stroke } from '../lib/doodle'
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

interface Options {
  me?: Profile
  loggedIn?: boolean
  enabled?: string[]
  deviceName?: string | null
  password?: string
  loadFails?: boolean
  devices?: DeviceRow[]
  items?: ListItem[]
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
}

export const LIST_ID = 'list-1'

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
    listItems: vi.fn(async () => {
      if (list.offline) throw new Error('offline')
      return list.items.map((i) => ({ ...i }))
    }),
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
    sendBookOp: vi.fn(async (op: BookOp) => {
      if (book.offline) throw new SendError('Failed to fetch', true)
      book.sent.push(op)
      book.data = applyBookOp(book.data, op, me.id)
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
    recipePhotoLinks: vi.fn(async (paths: string[]) => Object.fromEntries(paths.map((p) => [p, `https://photos.test/${p}`]))),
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

  return { api, setSession, list, book, games }
}
