import { createClient } from '@supabase/supabase-js'
import { authStorageKey, guardedFetch, readSavedSession } from './offline-auth'

const url = import.meta.env.VITE_SUPABASE_URL
const publishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY

if (!url || !publishableKey) {
  throw new Error('Missing VITE_SUPABASE_URL or VITE_SUPABASE_PUBLISHABLE_KEY. See .env.example.')
}

// Supabase's own default name, spelled out so the app can read the saved
// login too (see offline-auth.ts). Changing it would log everyone out.
const storageKey = authStorageKey(url)

/** The login saved on this phone, even when there's no signal to renew it. */
export const savedSession = () => readSavedSession(storageKey)

// The publishable key is safe to ship to the browser: row-level security in
// the database decides what each signed-in user can read or change.
export const supabase = createClient(url, publishableKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: false,
    storageKey,
  },
  global: {
    fetch: guardedFetch(publishableKey, () => savedSession() !== null),
  },
})
