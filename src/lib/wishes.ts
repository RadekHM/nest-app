// The thinking behind Wishes, kept free of React and Supabase so it is easy
// to test: reading a price, a currency and a link out of what someone typed,
// sorting a shelf by priority and drag order, the Ours total in kroner, the
// steps of a surprise, when the next birthday is, and the Home card's words.
import type { ClaimState, LinkInfo, Occasion, OccasionKind, Profile, Rates, WishClaim } from './api'
import type { Currency, ListItem, WishFields } from './live-list'

export const CURRENCIES: Currency[] = ['NOK', 'EUR', 'USD']

// ---------------------------------------------------------------------------
// Priority
// ---------------------------------------------------------------------------

export type Love = 1 | 2 | 3

export const LOVES: { love: Love; name: string }[] = [
  { love: 3, name: 'Must have' },
  { love: 2, name: 'Want' },
  { love: 1, name: 'Nice to have' },
]

/** A new wish is a "want" until someone says otherwise. */
export const DEFAULT_LOVE: Love = 2

export const loveOf = (wish: Pick<WishFields, 'love'>): Love =>
  wish.love === 1 || wish.love === 2 || wish.love === 3 ? wish.love : DEFAULT_LOVE

export const loveName = (love: Love) => LOVES.find((l) => l.love === love)?.name ?? 'Want'

// ---------------------------------------------------------------------------
// Reading what someone typed
// ---------------------------------------------------------------------------

/** One thing the add box picked out of the text, shown as a chip. */
export type Found = 'price' | 'link'

export interface ReadWish {
  name: string
  price: number | null
  currency: Currency | null
  link: string | null
  /** The words each piece was read from, to show on its chip. */
  words: Partial<Record<Found, string>>
  /** Only a link was given, so the name is a guess the shop's page can replace. */
  guessed: boolean
}

const URL_PATTERN = /(?:^|\s)(https?:\/\/[^\s]+)/i

/**
 * "1 200", "1200,50", "89.90", "1,200" → a number. A separator followed by
 * exactly three digits groups thousands; one or two digits are the decimals.
 */
export function readAmount(text: string): number | null {
  const t = text.trim().replace(/,-$/, '').replace(/\s/g, '')
  if (!/^\d[\d.,]*$/.test(t)) return null
  const parts = t.split(/[.,]/)
  const last = parts[parts.length - 1]
  let whole: string
  let cents = ''
  if (parts.length > 1 && last.length <= 2) {
    whole = parts.slice(0, -1).join('')
    cents = last
    // "1.200,50": every other separator must group thousands.
    if (parts.slice(1, -1).some((p) => p.length !== 3)) return null
  } else {
    if (parts.slice(1).some((p) => p.length !== 3)) return null
    whole = parts.join('')
  }
  const n = Number(`${whole}${cents ? `.${cents}` : ''}`)
  return Number.isFinite(n) && n < 100_000_000 ? Math.round(n * 100) / 100 : null
}

const AMOUNT = String.raw`(\d{1,3}(?:[ .,]\d{3})+(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?)(?:,-)?`
const NOK_WORDS = String.raw`(?:kr\.?|kroner|nok|,-)`
const EUR_WORDS = String.raw`(?:eur|euro|euros)`
const USD_WORDS = String.raw`(?:usd|dollars?|bucks)`

interface PriceRule {
  currency: Currency
  pattern: RegExp
}

// Tried at the end of the text, then at the start: "Lamp €89" and "€89 lamp".
const PRICE_RULES: PriceRule[] = [
  { currency: 'EUR', pattern: new RegExp(String.raw`€ ?${AMOUNT}`) },
  { currency: 'EUR', pattern: new RegExp(String.raw`${AMOUNT} ?€`) },
  { currency: 'EUR', pattern: new RegExp(String.raw`${AMOUNT} ?${EUR_WORDS}`) },
  { currency: 'EUR', pattern: new RegExp(String.raw`${EUR_WORDS} ?${AMOUNT}`) },
  { currency: 'USD', pattern: new RegExp(String.raw`(?:us)?\$ ?${AMOUNT}`) },
  { currency: 'USD', pattern: new RegExp(String.raw`${AMOUNT} ?\$`) },
  { currency: 'USD', pattern: new RegExp(String.raw`${AMOUNT} ?${USD_WORDS}`) },
  { currency: 'USD', pattern: new RegExp(String.raw`${USD_WORDS} ?${AMOUNT}`) },
  { currency: 'NOK', pattern: new RegExp(String.raw`${AMOUNT} ?${NOK_WORDS}`) },
  { currency: 'NOK', pattern: new RegExp(String.raw`(?:kr\.?|nok) ?${AMOUNT}`) },
  { currency: 'NOK', pattern: new RegExp(String.raw`(\d{1,3}(?:[ .]\d{3})+|\d+),-`) },
]

