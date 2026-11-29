import { useEffect, useState } from 'react'
import type { WishClaim } from '../../lib/api'
import { readJson, saved, type ListItem } from '../../lib/live-list'
import { useReady } from '../../lib/nest-context'
import { readLocal } from '../../lib/storage'
import { LIST_ID_KEY } from '../../lib/useListId'
import { surprisesInProgress, wishesBlurb } from '../../lib/wishes'

function line(items: ListItem[], claims: WishClaim[], me: string) {
  const open = items.filter((w) => w.done_at === null)
  const ours = open.filter((w) => w.wish_for === null)
  const byWish = new Map(claims.map((c) => [c.item_id, c]))
  return wishesBlurb({
    ours: ours.length,
    mustHave: ours.filter((w) => w.love === 3).length,
    // Only ever counts your own surprises, which only your phone knows about.
    surprises: surprisesInProgress(open, byWish, me),
  })
}

/** The Home card line: "5 for the home, 2 must have · 1 surprise on the way". */
export function WishesBlurb() {
  const { api, data } = useReady()
  const me = data.me.id
  const [text, setText] = useState<string | null>(() => {
    const id = readLocal(LIST_ID_KEY.wishes)
    return id ? line(saved.items(id), readJson<WishClaim[]>(`nest.claims.${me}`, []), me) : null
  })

  useEffect(() => {
    let alive = true
    Promise.all([api.wishList().then((list) => api.listItems(list.id)), api.wishClaims()]).then(
      ([items, claims]) => alive && setText(line(items, claims, me)),
      () => {
        // No signal: keep the line from last time.
      },
    )
    return () => {
      alive = false
    }
  }, [api, me])

  return <>{text ?? 'Gift ideas and dreams'}</>
}
