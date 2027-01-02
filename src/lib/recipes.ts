// The thinking behind Recipes, kept free of React and Supabase so it is easy
// to test: reading ingredient lines the way Didem writes them on paper,
// splitting a pasted recipe, scaling, and turning ingredients into grocery
// items that make sense in a shop.
import { guessSection, nameKey, type Section } from './groceries'

// ---------------------------------------------------------------------------
// Shapes, matching the JSON the database checks
// ---------------------------------------------------------------------------

export interface Heading {
  heading: string
}

export interface Ingredient {
  name: string
  amount?: number
  unit?: string
  note?: string
}

export type IngredientLine = Heading | Ingredient

export const isHeading = (line: IngredientLine): line is Heading => 'heading' in line

export type YieldUnit = 'servings' | 'pieces' | 'g' | 'kg' | 'ml' | 'dl' | 'l'

// ---------------------------------------------------------------------------
// Units
// ---------------------------------------------------------------------------

/**
 * How a unit behaves:
 * - mass and volume are measured, and add up (500 g + 200 g = 700 g);
 * - count is a number of things you pick up in the shop (2 cans = 2 ticks);
 * - pantry is a spoonful or a pinch: you buy the jar, not the amount.
 */
type UnitKind = 'mass' | 'volume' | 'count' | 'pantry'

interface UnitInfo {
  kind: UnitKind
  /** Grams for mass, millilitres for volume. */
  base: number
}

const UNITS: Record<string, UnitInfo> = {}
const unit = (kind: UnitKind, base: number, names: string) => {
  for (const n of names.split(',')) UNITS[n] = { kind, base }
}
unit('mass', 1, 'g,gr,gram,grams')
unit('mass', 1000, 'kg,kilo,kilos')
unit('volume', 1, 'ml')
unit('volume', 10, 'cl')
unit('volume', 100, 'dl')
unit('volume', 1000, 'l,litre,litres,liter,liters')
// American measures, as on many recipe sites. Shopping amounts come out metric.
unit('volume', 240, 'cup,cups')
unit('mass', 28, 'oz')
unit('mass', 454, 'lb,lbs')
unit('pantry', 5, 'tsp,tsps,teaspoon,teaspoons')
unit('pantry', 15, 'tbsp,tbsps,tbs,tablespoon,tablespoons')
unit('pantry', 1, 'pinch,pinches,dash')
unit('pantry', 1, 'clove,cloves')
unit('pantry', 1, 'handful,handfuls,sprig,sprigs')
unit('count', 1, 'pcs,pc,piece,pieces')
unit('count', 1, 'can,cans,tin,tins')
unit('count', 1, 'pack,packs,packet,packets')
unit('count', 1, 'bunch,bunches')
unit('count', 1, 'jar,jars')
unit('count', 1, 'bottle,bottles')

const unitInfo = (u: string | undefined): UnitInfo | undefined => (u ? UNITS[u.toLowerCase().replace(/\.$/, '')] : undefined)

// ---------------------------------------------------------------------------
// Numbers: "2", "1,5", "1.5", "1/2", "1 1/2", "½", "1½", "2-3"
// ---------------------------------------------------------------------------

const FRACTIONS: Record<string, number> = { '½': 1 / 2, '⅓': 1 / 3, '⅔': 2 / 3, '¼': 1 / 4, '¾': 3 / 4, '⅛': 1 / 8 }
const FRACTION_CHARS = Object.keys(FRACTIONS).join('')

// Longest forms first: "1 1/2" before "1/2" before "1".
const NUMBER = `(?:\\d+ \\d+\\/\\d+|\\d+\\/\\d+|\\d+(?:[.,]\\d+)?(?: ?[${FRACTION_CHARS}])?|[${FRACTION_CHARS}])`
const AMOUNT = new RegExp(`^(${NUMBER})(?: ?[-–] ?(${NUMBER}))?`)

function readNumber(text: string): number {
  const t = text.trim()
  const mixed = t.match(/^(\d+) (\d+)\/(\d+)$/)
  if (mixed) return Number(mixed[1]) + Number(mixed[2]) / Number(mixed[3])
  const slash = t.match(/^(\d+)\/(\d+)$/)
  if (slash) return Number(slash[1]) / Number(slash[2])
  const last = t.at(-1) ?? ''
  if (FRACTIONS[last] !== undefined) {
    const whole = t.slice(0, -1).trim()
    return (whole ? Number(whole.replace(',', '.')) : 0) + FRACTIONS[last]
  }
  return Number(t.replace(',', '.'))
}

