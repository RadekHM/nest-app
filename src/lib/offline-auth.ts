// Keeps a phone signed in when it has no signal.
//
// Supabase gives each login a short access pass (about 10 minutes) and a
// long-lived refresh pass. When the short one runs out, Supabase swaps the
// refresh pass for a new one, which needs the internet. Without signal that
// swap fails, and Supabase then answers "nobody is signed in" even though the
// refresh pass is still safely on the phone. These helpers let the app see
// that saved login, so it stays open, and stop it talking to the database as
// a stranger until the swap has worked.
import type { Session } from '@supabase/supabase-js'

/** Where supabase-js keeps the login on the phone (its own default name). */
export function authStorageKey(supabaseUrl: string): string {
  return `sb-${new URL(supabaseUrl).hostname.split('.')[0]}-auth-token`
}

/**
 * The login saved on this phone, even if its short access pass has run out.
 * Null once someone logs out or the admin ends the session: Supabase clears
 * the saved login then.
 */
export function readSavedSession(key: string, storage: Pick<Storage, 'getItem'> | undefined = safeLocalStorage()): Session | null {
  try {
    const raw = storage?.getItem(key)
    if (!raw) return null
    const session = JSON.parse(raw) as Partial<Session> | null
    if (!session?.access_token || !session.refresh_token || !session.user?.id) return null
    return session as Session
  } catch {
    return null
  }
}

function safeLocalStorage(): Storage | undefined {
  try {
    return typeof window === 'undefined' ? undefined : window.localStorage
  } catch {
    return undefined
  }
}

/** A failed fetch, as if there were no signal. Everything in the app already waits and retries on these. */
export class WaitingForLogin extends TypeError {
  constructor() {
    super('Waiting for the login to be renewed')
    this.name = 'WaitingForLogin'
  }
}

/**
 * Wraps fetch so database, storage and function calls never go out with only
 * the public key while someone is signed in on this phone. That happens for
 * a minute or so after the signal comes back, before Supabase has renewed
 * the login. The database would treat such a call as a stranger's: it would
 * see no rows (and the phone would save an empty list over the real one) and
 * refuse every change (and the phone would throw away changes made offline).
 * Failing it like a dropped connection makes those callers wait and retry.
 */
export function guardedFetch(
  publishableKey: string,
  hasSavedLogin: () => boolean,
  base: typeof fetch = (...args) => fetch(...args),
): typeof fetch {
  return async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    if (!url.includes('/auth/v1/')) {
      const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined))
      const auth = headers.get('Authorization')
      const asStranger = !auth || auth === `Bearer ${publishableKey}`
      if (asStranger && hasSavedLogin()) throw new WaitingForLogin()
    }
    return base(input, init)
  }
}