const COMPILED = PRICE_RULES.map((rule) => ({
  ...rule,
  atEnd: new RegExp(String.raw`(?:^|\s)${rule.pattern.source}[.!]?$`, 'i'),
  atStart: new RegExp(String.raw`^${rule.pattern.source}(?:\s|,|$)`, 'i'),
}))

// A bare number at the end is a price in kroner if it has three or more
// digits, so "Running shoes 1200" works but "iPhone 15" stays a name.
const BARE_PRICE = /(?:^|\s)(\d{1,3}(?: \d{3})+|\d{3,})$/

/**
 * Reads what someone typed or pasted into the add box. "Running shoes 1200
 * kr" is "Running shoes" at 1 200 kroner; a pasted link is kept as the link.
 *
 * `ignore` leaves a piece in the name, for when someone taps its chip away.
 */
export function readWish(text: string, ignore: Found[] = []): ReadWish | null {
  let rest = text.trim().replace(/\s+/g, ' ')
  const words: ReadWish['words'] = {}
  let link: string | null = null
  let price: number | null = null
  let currency: Currency | null = null

  if (!ignore.includes('link')) {
    const m = rest.match(URL_PATTERN)
    if (m) {
      link = m[1].replace(/[),.!]+$/, '').slice(0, 500)
      words.link = shopName(link) ?? link
      rest = (rest.slice(0, m.index) + rest.slice((m.index ?? 0) + m[0].length)).trim().replace(/\s+/g, ' ')
    }
  }

  if (!ignore.includes('price')) {
    for (const rule of COMPILED) {
      const end = rest.match(rule.atEnd)
      const start = end ? null : rest.match(rule.atStart)
      const m = end ?? start
      if (!m) continue
      const amount = readAmount(m[1])
      if (amount === null) continue
      const remaining = (end ? rest.slice(0, m.index) : rest.slice(m[0].length)).trim().replace(/^[,-]\s*|\s*[,-]$/g, '')
      if (!remaining && !link) continue
      price = amount
      currency = rule.currency
      words.price = m[0].trim().replace(/[,.!]$/, '')
      rest = remaining
      break
    }
    if (price === null) {
      const m = rest.match(BARE_PRICE)
      const remaining = m ? rest.slice(0, m.index).trim() : ''
      if (m && remaining) {
        price = readAmount(m[1])
        currency = 'NOK'
        words.price = m[1]
        rest = remaining
      }
    }
  }

  const guessed = !rest && !!link
  if (!rest && link) rest = nameFromLink(link) ?? shopName(link) ?? 'Something nice'
  if (!rest) return null
  // "iPhone" keeps its small i; "running shoes" gets a capital.
  const first = rest.split(' ')[0]
  const name = /[A-Z]/.test(first.slice(1)) ? rest : rest.charAt(0).toUpperCase() + rest.slice(1)
  return { name: name.slice(0, 80), price, currency, link, words, guessed }
}

/** What the shop page adds to what was typed: never overriding it. */
export function fromShopPage(read: ReadWish, info: LinkInfo | null) {
  // A pasted link alone is named from its address until the page says better.
  const placeholder = read.guessed
  return {
    name: placeholder && info?.name ? info.name : read.name,
    price: read.price ?? info?.price ?? null,
    currency: read.price !== null ? read.currency : (info?.currency ?? null),
    image: info?.image ?? null,
    placeholder,
  }
}

/**
 * Most shops put the product's name in the address:
 * ".../3d-printere/bambu-lab-p1s-combo-3d-skriver?..." → "bambu lab p1s combo 3d skriver".
 * Takes the last part of the path that reads like words, without long
 * product numbers. Null when nothing does, like "/p/12345".
 */
