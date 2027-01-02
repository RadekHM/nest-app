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

/** Puts a row from the server (a fetch or a live event) in place. */
export function upsertRow(items: ListItem[], row: ListItem): ListItem[] {
  const at = items.findIndex((i) => i.id === row.id)
  if (at === -1) return [...items, row]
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

/**
 * Sends waiting changes in order until one can't go for lack of signal.
 * Returns what is still waiting and what the server refused.
 */
export async function flush<Op = ListOp>(
  ops: Op[],
  send: (op: Op) => Promise<void>,
): Promise<{ waiting: Op[]; refused: Op[] }> {
  const refused: Op[] = []
  for (let i = 0; i < ops.length; i++) {
    try {
      await send(ops[i])
    } catch (e) {
      if (e instanceof SendError && !e.offline) refused.push(ops[i])
      else return { waiting: ops.slice(i), refused }
    }
  }
  return { waiting: [], refused }
}
