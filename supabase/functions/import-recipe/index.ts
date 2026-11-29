// Recipes' import helper. Turns notebook photos or a recipe link into
// recipes for Didem to check in the edit screen; nothing is saved here.
//
//   { action: 'status' }           { ok: true, ready } — is the API key set?
//   { action: 'photo', photos }    1-4 base64 JPEGs, shrunk on the phone
//   { action: 'link', url }        any recipe web page
//
// Answers { ok: true, recipes } or { ok: false, reason }, reason being one of
// not_set_up, limit, bad_request, bad_link, no_recipe, unreadable, busy.
//
// Links are read from the page's own recipe data when it has some, which is
// free. Photos, pages without recipe data and non-English recipes go to
// Claude, at most 40 times a day per household (claim_recipe_import). The
// ANTHROPIC_API_KEY secret lives only here, never in the app.
import Anthropic from 'npm:@anthropic-ai/sdk@1.14.0'
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2'
import { fetchable, readSome } from '../read-link/parse.ts'
import {
  cleanRecipes,
  type ImportedRecipe,
  INSTRUCTIONS,
  isEnglish,
  PAGE_TASK,
  pageText,
  PHOTO_TASK,
  photosFrom,
  RECIPES_SCHEMA,
  recipesFromPage,
  TRANSLATE_TASK,
} from './parse.ts'

const MODEL = 'claude-opus-5-5'
const PAGE_TIMEOUT_MS = 8_000
const MAX_PAGE_BYTES = 3_000_000

type Reason = 'not_set_up' | 'limit' | 'bad_request' | 'bad_link' | 'no_recipe' | 'unreadable' | 'busy'

const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Content-Type': 'application/json',
}

const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers })
const found = (recipes: ImportedRecipe[]) => reply({ ok: true, recipes })
const failed = (reason: Reason) => reply({ ok: false, reason })

/** Thrown inside a step to answer with a reason. */
class Stop extends Error {
  constructor(readonly reason: Reason) {
    super(reason)
  }
}

/** Takes one of today's imports, or stops when the household has used them up. */
async function claim(asCaller: SupabaseClient, kind: 'photo' | 'link') {
  const { data, error } = await asCaller.rpc('claim_recipe_import', { kind })
  if (error) throw new Stop('busy')
  if (data !== true) throw new Stop('limit')
}

/** Asks Claude to read the recipes out of what it's given. */
async function askClaude(content: Anthropic.Beta.BetaContentBlockParam[], source: string | null): Promise<ImportedRecipe[]> {
  const client = new Anthropic({ apiKey: Deno.env.get('ANTHROPIC_API_KEY'), timeout: 120_000, maxRetries: 1 })
  let res: Anthropic.Beta.BetaMessage
  try {
    res = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 16_000,
      system: INSTRUCTIONS,
      messages: [{ role: 'user', content }],
      output_config: { effort: 'medium', format: { type: 'json_schema', schema: RECIPES_SCHEMA } },
      // If a safety check ever declines (unlikely for recipes), the API
      // retries on the model Anthropic recommends for that case.
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
    })
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) throw new Stop('not_set_up')
    if (e instanceof Anthropic.BadRequestError) throw new Stop('unreadable')
    throw new Stop('busy')
  }
  if (res.stop_reason !== 'end_turn') throw new Stop('unreadable')
  const text = res.content.map((b) => (b.type === 'text' ? b.text : '')).join('')
  try {
    return cleanRecipes(JSON.parse(text), source)
  } catch {
    throw new Stop('unreadable')
  }
}

async function fromPhotos(asCaller: SupabaseClient, value: unknown): Promise<ImportedRecipe[]> {
  const photos = photosFrom(value)
  if (!photos) throw new Stop('bad_request')
  await claim(asCaller, 'photo')
  const recipes = await askClaude(
    [
      ...photos.map((data) => ({ type: 'image' as const, source: { type: 'base64' as const, media_type: 'image/jpeg' as const, data } })),
      { type: 'text', text: PHOTO_TASK },
    ],
    null,
  )
  if (!recipes.length) throw new Stop('unreadable')
  return recipes
}

async function fromLink(asCaller: SupabaseClient, link: unknown, ready: boolean): Promise<ImportedRecipe[]> {
  if (typeof link !== 'string' || link.length > 2000) throw new Stop('bad_request')
  const url = fetchable(link.trim())
  if (!url) throw new Stop('bad_link')

  let html: string
  let pageUrl: string
  try {
    const res = await fetch(url.href, {
      redirect: 'follow',
      signal: AbortSignal.timeout(PAGE_TIMEOUT_MS),
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; NestRecipes/1.0; +https://radekhm.github.io/nest-app/)',
        Accept: 'text/html,application/xhtml+xml',
        'Accept-Language': 'en,tr;q=0.8',
      },
    })
    pageUrl = res.url || url.href
    // A redirect to somewhere private is refused like the link itself.
    if (!res.ok || !fetchable(pageUrl) || !(res.headers.get('content-type') ?? '').includes('html')) throw new Stop('bad_link')
    html = await readSome(res, MAX_PAGE_BYTES)
  } catch (e) {
    throw e instanceof Stop ? e : new Stop('bad_link')
  }

  const published = recipesFromPage(html, pageUrl)
  if (published.length && isEnglish(html, published)) return published

  // Everything past here needs Claude.
  if (!ready) throw new Stop('not_set_up')
  await claim(asCaller, 'link')
  const recipes = published.length
    ? // The page's own data, translated: shorter and more exact than its text.
      await askClaude([{ type: 'text', text: `${TRANSLATE_TASK(pageUrl)}\n\n${JSON.stringify(published)}` }], pageUrl)
    : await askClaude([{ type: 'text', text: `${PAGE_TASK(pageUrl)}\n\n${pageText(html)}` }], pageUrl)
  if (!recipes.length) throw new Stop('no_recipe')
  return recipes
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers })
  if (req.method !== 'POST') return reply({ error: 'Use POST' }, 405)

  // Only people of the nest: a signed-in user with a household.
  const asCaller = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
  })
  const { data: household } = await asCaller.rpc('my_household')
  if (!household) return reply({ error: 'Sign in first' }, 403)

  let body: { action?: string; photos?: unknown; url?: unknown }
  try {
    body = await req.json()
  } catch {
    return failed('bad_request')
  }

  const ready = !!Deno.env.get('ANTHROPIC_API_KEY')
  if (body.action === 'status') return reply({ ok: true, ready })

  try {
    if (body.action === 'photo') {
      if (!ready) return failed('not_set_up')
      return found(await fromPhotos(asCaller, body.photos))
    }
    // Links with recipe data in English work even without the key.
    if (body.action === 'link') return found(await fromLink(asCaller, body.url, ready))
    return failed('bad_request')
  } catch (e) {
    if (e instanceof Stop) return failed(e.reason)
    console.error(e)
    return failed('busy')
  }
})