export function nameFromLink(link: string): string | null {
  let parts: string[]
  try {
    parts = new URL(link).pathname.split('/')
  } catch {
    return null
  }
  for (const part of parts.reverse()) {
    let text: string
    try {
      text = decodeURIComponent(part)
    } catch {
      text = part
    }
    const words = text
      .replace(/\.(html?|aspx?|php)$/i, '')
      // Temu's item number: "phone-stand-g-601099512345678".
      .replace(/-g-\d{6,}$/i, '')
      .split(/[-_+\s]+/)
      // Product numbers and codes like 00263850 or B0CX23V2ZK.
      .filter((w) => w && !/^\d{5,}$/.test(w) && !(/\d/.test(w) && /[a-z]/i.test(w) && w.length >= 8))
    if (words.length >= 2 && words.some((w) => /\p{L}{3,}/u.test(w))) return words.join(' ').slice(0, 80)
  }
  return null
}

/** "https://www.xxl.no/sko/…" → "xxl.no". */
export function shopName(link: string): string | null {
  try {
    const host = new URL(link).hostname.toLowerCase()
    return host.replace(/^(www\d?|m|shop)\./, '') || null
  } catch {
    return null
  }
}

// ---------------------------------------------------------------------------
// Prices
// ---------------------------------------------------------------------------

/** Groups thousands with a thin space, the Norwegian way: 12 490. */
function groupThousands(n: number): string {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')
}

function amountText(price: number): string {
  const whole = Math.trunc(price)
  const cents = Math.round((price - whole) * 100)
  return cents ? `${groupThousands(whole)}.${String(cents).padStart(2, '0')}` : groupThousands(whole)
}

/** "1 200 kr", "€89.90", "$45". */
export function formatPrice(price: number, currency: Currency | null): string {
  const amount = amountText(price)
  switch (currency ?? 'NOK') {
    case 'EUR':
      return `€${amount}`
    case 'USD':
      return `$${amount}`
    default:
      return `${amount} kr`
  }
}

/** The price in kroner, or null when we have no rate for its currency. */
export function inNok(price: number, currency: Currency | null, rates: Rates): number | null {
  if (!currency || currency === 'NOK') return price
  const rate = rates[currency]
  return rate ? price * rate : null
}

export interface Total {
  /** Kroner, rounded to whole kroner. */
  nok: number
  /** True when anything in it was converted from another currency. */
  converted: boolean
  /** Prices we couldn't convert yet, shown beside the total. */
  extra: { price: number; currency: Currency }[]
}

/** What the open wishes on a shelf add up to. */
export function totalOf(wishes: Pick<WishFields, 'price' | 'currency'>[], rates: Rates): Total {
  let nok = 0
  let converted = false
  const extra = new Map<Currency, number>()
  for (const w of wishes) {
    if (w.price === null) continue
    const k = inNok(w.price, w.currency, rates)
    if (k === null) extra.set(w.currency as Currency, (extra.get(w.currency as Currency) ?? 0) + w.price)
    else {
      nok += k
      if (w.currency && w.currency !== 'NOK') converted = true
    }
  }
  return {
    nok: Math.round(nok),
    converted,
    extra: [...extra].map(([currency, price]) => ({ currency, price: Math.round(price * 100) / 100 })),
  }
}

/** "About 24 990 kr + $45", or null when nothing has a price. */
export function totalText(total: Total): string | null {
  const parts: string[] = []
  if (total.nok > 0 || !total.extra.length) parts.push(`${total.converted ? 'About ' : ''}${formatPrice(total.nok, 'NOK')}`)
  for (const e of total.extra) parts.push(formatPrice(e.price, e.currency))
  if (total.nok === 0 && !total.extra.length) return null
  return parts.join(' + ')
}

// ---------------------------------------------------------------------------
// Shelves and their order
// ---------------------------------------------------------------------------

export type Shelf = 'ours' | 'mine' | 'theirs'

/** The other person in the nest, whose shelf you can see. */
export function partnerOf(members: Profile[], me: string): Profile | undefined {
  return members.find((m) => m.id !== me && !m.disabled)
}

export function shelfOf(wish: Pick<WishFields, 'wish_for'>, me: string): Shelf {
  return wish.wish_for === null ? 'ours' : wish.wish_for === me ? 'mine' : 'theirs'
}

type Sortable = Pick<ListItem, 'id' | 'created_at'> & Pick<WishFields, 'love' | 'rank'>

/** Ranks first (smallest on top), then the oldest, so a new wish lands at the bottom. */
function byRank(a: Sortable, b: Sortable): number {
  const ra = a.rank ?? Number.POSITIVE_INFINITY
  const rb = b.rank ?? Number.POSITIVE_INFINITY
  if (ra !== rb) return ra < rb ? -1 : 1
  return a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : a.id < b.id ? -1 : 1
}

