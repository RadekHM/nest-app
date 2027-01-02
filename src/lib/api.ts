// Everything the app asks Supabase for goes through here, so screens never
// talk to the database directly and tests can swap this file for a fake.
import { isAuthRetryableFetchError, type PostgrestError, type Session } from '@supabase/supabase-js'
import type { Bird } from './birds'
import {
  DDRAGON,
  champFileFrom,
  rosterFrom,
  type ChampFile,
  type ChampGuess,
  type ChampGuessResult,
  type ChampPeriod,
  type ChampStats,
  type ChampToday,
  type ChampTraits,
  type Champion,
  type HintKey,
  type RosterEntry,
} from './champ'
import type { CoinEntry, CoinJar } from './coins'
import type { LivingRoom, Point, RoomResetCounts, ThingRow } from '../room/living'
import { readStrokes, type Stroke } from './doodle'
import type {
  DoodleGuess,
  DoodleGuessResult,
  DoodleStats,
  DoodleToday,
  GameKey,
  GameSwitch,
  Level,
  OurWord,
  ResetCounts,
  ResetWhich,
  SketchbookPage,
} from './games'
import type { Section } from './groceries'
import { SendError, type Currency, type ListItem, type ListOp } from './live-list'
import type { Book, BookOp, Cooked, Heart, Recipe } from './recipe-book'
import type { ImportRequest, ImportResult } from './recipe-import'
import { DEFAULT_NOTIFY_HOURS, type NotifyHours, type NotifyLevel, type PushDevice } from './push'
import { savedSession, supabase } from './supabase'

export const EMAIL_DOMAIN = 'nest.home'

export type Role = 'admin' | 'member'

export interface Profile {
  id: string
  household_id: string
  username: string
  display_name: string
  avatar: Bird
  role: Role
  pinned_modules: string[]
  disabled: boolean
}

export interface ModuleSwitch {
  module_key: string
  enabled: boolean
  sort_order: number
}

export interface Household {
  id: string
  name: string
  currency: string
}

export interface DeviceRow {
  session_id: string
  user_id: string
  name: string | null
  user_agent: string | null
  created_at: string
  last_seen_at: string | null
  is_current: boolean
}

export type AdminAction =
  | { action: 'create_user'; username: string; display_name: string; password: string }
  | { action: 'rename_user'; user_id: string; display_name: string }
  | { action: 'set_password'; user_id: string; password: string }
  | { action: 'set_disabled'; user_id: string; disabled: boolean }

export interface ListRow {
  id: string
  name: string
}

/** Something we've added before, for suggestions and "usuals". */
export interface MemoryRow {
  name_key: string
  name: string
  section: Section
  times_added: number
  last_added_at: string
  /** Skipped often enough on Add to Groceries that it starts unticked. */
  usually_at_home?: boolean
}

/** Someone else with the same list open, and when they last ticked something. */
export interface PresenceEntry {
  user_id: string
  ticked_at: string | null
}

export type ClaimState = 'claimed' | 'bought' | 'given'

/** "I'll get this", as the database keeps it. */
export interface WishClaim {
  item_id: string
  claimed_by: string
  state: ClaimState
  was_secret: boolean
  given_at: string | null
  created_at: string
  /** The occasion the giver is getting it for, if they said. */
  occasion_id: string | null
}

export type ClaimOp =
  | { kind: 'claim'; item_id: string }
  | { kind: 'state'; item_id: string; state: 'claimed' | 'bought' }
  | { kind: 'drop'; item_id: string }
  | { kind: 'give'; item_id: string }
  | { kind: 'ungive'; item_id: string }
  | { kind: 'occasion'; item_id: string; occasion_id: string | null }

export type OccasionKind = 'birthday' | 'anniversary' | 'christmas' | 'other'

/** A day that comes back every year: a birthday, our anniversary, Christmas. */
export interface Occasion {
  id: string
  name: string
  kind: OccasionKind
  /** Whose day it is. Empty for one that's ours, like the anniversary. */
  for_person: string | null
  month: number
  day: number
}

export type OccasionDraft = Omit<Occasion, 'id'>

/** What the read-link function found on a shop page. Any of it can be missing. */
export interface LinkInfo {
  name: string | null
  image: string | null
  price: number | null
  currency: Currency | null
  /** Where the link led, when it went somewhere else (share links do). */
  url?: string | null
}

/** Kroner per unit of each foreign currency we have a rate for. */
export type Rates = Partial<Record<Currency, number>>

export interface LiveHandlers {
  onRow: (row: ListItem) => void
  onRemove: (id: string) => void
  onPresence: (entries: PresenceEntry[]) => void
  /** True once live updates are flowing, false when the connection drops. */
  onStatus: (live: boolean) => void
}

export interface LiveHandle {
  stop: () => void
  /** Tells the other phones what we're up to (e.g. "just ticked something"). */
  announce: (tickedAt: string | null) => void
}

export interface BookHandlers {
  onRecipe: (row: Recipe) => void
  onHeart: (row: Heart) => void
  onUnheart: (row: Heart) => void
  onCooked: (row: Cooked) => void
  onUncooked: (id: string) => void
  /** True once live updates are flowing, false when the connection drops. */
  onStatus: (live: boolean) => void
}

export interface GameHandlers {
  /** A Doodle round changed: sent, guessed, made for today. */
  onRound: () => void
  onGuess: (guess: DoodleGuess) => void
  /** True once live updates are flowing, false when the connection drops. */
  onStatus: (live: boolean) => void
}

export type BuyAnswer = 'bought' | 'ours' | 'not_enough' | 'not_for_sale'

