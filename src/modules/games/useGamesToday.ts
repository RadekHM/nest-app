import { useCallback } from 'react'
import { champMoment } from '../../lib/champ'
import { doodleMoment } from '../../lib/games'
import { readJson } from '../../lib/live-list'
import { useReady } from '../../lib/nest-context'
import { writeLocal } from '../../lib/storage'
import { dayOf } from '../../lib/todos'
import { useLatest } from '../../lib/useLatest'
import type { News } from '../../room/types'
import { partnerName } from './nav'

interface Moment {
  line: string
  myTurn: boolean
  done: boolean
}

export interface GamesToday {
  /** Null while we don't know, or when the game is switched off. */
  doodle: Moment | null
  champ: Moment | null
}

const UNKNOWN: GamesToday = { doodle: null, champ: null }
const TODAY_KEY = 'nest.games.today'

interface SavedToday {
  day: string
  me: string
  games: GamesToday
}

/** What's waiting in each game today. */
export function useGamesToday(): GamesToday {
  const { api, data } = useReady()
  const { members } = data
  const me = data.me.id
  const fetch = useCallback(async () => {
    const names = Object.fromEntries(members.map((m) => [m.id, m.display_name]))
    const [doodle, champ] = await Promise.all([
      api.doodleToday().then((t) => doodleMoment(t, me, partnerName(members, me))).catch(() => null),
      api.champToday().then((t) => champMoment(t, me, names)).catch(() => null),
    ])
    // Neither answered, most likely for lack of signal: keep what we knew.
    if (!doodle && !champ) throw new Error('offline')
    writeLocal(TODAY_KEY, JSON.stringify({ day: dayOf(), me, games: { doodle, champ } } satisfies SavedToday))
    return { doodle, champ }
  }, [api, me, members])
  // Starts with what we knew earlier today, so the card doesn't blink.
  const savedToday = () => {
    const last = readJson<SavedToday | null>(TODAY_KEY, null)
    return last?.day === dayOf() && last.me === me ? last.games : UNKNOWN
  }
  return useLatest(savedToday, fetch)
}

/** The TV in the room: a question mark when one of the games waits for me. */
export function useGamesNews(): News {
  const { doodle, champ } = useGamesToday()
  const games = [doodle, champ].filter((g) => g !== null)
  const count = games.filter((g) => g.myTurn).length
  return { count, words: count ? 'your turn' : games.length && games.every((g) => g.done) ? 'played' : undefined }
}
