import { useEffect, useState } from 'react'

/**
 * Starts with what this phone saved, then asks the server, and asks again
 * each time the app comes back to the front. Without signal it keeps the
 * last answer. `fetch` must be stable (useCallback).
 */
export function useLatest<T>(saved: () => T, fetch: () => Promise<T>): T {
  const [value, setValue] = useState(saved)
  useEffect(() => {
    let alive = true
    const ask = () =>
      fetch().then(
        (fresh) => alive && setValue(() => fresh),
        () => undefined,
      )
    void ask()
    const onShow = () => {
      if (document.visibilityState === 'visible') void ask()
    }
    document.addEventListener('visibilitychange', onShow)
    return () => {
      alive = false
      document.removeEventListener('visibilitychange', onShow)
    }
  }, [fetch])
  return value
}
