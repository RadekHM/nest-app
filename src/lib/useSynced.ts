import { useCallback, useEffect, useRef, useState } from 'react'
import { SendError } from './live-list'

const RETRY_MS = 20_000

/** Where one list (or book, or set of claims) lives on this phone and on the server. */
export interface Store<T, Op> {
  saved: () => T
  save: (rows: T) => void
  savedOutbox: () => Op[]
  saveOutbox: (ops: Op[]) => void
  fetch: () => Promise<T>
  /** Sends one change. May answer with when the server saved it. */
  send: (op: Op) => Promise<string | void>
  /** The server's rows after a change it has accepted. */
  apply: (rows: T, op: Op, savedAt?: string) => T
  /** Changes whose result only a fresh fetch can show. */
  needsFetch?: (op: Op) => boolean
}

export interface Synced<T, Op> {
  /** What the server has, as far as this phone knows. */
  server: T
  /** Changes made here that the server doesn't have yet, oldest first. */
  pending: Op[]
  /** True once the rows were fetched during this visit. */
  fetched: boolean
  /** Keeps a change that came in live. */
  keep: (change: (rows: T) => T) => void
  /** Saves a change on the phone and sends it as soon as it can. */
  queue: (op: Op) => void
  /** Fetches what we missed and sends what's waiting. */
  catchUp: () => Promise<void>
}

/**
 * Keeps a copy of the server's rows on the phone, with an outbox for our own
 * changes: saved first, sent in order, kept while there's no signal. It
 * catches up when the app or the signal comes back. `store` must be stable
 * (useMemo). `onRefused` hears about changes the server turned down.
 */
export function useSynced<T, Op>(store: Store<T, Op>, onRefused?: (ops: Op[]) => void): Synced<T, Op> {
  const [server, setServer] = useState<T>(store.saved)
  const [pending, setPending] = useState<Op[]>(store.savedOutbox)
  const [fetched, setFetched] = useState(false)

  const pendingRef = useRef(pending)
  const fetchedRef = useRef(false)
  const sending = useRef(false)
  // Fetches under way, each with the changes that happened since it was asked.
  const asked = useRef(new Set<((rows: T) => T)[]>())
  const turns = useRef({ last: 0, shown: 0 })
  const refusedRef = useRef(onRefused)
  useEffect(() => {
    refusedRef.current = onRefused
  }, [onRefused])

  const put = useCallback(
    (change: (rows: T) => T) =>
      setServer((rows) => {
        const next = change(rows)
        store.save(next)
        return next
      }),
    [store],
  )

  const keep = useCallback(
    (change: (rows: T) => T) => {
      for (const missed of asked.current) missed.push(change)
      put(change)
    },
    [put],
  )

  const keepPending = useCallback(
    (ops: Op[]) => {
      pendingRef.current = ops
      store.saveOutbox(ops)
      setPending(ops)
    },
    [store],
  )

  /**
   * An answer takes a moment, and what was sent or came in live meanwhile may
   * not be in it: those changes go on top, so nothing just ticked unticks
   * itself. An answer that a newer one has overtaken is dropped.
   */
  const refetch = useCallback(async () => {
    const turn = ++turns.current.last
    const missed: ((rows: T) => T)[] = []
    asked.current.add(missed)
    try {
      const rows = await store.fetch()
      if (turn < turns.current.shown) return
      turns.current.shown = turn
      put(() => missed.reduce<T>((all, change) => change(all), rows))
      fetchedRef.current = true
      setFetched(true)
    } catch {
      // No signal: keep showing what the phone has.
    } finally {
      asked.current.delete(missed)
    }
  }, [store, put])

  const sync = useCallback(async () => {
    if (sending.current) return
    sending.current = true
    const refused: Op[] = []
    let fetchAfter = false
    try {
      while (pendingRef.current.length) {
        const op = pendingRef.current[0]
        try {
          const savedAt = (await store.send(op)) ?? undefined
          // Count it as done straight away; a live update or fetch confirms it.
          keep((rows) => store.apply(rows, op, savedAt))
          fetchAfter ||= store.needsFetch?.(op) ?? false
        } catch (e) {
          if (!(e instanceof SendError) || e.offline) return
          refused.push(op)
        }
        // One at a time, so closing the app halfway never sends one twice.
        keepPending(pendingRef.current.slice(1))
      }
    } finally {
      sending.current = false
      if (refused.length) refusedRef.current?.(refused)
      if (refused.length || fetchAfter) void refetch()
    }
  }, [store, keep, keepPending, refetch])

  const catchUp = useCallback(async () => {
    await Promise.all([refetch(), sync()])
  }, [refetch, sync])

  const queue = useCallback(
    (op: Op) => {
      keepPending([...pendingRef.current, op])
      void sync()
    },
    [keepPending, sync],
  )

  // Catch up when the signal or the app comes back, and try again now and then.
  useEffect(() => {
    const again = () => {
      if (document.visibilityState === 'visible') void catchUp()
    }
    window.addEventListener('online', again)
    document.addEventListener('visibilitychange', again)
    const timer = window.setInterval(() => (pendingRef.current.length || !fetchedRef.current) && again(), RETRY_MS)
    return () => {
      window.removeEventListener('online', again)
      document.removeEventListener('visibilitychange', again)
      window.clearInterval(timer)
    }
  }, [catchUp])

  return { server, pending, fetched, keep, queue, catchUp }
}
