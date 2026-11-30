import { describe, expect, test, vi } from 'vitest'
import { authStorageKey, guardedFetch, readSavedSession, WaitingForLogin } from './offline-auth'

const KEY = 'sb-abc-auth-token'
const PUBLIC = 'sb_publishable_xyz'
const saved = { access_token: 'old.jwt.here', refresh_token: 'r1', expires_at: 1, user: { id: 'u-didem' } }
const storeWith = (value: unknown) => ({ getItem: (k: string) => (k === KEY ? JSON.stringify(value) : null) })

describe('the login saved on the phone', () => {
  test('uses the same name Supabase does', () => {
    expect(authStorageKey('https://abc.supabase.co')).toBe(KEY)
  })

  test('is found even when its short access pass ran out', () => {
    expect(readSavedSession(KEY, storeWith(saved))?.user.id).toBe('u-didem')
  })

  test('is gone after logging out, or when it is broken', () => {
    expect(readSavedSession(KEY, { getItem: () => null })).toBeNull()
    expect(readSavedSession(KEY, { getItem: () => '{oops' })).toBeNull()
    expect(readSavedSession(KEY, storeWith({ ...saved, refresh_token: undefined }))).toBeNull()
  })
})

describe('database calls while the login is being renewed', () => {
  const ok = () => vi.fn(async () => new Response('[]'))

  test('wait like a dropped connection instead of going out as a stranger', async () => {
    const base = ok()
    const f = guardedFetch(PUBLIC, () => true, base)
    await expect(
      f('https://abc.supabase.co/rest/v1/list_items', { headers: { Authorization: `Bearer ${PUBLIC}` } }),
    ).rejects.toBeInstanceOf(WaitingForLogin)
    // Edge functions send no bearer at all then.
    await expect(f('https://abc.supabase.co/functions/v1/read-link', { headers: {} })).rejects.toBeInstanceOf(TypeError)
    expect(base).not.toHaveBeenCalled()
  })

  test('go through with a real login, or when nobody is signed in', async () => {
    const base = ok()
    await guardedFetch(PUBLIC, () => true, base)('https://abc.supabase.co/rest/v1/x', {
      headers: new Headers({ Authorization: 'Bearer user.jwt' }),
    })
    await guardedFetch(PUBLIC, () => false, base)('https://abc.supabase.co/rest/v1/x', {
      headers: { Authorization: `Bearer ${PUBLIC}` },
    })
    expect(base).toHaveBeenCalledTimes(2)
  })

  test('never hold up the login itself', async () => {
    const base = ok()
    await guardedFetch(PUBLIC, () => true, base)('https://abc.supabase.co/auth/v1/token?grant_type=refresh_token', {
      headers: { Authorization: `Bearer ${PUBLIC}` },
    })
    expect(base).toHaveBeenCalledOnce()
  })
})
