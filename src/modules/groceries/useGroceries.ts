import { useEffect, useState } from 'react'
import type { MemoryRow } from '../../lib/api'
import { useReady } from '../../lib/nest-context'
import { readLocal, writeLocal } from '../../lib/storage'

const LIST_KEY = 'nest.groceries.list'

/**
 * The household's grocery list id. Remembered on the phone, so the list
 * opens straight away (and without signal) after the first time.
 */
export function useGroceryListId(): { id: string | null; failed: boolean } {
  const { api } = useReady()
  const [id, setId] = useState(() => readLocal(LIST_KEY))
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let alive = true
    api.groceryList().then(
      (list) => {
        writeLocal(LIST_KEY, list.id)
        if (alive) setId(list.id)
      },
      () => alive && setFailed(true),
    )
    return () => {
      alive = false
    }
  }, [api])

  return { id, failed: failed && !id }
}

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
