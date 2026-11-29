// "I'll get this" claims on wishes, kept on the phone and sent like list
// changes (saved first, then sent in order, kept while there's no signal).
//
// Claims are never live: the database doesn't send them over Realtime, so
// nothing about a surprise can reach the other phone. Instead this fetches
// them when Wishes opens, when the app comes back, when the wishes change
// and now and then while it's open. They change rarely, so that's plenty.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ClaimOp, WishClaim } from './api'
import { flush, readJson } from './live-list'
import { useReady } from './nest-context'
import { writeLocal } from './storage'

const REFRESH_MS = 60_000
const OUTBOX_KEY = 'nest.claims.outbox'
const CACHE_KEY = 'nest.claims'

/** What the phone shows straight away for one change, before the server answers. */
export function applyClaimOp(claims: WishClaim[], op: ClaimOp, me: string, now = new Date().toISOString()): WishClaim[] {
  const others = claims.filter((c) => c.item_id !== op.item_id)
  const current = claims.find((c) => c.item_id === op.item_id)
  switch (op.kind) {
    case 'claim':
      if (current) return claims
      return [...claims, { item_id: op.item_id, claimed_by: me, state: 'claimed', was_secret: false, given_at: null, created_at: now, occasion_id: null }]
    case 'state':
      return current ? [...others, { ...current, state: op.state }] : claims
    case 'drop':
      return others
    case 'give':
      return current ? [...others, { ...current, state: 'given', given_at: now }] : claims
    case 'ungive':
      return current ? [...others, { ...current, state: 'bought', given_at: null }] : claims
    case 'occasion':
      return current ? [...others, { ...current, occasion_id: op.occasion_id }] : claims
  }
}

export interface Claims {
  /** By wish id. */
  byWish: ReadonlyMap<string, WishClaim>
  send: (op: ClaimOp) => void
  /** Fetch again, e.g. after a wish changed on the other phone. */
  refresh: () => void
}

/**
 * The claims this person may see. `version` is anything that changes when
 * the wishes do (their count and newest update), to fetch again then.
 */
export function useClaims(version: string, onRefused?: (ops: ClaimOp[]) => void): Claims {
  const { api, data } = useReady()
  const me = data.me.id
  // Saved per person, in case two people ever share one phone.
  const cacheKey = `${CACHE_KEY}.${me}`
  const outboxKey = `${OUTBOX_KEY}.${me}`

  const [server, setServer] = useState<WishClaim[]>(() => readJson<WishClaim[]>(cacheKey, []))
  const [pending, setPending] = useState<ClaimOp[]>(() => readJson<ClaimOp[]>(outboxKey, []))
  const pendingRef = useRef(pending)
  const flushing = useRef(false)
  const refusedRef = useRef(onRefused)
  useEffect(() => {
    refusedRef.current = onRefused
  }, [onRefused])

  const keepServer = useCallback(
    (update: (rows: WishClaim[]) => WishClaim[]) =>
      setServer((rows) => {
        const next = update(rows)
        writeLocal(cacheKey, JSON.stringify(next))
        return next
      }),
    [cacheKey],
  )

  const keepPending = useCallback(
    (ops: ClaimOp[]) => {
      pendingRef.current = ops
      writeLocal(outboxKey, ops.length ? JSON.stringify(ops) : null)
      setPending(ops)
    },
    [outboxKey],
  )

  const refetch = useCallback(async () => {
    try {
      const rows = await api.wishClaims()
      keepServer(() => rows)
    } catch {
      // No signal: keep showing what the phone has.
    }
  }, [api, keepServer])

  const sync = useCallback(async () => {
    if (flushing.current) return
    flushing.current = true
    try {
      const batch = pendingRef.current
      if (!batch.length) return
      const { waiting, refused } = await flush(batch, async (op) => {
        await api.sendClaimOp(op)
        // Count it as done straight away; the next fetch confirms it.
        keepServer((rows) => applyClaimOp(rows, op, me))
      })
      keepPending([...waiting, ...pendingRef.current.slice(batch.length)])
      if (refused.length) refusedRef.current?.(refused)
      if (waiting.length < batch.length) await refetch()
    } finally {
      flushing.current = false
    }
  }, [api, me, keepServer, keepPending, refetch])

  // On open and whenever the wishes change: send what's waiting, then fetch.
  useEffect(() => {
    void sync().then(refetch)
  }, [version, sync, refetch])

  useEffect(() => {
    const again = () => {
      if (document.visibilityState === 'visible') void sync().then(refetch)
    }
    window.addEventListener('online', again)
    document.addEventListener('visibilitychange', again)
    const timer = window.setInterval(again, REFRESH_MS)
    return () => {
      window.removeEventListener('online', again)
      document.removeEventListener('visibilitychange', again)
      window.clearInterval(timer)
    }
  }, [sync, refetch])

  const send = useCallback(
    (op: ClaimOp) => {
      keepPending([...pendingRef.current, op])
      void sync()
    },
    [keepPending, sync],
  )

  const byWish = useMemo(() => {
    const shown = pending.reduce((claims, op) => applyClaimOp(claims, op, me), server)
    return new Map(shown.map((c) => [c.item_id, c]))
  }, [server, pending, me])

  return { byWish, send, refresh: () => void refetch() }
}