// ---------------------------------------------------------------------------
// Reading one ingredient line
// ---------------------------------------------------------------------------

const TO_TASTE = /\s*(?:,\s*)?\b(to taste|as needed|optional)\.?$/i

/**
 * Reads one line the way it's written on paper:
 * "500 g flour, sifted", "2 onions, finely chopped", "1½ tbsp butter",
 * "salt to taste", "For the dough:" (a group heading). Empty lines give null.
 */
export function parseIngredientLine(raw: string): IngredientLine | null {
  let text = raw
    .trim()
    .replace(/^[-•*·]\s*/, '')
    .replace(/\s+/g, ' ')
  if (!text) return null

  if (text.endsWith(':')) {
    const heading = text.slice(0, -1).trim()
    return heading ? { heading: heading.slice(0, 80) } : null
  }

  const result: Ingredient = { name: '' }
  const notes: string[] = []

  const taste = text.match(TO_TASTE)
  if (taste) {
    notes.push(taste[1].toLowerCase())
    text = text.slice(0, taste.index).trim()
  }

  const amount = text.match(AMOUNT)
  if (amount) {
    const low = readNumber(amount[1])
    const high = amount[2] ? readNumber(amount[2]) : undefined
    if (low > 0 && Number.isFinite(low)) {
      // For a range, buy and cook for the top of it, and keep the range as a note.
      result.amount = high && high > low ? high : low
      if (high && high > low) notes.unshift(`${formatNumber(low)}–${formatNumber(high)}`)
      text = text.slice(amount[0].length).trim()

      const word = text.match(/^([a-z]+\.?)(?:\s+|$)/i)
      if (word && unitInfo(word[1])) {
        result.unit = word[1].toLowerCase().replace(/\.$/, '')
        text = text.slice(word[0].length).trim()
      }
      text = text.replace(/^of\s+/i, '')
    }
  }

  // "(about 200 g)" and anything after the first comma are notes.
  const bracket = text.match(/\s*\(([^)]*)\)\s*/)
  if (bracket) {
    if (bracket[1].trim()) notes.unshift(bracket[1].trim())
    text = (text.slice(0, bracket.index) + ' ' + text.slice((bracket.index ?? 0) + bracket[0].length)).trim()
  }
  const comma = text.indexOf(',')
  if (comma > 0) {
    notes.unshift(text.slice(comma + 1).trim())
    text = text.slice(0, comma).trim()
  }

  if (!text) {
    // "2 tbsp" with no name: keep what was typed as the name rather than lose it.
    return { name: raw.trim().slice(0, 120) }
  }
  result.name = text.slice(0, 120)
  const note = notes.filter(Boolean).join(', ')
  if (note) result.note = note.slice(0, 200)
  return result
}

/**
 * All the lines of the ingredients box, in order. A line that still reads the
 * way `before` shows it was not touched, and keeps exactly what it had.
 */
export function parseIngredients(text: string, before: IngredientLine[] = []): IngredientLine[] {
  const same = new Map(before.map((l) => [lineText(l), l]))
  return text
    .split('\n')
    .map((line) => same.get(line.trim()) ?? parseIngredientLine(line))
    .filter((l): l is IngredientLine => l !== null)
    .slice(0, 200)
}

// ---------------------------------------------------------------------------
// Showing amounts
// ---------------------------------------------------------------------------

/**
 * 0.5 → "½", 1.25 → "1¼", 2.333 → "2⅓", 1.4 → "1.4", 250 → "250".
 * With `fractions` off, 1.5 → "1.5" (for "1.5 kg" on the grocery list).
 */
export function formatNumber(n: number, fractions = true): string {
  if (n >= 10) return String(Math.round(n))
  if (!fractions) return String(Math.round(n * 100) / 100)
  const whole = Math.floor(n)
  const part = n - whole
  for (const [char, value] of Object.entries(FRACTIONS)) {
    if (Math.abs(part - value) < 0.02) return `${whole || ''}${char}`
  }
  if (part < 0.02) return String(whole)
  if (part > 0.98) return String(whole + 1)
  return String(Math.round(n * 100) / 100)
}

/** The number without rounding it for the kitchen: 227 is "227", 12.5 is "12½", 3.3 is "3.3". */
function exactNumber(n: number): string {
  const whole = Math.floor(n)
  for (const [char, value] of Object.entries(FRACTIONS)) {
    if (Math.abs(n - whole - value) < 0.005) return `${whole || ''}${char}`
  }
  return String(Math.round(n * 1000) / 1000)
}

