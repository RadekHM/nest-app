// The coin jar: finishing things in Nest earns coins for our living room.
// The database does all the counting (see the coins migration); this holds
// the shapes it answers with and the words for the screen.

export interface CoinEntry {
  id: number
  /** Who earned it, or null when it was both of us together. */
  person: string | null
  reason: string
  coins: number
}

export interface CoinJar {
  coins: number
  /** Who filled it, in all and since Monday. Person null is the two of us together. */
  people: { person: string | null; coins: number; week: number }[]
  /** What each thing pays, in the order to show it. */
  rates: { reason: string; coins: number }[]
}

export const NO_COINS: CoinJar = { coins: 0, people: [], rates: [] }

const WORDS: Record<string, string> = {
  'groceries.found': 'Find something on a shopping list',
  'groceries.trip': 'Finish a shopping trip',
  'todos.done': 'Finish a job',
  'recipes.added': 'Write down a recipe',
  'recipes.cooked': 'Cook a recipe from the book',
  'wishlists.added': 'Add a wish',
  'wishlists.got': 'Buy something we wished for',
  'wishlists.given': 'Give a gift',
  'games.doodle': 'Doodle guessed, for each of us',
  'games.champ': 'Find the Daily Champ',
  'games.streak': 'Every 7 days of Doodle streak',
}

/**
 * The ways to earn that make sense right now: only modules that are switched
 * on, and only reasons this version of the app has words for.
 */
export function waysToEarn(jar: CoinJar, modulesOn: string[]): { reason: string; words: string; coins: number }[] {
  return jar.rates
    .filter((r) => WORDS[r.reason] && modulesOn.includes(r.reason.split('.')[0]))
    .map((r) => ({ ...r, words: WORDS[r.reason] }))
}

/** 1205 as "1,205". */
export const coinText = (n: number) => n.toLocaleString('en-GB')
