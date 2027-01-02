import { useCallback, useEffect, useMemo, useState } from 'react'
import { useReady } from '../../lib/nest-context'
import {
  bookSent,
  savedBook,
  upsertRecipe,
  visibleBook,
  type Book,
  type BookOp,
  type RecipeFields,
  type RecipePatch,
} from '../../lib/recipe-book'
import { useSynced, type Store } from '../../lib/useSynced'

export interface RecipeBook {
  book: Book
  /** True once the book has been fetched (or read from the phone) at least once. */
  loaded: boolean
  /** Changes saved on this phone that haven't reached the server yet. */
  waiting: number
  create: (id: string, recipe: RecipeFields) => void
  update: (id: string, patch: RecipePatch) => void
  /** Deleting archives, so Undo can bring it back. */
  archive: (id: string) => void
  restore: (id: string) => void
  toggleHeart: (recipeId: string) => void
  /** "Done cooking". Returns the log entry's id, for Undo. */
  cooked: (recipeId: string) => string
  uncooked: (id: string) => void
}

/**
 * The household's recipe book, kept in step with the other phone and safe
 * to use offline. Works like the grocery list: changes go to an outbox on the
 * phone first, then to the server in order.
 */
export function useRecipeBook(onRefused?: () => void): RecipeBook {
  const { api, data } = useReady()
  const me = data.me.id

  const store = useMemo<Store<Book, BookOp>>(
    () => ({
      saved: savedBook.book,
      save: savedBook.setBook,
      savedOutbox: savedBook.outbox,
      saveOutbox: savedBook.setOutbox,
      fetch: () => api.recipeBook(),
      send: (op) => api.sendBookOp(op),
      apply: (book, op, savedAt) => bookSent(book, op, me, savedAt),
      // The book leaves archived recipes out, so one that's brought back has to be fetched.
      needsFetch: (op) => op.kind === 'update' && op.patch.archived_at === null,
    }),
    [api, me],
  )
  const { server, pending, fetched, keep, queue, catchUp } = useSynced(store, onRefused)
  const [hadSaved] = useState(() => server.recipes.length > 0)

  useEffect(() => {
    void catchUp()
    return api.subscribeBook({
      onRecipe: (row) => keep((book) => upsertRecipe(book, row)),
      onHeart: (row) =>
        keep((book) =>
          book.hearts.some((h) => h.recipe_id === row.recipe_id && h.profile_id === row.profile_id)
            ? book
            : { ...book, hearts: [...book.hearts, row] },
        ),
      onUnheart: (row) =>
        keep((book) => ({
          ...book,
          hearts: book.hearts.filter((h) => !(h.recipe_id === row.recipe_id && h.profile_id === row.profile_id)),
        })),
      onCooked: (row) =>
        keep((book) => (book.cooked.some((c) => c.id === row.id) ? book : { ...book, cooked: [...book.cooked, row] })),
      onUncooked: (id) => keep((book) => ({ ...book, cooked: book.cooked.filter((c) => c.id !== id) })),
      onStatus: (live) => {
        if (live) void catchUp()
      },
    })
  }, [api, keep, catchUp])

  const book = useMemo(() => visibleBook(server, pending, me), [server, pending, me])

  const create = useCallback((id: string, recipe: RecipeFields) => queue({ kind: 'create', recipe: { ...recipe, id } }), [queue])
  const update = useCallback((id: string, patch: RecipePatch) => queue({ kind: 'update', id, patch }), [queue])
  const archive = useCallback((id: string) => queue({ kind: 'update', id, patch: { archived_at: new Date().toISOString() } }), [queue])
  const restore = useCallback((id: string) => queue({ kind: 'update', id, patch: { archived_at: null } }), [queue])
  const toggleHeart = useCallback(
    (recipeId: string) => {
      const mine = book.hearts.some((h) => h.recipe_id === recipeId && h.profile_id === me)
      queue({ kind: mine ? 'unheart' : 'heart', recipe_id: recipeId })
    },
    [book.hearts, me, queue],
  )

  const cooked = useCallback(
    (recipeId: string) => {
      const id = crypto.randomUUID()
      queue({ kind: 'cooked', id, recipe_id: recipeId })
      return id
    },
    [queue],
  )
  const uncooked = useCallback((id: string) => queue({ kind: 'uncooked', id }), [queue])

  return { book, loaded: fetched || hadSaved, waiting: pending.length, create, update, archive, restore, toggleHeart, cooked, uncooked }
}

/** Links for private photos, fetched in one go and remembered while the app is open. */
const photoLinks = new Map<string, string>()

export function usePhotoLinks(paths: (string | null)[]): Record<string, string> {
  const { api } = useReady()
  const wanted = useMemo(() => [...new Set(paths.filter((p): p is string => !!p))].sort(), [paths])
  const key = wanted.join('|')
  const [, setRound] = useState(0)

  useEffect(() => {
    const missing = key ? key.split('|').filter((p) => !photoLinks.has(p)) : []
    if (!missing.length) return
    let alive = true
    api.recipePhotoLinks(missing).then(
      (links) => {
        for (const [p, url] of Object.entries(links)) photoLinks.set(p, url)
        if (alive) setRound((r) => r + 1)
      },
      () => {
        // No signal: the cards show their colour instead of a photo.
      },
    )
    return () => {
      alive = false
    }
  }, [api, key])

  return Object.fromEntries(wanted.filter((p) => photoLinks.has(p)).map((p) => [p, photoLinks.get(p) as string]))
}
