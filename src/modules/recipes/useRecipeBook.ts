import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { flush } from '../../lib/live-list'
import { useReady } from '../../lib/nest-context'
import {
  applyBookOp,
  savedBook,
  upsertRecipe,
  visibleBook,
  type Book,
  type BookOp,
  type RecipeFields,
  type RecipePatch,
} from '../../lib/recipe-book'

const RETRY_MS = 20_000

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

  const [server, setServer] = useState<Book>(() => savedBook.book())
  const [pending, setPending] = useState<BookOp[]>(() => savedBook.outbox())
  const [loaded, setLoaded] = useState(() => savedBook.book().recipes.length > 0)

  const pendingRef = useRef(pending)
  const flushing = useRef(false)
  const refusedRef = useRef(onRefused)
  useEffect(() => {
    refusedRef.current = onRefused
  }, [onRefused])

  const keepServer = useCallback(
    (update: (book: Book) => Book) =>
      setServer((book) => {
        const next = update(book)
        savedBook.setBook(next)
        return next
      }),
    [],
  )

  const keepPending = useCallback((ops: BookOp[]) => {
    pendingRef.current = ops
    savedBook.setOutbox(ops)
    setPending(ops)
  }, [])

  const refetch = useCallback(async () => {
    try {
      const book = await api.recipeBook()
      keepServer(() => book)
      setLoaded(true)
    } catch {
      // No signal: keep showing what the phone has.
    }
  }, [api, keepServer])

  const sync = useCallback(async () => {
    if (flushing.current) return
    flushing.current = true
    try {
      for (;;) {
        const batch = pendingRef.current
        if (!batch.length) return
        const { waiting, refused } = await flush(batch, async (op: BookOp) => {
          await api.sendBookOp(op)
          keepServer((book) => applyBookOp(book, op, me))
        })
        keepPending([...waiting, ...pendingRef.current.slice(batch.length)])
        if (refused.length) {
          refusedRef.current?.()
          void refetch()
        }
        if (waiting.length) return
      }
    } finally {
      flushing.current = false
    }
  }, [api, me, keepServer, keepPending, refetch])

  const queue = useCallback(
    (op: BookOp) => {
      keepPending([...pendingRef.current, op])
      void sync()
    },
    [keepPending, sync],
  )

  useEffect(() => {
    const catchUp = () => refetch().then(() => sync())
    void catchUp()
    return api.subscribeBook({
      onRecipe: (row) => keepServer((book) => upsertRecipe(book, row)),
      onHeart: (row) =>
        keepServer((book) =>
          book.hearts.some((h) => h.recipe_id === row.recipe_id && h.profile_id === row.profile_id)
            ? book
            : { ...book, hearts: [...book.hearts, row] },
        ),
      onUnheart: (row) =>
        keepServer((book) => ({
          ...book,
          hearts: book.hearts.filter((h) => !(h.recipe_id === row.recipe_id && h.profile_id === row.profile_id)),
        })),
      onCooked: (row) =>
        keepServer((book) => (book.cooked.some((c) => c.id === row.id) ? book : { ...book, cooked: [...book.cooked, row] })),
      onUncooked: (id) => keepServer((book) => ({ ...book, cooked: book.cooked.filter((c) => c.id !== id) })),
      onStatus: (live) => {
        if (live) void catchUp()
      },
    })
  }, [api, keepServer, refetch, sync])

  useEffect(() => {
    const retry = () => {
      if (document.visibilityState === 'visible') void sync()
    }
    window.addEventListener('online', retry)
    document.addEventListener('visibilitychange', retry)
    const timer = window.setInterval(() => pendingRef.current.length && retry(), RETRY_MS)
    return () => {
      window.removeEventListener('online', retry)
      document.removeEventListener('visibilitychange', retry)
      window.clearInterval(timer)
    }
  }, [sync])

  const book = useMemo(() => visibleBook(server, pending, me), [server, pending, me])

  const create = useCallback((id: string, recipe: RecipeFields) => queue({ kind: 'create', recipe: { ...recipe, id } }), [queue])
  const update = useCallback((id: string, patch: RecipePatch) => queue({ kind: 'update', id, patch }), [queue])
  const archive = useCallback((id: string) => queue({ kind: 'update', id, patch: { archived_at: new Date().toISOString() } }), [queue])
  const restore = useCallback(
    (id: string) => {
      queue({ kind: 'update', id, patch: { archived_at: null } })
      // The fetch skips archived recipes, so ask again to get it back.
      window.setTimeout(() => void refetch(), 800)
    },
    [queue, refetch],
  )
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

  return { book, loaded, waiting: pending.length, create, update, archive, restore, toggleHeart, cooked, uncooked }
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
