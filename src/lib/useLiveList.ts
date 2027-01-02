import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { LiveHandle, PresenceEntry } from './api'
import { applySent, fitting, jobFieldsOf, saved, wishFieldsOf, upsertRow, visible, type ItemPatch, type ListItem, type ListOp, type NewItem } from './live-list'
import { useReady } from './nest-context'
import { useSynced, type Store } from './useSynced'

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

  const store = useMemo<Store<ListItem[], ListOp>>(
    () => ({
      saved: () => saved.items(listId),
      save: (rows) => saved.setItems(listId, rows),
      savedOutbox: () => saved.outbox(listId),
      saveOutbox: (ops) => saved.setOutbox(listId, ops),
      fetch: () => api.listItems(listId),
      send: (op) => api.sendListOp(op),
      apply: (rows, op, savedAt) => applySent(rows, op, me, savedAt),
    }),
    [api, listId, me],
  )
  const { server, pending, fetched, keep, queue, catchUp } = useSynced(store, onRefused)
  const [hadSaved] = useState(() => server.length > 0)
  const [live, setLive] = useState(false)
  const [others, setOthers] = useState<PresenceEntry[]>([])
  const handle = useRef<LiveHandle | null>(null)

  // Fetch, listen for live changes, and send anything left from last time.
  useEffect(() => {
    void catchUp()
    handle.current = api.subscribeList(listId, me, {
      onRow: (row) => keep((rows) => upsertRow(rows, row)),
      onRemove: (id) => keep((rows) => rows.filter((r) => r.id !== id)),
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
  }, [api, listId, me, keep, catchUp])

  const items = useMemo(() => visible(server, pending, me), [server, pending, me])

  const add = useCallback(
    (item: Omit<NewItem, 'id' | 'list_id'>) => {
      const id = crypto.randomUUID()
      queue({ kind: 'add', item: { ...fitting(item), id, list_id: listId } })
      return id
    },
    [queue, listId],
  )

  const change = useCallback(
    (id: string, patch: ItemPatch) => {
      queue({ kind: 'change', id, patch: fitting(patch) })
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

  return { items, loaded: fetched || hadSaved, live, waiting: pending.length, others, add, change, remove, finish, restore }
}