/** Grams and millilitres are rounded to something you can weigh. */
function roundMeasured(n: number, u: string | undefined): number {
  const info = unitInfo(u)
  if (!info || (info.kind !== 'mass' && info.kind !== 'volume') || info.base !== 1) return n
  if (n >= 100) return Math.round(n / 5) * 5
  if (n >= 10) return Math.round(n)
  return Math.round(n * 10) / 10
}

/** "500 g", "1½ tbsp", "2", or null when there's no amount. Only scaled amounts are rounded. */
export function formatAmount(ing: Ingredient, factor = 1): string | null {
  if (ing.amount === undefined) return null
  if (factor === 1) return [exactNumber(ing.amount), ing.unit].filter(Boolean).join(' ')
  const n = roundMeasured(ing.amount * factor, ing.unit)
  return ing.unit ? `${formatNumber(n)} ${ing.unit}` : formatNumber(n)
}

/** The line as it reads in the recipe: "250 g flour, sifted". */
export function formatIngredient(ing: Ingredient, factor = 1): string {
  const amount = formatAmount(ing, factor)
  return [amount, ing.name].filter(Boolean).join(' ') + (ing.note ? `, ${ing.note}` : '')
}

const lineText = (l: IngredientLine) => (isHeading(l) ? `${l.heading}:` : formatIngredient(l))

/** The ingredients box text for the edit screen; reads back to the same lines. */
export const ingredientsToText = (lines: IngredientLine[]): string => lines.map(lineText).join('\n')

const YIELD_WORDS: Record<YieldUnit, [string, string]> = {
  servings: ['serving', 'servings'],
  pieces: ['piece', 'pieces'],
  g: ['g', 'g'],
  kg: ['kg', 'kg'],
  ml: ['ml', 'ml'],
  dl: ['dl', 'dl'],
  l: ['l', 'l'],
}

/** "Serves 1", "Serves 4", "Makes 12 pieces", "Makes 1.2 kg". */
export function describeYield(amount: number, unit: YieldUnit): string {
  const n = formatNumber(amount)
  if (unit === 'servings') return `Serves ${n}`
  return `Makes ${n} ${YIELD_WORDS[unit][amount === 1 ? 0 : 1]}`
}

/** How much to multiply every amount by, for the yield you want. */
export const scaleFactor = (recipeYield: number, wanted: number) => (recipeYield > 0 ? wanted / recipeYield : 1)

// ---------------------------------------------------------------------------
// Pasting a whole recipe
// ---------------------------------------------------------------------------

export interface PastedRecipe {
  title: string
  ingredients: IngredientLine[]
  steps: string[]
}

const INGREDIENTS_HEADER = /^(ingredients|you need)\s*:?$/i
const STEPS_HEADER = /^(method|steps|instructions|directions|preparation)\s*:?$/i
const STEP_NUMBER = /^\d{1,2}\s*[.)](?!\d)\s*|^(?:step)\s*\d{1,2}\s*[:.)]?\s*/i

const startsWithAmount = (line: string) => AMOUNT.test(line.replace(/^[-•*·]\s*/, ''))

/**
 * Splits a recipe pasted from phone notes, an email or a chat: the first line
 * is the title, then ingredients, then steps. Headers like "Ingredients" or
 * "Method" are used when they're there; otherwise ingredient lines are
 * the ones that start with an amount (or are short and sit among them).
 * Always shown in the edit screen for checking, so a wrong guess is cheap.
 */
export function splitPastedRecipe(text: string): PastedRecipe {
  const lines = text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
  const title = (lines.shift() ?? '').replace(/:$/, '').slice(0, 80)

  const ingredientLines: string[] = []
  const stepLines: string[] = []
  const hasHeaders = lines.some((l) => INGREDIENTS_HEADER.test(l) || STEPS_HEADER.test(l))

  if (hasHeaders) {
    let into: string[] | null = null
    for (const line of lines) {
      if (INGREDIENTS_HEADER.test(line)) into = ingredientLines
      else if (STEPS_HEADER.test(line)) into = stepLines
      else (into ?? (startsWithAmount(line) ? ingredientLines : stepLines)).push(line)
    }
  } else {
    // Ingredients run until the first long line that doesn't start with an
    // amount, once at least one ingredient has been seen.
    let inSteps = false
    for (const line of lines) {
      const looksLikeStep = !startsWithAmount(line) && (line.length > 60 || STEP_NUMBER.test(line) || /[.!]$/.test(line))
      if (!inSteps && looksLikeStep && ingredientLines.length > 0) inSteps = true
      ;(inSteps ? stepLines : ingredientLines).push(line)
    }
  }

  return {
    title,
    ingredients: parseIngredients(ingredientLines.join('\n')),
    steps: parseSteps(stepLines.join('\n')),
  }
}

