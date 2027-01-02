import { useCallback } from 'react'
import { useReady } from '../../lib/nest-context'
import { bookOrder, savedBook } from '../../lib/recipe-book'
import { useLatest } from '../../lib/useLatest'
import type { News } from '../../room/types'

const savedCount = () => bookOrder(savedBook.book().recipes).length

/** How many recipes are in the book. */
export function useRecipeCount(): number {
  const { api } = useReady()
  const fetch = useCallback(() => api.recipeBook().then((book) => bookOrder(book.recipes).length), [api])
  return useLatest(savedCount, fetch)
}

/** The bookcase in the room: one book for each recipe. */
export function useRecipesNews(): News {
  return { count: useRecipeCount() }
}
