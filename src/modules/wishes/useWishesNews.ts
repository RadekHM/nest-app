import { useCallback } from 'react'
import type { Occasion } from '../../lib/api'
import { readJson } from '../../lib/live-list'
import { useReady } from '../../lib/nest-context'
import { useLatest } from '../../lib/useLatest'
import { OCCASIONS_KEY } from '../../lib/useOccasions'
import { nextBigDay } from '../../lib/wishes'
import type { News } from '../../room/types'

const savedDays = () => readJson<Occasion[]>(OCCASIONS_KEY, [])
const countdown = (days: Occasion[]) => nextBigDay(days, new Date()) ?? undefined

/**
 * The gifts in the room count down to the next special day. They say nothing
 * about wishes or surprises: the other person may be looking along.
 */
export function useWishesNews(): News {
  const { api } = useReady()
  const fetch = useCallback(() => api.occasions(), [api])
  return { count: 0, words: countdown(useLatest(savedDays, fetch)) }
}
