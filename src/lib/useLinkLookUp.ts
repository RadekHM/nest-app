import { useCallback, useEffect, useRef, useState } from 'react'
import type { LinkInfo } from './api'
import { useReady } from './nest-context'

/**
 * Looks a pasted link up on the server a moment after it's pasted, once per
 * link, for the add boxes in Wishes. `lookUp` gives the same answer again
 * (or waits for it), for a wish added before the shop answered.
 */
export function useLinkLookUp(link: string | null) {
  const { api } = useReady()
  const [pages, setPages] = useState<Record<string, LinkInfo | null>>({})
  const asked = useRef(new Map<string, Promise<LinkInfo | null>>())

  const lookUp = useCallback(
    (url: string) => {
      let answer = asked.current.get(url)
      if (!answer) {
        answer = api.readLink(url).catch(() => null)
        asked.current.set(url, answer)
        void answer.then((info) => setPages((p) => ({ ...p, [url]: info })))
      }
      return answer
    },
    [api],
  )

  useEffect(() => {
    if (!link || asked.current.has(link)) return
    const timer = window.setTimeout(() => void lookUp(link), 300)
    return () => window.clearTimeout(timer)
  }, [link, lookUp])

  const known = link !== null && link in pages
  return {
    /** What the page said, once it answered. */
    info: link && known ? pages[link] : null,
    /** Still waiting for the page. */
    looking: link !== null && !known,
    known,
    lookUp,
  }
}
