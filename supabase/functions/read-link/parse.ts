// Reading a shop page and Norges Bank's rates. Plain functions with no Deno
// or network calls, so the app's tests can run them too. The recipe import
// function borrows the page helpers (jsonLd, fetchable, readSome).

export type Currency = 'NOK' | 'EUR' | 'USD'

export interface LinkInfo {
  name: string | null
  image: string | null
  price: number | null
  currency: Currency | null
}

const CURRENCY_WORDS: Record<string, Currency> = { NOK: 'NOK', KR: 'NOK', EUR: 'EUR', '€': 'EUR', USD: 'USD', $: 'USD' }

export function currencyOf(text: unknown): Currency | null {
  if (typeof text !== 'string') return null
  return CURRENCY_WORDS[text.trim().toUpperCase()] ?? null
}

/** "12990.00", "12 990,-", "1.299,50", 89.9 → a number, or null. */
export function priceOf(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) && value >= 0 && value < 1e8 ? Math.round(value * 100) / 100 : null
  if (typeof value !== 'string') return null
  const t = value.replace(/[^\d.,]/g, '')
  if (!t) return null
  const parts = t.split(/[.,]/)
  const last = parts[parts.length - 1]
  const n =
    parts.length > 1 && last.length <= 2
      ? Number(`${parts.slice(0, -1).join('')}.${last}`)
      : Number(parts.join(''))
  return priceOf(n)
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }

export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, code: string) => {
    if (code[0] === '#') {
      const n = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10)
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : whole
    }
    return ENTITIES[code.toLowerCase()] ?? whole
  })
}

/** The attributes of one tag: <meta property="og:title" content="…"> → { property, content }. */
function attributes(tag: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const m of tag.matchAll(/([a-zA-Z_:.-]+)\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/g)) {
    out[m[1].toLowerCase()] = decodeEntities(m[3] ?? m[4] ?? m[5] ?? '')
  }
  return out
}

/** <meta> tags by their property, name or itemprop. The first one wins. */
function metaTags(html: string): Map<string, string> {
  const metas = new Map<string, string>()
  for (const m of html.matchAll(/<meta\b[^>]*>/gi)) {
    const a = attributes(m[0])
    const key = (a.property ?? a.name ?? a.itemprop ?? '').toLowerCase()
    if (key && a.content !== undefined && !metas.has(key)) metas.set(key, a.content.trim())
  }
  return metas
}

type Json = unknown

