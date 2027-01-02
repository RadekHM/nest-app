import { useCallback, useEffect, useRef, useState } from 'react'
import type { Api } from './api'
import type { CoinJar } from './coins'
import { oneAtATime } from './one-at-a-time'
import { readJson } from './live-list'
import { writeLocal } from './storage'

const JAR_KEY = 'nest.coins'
/** Coins that land this close together show as one "+12". */
const POP_MS = 2200

export interface Pop {
  id: number
  coins: number
}

/**
 * Our coin jar, live from both phones and kept on this one for when there's
 * no signal. `pop` is set for a moment when I (or the two of us together)
 * earn something.
 */
export function useCoins(api: Api, me: string): { jar: CoinJar | null; pop: Pop | null } {
  const [jar, setJar] = useState<CoinJar | null>(() => readJson<CoinJar | null>(JAR_KEY, null))
  const [pop, setPop] = useState<Pop | null>(null)
  const timer = useRef<number | undefined>(undefined)

  const fetchJar = useCallback(
    () =>
      api.coinJar().then(
        (fresh) => {
          setJar(fresh)
          writeLocal(JAR_KEY, JSON.stringify(fresh))
        },
        () => {
          // No signal: keep the jar from last time.
        },
      ),
    [api],
  )

  useEffect(() => {
    void fetchJar()
    const refetch = oneAtATime(fetchJar)
    const stop = api.subscribeCoins({
      onEarned: (entry) => {
        refetch()
        // What the shop gives back isn't earned.
        if (entry.coins <= 0 || entry.reason.startsWith('shop.') || (entry.person !== null && entry.person !== me)) return
        setPop((p) => ({ id: entry.id, coins: (p?.coins ?? 0) + entry.coins }))
        window.clearTimeout(timer.current)
        timer.current = window.setTimeout(() => setPop(null), POP_MS)
      },
      onChange: refetch,
    })
    const onShow = () => {
      if (document.visibilityState === 'visible') void fetchJar()
    }
    document.addEventListener('visibilitychange', onShow)
    return () => {
      stop()
      document.removeEventListener('visibilitychange', onShow)
      window.clearTimeout(timer.current)
    }
  }, [api, me, fetchJar])

  return { jar, pop }
}
