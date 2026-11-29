import { useEffect } from 'react'
import type { Api } from './api'
import { currentSubscription, deviceOf, pushOwner, pushPermission, pushSupport, subscribe } from './push'

/**
 * Keeps push working without anyone noticing:
 * - each time Nest opens, re-saves this device's subscription for the person
 *   who turned it on (so it follows a new login, or a browser that renewed it);
 * - clears the app icon's badge while Nest is in front of you;
 * - tells the queue Nest is open, so it doesn't push what you can see;
 * - a tapped notification that finds Nest already open switches screen.
 */
export function usePushSync(api: Api, userId: string) {
  useEffect(() => {
    if (pushSupport() !== 'ok' || pushPermission() !== 'granted' || pushOwner() !== userId) return
    let live = true
    ;(async () => {
      let sub = await currentSubscription()
      if (!sub) {
        // The browser dropped it (it may renew keys). Permission is still given, so subscribe again quietly.
        const key = await api.pushKey()
        if (!key || !live) return
        sub = await subscribe(key)
      }
      const device = deviceOf(sub)
      if (device && live) await api.savePushSubscription(device, navigator.userAgent)
    })().catch(() => undefined)
    return () => {
      live = false
    }
  }, [api, userId])

  useEffect(() => {
    const nav = navigator as Navigator & { clearAppBadge?: () => Promise<void> }
    const clear = () => {
      if (document.visibilityState === 'visible') nav.clearAppBadge?.().catch(() => undefined)
    }
    clear()
    document.addEventListener('visibilitychange', clear)
    return () => document.removeEventListener('visibilitychange', clear)
  }, [])

  // While Nest is on screen, say so about once a minute: the queue doesn't
  // push what you can already see.
  useEffect(() => {
    const here = () => {
      if (document.visibilityState === 'visible') api.nestIsOpen().catch(() => undefined)
    }
    here()
    const timer = window.setInterval(here, 60_000)
    document.addEventListener('visibilitychange', here)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', here)
    }
  }, [api])

  useEffect(() => {
    if (!('serviceWorker' in navigator)) return
    const onMessage = (event: MessageEvent) => {
      const msg = event.data as { type?: string; url?: string } | null
      if (msg?.type !== 'open' || typeof msg.url !== 'string') return
      const hash = msg.url.slice(msg.url.indexOf('#'))
      if (hash.startsWith('#/')) window.location.hash = hash
    }
    const sw = navigator.serviceWorker
    sw.addEventListener('message', onMessage)
    return () => sw.removeEventListener('message', onMessage)
  }, [])
}

/** On logging out: this device stops getting the person's notifications. */
export async function forgetThisDevice(api: Api, userId: string | null) {
  if (!userId || pushOwner() !== userId || pushSupport() !== 'ok') return
  try {
    const sub = await currentSubscription()
    if (sub) await api.removePushSubscription(sub.endpoint)
  } catch {
    // Logging out matters more; the server also skips logged-out devices.
  }
}