export interface CoinHandlers {
  onEarned: (entry: CoinEntry) => void
  /** Something else about the jar changed: ask for it again. */
  onChange: () => void
}

export interface NestData {
  me: Profile
  members: Profile[]
  household: Household
  modules: ModuleSwitch[]
}

/** "Radek " → "radek@nest.home". A real email address is left alone. */
export function loginEmail(username: string): string {
  const u = username.trim().toLowerCase()
  return u.includes('@') ? u : `${u}@${EMAIL_DOMAIN}`
}

/** The Supabase Auth session id, read from the access token's claims. */
export function sessionIdOf(session: Session): string | null {
  try {
    const payload = session.access_token.split('.')[1]
    const json = atob(payload.replace(/-/g, '+').replace(/_/g, '/'))
    return (JSON.parse(json) as { session_id?: string }).session_id ?? null
  } catch {
    return null
  }
}

/** A failed fetch has no error code; the server's own refusals do. */
function sendError(error: PostgrestError): SendError {
  return new SendError(error.message, !error.code)
}

/** The first open list of a kind; each household gets one of each. */
async function listOfKind(kind: string): Promise<ListRow> {
  const { data, error } = await supabase
    .from('lists')
    .select('id, name')
    .eq('kind', kind)
    .is('archived_at', null)
    .order('sort_order')
    .order('created_at')
    .limit(1)
    .single()
  if (error) throw error
  return data as ListRow
}

const ITEM_COLUMNS =
  'id, list_id, name, quantity, got, unit, note, section, added_by, done_at, done_by, created_at, updated_at, due_on, assigned_to, repeat_every, repeat_unit, take_turns, last_done_at, wish_for, secret_from, link, image_url, price, currency, love, rank, temu_id, gift_for, occasion_id'

/** Postgres numeric can arrive as text; the app keeps prices as numbers. */
function itemFrom(row: unknown): ListItem {
  const item = row as ListItem
  return item.price === null || item.price === undefined || typeof item.price === 'number'
    ? item
    : { ...item, price: Number(item.price) }
}

const CLAIM_COLUMNS = 'item_id, claimed_by, state, was_secret, given_at, created_at, occasion_id'
const OCCASION_COLUMNS = 'id, name, kind, for_person, month, day'

const RECIPE_COLUMNS =
  'id, title, yield_amount, yield_unit, minutes, ingredients, steps, notes, tags, photo_path, source, created_by, updated_by, created_at, updated_at, archived_at'

/** Signed photo links last a week; the phone asks for fresh ones each time the book opens. */
const PHOTO_LINK_SECONDS = 7 * 24 * 60 * 60

const PROFILE_COLUMNS = 'id, household_id, username, display_name, avatar, role, pinned_modules, disabled'

