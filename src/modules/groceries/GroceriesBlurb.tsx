import { useEffect, useState } from 'react'
import { saved } from '../../lib/live-list'
import { useReady } from '../../lib/nest-context'
import { readLocal } from '../../lib/storage'

const toGet = (items: { got: number; quantity: number }[]) => items.filter((i) => i.got < i.quantity).length

/** The Home card line: how many things are left to get, across all our lists. */
export function GroceriesBlurb() {
  const { api } = useReady()
  const [count, setCount] = useState<number | null>(() => {
    const id = readLocal('nest.groceries.list')
    return id ? toGet(saved.items(id)) : null
  })

  useEffect(() => {
    let alive = true
    Promise.all([api.groceryList(), api.shoppingLists()])
      .then(([main, own]) => api.countsToGet([main.id, ...own.map((l) => l.id)]))
      .then(
        (counts) => alive && setCount(Object.values(counts).reduce((sum, n) => sum + n, 0)),
        () => {
          // No signal: keep the number from last time.
        },
      )
    return () => {
      alive = false
    }
  }, [api])

  if (count === null) return <>What we need from the shop</>
  if (count === 0) return <>Nothing to buy right now</>
  return <>{count === 1 ? '1 thing to get' : `${count} things to get`}</>
}
