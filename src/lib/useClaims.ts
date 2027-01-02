// "I'll get this" claims on wishes, kept on the phone and sent like list
// changes (saved first, then sent in order, kept while there's no signal).
//
// Claims are never live: the database doesn't send them over Realtime, so
// nothing about a surprise can reach the other phone. Instead this fetches
// them when Wishes opens, when the app comes back, when the wishes change
// and now and then while it's open. They change rarely, so that's plenty.
import { useEffect, useMemo } from 'react'
import type { ClaimOp, WishClaim } from './api'
import { readJson } from './live-list'
import { useReady } from './nest-context'
import { writeLocal } from './storage'
import { useSynced, type Store } from './useSynced'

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
  const store = useMemo<Store<WishClaim[], ClaimOp>>(() => {
    // Saved per person, in case two people ever share one phone.
    const cacheKey = `${CACHE_KEY}.${me}`
    const outboxKey = `${OUTBOX_KEY}.${me}`
    return {
      saved: () => readJson<WishClaim[]>(cacheKey, []),
      save: (claims) => writeLocal(cacheKey, JSON.stringify(claims)),
      savedOutbox: () => readJson<ClaimOp[]>(outboxKey, []),
      saveOutbox: (ops) => writeLocal(outboxKey, ops.length ? JSON.stringify(ops) : null),
      fetch: () => api.wishClaims(),
      send: (op) => api.sendClaimOp(op),
      apply: (claims, op) => applyClaimOp(claims, op, me),
      // Nothing arrives live here, so every change is checked with the server.
      needsFetch: () => true,
    }
  }, [api, me])
  const { server, pending, queue, catchUp } = useSynced(store, onRefused)

  // On open, whenever the wishes change, and now and then.
  useEffect(() => {
    void catchUp()
  }, [version, catchUp])
  useEffect(() => {
    const timer = window.setInterval(() => document.visibilityState === 'visible' && void catchUp(), REFRESH_MS)
    return () => window.clearInterval(timer)
  }, [catchUp])

  const byWish = useMemo(() => {
    const shown = pending.reduce((claims, op) => applyClaimOp(claims, op, me), server)
    return new Map(shown.map((c) => [c.item_id, c]))
  }, [server, pending, me])

  return { byWish, send: queue, refresh: () => void catchUp() }
}
