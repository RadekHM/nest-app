import { useEffect, useState } from 'react'
import type { MemoryRow } from '../../lib/api'
import { useReady } from '../../lib/nest-context'
import { useListId } from '../../lib/useListId'

/** The household's grocery list id. */
export const useGroceryListId = () => useListId('groceries')

/** Everything we've added before, most often first. Refreshed after each add. */
export function useGroceryMemory(): { memory: MemoryRow[]; refresh: () => void } {
  const { api } = useReady()
  const [memory, setMemory] = useState<MemoryRow[]>([])
  const [round, setRound] = useState(0)

  useEffect(() => {
    let alive = true
    api.groceryMemory().then(
      (rows) => alive && setMemory(rows),
      () => {
        // Suggestions are a nice extra; without signal we simply show none.
      },
    )
    return () => {
      alive = false
    }
  }, [api, round])

  return { memory, refresh: () => setRound((r) => r + 1) }
}