export const api = {
  /**
   * Who is logged in on this phone, read straight from the login Supabase
   * keeps here. Asking Supabase itself would renew an expired login first:
   * without signal that takes half a minute of retries and then answers
   * "nobody". A real logout (or the admin ending the session) removes the
   * saved login too, and onSessionChange hears about it.
   */
  async getSession(): Promise<Session | null> {
    const saved = savedSession()
    if (saved) return saved
    const { data } = await supabase.auth.getSession()
    return data.session ?? savedSession()
  },

  onSessionChange(callback: (session: Session | null) => void): () => void {
    const { data } = supabase.auth.onAuthStateChange((_event, session) => callback(session ?? savedSession()))
    return () => data.subscription.unsubscribe()
  },

  /**
   * Resolves to true when the username and password match, and false when
   * they don't. Throws when there's no signal to ask.
   */
  async signIn(username: string, password: string): Promise<boolean> {
    const { error } = await supabase.auth.signInWithPassword({ email: loginEmail(username), password })
    if (error && isAuthRetryableFetchError(error)) throw new Error('offline')
    return !error
  },

  async signOut(): Promise<void> {
    // 'local' ends only this phone's session, not the person's other devices.
    await supabase.auth.signOut({ scope: 'local' })
  },

  async changePassword(password: string): Promise<string | null> {
    const { error } = await supabase.auth.updateUser({ password })
    return error ? error.message : null
  },

  async load(userId: string): Promise<NestData> {
    const [members, households, modules] = await Promise.all([
      supabase.from('profiles').select(PROFILE_COLUMNS).order('created_at'),
      supabase.from('households').select('id, name, currency').limit(1).single(),
      supabase.from('household_modules').select('module_key, enabled, sort_order').order('sort_order'),
    ])
    if (members.error) throw members.error
    if (households.error) throw households.error
    if (modules.error) throw modules.error
    const all = members.data as Profile[]
    const me = all.find((p) => p.id === userId)
    if (!me) throw new Error('No profile for this account')
    return { me, members: all, household: households.data as Household, modules: modules.data as ModuleSwitch[] }
  },

  async updateMe(
    userId: string,
    patch: Partial<Pick<Profile, 'display_name' | 'avatar' | 'pinned_modules'>>,
  ): Promise<void> {
    const { error } = await supabase.from('profiles').update(patch).eq('id', userId)
    if (error) throw error
  },

  /** This phone's saved name, or null if it hasn't been named yet. */
  async deviceName(sessionId: string): Promise<string | null> {
    const { data, error } = await supabase.from('devices').select('name').eq('session_id', sessionId).maybeSingle()
    if (error) throw error
    if (data) {
      // Remember when this phone was last opened (best effort). Nothing is
      // sent until something waits for the answer, hence the then().
      supabase
        .from('devices')
        .update({ last_seen_at: new Date().toISOString() })
        .eq('session_id', sessionId)
        .then(undefined, () => undefined)
    }
    return data?.name ?? null
  },

  /** Names this phone the first time, or renames it later. */
  async nameDevice(me: Profile, sessionId: string, name: string, firstTime: boolean): Promise<void> {
    const { error } = firstTime
      ? await supabase.from('devices').insert({
          session_id: sessionId,
          user_id: me.id,
          household_id: me.household_id,
          name,
          user_agent: navigator.userAgent.slice(0, 400),
        })
      : await supabase.from('devices').update({ name }).eq('session_id', sessionId)
    if (error) throw error
  },

  // ---- Lists (Groceries, To-dos)

  /** The household's grocery list, which the database creates for us. */
  groceryList(): Promise<ListRow> {
    return listOfKind('groceries')
  },

  /**
   * Our own shopping lists ("IKEA", "Pharmacy"), next to the main grocery
   * list. They have kind 'shopping', so they stay out of grocery memory
   * (suggestions and usuals) and Recipes keep adding to the main list.
   */
  async shoppingLists(): Promise<ListRow[]> {
    const { data, error } = await supabase
      .from('lists')
      .select('id, name')
      .eq('kind', 'shopping')
      .is('archived_at', null)
      .order('sort_order')
      .order('created_at')
    if (error) throw error
    return data as ListRow[]
  },

  async createShoppingList(householdId: string, id: string, name: string, sortOrder: number): Promise<void> {
    const { error } = await supabase
      .from('lists')
      .insert({ id, household_id: householdId, kind: 'shopping', name, sort_order: sortOrder })
    if (error) throw error
  },

  async renameList(id: string, name: string): Promise<void> {
    const { error } = await supabase.from('lists').update({ name }).eq('id', id)
    if (error) throw error
  },

  /** Lists are put away rather than deleted, so Undo can bring one back whole. */
  async archiveList(id: string, archived: boolean): Promise<void> {
    const { error } = await supabase
      .from('lists')
      .update({ archived_at: archived ? new Date().toISOString() : null })
      .eq('id', id)
    if (error) throw error
  },

  /** How many things are still to get on each of these lists. */
  async countsToGet(listIds: string[]): Promise<Record<string, number>> {
    const { data, error } = await supabase.from('list_items').select('list_id').in('list_id', listIds).is('done_at', null)
    if (error) throw error
    const counts: Record<string, number> = Object.fromEntries(listIds.map((id) => [id, 0]))
    for (const row of data as { list_id: string }[]) counts[row.list_id] = (counts[row.list_id] ?? 0) + 1
    return counts
  },

  /** The household's To-dos list, which the database creates for us. */
  todoList(): Promise<ListRow> {
    return listOfKind('todos')
  },

  /** The household's Wishes list, which the database creates for us. */
  wishList(): Promise<ListRow> {
    return listOfKind('wishes')
  },

  /** What we want in the next Temu order. */
  temuList(): Promise<ListRow> {
    return listOfKind('temu')
  },

  /** Presents for people outside the app. */
  giftList(): Promise<ListRow> {
    return listOfKind('gifts')
  },

  /**
   * Everything on a list, oldest first. Done jobs and bought things are kept
   * for good, and the server sends at most 1000 rows: so ask for what's open
   * first and then the latest done, and only ever miss the oldest done ones.
   */
  async listItems(listId: string): Promise<ListItem[]> {
    const { data, error } = await supabase
      .from('list_items')
      .select(ITEM_COLUMNS)
      .eq('list_id', listId)
      .order('done_at', { ascending: false, nullsFirst: true })
      .order('created_at', { ascending: false })
      .limit(1000)
    if (error) throw error
    return (data as unknown[]).map(itemFrom).sort((a, b) => a.created_at.localeCompare(b.created_at))
  },

  /** What's still open on a list, for a quick count. */
  async openItems(listId: string): Promise<ListItem[]> {
    const { data, error } = await supabase
      .from('list_items')
      .select(ITEM_COLUMNS)
      .eq('list_id', listId)
      .is('done_at', null)
      .order('created_at')
    if (error) throw error
    return (data as unknown[]).map(itemFrom)
  },

  async groceryMemory(): Promise<MemoryRow[]> {
    const { data, error } = await supabase
      .from('grocery_memory')
      .select('name_key, name, section, times_added, last_added_at, usually_at_home')
      .order('times_added', { ascending: false })
      .limit(500)
    if (error) throw error
    return data as MemoryRow[]
  },

  /** Stops suggesting something. */
  async forgetGrocery(nameKey: string): Promise<void> {
    const { error } = await supabase.from('grocery_memory').delete().eq('name_key', nameKey)
    if (error) throw error
  },

  /** Remembers what was tapped off on Add to Groceries; three skips mark it "usually at home". */
  async rememberSkipped(items: { name: string; section: Section }[]): Promise<void> {
    if (!items.length) return
    const { error } = await supabase.rpc('remember_skipped', { items })
    if (error) throw error
  },

  async setUsuallyAtHome(nameKey: string, atHome: boolean): Promise<void> {
    const { error } = await supabase.from('grocery_memory').update({ usually_at_home: atHome }).eq('name_key', nameKey)
    if (error) throw error
  },

  /**
   * Sends one change from the outbox, and answers with the server's time for
   * an edit. Throws a SendError that says whether to try again.
   */
  async sendListOp(op: ListOp): Promise<string | void> {
    let error: PostgrestError | null
    let saved: { updated_at: string }[] | null = null
    switch (op.kind) {
      case 'add':
        ;({ error } = await supabase.from('list_items').insert(op.item))
        // Already there: an earlier send got through but its answer didn't.
        if (error?.code === '23505') error = null
        break
      case 'change':
        ;({ data: saved, error } = await supabase.from('list_items').update(op.patch).eq('id', op.id).select('updated_at'))
        break
      case 'remove':
        ;({ error } = await supabase.from('list_items').delete().eq('id', op.id))
        break
      case 'finish':
        ;({ error } = await supabase.rpc('finish_shopping', { target: op.list_id }))
        break
    }
    if (error) throw sendError(error)
    return saved?.[0]?.updated_at
  },

  /**
   * Live updates for one list, plus who else has it open. Realtime checks
   * the same security rules as a normal read before sending a row.
   */
  subscribeList(listId: string, userId: string, handlers: LiveHandlers): LiveHandle {
    let tickedAt: string | null = null
    const channel = supabase.channel(`list:${listId}`, { config: { presence: { key: userId } } })
    const filter = `list_id=eq.${listId}`
    const onRow = (payload: { new: unknown }) => handlers.onRow(itemFrom(payload.new))

    channel
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'list_items', filter }, onRow)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'list_items', filter }, onRow)
      // Deletes can't be filtered and only carry the id; unknown ids are ignored.
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'list_items' }, (payload) => {
        const id = (payload.old as { id?: string }).id
        if (id) handlers.onRemove(id)
      })
      .on('presence', { event: 'sync' }, () => {
        const state = channel.presenceState<PresenceEntry>()
        handlers.onPresence(Object.values(state).flatMap((metas) => metas.map(({ user_id, ticked_at }) => ({ user_id, ticked_at }))))
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          handlers.onStatus(true)
          void channel.track({ user_id: userId, ticked_at: tickedAt })
        } else {
          handlers.onStatus(false)
        }
      })

    return {
      stop: () => void supabase.removeChannel(channel),
      announce: (at) => {
        tickedAt = at
        void channel.track({ user_id: userId, ticked_at: at })
      },
    }
  },

  // ---- Wishes: claims and exchange rates

  /**
   * The claims this person may know about. The database leaves out claims
   * on their own wishes until they're given, so this is safe to show as is.
   * Never live: see the Wishes migration for why.
   */
  async wishClaims(): Promise<WishClaim[]> {
    const { data, error } = await supabase.from('wish_claims').select(CLAIM_COLUMNS)
    if (error) throw error
    return data as WishClaim[]
  },

  /** Sends one claim change. Throws a SendError that says whether to try again. */
  async sendClaimOp(op: ClaimOp): Promise<void> {
    let error: PostgrestError | null
    switch (op.kind) {
      case 'claim':
        ;({ error } = await supabase.from('wish_claims').insert({ item_id: op.item_id }))
        // Already ours: an earlier send got through but its answer didn't.
        if (error?.code === '23505') error = null
        break
      case 'state':
        ;({ error } = await supabase.from('wish_claims').update({ state: op.state }).eq('item_id', op.item_id))
        break
      case 'drop':
        ;({ error } = await supabase.from('wish_claims').delete().eq('item_id', op.item_id))
        break
      case 'give':
        ;({ error } = await supabase.rpc('give_wish', { target: op.item_id }))
        break
      case 'ungive':
        ;({ error } = await supabase.rpc('ungive_wish', { target: op.item_id }))
        break
      case 'occasion':
        ;({ error } = await supabase.from('wish_claims').update({ occasion_id: op.occasion_id }).eq('item_id', op.item_id))
        break
    }
    if (error) throw sendError(error)
  },

  /** Birthdays, the anniversary and Christmas. Not secret: both of us see them all. */
  async occasions(): Promise<Occasion[]> {
    const { data, error } = await supabase.from('occasions').select(OCCASION_COLUMNS).order('month').order('day')
    if (error) throw error
    return data as Occasion[]
  },

  /** Adds an occasion, or changes one when it has an id. Answers with it as saved. */
  async saveOccasion(occasion: OccasionDraft & { id?: string }): Promise<Occasion> {
    const { id, ...fields } = occasion
    const query = id
      ? supabase.from('occasions').update(fields).eq('id', id)
      : supabase.from('occasions').insert(fields)
    const { data, error } = await query.select(OCCASION_COLUMNS).single()
    if (error) throw error
    return data as Occasion
  },

  async removeOccasion(id: string): Promise<void> {
    const { error } = await supabase.from('occasions').delete().eq('id', id)
    if (error) throw error
  },

  /**
   * Asks the read-link Edge Function to read a shop page. Resolves to null
   * when there's no signal or the shop won't say.
   */
  async readLink(url: string): Promise<LinkInfo | null> {
    const { data, error } = await supabase.functions.invoke('read-link', { body: { action: 'read', url } })
    if (error || !data) return null
    const info = data as LinkInfo
    return info.name || info.image || info.price !== null || info.url ? info : null
  },

  /** Asks the Edge Function to fetch today's rates if the ones we have are old. Best effort. */
  async refreshRates(): Promise<void> {
    await supabase.functions.invoke('read-link', { body: { action: 'rates' } })
  },

  /**
   * Whether the recipe import function has its Claude key, so photo import
   * can say "not set up" before anyone tries. Null without signal.
   */
  async recipeImportReady(): Promise<boolean | null> {
    const { data, error } = await supabase.functions.invoke('import-recipe', { body: { action: 'status' } })
    if (error || !data) return null
    return (data as { ready?: boolean }).ready === true
  },

  /** Reads recipes from notebook photos or a recipe link, for checking in the edit screen. */
  async importRecipe(request: ImportRequest): Promise<ImportResult> {
    const { data, error } = await supabase.functions.invoke('import-recipe', { body: request })
    if (error || !data) return { ok: false, reason: 'offline' }
    return data as ImportResult
  },

  /** How many kroner a euro and a dollar are, as last fetched from Norges Bank. */
  async exchangeRates(): Promise<Rates> {
    const { data, error } = await supabase.from('exchange_rates').select('currency, nok')
    if (error) throw error
    return Object.fromEntries((data as { currency: Currency; nok: number | string }[]).map((r) => [r.currency, Number(r.nok)]))
  },

  // ---- Games

  /** Which games are switched on, inside the Games module. */
  async gameSwitches(): Promise<GameSwitch[]> {
    const { data, error } = await supabase.from('game_switches').select('game, enabled')
    if (error) throw error
    return data as GameSwitch[]
  },

  /** Admin only (the database checks). */
  async setGameSwitch(game: GameKey, enabled: boolean): Promise<void> {
    const { error } = await supabase.from('game_switches').update({ enabled }).eq('game', game)
    if (error) throw error
  },

  /**
   * Today's Doodle as I may see it. The first look of the day makes the
   * round, and counts the days since the last look for the streak.
   */
  async doodleToday(): Promise<DoodleToday> {
    const { data, error } = await supabase.rpc('doodle_today')
    if (error) throw error
    return data as DoodleToday
  },

  async doodlePick(round: string, choice: number): Promise<void> {
    const { error } = await supabase.rpc('doodle_pick', { round, choice })
    if (error) throw sendError(error)
  },

  async doodleSend(round: string, strokes: Stroke[]): Promise<void> {
    const { error } = await supabase.rpc('doodle_send', { round, strokes })
    if (error) throw sendError(error)
  },

  /**
   * One guess. Sending the same `guessId` again (after a lost connection)
   * gives back the first answer: the database counts it once.
   */
  async doodleGuess(round: string, guessId: string, guess: string): Promise<DoodleGuessResult> {
    const { data, error } = await supabase.rpc('doodle_guess', { round, guess_id: guessId, guess })
    if (error) throw sendError(error)
    return data as DoodleGuessResult
  },

  async doodleGuesses(round: string): Promise<DoodleGuess[]> {
    const { data, error } = await supabase
      .from('game_guesses')
      .select('id, round_id, player, guess, correct, created_at')
      .eq('round_id', round)
      .order('created_at')
    if (error) throw error
    return data as DoodleGuess[]
  },

  /** A sent drawing. Empty until it's sent. */
  async doodleDrawing(round: string): Promise<Stroke[]> {
    const { data, error } = await supabase.from('doodle_drawings').select('strokes').eq('round_id', round).maybeSingle()
    if (error) throw error
    return readStrokes((data as { strokes?: unknown } | null)?.strokes)
  },

  /** Finished rounds with a drawing, newest first, with their words. */
  async sketchbook(): Promise<SketchbookPage[]> {
    const { data: rounds, error } = await supabase
      .from('game_rounds')
      .select('id, day, drawer, state, points')
      .eq('game', 'doodle')
      .in('state', ['won', 'lost', 'missed'])
      .not('sent_at', 'is', null)
      .order('day', { ascending: false })
      .limit(120)
    if (error) throw error
    const ids = (rounds as { id: string }[]).map((r) => r.id)
    if (!ids.length) return []
    const [secrets, drawings] = await Promise.all([
      supabase.from('doodle_secrets').select('round_id, word, level').in('round_id', ids),
      supabase.from('doodle_drawings').select('round_id, strokes').in('round_id', ids),
    ])
    if (secrets.error) throw secrets.error
    if (drawings.error) throw drawings.error
    const words = new Map((secrets.data as { round_id: string; word: string | null; level: Level | null }[]).map((s) => [s.round_id, s]))
    const strokes = new Map((drawings.data as { round_id: string; strokes: unknown }[]).map((d) => [d.round_id, d.strokes]))
    return (rounds as { id: string; day: string; drawer: string | null; state: SketchbookPage['state']; points: number | null }[]).map(
      (r) => ({
        round_id: r.id,
        day: r.day,
        drawer: r.drawer,
        state: r.state,
        points: r.points,
        word: words.get(r.id)?.word ?? null,
        level: words.get(r.id)?.level ?? null,
        strokes: readStrokes(strokes.get(r.id)),
      }),
    )
  },

  async doodleStats(): Promise<DoodleStats> {
    const { data, error } = await supabase.rpc('doodle_stats')
    if (error) throw error
    return data as DoodleStats
  },

  /** Live changes to rounds and guesses. Realtime checks the security rules first. */
  subscribeGames(handlers: GameHandlers): () => void {
    const channel = supabase.channel('games')
    channel
      .on('postgres_changes', { event: '*', schema: 'public', table: 'game_rounds' }, () => handlers.onRound())
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'game_guesses' }, (payload) =>
        handlers.onGuess(payload.new as DoodleGuess),
      )
      .subscribe((status) => handlers.onStatus(status === 'SUBSCRIBED'))
    return () => void supabase.removeChannel(channel)
  },

  async ourWords(): Promise<OurWord[]> {
    const { data, error } = await supabase.from('our_words').select('id, word, level').order('created_at')
    if (error) throw error
    return data as OurWord[]
  },

  /** Resolves to false when we already have that word. */
  async addOurWord(word: string, level: Level): Promise<boolean> {
    const { error } = await supabase.from('our_words').insert({ word, level })
    if (error?.code === '23505') return false
    if (error) throw error
    return true
  },

  async removeOurWord(id: string): Promise<void> {
    const { error } = await supabase.from('our_words').delete().eq('id', id)
    if (error) throw error
  },

  /** Admin only: what a reset would delete. */
  async gamesResetPreview(which: ResetWhich): Promise<ResetCounts> {
    const { data, error } = await supabase.rpc('games_reset_preview', { which })
    if (error) throw error
    return data as ResetCounts
  },

  /** Admin only, and can't be undone. Answers with what was deleted. */
  async gamesReset(which: ResetWhich): Promise<ResetCounts> {
    const { data, error } = await supabase.rpc('games_reset', { which })
    if (error) throw error
    return data as ResetCounts
  },

  // ---- Daily Champ

  /** Today's champion duel as I may see it. The first look of the day draws the champion. */
  async champToday(): Promise<ChampToday> {
    const { data, error } = await supabase.rpc('champ_today')
    if (error) throw error
    return data as ChampToday
  },

  /** One guess, by Riot key. The same `guessId` again counts once. */
  async champGuess(round: string, guessId: string, champKey: number): Promise<ChampGuessResult> {
    const { data, error } = await supabase.rpc('champ_guess', { round, guess_id: guessId, champ_key: champKey })
    if (error) throw sendError(error)
    return data as ChampGuessResult
  },

  /** My guesses, and the other's once I've found it (the database decides). */
  async champGuesses(round: string): Promise<ChampGuess[]> {
    const { data, error } = await supabase
      .from('game_guesses')
      .select('id, player, correct, result, created_at')
      .eq('round_id', round)
      .order('created_at')
    if (error) throw error
    return data as ChampGuess[]
  },

  async champHint(round: string, which: HintKey): Promise<string> {
    const { data, error } = await supabase.rpc('champ_hint', { round, which })
    if (error) throw sendError(error)
    return data as string
  },

  /** The whole roster, ready or not, by name. */
  async champions(): Promise<Champion[]> {
    const { data, error } = await supabase.from('champions').select('*').order('name')
    if (error) throw error
    return data as Champion[]
  },

  async champStats(period: ChampPeriod): Promise<ChampStats> {
    const { data, error } = await supabase.rpc('champ_stats', { period })
    if (error) throw error
    return data as ChampStats
  },

  /** Admin only (the database checks). */
  async champSave(key: number, traits: ChampTraits): Promise<Champion> {
    const { data, error } = await supabase.rpc('champ_save', { champ_key: key, traits })
    if (error) throw sendError(error)
    return data as Champion
  },

  /** Riot's newest Data Dragon version. */
  async ddragonVersion(): Promise<string> {
    const res = await fetch(`${DDRAGON}/api/versions.json`)
    if (!res.ok) throw new Error(`Data Dragon answered ${res.status}`)
    const versions = (await res.json()) as unknown
    if (!Array.isArray(versions) || typeof versions[0] !== 'string') throw new Error('No Data Dragon version')
    return versions[0]
  },

  /** Riot's champion list for a version. */
  async ddragonRoster(version: string): Promise<RosterEntry[]> {
    const res = await fetch(`${DDRAGON}/cdn/${version}/data/en_US/champion.json`)
    if (!res.ok) throw new Error(`Data Dragon answered ${res.status}`)
    return rosterFrom(await res.json())
  },

  /** A champion's own Data Dragon file: ability names, ultimate cooldown, skins. */
  async ddragonChampion(version: string, id: string): Promise<ChampFile> {
    const res = await fetch(`${DDRAGON}/cdn/${version}/data/en_US/champion/${encodeURIComponent(id)}.json`)
    if (!res.ok) throw new Error(`Data Dragon answered ${res.status}`)
    return champFileFrom(await res.json(), id)
  },

  /** The tiles I picked for Daily Champ, or null for the usual eight. */
  async champTiles(): Promise<string[] | null> {
    const { data, error } = await supabase.from('champ_settings').select('tiles').maybeSingle()
    if (error) throw error
    return (data as { tiles: string[] } | null)?.tiles ?? null
  },

  /** The row is mine by default (the database fills in who I am). */
  async setChampTiles(tiles: string[]): Promise<void> {
    const { error } = await supabase
      .from('champ_settings')
      .upsert({ tiles, updated_at: new Date().toISOString() }, { onConflict: 'player' })
    if (error) throw sendError(error)
  },

  /** Sends Riot's roster to the database, which only moves forward. */
  async champRosterSync(version: string, roster: RosterEntry[]): Promise<{ version: string; added: number }> {
    const { data, error } = await supabase.rpc('champ_roster_sync', { version, roster })
    if (error) throw error
    return data as { version: string; added: number }
  },

  // ---- Recipes

  /** The whole recipe book (it's small), with hearts and the Done cooking log. */
  async recipeBook(): Promise<Book> {
    const [recipes, hearts, cooked] = await Promise.all([
      supabase.from('recipes').select(RECIPE_COLUMNS).is('archived_at', null).order('created_at'),
      supabase.from('recipe_hearts').select('recipe_id, profile_id'),
      supabase.from('recipe_cooked').select('id, recipe_id, cooked_by, cooked_at').order('cooked_at'),
    ])
    if (recipes.error) throw recipes.error
    if (hearts.error) throw hearts.error
    if (cooked.error) throw cooked.error
    return { recipes: recipes.data as Recipe[], hearts: hearts.data as Heart[], cooked: cooked.data as Cooked[] }
  },

  /** How many recipes are in the book, without fetching them all. */
  async recipeCount(): Promise<number> {
    const { count, error } = await supabase.from('recipes').select('id', { count: 'exact', head: true }).is('archived_at', null)
    if (error) throw error
    return count ?? 0
  },

  /**
   * Sends one change from the recipe outbox, and answers with the server's
   * time for an edit. Throws a SendError that says whether to try again.
   */
  async sendBookOp(op: BookOp): Promise<string | void> {
    let error: PostgrestError | null
    let saved: { updated_at: string }[] | null = null
    switch (op.kind) {
      case 'create':
        ;({ error } = await supabase.from('recipes').insert(op.recipe))
        if (error?.code === '23505') error = null
        break
      case 'update':
        ;({ data: saved, error } = await supabase.from('recipes').update(op.patch).eq('id', op.id).select('updated_at'))
        break
      case 'heart':
        ;({ error } = await supabase.from('recipe_hearts').insert({ recipe_id: op.recipe_id }))
        if (error?.code === '23505') error = null
        break
      case 'unheart':
        // The security rules only let you remove your own heart, so this
        // takes away yours and leaves the other one.
        ;({ error } = await supabase.from('recipe_hearts').delete().eq('recipe_id', op.recipe_id))
        break
      case 'cooked':
        ;({ error } = await supabase.from('recipe_cooked').insert({ id: op.id, recipe_id: op.recipe_id }))
        if (error?.code === '23505') error = null
        break
      case 'uncooked':
        ;({ error } = await supabase.from('recipe_cooked').delete().eq('id', op.id))
        break
    }
    if (error) throw sendError(error)
    return saved?.[0]?.updated_at
  },

  /** Live updates for the recipe book. Realtime checks the security rules first. */
  subscribeBook(handlers: BookHandlers): () => void {
    const channel = supabase.channel('recipes')
    channel
      .on('postgres_changes', { event: '*', schema: 'public', table: 'recipes' }, (payload) => {
        if (payload.eventType !== 'DELETE') handlers.onRecipe(payload.new as Recipe)
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'recipe_hearts' }, (payload) =>
        handlers.onHeart(payload.new as Heart),
      )
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'recipe_hearts' }, (payload) =>
        handlers.onUnheart(payload.old as Heart),
      )
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'recipe_cooked' }, (payload) =>
        handlers.onCooked(payload.new as Cooked),
      )
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'recipe_cooked' }, (payload) => {
        const id = (payload.old as { id?: string }).id
        if (id) handlers.onUncooked(id)
      })
      .subscribe((status) => handlers.onStatus(status === 'SUBSCRIBED'))
    return () => void supabase.removeChannel(channel)
  },

  /** Uploads a (shrunk) photo to the household's folder in the private bucket. */
  async uploadRecipePhoto(path: string, photo: Blob): Promise<void> {
    const { error } = await supabase.storage.from('recipe-photos').upload(path, photo, {
      contentType: 'image/jpeg',
      cacheControl: '31536000',
      upsert: false,
    })
    if (error) throw error
  },

  /** Best effort: tidies away a photo that was replaced. */
  async removeRecipePhoto(path: string): Promise<void> {
    await supabase.storage.from('recipe-photos').remove([path])
  },

  /** Short-lived links to show private photos, by path. */
  async recipePhotoLinks(paths: string[]): Promise<Record<string, string>> {
    if (!paths.length) return {}
    const { data, error } = await supabase.storage.from('recipe-photos').createSignedUrls(paths, PHOTO_LINK_SECONDS)
    if (error) throw error
    const links: Record<string, string> = {}
    for (const row of data) if (row.path && row.signedUrl) links[row.path] = row.signedUrl
    return links
  },

  // ---- Coins

  /** Our coin jar, who filled it, and what pays what. */
  async coinJar(): Promise<CoinJar> {
    const { data, error } = await supabase.rpc('coin_jar')
    if (error) throw error
    return data as CoinJar
  },

  /** Live coins, from either phone. Realtime checks the security rules first. */
  subscribeCoins(handlers: CoinHandlers): () => void {
    const channel = supabase.channel('coins')
    channel
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'coin_entries' }, (payload) =>
        handlers.onEarned(payload.new as CoinEntry),
      )
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'coin_entries' }, () => handlers.onChange())
      .subscribe((status) => {
        // Coins earned while the line was down are in the jar, not in the stream.
        if (status === 'SUBSCRIBED') handlers.onChange()
      })
    return () => void supabase.removeChannel(channel)
  },

  // ---- Our living room

  /** What we own, where it stands, and what the shop sells right now. */
  async livingRoom(): Promise<LivingRoom> {
    const { data, error } = await supabase.rpc('living_room')
    if (error) throw error
    return data as LivingRoom
  },

  /** Puts up wallpaper or lays a floor. No colour means the one it comes in. */
  async paperRoom(item: string, colour: string | null): Promise<void> {
    const { error } = await supabase.rpc('paper_room', { p_item: item, p_colour: colour })
    if (error) throw error
  },

  /** Saves where a thing stands, its colours, and whether it's out. */
  async placeThing({ item, x, y, colours, out }: ThingRow): Promise<void> {
    const { error } = await supabase.rpc('place_thing', { p_item: item, p_x: x, p_y: y, p_colours: colours, p_out: out })
    if (error) throw error
  },

  /** Buys a thing and puts it in the room. 'ours' = the other phone was first, and nothing was paid. */
  async buyThing(item: string, at: Point): Promise<BuyAnswer> {
    const { data, error } = await supabase.rpc('buy_thing', { p_item: item, p_x: at.x, p_y: at.y })
    if (error) throw error
    return data as BuyAnswer
  },

  /** Gives a thing back for all of its coins. */
  async returnThing(item: string): Promise<void> {
    const { error } = await supabase.rpc('return_thing', { p_item: item })
    if (error) throw error
  },

  /** Hangs the drawing of a finished Doodle round in a frame. */
  async hangPicture(item: string, round: string): Promise<void> {
    const { error } = await supabase.rpc('hang_picture', { p_item: item, p_round: round })
    if (error) throw error
  },

  /** Admin only: what a reset of the living room would take. */
  async roomResetPreview(): Promise<RoomResetCounts> {
    const { data, error } = await supabase.rpc('living_reset_preview')
    if (error) throw error
    return data as RoomResetCounts
  },

  /** Admin only, and can't be undone. With `coins` the jar starts over too. */
  async roomReset(coins: boolean): Promise<void> {
    const { error } = await supabase.rpc('living_reset', { p_coins: coins })
    if (error) throw error
  },

  /** Calls back when either phone changed the room. */
  subscribeRoom(onChange: () => void): () => void {
    const channel = supabase.channel('living-room')
    channel
      .on('postgres_changes', { event: '*', schema: 'public', table: 'rooms' }, onChange)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'room_things' }, onChange)
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') onChange()
      })
    return () => void supabase.removeChannel(channel)
  },

  // ---- Admin only. The database and the Edge Function check the role too.

  /** Admin only (RLS): renames the household. */
  async renameHousehold(householdId: string, name: string): Promise<void> {
    const { error } = await supabase.from('households').update({ name }).eq('id', householdId)
    if (error) throw error
  },

  async setModule(householdId: string, key: string, enabled: boolean): Promise<void> {
    const { error } = await supabase
      .from('household_modules')
      .update({ enabled })
      .eq('household_id', householdId)
      .eq('module_key', key)
    if (error) throw error
  },

  /** Logged-in sessions: your own, or everyone's for the admin. */
  async listDevices(): Promise<DeviceRow[]> {
    const { data, error } = await supabase.rpc('list_devices')
    if (error) throw error
    return data as DeviceRow[]
  },

  async endSession(sessionId: string): Promise<void> {
    const { error } = await supabase.rpc('end_session', { target: sessionId })
    if (error) throw error
  },

  async endUserSessions(userId: string): Promise<void> {
    const { error } = await supabase.rpc('end_user_sessions', { target: userId })
    if (error) throw error
  },

  /** Calls the `admin` Edge Function. Resolves to an error message, or null. */
  /** The public half of the push key, or null until push is set up. */
  async pushKey(): Promise<string | null> {
    const { data, error } = await supabase.functions.invoke('notify', { body: { action: 'key' } })
    if (error) return null
    return (data as { key?: string } | null)?.key ?? null
  },

  /** Turns notifications on for the device in your hand (this login). */
  async savePushSubscription(sub: PushDevice, userAgent: string): Promise<void> {
    const { error } = await supabase.rpc('save_push_subscription', {
      p_endpoint: sub.endpoint,
      p_p256dh: sub.p256dh,
      p_auth: sub.auth,
      p_user_agent: userAgent.slice(0, 400),
    })
    if (error) throw error
  },

  async removePushSubscription(endpoint: string): Promise<void> {
    const { error } = await supabase.from('push_subscriptions').delete().eq('endpoint', endpoint)
    if (error) throw error
  },

  /** Sends a test notification to this device. Returns a problem, or null. */
  async sendTestPush(endpoint: string): Promise<string | null> {
    const { data, error } = await supabase.functions.invoke('notify', { body: { action: 'test', endpoint } })
    if (error) return 'The test could not be sent. Try again in a moment.'
    const sent = (data as { sent?: number } | null)?.sent ?? 0
    return sent > 0 ? null : "This phone isn't set up for notifications yet."
  },

  /** Your notification choices: scope ("groceries") to level. Missing means on. */
  async notificationPrefs(): Promise<Record<string, NotifyLevel>> {
    const { data, error } = await supabase.from('notification_prefs').select('scope, level')
    if (error) throw error
    return Object.fromEntries((data ?? []).map((r: { scope: string; level: NotifyLevel }) => [r.scope, r.level]))
  },

  async setNotificationPref(scope: string, level: NotifyLevel): Promise<void> {
    const { error } = await supabase
      .from('notification_prefs')
      .upsert({ scope, level, updated_at: new Date().toISOString() }, { onConflict: 'user_id,scope' })
    if (error) throw error
  },

  /** When Nest may notify you. Nothing saved yet means the usual 10:00 to midnight. */
  async notificationHours(): Promise<NotifyHours> {
    const { data, error } = await supabase.from('notification_hours').select('starts, ends').maybeSingle()
    if (error) throw error
    return data ? { starts: data.starts, ends: data.ends } : { ...DEFAULT_NOTIFY_HOURS }
  },

  async setNotificationHours(hours: NotifyHours): Promise<void> {
    const { error } = await supabase
      .from('notification_hours')
      .upsert({ ...hours, updated_at: new Date().toISOString() }, { onConflict: 'user_id' })
    if (error) throw error
  },

  /** Tells the notification queue Nest is on your screen, so it doesn't push what you can see. */
  async nestIsOpen(): Promise<void> {
    const { error } = await supabase.rpc('nest_is_open')
    if (error) throw error
  },

  async admin(body: AdminAction): Promise<string | null> {
    const { error } = await supabase.functions.invoke('admin', { body })
    if (!error) return null
    // The function answers { error: "..." } with a friendly message.
    const context = (error as { context?: Response }).context
    try {
      const json = (await context?.json()) as { error?: string } | undefined
      if (json?.error) return json.error
    } catch {
      // fall through
    }
    return error.message
  },
}

export type Api = typeof api
