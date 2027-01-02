import { useCallback } from 'react'
import { saved } from '../../lib/live-list'
import { useReady } from '../../lib/nest-context'
import { readLocal } from '../../lib/storage'
import { dayOf, todayCounts } from '../../lib/todos'
import { useLatest } from '../../lib/useLatest'
import { LIST_ID_KEY } from '../../lib/useListId'
import type { News } from '../../room/types'

type Counts = ReturnType<typeof todayCounts>

const savedCounts = () => {
  const id = readLocal(LIST_ID_KEY.todos)
  return id ? todayCounts(saved.items(id), dayOf()) : null
}

/** How many jobs are for today and how many run late. Null until we know. */
export function useTodayCounts(): Counts | null {
  const { api } = useReady()
  const fetch = useCallback(
    () =>
      api
        .todoList()
        .then((list) => api.openItems(list.id))
        .then((items) => todayCounts(items, dayOf())),
    [api],
  )
  return useLatest<Counts | null>(savedCounts, fetch)
}

/** The pinboard in the room: a note for each job that's waiting. */
export function useTodosNews(): News {
  const counts = useTodayCounts()
  if (!counts) return { count: 0 }
  const count = counts.today + counts.late
  return { count, words: counts.late ? `${counts.late} late` : count ? `${count} today` : 'all done' }
}
