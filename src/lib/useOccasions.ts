// Birthdays, the anniversary and Christmas for Wishes. They change a few
// times a year, so they're simply fetched when Wishes opens and saved
// straight to the server (with a "no signal" message when that fails),
// and the phone remembers the last list for offline use.
import { useCallback, useEffect, useState } from 'react'
import type { Occasion, OccasionDraft } from './api'
import { readJson } from './live-list'
import { useReady } from './nest-context'
import { writeLocal } from './storage'

export const OCCASIONS_KEY = 'nest.occasions'

export interface Occasions {
  occasions: Occasion[]
  /** Adds one, or changes it when it has an id. Resolves to false when it couldn't be saved. */
  save: (occasion: OccasionDraft & { id?: string }) => Promise<boolean>
  remove: (id: string) => Promise<boolean>
}

export function useOccasions(): Occasions {
  const { api } = useReady()
  const [occasions, setOccasions] = useState<Occasion[]>(() => readJson<Occasion[]>(OCCASIONS_KEY, []))

  const keep = useCallback((update: (list: Occasion[]) => Occasion[]) => {
    setOccasions((list) => {
      const next = update(list)
      writeLocal(OCCASIONS_KEY, JSON.stringify(next))
      return next
    })
  }, [])

  useEffect(() => {
    let alive = true
    api.occasions().then(
      (fresh) => alive && keep(() => fresh),
      () => {
        // No signal: keep the ones from last time.
      },
    )
    return () => {
      alive = false
    }
  }, [api, keep])

  const save = useCallback(
    async (occasion: OccasionDraft & { id?: string }) => {
      try {
        const saved = await api.saveOccasion(occasion)
        keep((list) => [...list.filter((o) => o.id !== saved.id), saved])
        return true
      } catch {
        return false
      }
    },
    [api, keep],
  )

  const remove = useCallback(
    async (id: string) => {
      try {
        await api.removeOccasion(id)
        keep((list) => list.filter((o) => o.id !== id))
        return true
      } catch {
        return false
      }
    },
    [api, keep],
  )

  return { occasions, save, remove }
}
