// Where you are in a recipe you're cooking. Phones close an app that's been
// in the background for a while; this way the page you were on, what's gone
// in and the amounts are still right when it opens again.
import { readJson } from '../../lib/live-list'
import { writeLocal } from '../../lib/storage'

export interface Cooking {
  recipe: string
  /** How much the recipe was scaled, so the amounts stay the same. */
  factor: number
  page: number
  /** The ingredients ticked off, by their place in the recipe. */
  gotIn: number[]
  at: number
}

const KEY = 'nest.recipes.cooking'
/** After this it's another meal. */
const SAME_MEAL_MS = 5 * 60 * 60_000

export function cookingNow(recipe: string, now = Date.now()): Cooking | null {
  const saved = readJson<Cooking | null>(KEY, null)
  return saved?.recipe === recipe && now - saved.at < SAME_MEAL_MS ? saved : null
}

export const keepCooking = (c: Omit<Cooking, 'at'>, now = Date.now()) => writeLocal(KEY, JSON.stringify({ ...c, at: now }))

export const doneCooking = () => writeLocal(KEY, null)
