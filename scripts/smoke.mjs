// Checks the live Nest app and its Supabase project from the outside, the way
// a phone sees them. Runs in GitHub Actions after each deploy (smoke.yml).
//
// It never logs in: it only uses public values from .env.production and a
// made-up username, so it can't change anything.
//
//   SITE_URL=https://radekhm.github.io/nest-app/ node scripts/smoke.mjs
import { readFileSync } from 'node:fs'
import { chromium } from 'playwright'

const SITE = process.env.SITE_URL ?? 'https://radekhm.github.io/nest-app/'
const env = Object.fromEntries(
  readFileSync(new URL('../.env.production', import.meta.url), 'utf8')
    .split('\n')
    .filter((line) => /^\w+=/.test(line))
    .map((line) => line.split(/=(.*)/s).slice(0, 2)),
)
const SUPABASE = env.VITE_SUPABASE_URL
const KEY = env.VITE_SUPABASE_PUBLISHABLE_KEY

const results = []
const check = async (name, fn) => {
  try {
    const note = await fn()
    results.push({ name, ok: true, note })
  } catch (err) {
    results.push({ name, ok: false, note: err instanceof Error ? err.message : String(err) })
  }
}
const expect = (cond, message) => {
  if (!cond) throw new Error(message)
}
const sb = (path, init = {}) =>
  fetch(`${SUPABASE}${path}`, { ...init, headers: { apikey: KEY, 'Content-Type': 'application/json', ...init.headers } })

// --- Supabase, from outside ---------------------------------------------

await check('Supabase settings: sign-ups are off, no email confirmation', async () => {
  const res = await sb('/auth/v1/settings')
  expect(res.ok, `settings answered ${res.status}`)
  const s = await res.json()
  expect(s.disable_signup === true, 'Anyone can sign up. Turn off "Allow new users to sign up" in Authentication → Sign In / Providers.')
  expect(s.mailer_autoconfirm === true, 'Email confirmation is on. Turn off "Confirm email" in Authentication → Sign In / Providers → Email.')
  return 'disable_signup and mailer_autoconfirm are both true'
})

await check('Database is awake (ping)', async () => {
  const res = await sb('/rest/v1/rpc/ping', { method: 'POST', body: '{}' })
  expect(res.ok, `ping answered ${res.status}`)
})

await check('Strangers see no one (profiles are private)', async () => {
  const res = await sb('/rest/v1/profiles?select=id')
  const rows = res.ok ? await res.json() : []
  expect(Array.isArray(rows) && rows.length === 0, `a logged-out visitor got ${rows.length} profile rows`)
  return res.ok ? 'empty list' : `refused (${res.status})`
})

await check('Strangers cannot call is_admin()', async () => {
  const res = await sb('/rest/v1/rpc/is_admin', { method: 'POST', body: '{}' })
  expect(!res.ok, 'a logged-out visitor could call is_admin()')
  return `refused (${res.status})`
})

await check('Admin function is up and refuses strangers', async () => {
  const res = await sb('/functions/v1/admin', { method: 'POST', body: JSON.stringify({ action: 'rename_user' }) })
  expect(res.status === 401 || res.status === 403, `admin function answered ${res.status}`)
  return `refused (${res.status})`
})

// --- The app in a phone-sized browser ------------------------------------

const browser = await chromium.launch()
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
const page = await context.newPage()
const username = page.locator('input[name="username"]')
const password = page.locator('input[name="password"]')
const problems = []
// A wrong password makes Supabase answer 400, which Chrome logs. That one is expected.
const expected = (text) => /status of 400/.test(text)
page.on('console', (msg) => msg.type() === 'error' && !expected(msg.text()) && problems.push(`console: ${msg.text()}`))
page.on('pageerror', (err) => problems.push(`page error: ${err.message}`))
page.on('response', (res) => {
  if (res.status() >= 400 && res.url().startsWith(SITE)) problems.push(`${res.status()} ${res.url()}`)
})

await check('App opens on the login screen', async () => {
  await page.goto(SITE, { waitUntil: 'networkidle' })
  await page.getByRole('heading', { name: 'Welcome home' }).waitFor({ timeout: 15_000 })
  expect(await username.isVisible(), 'no username field')
  expect(await password.isVisible(), 'no password field')
})

await check('Fits a phone screen (no sideways scrolling)', async () => {
  const [scroll, client] = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth])
  expect(scroll <= client, `page is ${scroll}px wide on a ${client}px screen`)
})

await check('Installable: manifest and icons load', async () => {
  const href = await page.locator('link[rel="manifest"]').getAttribute('href')
  expect(href, 'no manifest link')
  const manifestUrl = new URL(href, page.url())
  const manifest = await (await fetch(manifestUrl)).json()
  expect(manifest.name === 'Nest', `manifest name is ${manifest.name}`)
  expect(manifest.display === 'standalone', `display is ${manifest.display}`)
  for (const icon of manifest.icons ?? []) {
    const res = await fetch(new URL(icon.src, manifestUrl))
    expect(res.ok, `icon ${icon.src} answered ${res.status}`)
  }
  const touch = await page.locator('link[rel="apple-touch-icon"]').getAttribute('href')
  if (touch) expect((await fetch(new URL(touch, page.url()))).ok, 'apple-touch-icon is missing')
  return `${manifest.icons?.length ?? 0} icons`
})

await check('Works offline: service worker is running', async () => {
  const scope = await page.evaluate(async () => {
    const reg = await Promise.race([navigator.serviceWorker.ready, new Promise((r) => setTimeout(() => r(null), 15_000))])
    return reg ? reg.scope : null
  })
  expect(scope, 'no service worker after 15 seconds')
  return scope
})

await check('A wrong password shows the friendly message', async () => {
  await username.fill('smoke_check')
  await password.fill('not-a-real-password')
  await page.getByRole('button', { name: 'Come in' }).click()
  const alert = page.getByRole('alert')
  await alert.waitFor({ timeout: 15_000 })
  const text = await alert.innerText()
  expect(/didn't match/.test(text), `alert says: ${text}`)
})

await page.screenshot({ path: 'smoke-login.png' })
await browser.close()

await check('No errors in the browser', async () => {
  expect(problems.length === 0, problems.join('\n'))
})

// --- Report ----------------------------------------------------------------

const lines = results.map((r) => `${r.ok ? '✅' : '❌'} ${r.name}${r.note ? ` — ${r.note}` : ''}`)
console.log(lines.join('\n'))
if (process.env.GITHUB_STEP_SUMMARY) {
  const { appendFileSync } = await import('node:fs')
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## Nest smoke check\n\n${lines.join('\n\n')}\n`)
}
for (const r of results.filter((r) => !r.ok)) console.log(`::error title=${r.name}::${r.note.replace(/\n/g, '%0A')}`)
process.exit(results.every((r) => r.ok) ? 0 : 1)