/** Every object in the page's JSON-LD blocks, @graph lists opened up. */
export function jsonLd(html: string): Record<string, Json>[] {
  const found: Record<string, Json>[] = []
  const walk = (node: Json) => {
    if (Array.isArray(node)) node.forEach(walk)
    else if (node && typeof node === 'object') {
      found.push(node as Record<string, Json>)
      const graph = (node as Record<string, Json>)['@graph']
      if (graph) walk(graph)
    }
  }
  for (const m of html.matchAll(/<script\b[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      walk(JSON.parse(m[1].trim()))
    } catch {
      // A broken block on someone's shop page is not our problem.
    }
  }
  return found
}

export const isType = (node: Record<string, Json>, type: string) => {
  const t = node['@type']
  return t === type || (Array.isArray(t) && t.includes(type))
}

function imageOf(value: Json): string | null {
  if (typeof value === 'string') return value
  if (Array.isArray(value)) return imageOf(value[0])
  if (value && typeof value === 'object') return imageOf((value as Record<string, Json>).url ?? (value as Record<string, Json>).contentUrl)
  return null
}

function offerOf(value: Json): { price: number | null; currency: Currency | null } {
  const offers = Array.isArray(value) ? value : [value]
  for (const o of offers) {
    if (!o || typeof o !== 'object') continue
    const offer = o as Record<string, Json>
    const spec = offer.priceSpecification as Record<string, Json> | undefined
    const price = priceOf(offer.price ?? offer.lowPrice ?? spec?.price)
    const currency = currencyOf(offer.priceCurrency ?? spec?.priceCurrency)
    if (price !== null) return { price, currency }
  }
  return { price: null, currency: null }
}

/** "Corner sofa Lisa | Bohus" → "Corner sofa Lisa". */
export function cleanName(name: string | null | undefined): string | null {
  if (!name) return null
  const first = decodeEntities(name).replace(/\s+/g, ' ').split(/\s+[|–—]\s+|\s+-\s+(?=[^-]*$)/)[0].trim()
  return first ? first.slice(0, 80) : null
}

function absolute(url: string | null, base: string): string | null {
  if (!url) return null
  try {
    const u = new URL(url.trim(), base)
    // The app shows pictures over https only.
    if (u.protocol === 'http:') u.protocol = 'https:'
    return u.protocol === 'https:' && u.href.length <= 1000 ? u.href : null
  } catch {
    return null
  }
}

/**
 * What a shop page says about its product: the standard tags most shops
 * publish for sharing (Open Graph) and for search engines (schema.org).
 */
export function readPage(
  html: string,
  pageUrl: string,
  /** Hears why a price on the page was left out, for the log. */
  report: (why: string) => void = () => {},
): LinkInfo {
  const head = html.slice(0, 1_500_000)
  const metas = metaTags(head)
  const product = jsonLd(head).find((n) => isType(n, 'Product'))

  let price: number | null = null
  let currency: Currency | null = null
  if (product?.offers) ({ price, currency } = offerOf(product.offers))
  if (price === null) {
    price = priceOf(metas.get('product:price:amount') ?? metas.get('og:price:amount') ?? metas.get('price'))
    currency = currencyOf(metas.get('product:price:currency') ?? metas.get('og:price:currency') ?? metas.get('pricecurrency'))
  }
  // A price we can't put a known currency on is left out rather than guessed.
  if (price !== null && currency === null) {
    const said = (product?.offers ? JSON.stringify(product.offers).match(/"priceCurrency"\s*:\s*"([^"]{1,8})"/)?.[1] : null) ??
      metas.get('product:price:currency') ?? metas.get('og:price:currency') ?? 'none'
    report(`price left out: currency ${said.slice(0, 8)}`)
  }
  if (price === null || currency === null) {
    price = null
    currency = null
  }

  const title = head.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]
  const name = cleanName(
    (typeof product?.name === 'string' ? product.name : null) ?? metas.get('og:title') ?? metas.get('twitter:title') ?? title,
  )
  const image = absolute(imageOf(product?.image) ?? metas.get('og:image') ?? metas.get('og:image:url') ?? metas.get('twitter:image') ?? null, pageUrl)
  return { name, image, price, currency }
}

// ---------------------------------------------------------------------------
// Norges Bank
// ---------------------------------------------------------------------------

export const NORGES_BANK_URL = 'https://data.norges-bank.no/api/data/EXR/B.EUR+USD.NOK.SP?format=sdmx-json&lastNObservations=1&locale=en'

export interface Rate {
  currency: 'EUR' | 'USD'
  nok: number
  rate_date: string
}

/**
 * Reads Norges Bank's SDMX-JSON answer: one series per currency, each with
 * its latest observation. A series with UNIT_MULT 2 is per 100 units.
 */
