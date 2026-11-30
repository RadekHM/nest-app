// Holds who is logged in and the household's shared data, and offers the few
// actions the shell needs. Screens read it with useNest() or useReady().
import type { Session } from '@supabase/supabase-js'
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { api as realApi, sessionIdOf, type Api, type Profile } from './api'
import { NestContext, type NestContextValue, type NestState, type ProfilePatch } from './nest-context'
import { readLocal, writeLocal } from './storage'
import { forgetThisDevice } from './usePushSync'

type Loaded = { userId: string; attempt: number; state: NestState }
type Ready = Extract<NestState, { status: 'ready' }>

/** How often to try again while showing the saved copy. */
const RETRY_MS = 30_000

async function fetchHome(api: Api, userId: string, sessionId: string | null): Promise<Ready> {
  const [data, deviceName] = await Promise.all([
    api.load(userId),
    sessionId ? api.deviceName(sessionId) : Promise.resolve(null),
  ])
  return { status: 'ready', sessionId, data, deviceName }
}

// ---- The household, saved on the phone so the app opens without signal

const homeKey = (userId: string) => `nest.home.${userId}`

function saveHome(userId: string, state: Ready) {
  const { sessionId, data, deviceName } = state
  writeLocal(homeKey(userId), JSON.stringify({ sessionId, data, deviceName }))
}

/** The saved copy, if it belongs to this login on this phone. */
function readHome(userId: string, sessionId: string | null): Ready | null {
  try {
    const kept = JSON.parse(readLocal(homeKey(userId)) ?? 'null') as Omit<Ready, 'status'> | null
    if (!kept?.data?.me || kept.data.me.id !== userId || kept.sessionId !== sessionId) return null
    return { status: 'ready', sessionId, data: kept.data, deviceName: kept.deviceName }
  } catch {
    return null
  }
}

const forgetHome = (userId: string) => writeLocal(homeKey(userId), null)

export function NestProvider({ api = realApi, children }: { api?: Api; children: ReactNode }) {
  const [session, setSession] = useState<Session | null | undefined>(undefined)
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [attempt, setAttempt] = useState(0)

  // Follow the login session, including silent token refreshes.
  useEffect(() => {
    let alive = true
    api.getSession().then((s) => alive && setSession(s))
    const stop = api.onSessionChange((s) => setSession(s))
    return () => {
      alive = false
      stop()
    }
  }, [api])

  // The session object changes on every token refresh, so loading only
  // depends on who is logged in and which session (phone) this is.
  const userId = session?.user.id ?? null
  const sessionId = session ? sessionIdOf(session) : null
  useEffect(() => {
    if (!userId) return
    let alive = true
    const done = (state: NestState) => alive && setLoaded({ userId, attempt, state })
    // Open at once with what this phone saved last time, then swap in the
    // fresh copy. Without signal the saved copy stays, marked offline.
    const kept = readHome(userId, sessionId)
    if (kept) done(navigator.onLine === false ? { ...kept, offline: true } : kept)
    fetchHome(api, userId, sessionId)
      .then(done)
      .catch((err: unknown) =>
        done(kept ? { ...kept, offline: true } : { status: 'error', message: err instanceof Error ? err.message : String(err) }),
      )
    return () => {
      alive = false
    }
  }, [api, userId, sessionId, attempt])

  const known = session !== undefined
  const state = useMemo<NestState>(
    () =>
      !known
        ? { status: 'loading' }
        : !userId
          ? { status: 'logged-out' }
          : loaded && loaded.userId === userId && loaded.attempt === attempt
            ? loaded.state
            : { status: 'loading' },
    [known, userId, loaded, attempt],
  )

  // Keep a copy on the phone of what was last fetched (and changed since).
  useEffect(() => {
    if (userId && state.status === 'ready' && !state.offline) saveHome(userId, state)
  }, [userId, state])

  // Opened from the saved copy: fetch the real thing once the signal is back.
  const offline = state.status === 'ready' && state.offline === true
  useEffect(() => {
    if (!offline || !userId) return
    let alive = true
    let busy = false
    const tryAgain = () => {
      if (busy || document.visibilityState !== 'visible') return
      busy = true
      fetchHome(api, userId, sessionId)
        .then((fresh) => alive && setLoaded((l) => (l && l.userId === userId ? { ...l, state: fresh } : l)))
        .catch(() => {
          // Still no signal; try again later.
        })
        .finally(() => {
          busy = false
        })
    }
    window.addEventListener('online', tryAgain)
    document.addEventListener('visibilitychange', tryAgain)
    const timer = window.setInterval(tryAgain, RETRY_MS)
    return () => {
      alive = false
      window.removeEventListener('online', tryAgain)
      document.removeEventListener('visibilitychange', tryAgain)
      window.clearInterval(timer)
    }
  }, [api, offline, userId, sessionId])

  const patchReady = useCallback((change: (s: Extract<NestState, { status: 'ready' }>) => NestState) => {
    setLoaded((l) => (l && l.state.status === 'ready' ? { ...l, state: change(l.state) } : l))
  }, [])

  const signIn = useCallback((u: string, p: string) => api.signIn(u, p), [api])
  const signOut = useCallback(async () => {
    await forgetThisDevice(api, userId)
    await api.signOut()
    if (userId) forgetHome(userId)
  }, [api, userId])
  const changePassword = useCallback((p: string) => api.changePassword(p), [api])
  const retry = useCallback(() => setAttempt((a) => a + 1), [])

  const updateMe = useCallback(
    async (patch: ProfilePatch) => {
      if (state.status !== 'ready') return
      const before = state.data.me
      const swap = (me: Profile) =>
        patchReady((s) => ({
          ...s,
          data: { ...s.data, me, members: s.data.members.map((m) => (m.id === me.id ? me : m)) },
        }))
      swap({ ...before, ...patch }) // show the change straight away
      try {
        await api.updateMe(before.id, patch)
      } catch (err) {
        swap(before) // and put it back if saving failed
        throw err
      }
    },
    [api, state, patchReady],
  )

  const nameDevice = useCallback(
    async (name: string) => {
      if (state.status !== 'ready' || !state.sessionId) return
      await api.nameDevice(state.data.me, state.sessionId, name, state.deviceName === null)
      patchReady((s) => ({ ...s, deviceName: name }))
    },
    [api, state, patchReady],
  )

  const refresh = useCallback(async () => {
    if (!userId) return
    const data = await api.load(userId)
    patchReady((s) => ({ ...s, data, offline: false }))
  }, [api, userId, patchReady])

  const setModule = useCallback(
    async (key: string, enabled: boolean) => {
      if (state.status !== 'ready') return
      const flip = (on: boolean) =>
        patchReady((s) => ({
          ...s,
          data: {
            ...s.data,
            modules: s.data.modules.map((m) => (m.module_key === key ? { ...m, enabled: on } : m)),
          },
        }))
      flip(enabled)
      try {
        await api.setModule(state.data.household.id, key, enabled)
      } catch (err) {
        flip(!enabled)
        throw err
      }
    },
    [api, state, patchReady],
  )

  const value: NestContextValue = useMemo(
    () => ({ state, signIn, signOut, updateMe, nameDevice, changePassword, retry, refresh, setModule, api }),
    [state, signIn, signOut, updateMe, nameDevice, changePassword, retry, refresh, setModule, api],
  )
  return <NestContext.Provider value={value}>{children}</NestContext.Provider>
}
