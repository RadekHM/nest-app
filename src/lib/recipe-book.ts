// The recipe book on the phone, kept in step with the server and safe to use
// offline, the same way the grocery list is: the last rows the server sent,
// with changes still waiting in the outbox applied on top. Ids are made on
// the phone, so sending a "create" twice does no harm.
import type { IngredientLine, YieldUnit } from './recipes'
import { isBefore, LONG_AGO, readJson } from './live-list'
import { writeLocal } from './storage'

export interface Recipe {
  id: string
  title: string
  yield_amount: number
  yield_unit: YieldUnit
  minutes: number | null
  ingredients: IngredientLine[]
  steps: string[]
  notes: string | null
  tags: string[]
  photo_path: string | null
  source: string | null
  created_by: string | null
  updated_by: string | null
  created_at: string
  updated_at: string
  archived_at: string | null
}

/** The parts of a recipe the app writes. The rest the database fills in. */
export type RecipeFields = Pick<
  Recipe,
  'title' | 'yield_amount' | 'yield_unit' | 'minutes' | 'ingredients' | 'steps' | 'notes' | 'tags' | 'photo_path' | 'source'
>

export type RecipePatch = Partial<RecipeFields & Pick<Recipe, 'archived_at'>>

export interface Heart {
  recipe_id: string
  profile_id: string
}

export interface Cooked {
  id: string
  recipe_id: string
  cooked_by: string | null
  cooked_at: string
}

export interface Book {
  recipes: Recipe[]
  hearts: Heart[]
  cooked: Cooked[]
}

export const EMPTY_BOOK: Book = { recipes: [], hearts: [], cooked: [] }

export type BookOp =
  | { kind: 'create'; recipe: RecipeFields & { id: string } }
  | { kind: 'update'; id: string; patch: RecipePatch }
  | { kind: 'heart'; recipe_id: string }
  | { kind: 'unheart'; recipe_id: string }
  | { kind: 'cooked'; id: string; recipe_id: string }
  | { kind: 'uncooked'; id: string }

export const NEW_RECIPE: RecipeFields = {
  title: '',
  yield_amount: 1,
  yield_unit: 'servings',
  minutes: null,
  ingredients: [],
  steps: [],
  notes: null,
  tags: [],
  photo_path: null,
  source: null,
}

/** What the phone shows straight away for one change, before the server answers. */
export function applyBookOp(book: Book, op: BookOp, me: string, now = new Date().toISOString()): Book {
  switch (op.kind) {
    case 'create':
      if (book.recipes.some((r) => r.id === op.recipe.id)) return book
      return {
        ...book,
        recipes: [
          ...book.recipes,
          { ...op.recipe, created_by: me, updated_by: me, created_at: now, updated_at: now, archived_at: null },
        ],
      }
    case 'update':
      return {
        ...book,
        recipes: book.recipes.map((r) => (r.id === op.id ? { ...r, ...op.patch, updated_by: me, updated_at: now } : r)),
      }
    case 'heart':
      if (book.hearts.some((h) => h.recipe_id === op.recipe_id && h.profile_id === me)) return book
      return { ...book, hearts: [...book.hearts, { recipe_id: op.recipe_id, profile_id: me }] }
    case 'unheart':
      return { ...book, hearts: book.hearts.filter((h) => !(h.recipe_id === op.recipe_id && h.profile_id === me)) }
    case 'cooked':
      if (book.cooked.some((c) => c.id === op.id)) return book
      return { ...book, cooked: [...book.cooked, { id: op.id, recipe_id: op.recipe_id, cooked_by: me, cooked_at: now }] }
    case 'uncooked':
      return { ...book, cooked: book.cooked.filter((c) => c.id !== op.id) }
  }
}

/** The server's book with the waiting changes applied on top. */
export function visibleBook(server: Book, pending: BookOp[], me: string): Book {
  return pending.reduce((book, op) => applyBookOp(book, op, me), server)
}

/**
 * The server's book after it accepted one of our changes, with the server's
 * own time for it (see applySent in live-list.ts).
 */
export function bookSent(book: Book, op: BookOp, me: string, savedAt?: string): Book {
  const had = new Map(book.recipes.map((r) => [r.id, r.updated_at]))
  const at = op.kind === 'update' ? had.get(op.id) : undefined
  if (savedAt && at && !isBefore(at, savedAt)) return book
  const next = applyBookOp(book, op, me)
  if (next.recipes === book.recipes) return next
  return {
    ...next,
    recipes: next.recipes.map((r) => ({
      ...r,
      updated_at: (op.kind === 'update' && op.id === r.id && savedAt) || (had.get(r.id) ?? LONG_AGO),
    })),
  }
}

