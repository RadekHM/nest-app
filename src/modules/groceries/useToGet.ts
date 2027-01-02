import { useCallback } from 'react'
import { saved } from '../../lib/live-list'
import { useReady } from '../../lib/nest-context'
import { readLocal } from '../../lib/storage'
import { useLatest } from '../../lib/useLatest'
import type { News } from '../../room/types'

const savedCount = () => {
  const id = readLocal('nest.groceries.list')
  return id ? saved.items(id).filter((i) => i.got < i.quantity).length : null
}

/** How many things are left to get, across all our lists. Null until we know. */
export function useToGet(): number | null {
  const { api } = useReady()
  const fetch = useCallback(async () => {
    const [main, own] = await Promise.all([api.groceryList(), api.shoppingLists()])
    const counts = await api.countsToGet([main.id, ...own.map((l) => l.id)])
    return Object.values(counts).reduce((sum, n) => sum + n, 0)
  }, [api])
  return useLatest<number | null>(savedCount, fetch)
}

/** The basket in the room. */
export function useGroceriesNews(): News {
  const count = useToGet()
  return { count: count ?? 0, words: count === null ? undefined : count ? `${count} to get` : 'all got' }
}
