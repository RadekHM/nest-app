import { useCallback, useEffect, useState } from 'react'
import type { ListRow, MemoryRow } from '../../lib/api'
import { readJson } from '../../lib/live-list'
import { useReady } from '../../lib/nest-context'
import { readLocal, writeLocal } from '../../lib/storage'
import { useListId } from '../../lib/useListId'

/** The household's grocery list id. */
export const useGroceryListId = () => useListId('groceries')

const MEMORY_KEY = 'nest.groceries.memory'

/**
 * Everything we've added before, most often first. Refreshed after each add,
 * and kept on the phone so suggestions and shop sections work without signal.
 */
export function useGroceryMemory(): { memory: MemoryRow[]; refresh: () => void } {
  const { api } = useReady()
  const [memory, setMemory] = useState<MemoryRow[]>(() => readJson<MemoryRow[]>(MEMORY_KEY, []))
  const [round, setRound] = useState(0)

  useEffect(() => {
    let alive = true
    api.groceryMemory().then(
      (rows) => {
        writeLocal(MEMORY_KEY, JSON.stringify(rows))
        if (alive) setMemory(rows)
      },
      () => {
        // No signal: suggest from last time.
      },
    )
    return () => {
      alive = false
    }
  }, [api, round])

  return { memory, refresh: () => setRound((r) => r + 1) }
}

const SHOPPING_LISTS_KEY = 'nest.groceries.shopping'
const CURRENT_KEY = 'nest.groceries.current'

export interface ShoppingLists {
  /** Our own lists, after the main one. Remembered on the phone for offline. */
  lists: ListRow[]
  /** Things still to get on each list, as last fetched. */
  counts: Record<string, number>
  /** The list being shown: null means the main grocery list. */
  current: string | null
  show: (id: string | null) => void
  create: (name: string) => Promise<string | null>
  rename: (id: string, name: string) => Promise<boolean>
  /** Puts a list away, or brings it back for Undo. */
  archive: (id: string, archived: boolean) => Promise<boolean>
}

/** The extra shopping lists next to the main grocery list, and which one is open. */
export function useShoppingLists(mainId: string | null): ShoppingLists {
  const { api, data } = useReady()
  const [lists, setLists] = useState<ListRow[]>(() => readJson<ListRow[]>(SHOPPING_LISTS_KEY, []))
  const [counts, setCounts] = useState<Record<string, number>>({})
  const [current, setCurrent] = useState<string | null>(() => readLocal(CURRENT_KEY))
  const [round, setRound] = useState(0)

  const keep = useCallback((next: ListRow[]) => {
    writeLocal(SHOPPING_LISTS_KEY, JSON.stringify(next))
    setLists(next)
  }, [])

  useEffect(() => {
    let alive = true
    api
      .shoppingLists()
      .then(async (rows) => {
        if (!alive) return
        keep(rows)
        const ids = [...(mainId ? [mainId] : []), ...rows.map((r) => r.id)]
        if (ids.length) {
          const next = await api.countsToGet(ids)
          if (alive) setCounts(next)
        }
      })
      .catch(() => {
        // No signal: keep the lists from last time.
      })
    return () => {
      alive = false
    }
  }, [api, mainId, keep, round])

  const show = useCallback((id: string | null) => {
    writeLocal(CURRENT_KEY, id)
    setCurrent(id)
  }, [])

  const create = async (name: string) => {
    const id = crypto.randomUUID()
    try {
      await api.createShoppingList(data.household.id, id, name, lists.length + 1)
    } catch {
      return null
    }
    keep([...lists, { id, name }])
    show(id)
    return id
  }

  const rename = async (id: string, name: string) => {
    try {
      await api.renameList(id, name)
    } catch {
      return false
    }
    keep(lists.map((l) => (l.id === id ? { ...l, name } : l)))
    return true
  }

  const archive = async (id: string, archived: boolean) => {
    try {
      await api.archiveList(id, archived)
    } catch {
      return false
    }
    if (archived) {
      keep(lists.filter((l) => l.id !== id))
      if (current === id) show(null)
    } else {
      setRound((r) => r + 1)
      show(id)
    }
    return true
  }

  // A list removed on the other phone (or never fetched) falls back to the main one.
  const open = current && lists.some((l) => l.id === current) ? current : null
  return { lists, counts, current: open, show, create, rename, archive }
}