/**
 * Puts a row from a live event in place (or takes an archived recipe out),
 * unless what we have is newer.
 */
export function upsertRecipe(book: Book, row: Recipe): Book {
  const mine = book.recipes.find((r) => r.id === row.id)
  if (mine && isBefore(row.updated_at, mine.updated_at)) return book
  const others = book.recipes.filter((r) => r.id !== row.id)
  if (row.archived_at) return { ...book, recipes: others }
  const at = book.recipes.findIndex((r) => r.id === row.id)
  if (at === -1) return { ...book, recipes: [...book.recipes, row] }
  const recipes = book.recipes.slice()
  recipes[at] = row
  return { ...book, recipes }
}

/** The changes between two versions of a recipe, for an autosave. */
export function diffRecipe(before: RecipeFields, after: RecipeFields): RecipePatch {
  const patch: RecipePatch = {}
  for (const key of Object.keys(after) as (keyof RecipeFields)[]) {
    if (JSON.stringify(before[key]) !== JSON.stringify(after[key])) (patch as Record<string, unknown>)[key] = after[key]
  }
  return patch
}

/** Newest first; the recipes still being made (no title yet) are left out. */
export function bookOrder(recipes: Recipe[]): Recipe[] {
  return recipes
    .filter((r) => !r.archived_at && r.title.trim())
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
}

/** "Last made 3 days ago · made 6 times", from the Done cooking log. */
export function cookingStats(cooked: Cooked[], recipeId: string): { times: number; last: string | null } {
  const mine = cooked.filter((c) => c.recipe_id === recipeId)
  const last = mine.reduce<string | null>((latest, c) => (!latest || c.cooked_at > latest ? c.cooked_at : latest), null)
  return { times: mine.length, last }
}

/** Every tag in the book, most used first. */
export function allTags(recipes: Recipe[]): string[] {
  const counts = new Map<string, { name: string; n: number }>()
  for (const r of recipes) {
    for (const t of r.tags) {
      const key = t.toLowerCase()
      const hit = counts.get(key)
      counts.set(key, { name: hit?.name ?? t, n: (hit?.n ?? 0) + 1 })
    }
  }
  return [...counts.values()].sort((a, b) => b.n - a.n || a.name.localeCompare(b.name)).map((c) => c.name)
}

/** "Dinner, quick ,Baking" → ["Dinner", "Quick", "Baking"], no repeats, at most 12. */
export function parseTags(text: string): string[] {
  const out: string[] = []
  for (const raw of text.split(',')) {
    const t = raw.trim().replace(/\s+/g, ' ').slice(0, 24).trim()
    if (!t) continue
    const tag = t.charAt(0).toUpperCase() + t.slice(1)
    if (!out.some((o) => o.toLowerCase() === tag.toLowerCase())) out.push(tag)
  }
  return out.slice(0, 12)
}

// ---- Saved on the phone

const BOOK_KEY = 'nest.recipes.book'
const OUTBOX_KEY = 'nest.recipes.outbox'

export const savedBook = {
  book: () => readJson<Book>(BOOK_KEY, EMPTY_BOOK),
  setBook: (book: Book) => writeLocal(BOOK_KEY, JSON.stringify(book)),
  outbox: () => readJson<BookOp[]>(OUTBOX_KEY, []),
  setOutbox: (ops: BookOp[]) => writeLocal(OUTBOX_KEY, ops.length ? JSON.stringify(ops) : null),
}

/**
 * "Surprise me": a random recipe, favouring ones not made for a while. A
 * recipe never made counts as two months ago; one made yesterday is unlikely.
 */
export function pickSurprise(recipes: Recipe[], cooked: Cooked[], now = Date.now(), random = Math.random): Recipe | null {
  const pool = bookOrder(recipes)
  if (!pool.length) return null
  const DAY = 86_400_000
  const weights = pool.map((r) => {
    const { last } = cookingStats(cooked, r.id)
    const days = last ? (now - new Date(last).getTime()) / DAY : 60
    return Math.min(Math.max(days, 0.5), 60)
  })
  let roll = random() * weights.reduce((a, b) => a + b, 0)
  for (let i = 0; i < pool.length; i++) {
    roll -= weights[i]
    if (roll < 0) return pool[i]
  }
  return pool[pool.length - 1]
}
