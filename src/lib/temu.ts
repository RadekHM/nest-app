// The Temu tab in Wishes: what we want in our next Temu order. Plain
// functions, so they're easy to test; the screen is Basket.tsx.
import type { LinkInfo, Rates } from './api'
import type { ListItem } from './live-list'
import { nameFromLink, readWish, totalOf, totalText, type Found, type ReadWish } from './wishes'

/** Temu's own item numbers ("goods id") are long: 601099512345678. */
const ID = String.raw`\d{6,20}`

/** "https://www.temu.com/no/phone-stand-g-601099512345678.html" → "601099512345678". */
export function temuIdOf(link: string): string | null {
  let url: URL
  try {
    url = new URL(link)
  } catch {
    return null
  }
  const fromPath = url.pathname.match(new RegExp(`-g-(${ID})\\.html$`, 'i'))
  if (fromPath) return fromPath[1]
  const fromQuery = url.searchParams.get('goods_id') ?? url.searchParams.get('goodsId')
  return fromQuery && new RegExp(`^${ID}$`).test(fromQuery) ? fromQuery : null
}

export function isTemuLink(link: string): boolean {
  try {
    return /(^|\.)temu\.(com|to)$/i.test(new URL(link).hostname)
  } catch {
    return false
  }
}

/** Temu's short item codes, as its "Copy ID" gives them: "PG1401549". */
const CODE = /^[A-Z]{2}\d{5,12}$/

/**
 * A page for an item number or code alone. A code has no page of its own,
 * so it opens Temu's search for it.
 */
export const temuLink = (id: string) =>
  CODE.test(id)
    ? `https://www.temu.com/search_result.html?search_key=${id}`
    : `https://www.temu.com/goods.html?goods_id=${id}`

/**
 * A product page without everything Temu adds after the "?" (where it came
 * from, ads, a share token): "https://www.temu.com/no-en/…-g-601100218100590.html".
 * Other links stay as they are.
 */
export function cleanTemuLink(link: string): string {
  try {
    const url = new URL(link)
    if (isTemuLink(link) && /-g-\d{6,20}\.html$/i.test(url.pathname)) return `${url.origin}${url.pathname}`
  } catch {
    // Not a link: leave it.
  }
  return link
}