export interface LoveGroup<T> {
  love: Love
  name: string
  wishes: T[]
}

/** Must have, Want, Nice to have, each in its drag order. Empty groups are left out. */
export function groupByLove<T extends Sortable>(wishes: T[]): LoveGroup<T>[] {
  return LOVES.map(({ love, name }) => ({
    love,
    name,
    wishes: wishes.filter((w) => loveOf(w) === love).sort(byRank),
  })).filter((g) => g.wishes.length > 0)
}

/** The whole shelf top to bottom: what the numbers 1, 2, 3 on Ours count. */
export function shelfOrder<T extends Sortable>(wishes: T[]): T[] {
  return groupByLove(wishes).flatMap((g) => g.wishes)
}

/**
 * The rank that puts a wish at the bottom of its group. Ranks are spaced
 * one apart, so most drags find room halfway between two neighbours.
 */
export function bottomRank(group: Sortable[]): number {
  const ranks = group.map((w) => w.rank).filter((r): r is number => r !== null)
  return ranks.length ? Math.floor(Math.max(...ranks)) + 1 : 1
}

/**
 * Moving one wish to `to` in its group (0 = top). Returns the changes to
 * send: usually just the moved wish, halfway between its new neighbours.
 * When ranks are missing or too close, the whole group is numbered afresh.
 */
export function moveWithin<T extends Sortable>(group: T[], id: string, to: number): { id: string; rank: number }[] {
  const order = [...group].sort(byRank)
  const from = order.findIndex((w) => w.id === id)
  if (from === -1) return []
  const [moved] = order.splice(from, 1)
  const at = Math.max(0, Math.min(to, order.length))
  if (at === from) return []
  order.splice(at, 0, moved)

  const above = order[at - 1]?.rank
  const below = order[at + 1]?.rank
  const neighboursRanked = (at === 0 || above !== null) && (at === order.length - 1 || below !== null)
  if (neighboursRanked) {
    let rank: number
    if (above === undefined) rank = (below as number) - 1
    else if (below === undefined) rank = (above as number) + 1
    else rank = ((above as number) + (below as number)) / 2
    const roomy = above === undefined || below === undefined || (below as number) - (above as number) > 1e-6
    if (roomy) return [{ id, rank }]
  }
  return order
    .map((w, i) => ({ id: w.id, rank: i + 1 }))
    .filter((change) => change.id === id || order.find((w) => w.id === change.id)?.rank !== change.rank)
}

// ---------------------------------------------------------------------------
// Surprises
// ---------------------------------------------------------------------------

export const CLAIM_STEPS: { state: ClaimState; name: string }[] = [
  { state: 'claimed', name: 'Claimed' },
  { state: 'bought', name: 'Bought' },
  { state: 'given', name: 'Given' },
]

export const claimStepName = (state: ClaimState) => CLAIM_STEPS.find((s) => s.state === state)?.name ?? 'Claimed'

/** The button that moves a surprise on. */
export function nextStep(state: ClaimState): { state: 'bought' | 'given'; label: string } | null {
  if (state === 'claimed') return { state: 'bought', label: 'I bought it' }
  if (state === 'bought') return { state: 'given', label: 'Given!' }
  return null
}

/** What a claim means on the screen of the person looking at it. */
export type ClaimView =
  | { kind: 'none' }
  /** You're getting this (a surprise, or a shared wish). */
  | { kind: 'mine'; claim: WishClaim }
  /** The other person is getting this shared wish. */
  | { kind: 'theirs'; claim: WishClaim }
  /** A gift you were given. */
  | { kind: 'gift'; claim: WishClaim }

export function claimView(wish: Pick<WishFields, 'wish_for'>, claim: WishClaim | undefined, me: string): ClaimView {
  if (!claim) return { kind: 'none' }
  if (claim.state === 'given' && wish.wish_for === me) return { kind: 'gift', claim }
  if (claim.claimed_by === me) return { kind: 'mine', claim }
  return { kind: 'theirs', claim }
}

/**
 * The other person marked a wish "Got it" themselves while you'd claimed it:
 * your phone tells you, so you can swap or return yours.
 */
export function gotItThemselves(wish: Pick<ListItem, 'done_at' | 'done_by'> & Pick<WishFields, 'wish_for'>, claim: WishClaim | undefined, me: string) {
  return !!claim && claim.claimed_by === me && claim.state !== 'given' && wish.done_at !== null && wish.done_by !== me
}

