import { useEffect, useState } from 'react'
import type { Api, Occasion, WishClaim } from '../../lib/api'
import { giftsBlurb } from '../../lib/gifts'
import { readJson, saved, type ListItem } from '../../lib/live-list'
import { useReady } from '../../lib/nest-context'
import { readLocal } from '../../lib/storage'
import { temuBlurb } from '../../lib/temu'
import { fetchList, LIST_ID_KEY } from '../../lib/useListId'
import { OCCASIONS_KEY } from '../../lib/useOccasions'
import { soonText, surprisesInProgress, wishesBlurb } from '../../lib/wishes'

interface Lists {
  wishes: ListItem[]
  gifts: ListItem[]
  temu: ListItem[]
}

const stillWanted = (items: ListItem[]) => items.filter((i) => i.done_at === null).length

function line({ wishes, gifts, temu }: Lists, claims: WishClaim[], occasions: Occasion[], me: string) {
  const open = wishes.filter((w) => w.done_at === null)
  const ours = open.filter((w) => w.wish_for === null)
  const byWish = new Map(claims.map((c) => [c.item_id, c]))
  const words = wishesBlurb({
    ours: ours.length,
    mustHave: ours.filter((w) => w.love === 3).length,
    // Only ever counts your own surprises, which only your phone knows about.
    surprises: surprisesInProgress(open, byWish, me),
    soon: soonText(occasions, claims, me, new Date()),
  })
  return [words, giftsBlurb(stillWanted(gifts)), temuBlurb(stillWanted(temu))].filter(Boolean).join(' · ')
}

/** A list's items as last seen on this phone. */
function savedItems(kind: 'wishes' | 'gifts' | 'temu'): ListItem[] {
  const id = readLocal(LIST_ID_KEY[kind])
  return id ? saved.items(id) : []
}

/** A list's items from the server; an empty list when it can't be read. */
async function fetchItems(api: Api, kind: 'gifts' | 'temu'): Promise<ListItem[]> {
  try {
    return await api.listItems((await fetchList(api, kind)).id)
  } catch {
    return savedItems(kind)
  }
}

/**
 * The line in Everything: "5 for the home, 2 must have · Christmas in 12 days,
 * 1 gift ready · 3 gifts to buy · 4 for Temu".
 */
export function WishesBlurb() {
  const { api, data } = useReady()
  const me = data.me.id
  const [text, setText] = useState<string | null>(() => {
    if (!readLocal(LIST_ID_KEY.wishes)) return null
    const lists = { wishes: savedItems('wishes'), gifts: savedItems('gifts'), temu: savedItems('temu') }
    return line(lists, readJson<WishClaim[]>(`nest.claims.${me}`, []), readJson<Occasion[]>(OCCASIONS_KEY, []), me)
  })

  useEffect(() => {
    let alive = true
    Promise.all([
      api.wishList().then((list) => api.listItems(list.id)),
      api.wishClaims(),
      api.occasions().catch(() => readJson<Occasion[]>(OCCASIONS_KEY, [])),
      fetchItems(api, 'gifts'),
      fetchItems(api, 'temu'),
    ]).then(
      ([wishes, claims, occasions, gifts, temu]) => alive && setText(line({ wishes, gifts, temu }, claims, occasions, me)),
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
