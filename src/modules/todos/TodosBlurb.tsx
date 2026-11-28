import { useEffect, useState } from 'react'
import { saved, type ListItem } from '../../lib/live-list'
import { useReady } from '../../lib/nest-context'
import { readLocal } from '../../lib/storage'
import { dayOf, todayBlurb, todayCounts } from '../../lib/todos'
import { LIST_ID_KEY } from '../../lib/useListId'

const line = (items: ListItem[]) => todayBlurb(todayCounts(items, dayOf()))

/** The Home card line: "2 for today", "All done for today", "· 1 running late". */
export function TodosBlurb() {
  const { api } = useReady()
  const [text, setText] = useState<string | null>(() => {
    const id = readLocal(LIST_ID_KEY.todos)
    return id ? line(saved.items(id)) : null
  })

  useEffect(() => {
    let alive = true
    api
      .todoList()
      .then((list) => api.listItems(list.id))
      .then(
        (items) => alive && setText(line(items)),
        () => {
          // No signal: keep the line from last time.
        },
      )
    return () => {
      alive = false
    }
  }, [api])

  return <>{text ?? 'Jobs around the house'}</>
}