// A bare item number, maybe with a word before it: "601099512345678",
// "ID: 601099512345678", "Goods ID 601099512345678". Nine digits or more, so
// a price like "1200" never counts.
const BARE_ID = /(?:^|\s)(?:(?:goods\s*|item\s*)?id\s*[:#]?\s*)?(\d{9,20})(?=[\s.,!]|$)/i

// Or the code Temu's "Copy ID" gives, maybe after "ID:": "PG1401549".
const BARE_CODE = /(?:^|\s)(?:(?:goods\s*|item\s*)?id\s*[:#]?\s*)?([a-z]{2}\d{5,12})(?=[\s.,!]|$)/i

export interface ReadTemu extends ReadWish {
  /** Temu's number for the item, when the text or link says it. */
  temuId: string | null
  /**
   * The link as pasted, everything after the "?" included, to read Temu's
   * page with: Temu only shows the price on some addresses (a share link's
   * own page does). The cleaned `link` is what's kept.
   */
  readFrom: string | null
}

/** The first link in the text as it was pasted, at most 2000 letters, with "&amp;" put back to "&". */
function pastedLink(text: string): string | null {
  const m = text.match(/(?:^|\s)(https?:\/\/\S+)/i)
  return m ? m[1].replace(/&amp;/g, '&').replace(/[),.!]+$/, '').slice(0, 2000) : null
}

/**
 * Reads what was pasted into the Temu box: a Temu link (with or without
 * Temu's own words around it), an item number, or a name and price typed
 * by hand like any wish. Temu's long titles are shortened.
 */
export function readTemu(text: string, ignore: Found[] = []): ReadTemu | null {
  let rest = text.trim().replace(/\s+/g, ' ')
  let temuId: string | null = null
  const bare = rest.match(BARE_ID) ?? rest.match(BARE_CODE)
  if (bare) {
    temuId = bare[1].toUpperCase()
    rest = (rest.slice(0, bare.index) + rest.slice((bare.index ?? 0) + bare[0].length)).trim()
  }
  if (!rest) {
    if (!temuId) return null
    // Only a number: name it for now; Temu's page can say better.
    const link = temuLink(temuId)
    // A code only opens Temu's search, which has nothing to read.
    const readFrom = CODE.test(temuId) ? null : link
    return { name: 'Temu item', price: null, currency: null, link, words: {}, guessed: true, temuId, readFrom }
  }
  const read = readWish(rest, ignore)
  if (!read) return null
  if (read.link) {
    temuId = temuIdOf(read.link) ?? temuId
    read.link = cleanTemuLink(read.link)
  }
  if (!read.link && temuId) read.link = temuLink(temuId)
  // Temu's share text ("Check this out on Temu…") isn't a name.
  const sharedWords = !read.guessed && read.link !== null && /\btemu\b/i.test(read.name)
  const guessed = read.guessed || sharedWords
  const name = guessed ? (read.link ? nameFromLink(read.link) : null) : read.name
  const pasted = pastedLink(rest)
  const readFrom = read.link ? (pasted ?? (temuId && CODE.test(temuId) ? null : read.link)) : null
  return { ...read, name: shortTitle(name ?? 'Temu item'), guessed, temuId, readFrom }
}

const SHORT = 40

/**
 * Temu's titles are long: "1pc Adjustable Phone Stand, Aluminum Alloy
 * Desktop Holder For iPhone…" → "Adjustable Phone Stand". Keeps the part
 * before the first comma or dash, without a leading "1pc", and at most
 * about 40 letters, cut between words.
 */
export function shortTitle(title: string): string {
  let t = title
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\d+\s*(pcs?|pieces?|sets?|pairs?)\b[\s,/-]*/i, '')
  const cut = t.search(/,| \| | - | – | — |\s\(| with | for /i)
  if (cut > 3) t = t.slice(0, cut)
  t = t.trim()
  if (t.length > SHORT) {
    const words = t.slice(0, SHORT + 1).split(' ')
    t = words.length > 1 ? words.slice(0, -1).join(' ') : t.slice(0, SHORT)
  }
  t = t.replace(/[\s,.;:–—-]+$/, '')
  if (!t) return 'Temu item'
  return /[A-Z]/.test(t.split(' ')[0].slice(1)) ? t : t.charAt(0).toUpperCase() + t.slice(1)
}

/** What Temu's page adds to what was pasted: never overriding what was typed. */
export function fromTemuPage(read: ReadTemu, info: LinkInfo | null) {
  const temuId = read.temuId ?? (info?.url ? temuIdOf(info.url) : null)
  return {
    name: read.guessed && info?.name ? shortTitle(info.name) : read.name,
    price: read.price ?? info?.price ?? null,
    currency: read.price !== null ? read.currency : (info?.currency ?? null),
    image: info?.image ?? null,
    // The page's own address, when the link was a share link.
    link: info?.url && isTemuLink(info.url) && temuIdOf(info.url) ? cleanTemuLink(info.url).slice(0, 500) : read.link,
    temuId,
  }
}

/** The item already wanted under this number, if any. */
export function wantedAlready<T extends Pick<ListItem, 'id' | 'done_at' | 'temu_id'>>(items: T[], temuId: string | null, except?: string): T | null {
  if (!temuId) return null
  return items.find((i) => i.temu_id === temuId && i.done_at === null && i.id !== except) ?? null
}

// ---------------------------------------------------------------------------
// What's shown
// ---------------------------------------------------------------------------

/** What the next order comes to, counting how many of each: "About 640 kr". */
export function basketTotal(items: Pick<ListItem, 'price' | 'currency' | 'quantity'>[], rates: Rates): string | null {
  return totalText(totalOf(items.map((i) => ({ price: i.price === null ? null : i.price * i.quantity, currency: i.currency })), rates))
}

/** "12 for the next order · About 640 kr". */
export function basketLead(count: number, total: string | null): string {
  if (!count) return 'What we want in the next Temu order'
  return `${count} for the next order${total ? ` · ${total}` : ''}`
}

/** The word in Everything on Temu: "4 for Temu". */
export function temuBlurb(count: number): string | null {
  return count ? `${count} for Temu` : null
}
