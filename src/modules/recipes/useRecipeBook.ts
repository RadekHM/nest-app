import { useCallback, useEffect, useMemo, useState } from 'react'
import { readJson } from '../../lib/live-list'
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
import { writeLocal } from '../../lib/storage'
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

interface PhotoLink {
  url: string
  /** When to ask for a new one, well before the week it works is over. */
  until: number
}

const LINKS_KEY = 'nest.recipes.photos'
const RENEW_MS = 5 * 24 * 60 * 60_000
/** Long unused links belong to photos that are gone. */
const FORGET_MS = 60 * 24 * 60 * 60_000

const savedLinks = () => readJson<Record<string, PhotoLink>>(LINKS_KEY, {})

function keepLinks(links: Record<string, string>) {
  const now = Date.now()
  const kept = Object.entries(savedLinks()).filter(([, l]) => l.until > now - FORGET_MS)
  const fresh = Object.entries(links).map(([path, url]) => [path, { url, until: now + RENEW_MS }] as const)
  writeLocal(LINKS_KEY, JSON.stringify(Object.fromEntries([...kept, ...fresh])))
}

/**
 * Links for private photos, fetched in one go and kept on the phone, so the
 * book opens with its pictures. The photos themselves are kept by the service
 * worker, which also shows them for a link that's too old (see sw.ts).
 */
export function usePhotoLinks(paths: (string | null)[]): Record<string, string> {
  const { api } = useReady()
  const key = useMemo(() => [...new Set(paths.filter((p): p is string => !!p))].sort().join('|'), [paths])
  const [links, setLinks] = useState(savedLinks)

  useEffect(() => {
    const now = Date.now()
    const have = savedLinks()
    const missing = key ? key.split('|').filter((p) => !(have[p]?.until > now)) : []
    if (!missing.length) return
    let alive = true
    api.recipePhotoLinks(missing).then(
      (fresh) => {
        keepLinks(fresh)
        if (alive) setLinks(savedLinks())
      },
      () => {
        // No signal: photos seen before still show, the rest get their colour.
      },
    )
    return () => {
      alive = false
    }
  }, [api, key])

  return useMemo(() => Object.fromEntries(key.split('|').flatMap((p) => (links[p] ? [[p, links[p].url]] : []))), [key, links])
}
