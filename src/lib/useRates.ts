import { useEffect, useState } from 'react'
import type { Rates } from './api'
import { readJson } from './live-list'
import { useReady } from './nest-context'
import { writeLocal } from './storage'

const RATES_KEY = 'nest.rates'

/** Today's EUR and USD rates in kroner, remembered on the phone for offline use. */
export function useRates(): Rates {
  const { api } = useReady()
  const [rates, setRates] = useState<Rates>(() => readJson<Rates>(RATES_KEY, {}))
  useEffect(() => {
    let alive = true
    api.exchangeRates().then(
      (fresh) => {
        if (!Object.keys(fresh).length) return
        writeLocal(RATES_KEY, JSON.stringify(fresh))
        if (alive) setRates(fresh)
      },
      () => {
        // No signal: keep the rates from last time.
      },
    )
    return () => {
      alive = false
    }
  }, [api])
  return rates
}
