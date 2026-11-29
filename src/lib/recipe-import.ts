// Recipe import on the phone: what the import-recipe Edge Function sends
// back, turning it into recipe fields, and the imports waiting to be checked.
import { NEW_RECIPE, parseTags, type RecipeFields } from './recipe-book'
import { parseIngredients, parseSteps, type YieldUnit } from './recipes'

/** One recipe as the import function reads it (see its parse.ts). */
export interface ImportedRecipe {
  title: string
  yield_amount: number | null
  yield_unit: YieldUnit | null
  minutes: number | null
  /** One line each; a line ending in ":" is a group heading. */
  ingredients: string[]
  steps: string[]
  notes: string
  tags: string[]
  /** Bits the reader wasn't sure of, quoted as they appear in the recipe. */
  unsure: string[]
  source: string | null
}

export type ImportReason = 'not_set_up' | 'limit' | 'bad_request' | 'bad_link' | 'no_recipe' | 'unreadable' | 'busy' | 'offline'

export type ImportResult = { ok: true; recipes: ImportedRecipe[] } | { ok: false; reason: ImportReason }

export type ImportRequest = { action: 'photo'; photos: string[] } | { action: 'link'; url: string }

/** What to tell Didem when an import doesn't work. */
export const IMPORT_TROUBLE: Record<ImportReason, string> = {
  not_set_up: 'Reading photos is still being worked on, so it isn’t ready yet. Links to English recipe sites already work.',
  limit: "That's today's 40 imports used up. Try again tomorrow.",
  bad_link: "That link didn't open. Check it's the whole address of the recipe page.",
  no_recipe: "We couldn't find a recipe on that page.",
  unreadable: 'We couldn’t make out a recipe. Try a sharper photo in good light, with the page flat and filling the picture.',
  bad_request: 'We couldn’t make out a recipe. Try a sharper photo in good light, with the page flat and filling the picture.',
  busy: 'The recipe reader is busy. Try again in a minute.',
  offline: 'Importing needs signal. Try again when you’re connected.',
}

/** The recipe as fields for the book, read by the same rules as typing it in. */
export function importedToFields(r: ImportedRecipe): RecipeFields {
  const minutes = r.minutes !== null && r.minutes >= 1 && r.minutes <= 2880 ? Math.round(r.minutes) : null
  const amount = r.yield_amount !== null && r.yield_amount > 0 && r.yield_amount <= 10_000 ? r.yield_amount : null
  return {
    ...NEW_RECIPE,
    title: r.title.trim().replace(/\s+/g, ' ').slice(0, 80),
    yield_amount: amount ?? NEW_RECIPE.yield_amount,
    yield_unit: amount !== null && r.yield_unit ? r.yield_unit : NEW_RECIPE.yield_unit,
    minutes,
    ingredients: parseIngredients(r.ingredients.join('\n')),
    steps: parseSteps(r.steps.join('\n')),
    notes: r.notes.trim().slice(0, 4000) || null,
    tags: parseTags(r.tags.join(', ')),
    source: r.source?.slice(0, 300) || null,
  }
}

/** "Original (Turkish):" in the notes means the recipe was translated. */
export function translatedFrom(notes: string | null): string | null {
  return notes?.match(/(?:^|\n)Original \(([^)\n]{1,30})\):\n/)?.[1] ?? null
}

/** An imported recipe waiting in the edit screen to be looked over. */
export interface PendingImport {
  fields: RecipeFields
  unsure: string[]
  from: 'photo' | 'link'
  /** Where it is in this import ("2 of 3"), and the next one's id. */
  index: number
  count: number
  next: string | null
}

/** Imports still to be checked, by the new recipe's id. Kept while the app is open. */
export const pendingImports = new Map<string, PendingImport>()

/** Puts the chosen recipes in line to be checked, and gives the first one's id. */
export function queueImports(recipes: ImportedRecipe[], from: 'photo' | 'link', newId: () => string = () => crypto.randomUUID()): string | null {
  const ids = recipes.map(() => newId())
  recipes.forEach((r, i) =>
    pendingImports.set(ids[i], {
      fields: importedToFields(r),
      unsure: r.unsure,
      from,
      index: i + 1,
      count: recipes.length,
      next: ids[i + 1] ?? null,
    }),
  )
  return ids[0] ?? null
}

/** A shrunk photo as base64, the way the import function wants it. */
export async function photoToBase64(photo: Blob): Promise<string> {
  const bytes = new Uint8Array(await photo.arrayBuffer())
  let text = ''
  // In slices, so a big photo doesn't overflow the call stack.
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(text)
}
