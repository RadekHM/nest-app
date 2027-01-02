// A list that stays in step on every phone, and keeps working without signal.
//
// What the phone shows = the last rows the server sent, with any changes
// still waiting in the outbox applied on top. Changes go to the outbox
// first (saved on the phone), then to the server in order. A change that
// can't be sent for lack of signal waits; one the server refuses is dropped.
// Ids are made on the phone, so sending an "add" twice does no harm.
import type { Section } from './groceries'
import { readLocal, writeLocal } from './storage'

export type RepeatUnit = 'day' | 'week' | 'month'

/** Used by To-dos only; grocery items leave them empty. */
export interface JobFields {
  /** 'YYYY-MM-DD', or null for Someday. */
  due_on: string | null
  /** Who it's for, or null for either of us. */
  assigned_to: string | null
  repeat_every: number | null
  repeat_unit: RepeatUnit | null
  take_turns: boolean
  /** A repeating job only moves its day when it's ticked; this says it was done, not just moved. */
  last_done_at: string | null
}

export const NO_JOB_FIELDS: JobFields = {
  due_on: null,
  assigned_to: null,
  repeat_every: null,
  repeat_unit: null,
  take_turns: false,
  last_done_at: null,
}

/**
 * The job columns of an item, filled in for a grocery item (or an old row
 * saved on the phone before To-dos existed).
 */
export function jobFieldsOf(item: Partial<JobFields>): JobFields {
  return {
    due_on: item.due_on ?? null,
    assigned_to: item.assigned_to ?? null,
    repeat_every: item.repeat_every ?? null,
    repeat_unit: item.repeat_unit ?? null,
    take_turns: item.take_turns ?? false,
    last_done_at: item.last_done_at ?? null,
  }
}

export type Currency = 'NOK' | 'EUR' | 'USD'

/** Used by Wishes, Temu and Gifts only; groceries and jobs leave them empty. */
export interface WishFields {
  /** Whose shelf it's on, or null for Ours. */
  wish_for: string | null
  /** Set on a secret gift idea: who it's hidden from. Never changed by the app. */
  secret_from: string | null
  link: string | null
  image_url: string | null
  price: number | null
  currency: Currency | null
  /** Priority: 3 must have, 2 want, 1 nice to have. */
  love: number | null
  /** Order inside a priority group, smallest first. */
  rank: number | null
  /** Temu list: Temu's own number for the item, to spot it being added twice. */
  temu_id: string | null
  /** Gifts list: who it's for, as typed ("Mum"). */
  gift_for: string | null
  /** Gifts list: the occasion it's for, if any. */
  occasion_id: string | null
}

export const NO_WISH_FIELDS: WishFields = {
  wish_for: null,
  secret_from: null,
  link: null,
  image_url: null,
  price: null,
  currency: null,
  love: null,
  rank: null,
  temu_id: null,
  gift_for: null,
  occasion_id: null,
}

/** The wish columns of an item, filled in for an older row saved on the phone. */
export function wishFieldsOf(item: Partial<WishFields>): WishFields {
  return {
    wish_for: item.wish_for ?? null,
    secret_from: item.secret_from ?? null,
    link: item.link ?? null,
    image_url: item.image_url ?? null,
    // Postgres numeric can arrive as text; the phone always keeps a number.
    price: item.price === null || item.price === undefined ? null : Number(item.price),
    currency: item.currency ?? null,
    love: item.love ?? null,
    rank: item.rank ?? null,
    temu_id: item.temu_id ?? null,
    gift_for: item.gift_for ?? null,
    occasion_id: item.occasion_id ?? null,
  }
}

/** The wish columns that can change after a wish is added. */
export type WishPatch = Partial<Omit<WishFields, 'wish_for' | 'secret_from'>>

export interface ListItem extends JobFields, WishFields {
  id: string
  list_id: string
  name: string
  quantity: number
  got: number
  unit: string | null
  note: string | null
  section: Section
  added_by: string | null
  done_at: string | null
  done_by: string | null
  created_at: string
  updated_at: string
}

export type ItemPatch = Partial<Pick<ListItem, 'name' | 'quantity' | 'got' | 'unit' | 'note' | 'section'> & JobFields> & WishPatch

/** A new item, or (for Undo) one put back exactly as it was. */
export type NewItem = Pick<ListItem, 'id' | 'list_id' | 'name' | 'quantity' | 'unit' | 'note' | 'section'> &
  Partial<Pick<ListItem, 'got' | 'added_by' | 'created_at'> & JobFields & WishFields>

export type ListOp =
  | { kind: 'add'; item: NewItem }
  | { kind: 'change'; id: string; patch: ItemPatch }
  | { kind: 'remove'; id: string }
  | { kind: 'finish'; list_id: string }

const NAME_MAX = 80
const NOTE_MAX = 200

