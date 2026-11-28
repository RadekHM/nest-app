import { useEffect, useState } from 'react'
import { useReady } from '../../lib/nest-context'
import { bookOrder, savedBook } from '../../lib/recipe-book'

/** The Home card line: how many recipes are in the book. */
export function RecipesBlurb() {
  const { api } = useReady()
  const [count, setCount] = useState<number | null>(() => {
    const n = bookOrder(savedBook.book().recipes).length
    return n || null
  })

  useEffect(() => {
    let alive = true
    api.recipeBook().then(
      (book) => alive && setCount(bookOrder(book.recipes).length),
      () => {
        // No signal: keep the number from last time.
      },
    )
    return () => {
      alive = false
    }
  }, [api])

  if (!count) return <>Our recipe book</>
  return <>{count === 1 ? '1 recipe' : `${count} recipes`}</>
}
