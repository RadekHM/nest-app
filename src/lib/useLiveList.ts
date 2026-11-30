import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { LiveHandle, PresenceEntry } from './api'
import { applyOp, flush, jobFieldsOf, saved, wishFieldsOf, upsertRow, visible, type ItemPatch, type ListItem, type ListOp, type NewItem } from './live-list'
import { useReady } from './nest-context'

const RETRY_MS = 20_000

export interface LiveList {
  /** What to show: the server's rows with our waiting changes on top. */
  items: ListItem[]
  /** True once the list has been fetched (or read from the phone) at least once. */
  loaded: boolean
  /** True while live updates are coming in. */
  live: boolean
  /** Changes saved on this phone that haven't reached the server yet. */
  waiting: number
  /** Everyone else who has this list open right now. */
  others: PresenceEntry[]
  add: (item: Omit<NewItem, 'id' | 'list_id'>) => string
  change: (id: string, patch: ItemPatch) => void
  remove: (id: string) => void
  finish: () => void
  /** Undo: puts items back exactly as they were. */
  restore: (before: ListItem[]) => void
}

/**
 * One list, kept in step with the other phones and safe to use offline.
 * `onRefused` hears about changes the server turned down (rare: e.g. an item
 * someone else removed in the meantime).
 */
export function useLiveList(listId: string, onRefused?: (ops: ListOp[]) => void): LiveList {
  const { api, data } = useReady()
  const me = data.me.id

  const [server, setServer] = useState<ListItem[]>(() => saved.items(listId))
  const [pending, setPending] = useState<ListOp[]>(() => saved.outbox(listId))
  const [loaded, setLoaded] = useState(() => saved.items(listId).length > 0)
  const [live, setLive] = useState(false)
  const [others, setOthers] = useState<PresenceEntry[]>([])

  const pendingRef = useRef(pending)
  const flushing = useRef(false)
  /** False until the list has been fetched in this visit (no signal so far). */
  const fresh = useRef(false)
  const handle = useRef<LiveHandle | null>(null)
  const refusedRef = useRef(onRefused)
  useEffect(() => {
    refusedRef.current = onRefused
  }, [onRefused])

  const keepServer = useCallback(
    (update: (rows: ListItem[]) => ListItem[]) =>
      setServer((rows) => {
        const next = update(rows)
        saved.setItems(listId, next)
        return next
      }),
    [listId],
  )

  const keepPending = useCallback(
    (ops: ListOp[]) => {
      pendingRef.current = ops
      saved.setOutbox(listId, ops)
      setPending(ops)
    },
    [listId],
  )

  const refetch = useCallback(async () => {
    try {
      const rows = await api.listItems(listId)
      keepServer(() => rows)
      setLoaded(true)
      fresh.current = true
    } catch {
      // No signal: keep showing what the phone has.
    }
  }, [api, listId, keepServer])

  const sync = useCallback(async () => {
    if (flushing.current) return
    flushing.current = true
    try {
      for (;;) {
        const batch = pendingRef.current
        if (!batch.length) return
        const { waiting, refused } = await flush(batch, async (op) => {
          await api.sendListOp(op)
          // Count it as done straight away; the live update confirms it.
          keepServer((rows) => applyOp(rows, op, me))
        })
        const addedMeanwhile = pendingRef.current.slice(batch.length)
        keepPending([...waiting, ...addedMeanwhile])
        if (refused.length) {
          refusedRef.current?.(refused)
          void refetch()
        }
        if (waiting.length) return
      }
    } finally {
      flushing.current = false
    }
  }, [api, me, keepServer, keepPending, refetch])

  const queue = useCallback(
    (op: ListOp) => {
      keepPending([...pendingRef.current, op])
      void sync()
    },
    [keepPending, sync],
  )

  // Fetch, listen for live changes, and send anything left from last time.
  useEffect(() => {
    const catchUp = () => refetch().then(() => sync())
    void catchUp()
    handle.current = api.subscribeList(listId, me, {
      onRow: (row) => keepServer((rows) => upsertRow(rows, row)),
      onRemove: (id) => keepServer((rows) => rows.filter((r) => r.id !== id)),
      onPresence: (entries) => setOthers(entries.filter((e, i, all) => e.user_id !== me && all.findIndex((x) => x.user_id === e.user_id) === i)),
      onStatus: (isLive) => {
        setLive(isLive)
        // Back online: catch up on anything missed, then send what's waiting.
        if (isLive) void catchUp()
      },
    })
    return () => {
      handle.current?.stop()
      handle.current = null
    }
  }, [api, listId, me, keepServer, refetch, sync])

  // Try again when the signal or the app comes back, and now and then.
  // Opened without signal, it also fetches the list once it can.
  useEffect(() => {
    const retry = () => {
      if (document.visibilityState !== 'visible') return
      void (fresh.current ? sync() : refetch().then(() => sync()))
    }
    window.addEventListener('online', retry)
    document.addEventListener('visibilitychange', retry)
    const timer = window.setInterval(() => (pendingRef.current.length || !fresh.current) && retry(), RETRY_MS)
    return () => {
      window.removeEventListener('online', retry)
      document.removeEventListener('visibilitychange', retry)
      window.clearInterval(timer)
    }
  }, [sync, refetch])

  const items = useMemo(() => visible(server, pending, me), [server, pending, me])

  const add = useCallback(
    (item: Omit<NewItem, 'id' | 'list_id'>) => {
      const id = crypto.randomUUID()
      queue({ kind: 'add', item: { ...item, id, list_id: listId } })
      return id
    },
    [queue, listId],
  )

  const change = useCallback(
    (id: string, patch: ItemPatch) => {
      queue({ kind: 'change', id, patch })
      if (patch.got !== undefined) handle.current?.announce(new Date().toISOString())
    },
    [queue],
  )

  const remove = useCallback((id: string) => queue({ kind: 'remove', id }), [queue])
  const finish = useCallback(() => queue({ kind: 'finish', list_id: listId }), [queue, listId])

  // An "add" is skipped if the item is still there (here and on the server),
  // and the "change" then sets it back. So this works whether Undo is putting
  // back a removed item or reverting one that changed.
  const restore = useCallback(
    (before: ListItem[]) => {
      for (const item of before) {
        const { id, list_id, name, quantity, got, unit, note, section, added_by, created_at } = item
        const job = jobFieldsOf(item)
        const wish = wishFieldsOf(item)
        const { wish_for: _for, secret_from: _secret, ...changeable } = wish
        queue({ kind: 'add', item: { id, list_id, name, quantity, got, unit, note, section, added_by, created_at, ...job, ...wish } })
        queue({ kind: 'change', id, patch: { name, quantity, got, unit, note, section, ...job, ...changeable } })
      }
    },
    [queue],
  )

  return { items, loaded, live, waiting: pending.length, others, add, change, remove, finish, restore }
}
