// Wishes' helper on the server, for two things a phone can't do itself:
//
//   { action: 'read', url }  reads a shop page for the product's name,
//                            picture and price. Browsers won't let the app
//                            read another website, so this fetches it.
//   { action: 'rates' }      makes sure today's EUR and USD rates from Norges
//                            Bank are in exchange_rates (at most every 12 h).
//
// Only signed-in people of the nest may call it. Pages are fetched with a
// 5 second limit and at most 2 MB read; only public web addresses.
import { createClient } from 'npm:@supabase/supabase-js@2'
import { fetchable, NORGES_BANK_URL, parseNorgesBank, readPage, type LinkInfo } from './parse.ts'

const TIMEOUT_MS = 5_000
const MAX_BYTES = 2_000_000
const RATES_EVERY_MS = 12 * 60 * 60 * 1000

const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Content-Type': 'application/json',
}

const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers })

const NOTHING: LinkInfo = { name: null, image: null, price: null, currency: null }

/** Reads at most `max` bytes of a response as text. */
async function readSome(res: Response, max: number): Promise<string> {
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

async function readLink(link: string): Promise<LinkInfo> {
  const url = fetchable(link)
  if (!url) return NOTHING
  try {
    const res = await fetch(url.href, {
      redirect: 'follow',
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: {
        // Many shops only send their product tags to something browser-like.
        'User-Agent': 'Mozilla/5.0 (compatible; NestWishes/1.0; +https://radekhm.github.io/nest-app/)',
        Accept: 'text/html,application/xhtml+xml',
        'Accept-Language': 'en,nb;q=0.8',
      },
    })
    if (!res.ok || !fetchable(res.url || url.href)) return NOTHING
    if (!(res.headers.get('content-type') ?? '').includes('html')) return NOTHING
    return readPage(await readSome(res, MAX_BYTES), res.url || url.href)
  } catch {
    return NOTHING
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers })
  if (req.method !== 'POST') return reply(405, { error: 'Use POST' })

  const supabaseUrl = Deno.env.get('SUPABASE_URL')!
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!

  // Only people of the nest: a signed-in user with a household.
  const asCaller = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
  })
  const { data: household } = await asCaller.rpc('my_household')
  if (!household) return reply(403, { error: 'Sign in first' })

  let body: { action?: string; url?: string }
  try {
    body = await req.json()
  } catch {
    return reply(400, { error: 'Invalid JSON' })
  }

  if (body.action === 'read') {
    if (typeof body.url !== 'string' || body.url.length > 2000) return reply(400, { error: 'Give a link' })
    return reply(200, await readLink(body.url))
  }

  if (body.action === 'rates') {
    const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } })
    const { data: have } = await admin.from('exchange_rates').select('currency, fetched_at')
    const fresh = (have ?? []).filter((r) => Date.now() - new Date(r.fetched_at).getTime() < RATES_EVERY_MS)
    if (fresh.length >= 2) return reply(200, { updated: false })
    try {
      const res = await fetch(NORGES_BANK_URL, { signal: AbortSignal.timeout(TIMEOUT_MS), headers: { Accept: 'application/json' } })
      if (!res.ok) return reply(200, { updated: false })
      const rates = parseNorgesBank(await res.json())
      if (!rates.length) return reply(200, { updated: false })
      const now = new Date().toISOString()
      const { error } = await admin.from('exchange_rates').upsert(rates.map((r) => ({ ...r, fetched_at: now })))
      return reply(200, { updated: !error })
    } catch {
      return reply(200, { updated: false })
    }
  }

  return reply(400, { error: 'Unknown action' })
})