// ---------------------------------------------------------------------------
// What's shown where
// ---------------------------------------------------------------------------

const DAY_MS = 86_400_000

/** "Got it" wishes stay in their section this long, gifts a year. */
export const GOT_IT_DAYS = 30
export const GIFT_DAYS = 365

type Shown = Pick<ListItem, 'id' | 'done_at'> & Pick<WishFields, 'wish_for'>

export interface ShelfView<T> {
  open: T[]
  gotIt: T[]
  gifts: T[]
}

/**
 * Splits a shelf into what's still wished for, what you got yourself
 * recently, and (on your own shelf) the gifts you were given.
 */
export function splitShelf<T extends Shown>(wishes: T[], claims: ReadonlyMap<string, WishClaim>, now: Date): ShelfView<T> {
  const since = (days: number) => new Date(now.getTime() - days * DAY_MS).toISOString()
  const open: T[] = []
  const gotIt: T[] = []
  const gifts: T[] = []
  for (const w of wishes) {
    if (w.done_at === null) open.push(w)
    else if (claims.get(w.id)?.state === 'given') {
      if (w.done_at >= since(GIFT_DAYS)) gifts.push(w)
    } else if (w.done_at >= since(GOT_IT_DAYS)) gotIt.push(w)
  }
  const newest = (a: T, b: T) => ((a.done_at ?? '') < (b.done_at ?? '') ? 1 : -1)
  return { open, gotIt: gotIt.sort(newest), gifts: gifts.sort(newest) }
}

/** Temu and Gifts: bought items stay in the fold this long. */
export const BOUGHT_DAYS = 30

/**
 * Temu and Gifts: what's still wanted (oldest first, in the order it was
 * added), and what was bought lately (newest first).
 */
export function splitBought<T extends Pick<ListItem, 'done_at' | 'created_at'>>(items: T[], now: Date): { open: T[]; bought: T[] } {
  const since = new Date(now.getTime() - BOUGHT_DAYS * DAY_MS).toISOString()
  const open = items.filter((i) => i.done_at === null).sort((a, b) => (a.created_at < b.created_at ? -1 : 1))
  const bought = items
    .filter((i): i is T & { done_at: string } => i.done_at !== null && i.done_at >= since)
    .sort((a, b) => (a.done_at < b.done_at ? 1 : -1))
  return { open, bought }
}

/** "Bought by Didem · 2 Dec". */
export function boughtText(item: ListItem, byId: Map<string, Profile>, me: string): string {
  const who = item.done_by === me ? 'you' : (byId.get(item.done_by ?? '')?.display_name ?? 'someone')
  const when = item.done_at ? new Date(item.done_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : null
  return `Bought by ${who}${when ? ` · ${when}` : ''}`
}

/** "2 × 49 kr" or "49 kr". */
export function priceText(item: Pick<ListItem, 'price' | 'currency' | 'quantity'>): string | null {
  if (item.price === null) return item.quantity > 1 ? `${item.quantity} of these` : null
  const each = formatPrice(item.price, item.currency)
  return item.quantity > 1 ? `${item.quantity} × ${each}` : each
}

/** Surprises you're working on for the other person (not shared wishes). */
export function surprisesInProgress(
  wishes: (Pick<ListItem, 'id'> & Pick<WishFields, 'wish_for'>)[],
  claims: ReadonlyMap<string, WishClaim>,
  me: string,
): number {
  return wishes.filter((w) => {
    const c = claims.get(w.id)
    return c && c.claimed_by === me && c.state !== 'given' && w.wish_for !== null && w.wish_for !== me
  }).length
}

/**
 * The Home card: "5 for the home, 2 must have · 1 surprise on the way", or,
 * when an occasion is close, "5 for the home · Christmas in 12 days, 1 gift ready".
 */
export function wishesBlurb(open: { ours: number; mustHave: number; surprises: number; soon?: string | null }): string {
  const parts: string[] = []
  if (open.ours === 0) parts.push('Nothing wished for')
  else {
    parts.push(`${open.ours} for the home`)
    if (open.mustHave) parts[0] += `, ${open.mustHave} must have`
  }
  if (open.soon) parts.push(open.soon)
  else if (open.surprises) parts.push(`${open.surprises} ${open.surprises === 1 ? 'surprise' : 'surprises'} on the way`)
  return parts.join(' · ')
}

// ---------------------------------------------------------------------------
// Occasions
// ---------------------------------------------------------------------------

export const OCCASION_KINDS: { kind: OccasionKind; name: string }[] = [
  { kind: 'birthday', name: 'Birthday' },
  { kind: 'anniversary', name: 'Anniversary' },
  { kind: 'christmas', name: 'Christmas' },
  { kind: 'other', name: 'Other' },
]

export const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]

