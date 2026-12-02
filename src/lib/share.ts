// Sharing to Nest from another app (Android): the Temu app, a shop's app or
// the browser's Share button. The phone opens Nest with what was shared in
// the address (see share_target in vite.config.ts). It's kept on the phone
// until an add box in Wishes takes it, so it survives signing in first.
import { isTemuLink } from './temu'
import { readLocal, writeLocal } from './storage'

export const SHARED_KEY = 'nest.shared'
const TAB_KEY = 'nest.wishes.shelf'

/** The address parameters the manifest asks for. */
export const SHARE_PARAMS = { title: 'shared_title', text: 'shared_text', url: 'shared_url' } as const

/**
 * What was shared, as one line for an add box: the text and the link, and
 * the title only when the text is nothing but a link (it's often the
 * product's name then; otherwise it's usually the app's).
 */
export function sharedText(params: URLSearchParams): string | null {
  const clean = (v: string | null) => (v ?? '').replace(/\s+/g, ' ').trim()
  const title = clean(params.get(SHARE_PARAMS.title))
  let text = clean(params.get(SHARE_PARAMS.text))
  const url = clean(params.get(SHARE_PARAMS.url))
  if (url && !text.includes(url)) text = `${text} ${url}`.trim()
  if (title && /^https?:\/\/\S+$/i.test(text) && !/^https?:\/\//i.test(title)) text = `${title} ${text}`
  return text ? text.slice(0, 800) : null
}

/** The first link in some text. */
const linkIn = (text: string) => text.match(/https?:\/\/\S+/i)?.[0] ?? null

/**
 * Called once as the app starts: if it was opened by a share, keeps what was
 * shared, picks the Wishes tab it belongs on (Temu for a Temu link), and
 * moves to Wishes with a clean address.
 */
export function catchShare(location: Location = window.location, history: History = window.history): boolean {
  const params = new URLSearchParams(location.search)
  if (!Object.values(SHARE_PARAMS).some((p) => params.has(p))) return false
  const text = sharedText(params)
  if (text) {
    writeLocal(SHARED_KEY, text)
    const link = linkIn(text)
    const temu = (link !== null && isTemuLink(link)) || /\btemu\b/i.test(text)
    const tab = readLocal(TAB_KEY)
    // Not onto a secret shelf by accident, and only Temu things on Temu.
    if (temu) writeLocal(TAB_KEY, 'temu')
    else if (tab === 'temu' || tab === 'theirs') writeLocal(TAB_KEY, null)
  }
  history.replaceState(null, '', `${location.pathname}#/m/wishlists`)
  return true
}

/** What was shared and not yet put in an add box. */
export const readShared = (): string | null => readLocal(SHARED_KEY)

/** The add box has it now. */
export const clearShared = () => writeLocal(SHARED_KEY, null)