export function parseNorgesBank(body: Json): Rate[] {
  const data = (body as { data?: Record<string, Json> })?.data
  const structure = data?.structure as Record<string, Json> | undefined
  const dims = (structure?.dimensions as Record<string, Json> | undefined)?.series as { id: string; values: { id: string }[] }[] | undefined
  const obsDims = (structure?.dimensions as Record<string, Json> | undefined)?.observation as { id: string; values: { id: string }[] }[] | undefined
  const attrs = (structure?.attributes as Record<string, Json> | undefined)?.series as { id: string; values: { id: string }[] }[] | undefined
  const series = ((data?.dataSets as Record<string, Json>[] | undefined)?.[0]?.series ?? {}) as Record<
    string,
    { observations?: Record<string, Json[]>; attributes?: (number | null)[] }
  >
  if (!dims || !obsDims) return []
  const baseAt = dims.findIndex((d) => d.id === 'BASE_CUR')
  const timeValues = obsDims.find((d) => d.id === 'TIME_PERIOD')?.values ?? obsDims[0]?.values ?? []
  const multAt = attrs?.findIndex((a) => a.id === 'UNIT_MULT') ?? -1

  const rates: Rate[] = []
  for (const [key, s] of Object.entries(series)) {
    const idx = key.split(':').map(Number)
    const currency = dims[baseAt]?.values[idx[baseAt]]?.id
    if (currency !== 'EUR' && currency !== 'USD') continue
    const obs = Object.entries(s.observations ?? {}).sort(([a], [b]) => Number(a) - Number(b)).at(-1)
    if (!obs) continue
    const value = Number(obs[1][0])
    const multIndex = multAt >= 0 ? s.attributes?.[multAt] : null
    const mult = multIndex !== null && multIndex !== undefined ? Number(attrs?.[multAt]?.values[multIndex]?.id ?? 0) : 0
    const nok = value / 10 ** mult
    const date = timeValues[Number(obs[0])]?.id
    if (!Number.isFinite(nok) || nok <= 0 || !date) continue
    rates.push({ currency, nok: Math.round(nok * 1e6) / 1e6, rate_date: date })
  }
  return rates
}

// ---------------------------------------------------------------------------
// Which links we fetch
// ---------------------------------------------------------------------------

/**
 * Only public web pages: http or https, a real host name, never this
 * machine or a private network address.
 */
export function fetchable(link: string): URL | null {
  let u: URL
  try {
    u = new URL(link)
  } catch {
    return null
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null
  if (u.username || u.password) return null
  const host = u.hostname.toLowerCase()
  if (!host.includes('.') || host.endsWith('.local') || host.endsWith('.internal') || host === 'localhost') return null
  // IP addresses are refused outright; shops have names.
  if (/^\d+\.\d+\.\d+\.\d+$/.test(host) || host.startsWith('[')) return null
  if (u.port && u.port !== '80' && u.port !== '443') return null
  return u
}

export type Fetcher = (url: string, init: RequestInit) => Promise<Response>

export interface Followed {
  /** The page's answer, or null when the redirects led nowhere we may go. */
  res: Response | null
  /** Where we ended up. */
  url: URL
  /** How many redirects were followed. */
  hops: number
}

/**
 * Fetches a link, following redirects one hop at a time so each next
 * address is checked to be a public one too. Share links (like Temu's
 * temu.to/…) only say which item they're about once followed.
 */
export async function followLink(
  start: URL,
  get: Fetcher,
  init: RequestInit,
  /** Hears each next address, so it's known even if a later hop fails. */
  onHop: (url: URL) => void = () => {},
  maxHops = 5,
): Promise<Followed> {
  let url = start
  for (let hops = 0; ; hops++) {
    const res = await get(url.href, { ...init, redirect: 'manual' })
    const location = res.status >= 300 && res.status < 400 ? res.headers.get('location') : null
    if (!location) return { res, url, hops }
    await res.body?.cancel()
    let next: URL | null = null
    try {
      next = fetchable(new URL(location, url).href)
    } catch {
      next = null
    }
    if (!next || hops >= maxHops) return { res: null, url, hops: hops + 1 }
    url = next
    onHop(url)
  }
}

/** Reads at most `max` bytes of a response as text. */
export async function readSome(res: Response, max: number): Promise<string> {
  const reader = res.body?.getReader()
  if (!reader) return ''
  const chunks: Uint8Array[] = []
  let size = 0
  while (size < max) {
    const { done, value } = await reader.read()
    if (done || !value) break
    chunks.push(value)
    size += value.length
  }
  await reader.cancel().catch(() => {})
  const all = new Uint8Array(Math.min(size, max))
  let at = 0
  for (const c of chunks) {
    const part = c.subarray(0, Math.min(c.length, all.length - at))
    all.set(part, at)
    at += part.length
    if (at >= all.length) break
  }
  return new TextDecoder().decode(all)
}