/** The steps box: one step per line (or per paragraph), numbers dropped. */
export function parseSteps(text: string): string[] {
  return text
    .split('\n')
    .map((l) => l.trim().replace(STEP_NUMBER, '').trim())
    .filter(Boolean)
    .map((l) => l.slice(0, 2000))
    .slice(0, 100)
}

const HOURS = new RegExp(`(${NUMBER})(?:\\s*[-–]\\s*(${NUMBER}))?\\s*(?:hours?|hrs?)\\b`, 'i')

/** Minutes mentioned in a step, for its timer button: "bake 25 min" → 25. */
export function minutesIn(step: string): number | null {
  // For a range ("20-25 min") the timer runs to the top of it.
  const m = step.match(/(\d{1,3})(?:\s*[-–]\s*(\d{1,3}))?\s*(?:min|mins|minutes?)\b/i)
  const h = step.match(HOURS)
  const total = (h ? readNumber(h[2] ?? h[1]) * 60 : 0) + (m ? Number(m[2] ?? m[1]) : 0)
  return total > 0 ? Math.round(total) : null
}

// ---------------------------------------------------------------------------
// Into the shopping list
// ---------------------------------------------------------------------------

/** What one ingredient becomes on the grocery list, before you tap off what's at home. */
export interface ShoppingLine {
  key: string
  name: string
  quantity: number
  unit: string | null
  /** Grams or millilitres, so lines can be added up; null when not measured. */
  measured: { kind: 'mass' | 'volume'; base: number } | null
  /** Just the name: a spoonful of salt means "buy salt if we're out". */
  plain: boolean
  section: Section
  /** Starts unticked on the sheet, because we usually have it. */
  atHome: boolean
}

export interface Memory {
  section: Section
  usually_at_home: boolean
}

const MAX_QUANTITY = 99

const capitalise = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** "1500 g" → "1.5 kg", "250 ml" → "2.5 dl", "1200 ml" → "1.2 l". */
export function formatMeasured(kind: 'mass' | 'volume', base: number): string {
  const n = (x: number) => formatNumber(x, false)
  if (kind === 'mass') return base >= 1000 ? `${n(base / 1000)} kg` : `${n(roundMeasured(base, 'g'))} g`
  if (base >= 1000) return `${n(base / 1000)} l`
  if (base >= 100) return `${n(base / 100)} dl`
  return `${n(roundMeasured(base, 'ml'))} ml`
}

function toShopping(
  ing: Ingredient,
  factor: number,
  memory: ReadonlyMap<string, Memory>,
  sections: ReadonlyMap<string, Section>,
): ShoppingLine {
  const key = nameKey(ing.name)
  const remembered = memory.get(key)
  const base = {
    key,
    name: capitalise(ing.name.trim()),
    section: guessSection(ing.name, sections),
    atHome: remembered?.usually_at_home ?? false,
  }
  const info = unitInfo(ing.unit)
  const amount = ing.amount === undefined ? undefined : ing.amount * factor

  if (amount !== undefined && info && (info.kind === 'mass' || info.kind === 'volume')) {
    const total = amount * info.base
    return { ...base, quantity: 1, unit: formatMeasured(info.kind, total), measured: { kind: info.kind, base: total }, plain: false }
  }
  if (amount !== undefined && (!info || info.kind === 'count')) {
    const quantity = Math.min(Math.max(Math.ceil(amount - 0.01), 1), MAX_QUANTITY)
    return { ...base, quantity, unit: null, measured: null, plain: false }
  }
  return { ...base, quantity: 1, unit: null, measured: null, plain: true }
}

/** Adds b into a, when they can be added up. Returns null when they can't. */
function combine(a: ShoppingLine, b: ShoppingLine): ShoppingLine | null {
  if (b.plain) return a
  if (a.plain) return { ...b, atHome: a.atHome }
  if (a.measured && b.measured) {
    if (a.measured.kind !== b.measured.kind) return null
    const total = a.measured.base + b.measured.base
    return { ...a, unit: formatMeasured(a.measured.kind, total), measured: { kind: a.measured.kind, base: total } }
  }
  if (!a.measured && !b.measured) return { ...a, quantity: Math.min(a.quantity + b.quantity, MAX_QUANTITY) }
  return null
}