/** How many days a month can have, 29 February included. */
export const daysInMonth = (month: number) => (month === 2 ? 29 : [4, 6, 9, 11].includes(month) ? 30 : 31)

const isLeap = (year: number) => (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0

/** "14 March". */
export const dayText = (o: Pick<Occasion, 'month' | 'day'>) => `${o.day} ${MONTHS[o.month - 1]}`

/**
 * How many days until it comes round again, 0 when it's today. A 29 February
 * birthday is kept on the 28th in other years.
 */
export function daysUntil(o: Pick<Occasion, 'month' | 'day'>, today: Date): number {
  const from = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())
  const on = (year: number) => Date.UTC(year, o.month - 1, o.month === 2 && o.day === 29 && !isLeap(year) ? 28 : o.day)
  let year = today.getFullYear()
  if (on(year) < from) year += 1
  return Math.round((on(year) - from) / DAY_MS)
}

/** "today", "tomorrow", "in 12 days", or, further off, "on 14 March". */
export function whenText(o: Pick<Occasion, 'month' | 'day'>, today: Date): string {
  const days = daysUntil(o, today)
  if (days === 0) return 'today'
  if (days === 1) return 'tomorrow'
  if (days < 60) return `in ${days} days`
  return `on ${dayText(o)}`
}

/** The occasions in the order they come, the next one first. */
export function upcoming<T extends Pick<Occasion, 'month' | 'day' | 'name'>>(occasions: T[], today: Date): T[] {
  return [...occasions].sort((a, b) => daysUntil(a, today) - daysUntil(b, today) || a.name.localeCompare(b.name))
}

/** What a new occasion is called until someone types a name: "Didem's birthday". */
export function suggestedName(kind: OccasionKind, person: Pick<Profile, 'display_name'> | undefined): string {
  if (kind === 'birthday') return person ? `${person.display_name}'s birthday` : 'Birthday'
  if (kind === 'anniversary') return 'Our anniversary'
  if (kind === 'christmas') return 'Christmas'
  return ''
}

/** Your surprises planned for an occasion, and how many of them are bought. */
export function giftsFor(occasionId: string, claims: Iterable<WishClaim>, me: string): { planned: number; ready: number } {
  let planned = 0
  let ready = 0
  for (const c of claims) {
    if (c.occasion_id !== occasionId || c.claimed_by !== me || c.state === 'given') continue
    planned += 1
    if (c.state === 'bought') ready += 1
  }
  return { planned, ready }
}

/** "1 gift ready", "2 gifts planned", "3 gifts planned, 1 ready". */
export function giftsText({ planned, ready }: { planned: number; ready: number }): string | null {
  if (!planned) return null
  const gifts = `${planned} ${planned === 1 ? 'gift' : 'gifts'}`
  if (ready === planned) return `${gifts} ready`
  return ready ? `${gifts} planned, ${ready} ready` : `${gifts} planned`
}

/** An occasion this close shows on the Home card. */
export const SOON_DAYS = 30

/**
 * The word in Everything on the next occasion: "Didem's birthday in 12 days,
 * 1 gift ready". The gifts are only ever your own, so the other person's
 * phone just says the day is coming.
 */
export function soonText(occasions: Occasion[], claims: Iterable<WishClaim>, me: string, today: Date): string | null {
  const next = upcoming(occasions, today)[0]
  if (!next || daysUntil(next, today) > SOON_DAYS) return null
  const gifts = giftsText(giftsFor(next.id, claims, me))
  return `${next.name} ${whenText(next, today)}${gifts ? `, ${gifts}` : ''}`
}

const SHORT_DAY: Record<Occasion['kind'], string> = {
  birthday: 'birthday',
  anniversary: 'anniversary',
  christmas: 'Christmas',
  other: 'big day',
}

/** The same day in a few words, for the gifts in the living room: "birthday in 12 days". */
export function nextBigDay(occasions: Occasion[], today: Date): string | null {
  const next = upcoming(occasions, today)[0]
  if (!next || daysUntil(next, today) > SOON_DAYS) return null
  return `${SHORT_DAY[next.kind]} ${whenText(next, today)}`
}