/** Cuts a name or note to what the database takes, so a long one isn't refused. */
export function fitting<T extends { name?: string; note?: string | null }>(fields: T): T {
  // By whole characters: cutting an emoji in half makes the text unreadable.
  const cut = (text: string, max: number) => (text.length <= max ? text : Array.from(text).slice(0, max).join('').trimEnd())
  return {
    ...fields,
    ...(fields.name !== undefined && { name: cut(fields.name.trim(), NAME_MAX) }),
    ...(fields.note && { note: cut(fields.note, NOTE_MAX) }),
  }
}

/** Why a send failed: `offline` waits and tries again, anything else is dropped. */
export class SendError extends Error {
  readonly offline: boolean
  constructor(message: string, offline: boolean) {
    super(message)
    this.offline = offline
  }
}

/** Keeps got within quantity and done_at in step, as the database does. */
function settle(item: ListItem, me: string | null, now: string): ListItem {
  const got = Math.min(item.got, item.quantity)
  const done = got >= item.quantity
  return {
    ...item,
    got,
    done_at: done ? (item.done_at ?? now) : null,
    done_by: done ? (item.done_by ?? me) : null,
  }
}

/** What the phone shows straight away for one change, before the server answers. */
export function applyOp(items: ListItem[], op: ListOp, me: string | null, now = new Date().toISOString()): ListItem[] {
  switch (op.kind) {
    case 'add':
      if (items.some((i) => i.id === op.item.id)) return items
      return [
        ...items,
        settle(
          {
            ...NO_JOB_FIELDS,
            ...NO_WISH_FIELDS,
            ...op.item,
            got: op.item.got ?? 0,
            added_by: op.item.added_by ?? me,
            created_at: op.item.created_at ?? now,
            done_at: null,
            done_by: null,
            updated_at: now,
          },
          me,
          now,
        ),
      ]
    case 'change':
      return items.map((i) => (i.id === op.id ? settle({ ...i, ...op.patch, updated_at: now }, me, now) : i))
    case 'remove':
      return items.filter((i) => i.id !== op.id)
    case 'finish':
      return items
        .filter((i) => i.list_id !== op.list_id || i.got < i.quantity)
        .map((i) => (i.list_id === op.list_id && i.got > 0 ? { ...i, quantity: i.quantity - i.got, got: 0 } : i))
  }
}

/** The server's rows with the waiting changes applied on top. */
export function visible(server: ListItem[], pending: ListOp[], me: string | null): ListItem[] {
  return pending.reduce((items, op) => applyOp(items, op, me), server)
}

/** True when `a` is an earlier moment than `b`, however each is written. */
export const isBefore = (a: string, b: string) => Date.parse(a) < Date.parse(b)

/** Stands in for "don't know": anything the server says is newer. */
export const LONG_AGO = '1970-01-01T00:00:00Z'

/**
 * The server's rows after it accepted one of our changes. `savedAt` is the
 * server's own time for it. Rows never get the phone's time here, so a live
 * update that's older than what we have can be recognised, whatever this
 * phone's clock says.
 */
export function applySent(items: ListItem[], op: ListOp, me: string | null, savedAt?: string): ListItem[] {
  const had = new Map(items.map((i) => [i.id, i.updated_at]))
  const at = op.kind === 'change' ? had.get(op.id) : undefined
  // The live update was quicker, and may hold something newer still.
  if (savedAt && at && !isBefore(at, savedAt)) return items
  return applyOp(items, op, me).map((i) => ({
    ...i,
    updated_at: (op.kind === 'change' && op.id === i.id && savedAt) || (had.get(i.id) ?? LONG_AGO),
  }))
}

/**
 * Puts a live row from the server in place, unless what we have is newer:
 * after three quick ticks, the news of the first one arrives last.
 */
export function upsertRow(items: ListItem[], row: ListItem): ListItem[] {
  const at = items.findIndex((i) => i.id === row.id)
  if (at === -1) return [...items, row]
  if (isBefore(row.updated_at, items[at].updated_at)) return items
  const next = items.slice()
  next[at] = row
  return next
}

// ---- Saved on the phone

const outboxKey = (listId: string) => `nest.outbox.${listId}`
const cacheKey = (listId: string) => `nest.list.${listId}`

export function readJson<T>(key: string, fallback: T): T {
  const raw = readLocal(key)
  if (!raw) return fallback
  try {
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

export const saved = {
  outbox: (listId: string) => readJson<ListOp[]>(outboxKey(listId), []),
  setOutbox: (listId: string, ops: ListOp[]) => writeLocal(outboxKey(listId), ops.length ? JSON.stringify(ops) : null),
  items: (listId: string) => readJson<ListItem[]>(cacheKey(listId), []),
  setItems: (listId: string, items: ListItem[]) => writeLocal(cacheKey(listId), JSON.stringify(items)),
}
