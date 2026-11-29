import { useEffect, useState } from 'react'
import type { Api } from './api'
import { useReady } from './nest-context'
import { readLocal, writeLocal } from './storage'

export type ListKind = 'groceries' | 'todos' | 'wishes'

/** Where each list's id is remembered on the phone. */
export const LIST_ID_KEY: Record<ListKind, string> = {
  groceries: 'nest.groceries.list',
  todos: 'nest.todos.list',
  wishes: 'nest.wishes.list',
}

export const fetchList = (api: Api, kind: ListKind) =>
  kind === 'groceries' ? api.groceryList() : kind === 'todos' ? api.todoList() : api.wishList()

/**
 * The household's list of this kind. Its id is remembered on the phone, so
 * the list opens straight away (and without signal) after the first time.
 */
export function useListId(kind: ListKind): { id: string | null; failed: boolean } {
  const { api } = useReady()
  const [id, setId] = useState(() => readLocal(LIST_ID_KEY[kind]))
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let alive = true
    fetchList(api, kind).then(
      (list) => {
        writeLocal(LIST_ID_KEY[kind], list.id)
        if (alive) setId(list.id)
      },
      () => alive && setFailed(true),
    )
    return () => {
      alive = false
    }
  }, [api, kind])

  return { id, failed: failed && !id }
}
