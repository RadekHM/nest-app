// What a push carries, read the same way by the service worker (to show it)
// and by the sender (to write it). Kept free of browser types so the service
// worker, the app and the tests can all use it.

export interface PushMessage {
  title: string
  body: string
  /** Where a tap goes, inside the app: '#/m/groceries'. */
  url: string
  /** Notifications with the same tag replace each other instead of stacking. */
  tag: string
}

const clip = (text: unknown, max: number) => (typeof text === 'string' ? text.trim().slice(0, max) : '')

/** Reads a push's text, forgiving anything odd so a notification still shows. */
export function readPush(raw: string | null | undefined): PushMessage {
  let data: Record<string, unknown> = {}
  try {
    const parsed: unknown = raw ? JSON.parse(raw) : {}
    if (parsed && typeof parsed === 'object') data = parsed as Record<string, unknown>
  } catch {
    data = { body: raw }
  }
  const url = clip(data.url, 200)
  return {
    title: clip(data.title, 80) || 'Nest',
    body: clip(data.body, 300),
    url: url.startsWith('#/') ? url : '#/',
    tag: clip(data.tag, 64) || 'nest',
  }
}

/** The full address a tap opens: always inside the app, never elsewhere. */
export function openUrl(scope: string, url: unknown): string {
  const hash = typeof url === 'string' && url.startsWith('#/') ? url : '#/'
  return scope.replace(/#.*$/, '') + hash
}
