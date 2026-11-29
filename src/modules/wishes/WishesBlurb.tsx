import { useEffect, useState } from 'react'
import type { Occasion, WishClaim } from '../../lib/api'
import { readJson, saved, type ListItem } from '../../lib/live-list'
import { useReady } from '../../lib/nest-context'
import { readLocal } from '../../lib/storage'
import { LIST_ID_KEY } from '../../lib/useListId'
import { OCCASIONS_KEY } from '../../lib/useOccasions'
import { soonText, surprisesInProgress, wishesBlurb } from '../../lib/wishes'

function line(items: ListItem[], claims: WishClaim[], occasions: Occasion[], me: string) {
  const open = items.filter((w) => w.done_at === null)
  const ours = open.filter((w) => w.wish_for === null)
  const byWish = new Map(claims.map((c) => [c.item_id, c]))
  return wishesBlurb({
    ours: ours.length,
    mustHave: ours.filter((w) => w.love === 3).length,
    // Only ever counts your own surprises, which only your phone knows about.
    surprises: surprisesInProgress(open, byWish, me),
    soon: soonText(occasions, claims, me, new Date()),
  })
}

/** The Home card line: "5 for the home, 2 must have · Christmas in 12 days, 1 gift ready". */
export function WishesBlurb() {
  const { api, data } = useReady()
  const me = data.me.id
  const [text, setText] = useState<string | null>(() => {
    const id = readLocal(LIST_ID_KEY.wishes)
    return id ? line(saved.items(id), readJson<WishClaim[]>(`nest.claims.${me}`, []), readJson<Occasion[]>(OCCASIONS_KEY, []), me) : null
  })

  useEffect(() => {
    let alive = true
    Promise.all([
      api.wishList().then((list) => api.listItems(list.id)),
      api.wishClaims(),
      api.occasions().catch(() => readJson<Occasion[]>(OCCASIONS_KEY, [])),
    ]).then(
      ([items, claims, occasions]) => alive && setText(line(items, claims, occasions, me)),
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