/**
 * The recipe's ingredients as grocery lines, scaled, with the same food
 * written twice (butter in the dough and the filling) added up.
 */
export function shoppingLines(
  lines: IngredientLine[],
  factor: number,
  memory: ReadonlyMap<string, Memory> = new Map(),
): ShoppingLine[] {
  const out: ShoppingLine[] = []
  const sections = new Map([...memory].map(([k, m]) => [k, m.section]))
  for (const line of lines) {
    if (isHeading(line)) continue
    const next = toShopping(line, factor, memory, sections)
    const i = out.findIndex((o) => o.key === next.key)
    const merged = i >= 0 ? combine(out[i], next) : null
    if (merged) out[i] = merged
    else out.push(next)
  }
  return out
}

/** What's already on the grocery list and not yet found. */
export interface OnList {
  id: string
  name: string
  quantity: number
  got: number
  unit: string | null
  note: string | null
}

export type ListChange =
  | { kind: 'add'; line: ShoppingLine; note: string }
  | { kind: 'top_up'; id: string; quantity: number; unit: string | null; note: string | null }
  | { kind: 'already'; id: string }

/** "500 g" → 500 g of mass; "2 dl" → 200 ml of volume; anything else → null. */
export function readMeasured(unitText: string | null): ShoppingLine['measured'] {
  const m = unitText?.match(/^(\d+(?:[.,]\d+)?) ?([a-z]+)$/i)
  const info = m ? unitInfo(m[2]) : undefined
  if (!m || !info || (info.kind !== 'mass' && info.kind !== 'volume')) return null
  return { kind: info.kind, base: Number(m[1].replace(',', '.')) * info.base }
}

function forNote(existing: string | null, recipe: string): string | null {
  const tag = `for ${recipe}`
  if (!existing) return tag.slice(0, 200)
  if (existing.toLowerCase().includes(recipe.toLowerCase())) return existing
  return `${existing}, ${tag}`.slice(0, 200)
}

/**
 * Works out what to do on the grocery list for each line you kept ticked:
 * add it, top up what's already there (2 onions + 1 onion = 3; 500 g + 200 g
 * = 700 g), or leave it ("on the list") when it can't sensibly be added up.
 */
export function planListChanges(lines: ShoppingLine[], onList: OnList[], recipeTitle: string): ListChange[] {
  const byKey = new Map(onList.filter((i) => i.got < i.quantity).map((i) => [nameKey(i.name), i]))
  return lines.map((line): ListChange => {
    const there = byKey.get(line.key)
    if (!there) return { kind: 'add', line, note: forNote(null, recipeTitle) ?? '' }
    if (line.plain) return { kind: 'already', id: there.id }

    const note = forNote(there.note, recipeTitle)
    const measuredThere = readMeasured(there.unit)
    if (line.measured && !there.unit && there.quantity === 1) {
      return { kind: 'top_up', id: there.id, quantity: there.quantity, unit: line.unit, note }
    }
    if (line.measured && measuredThere && measuredThere.kind === line.measured.kind) {
      const unit = formatMeasured(line.measured.kind, measuredThere.base + line.measured.base)
      return { kind: 'top_up', id: there.id, quantity: there.quantity, unit, note }
    }
    if (!line.measured && !there.unit) {
      return { kind: 'top_up', id: there.id, quantity: Math.min(there.quantity + line.quantity, MAX_QUANTITY), unit: null, note }
    }
    return { kind: 'already', id: there.id }
  })
}

// ---------------------------------------------------------------------------
// Finding recipes
// ---------------------------------------------------------------------------

export interface Searchable {
  title: string
  tags: string[]
  ingredients: IngredientLine[]
}

const fold = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')

/** Every word typed must appear in the title, a tag or an ingredient. */
export function matchesSearch(recipe: Searchable, query: string): boolean {
  const words = fold(query).split(/\s+/).filter(Boolean)
  if (!words.length) return true
  const haystack = fold(
    [recipe.title, ...recipe.tags, ...recipe.ingredients.map((l) => (isHeading(l) ? '' : l.name))].join(' '),
  )
  return words.every((w) => haystack.includes(w))
}
