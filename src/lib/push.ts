// Push notifications in the browser: can this device get them, and turning
// them on or off. The device's choice is remembered per person, so a phone
// someone else logs in on doesn't start sending them notifications by itself.
import { isInstalled, isIos } from './device'
import { readLocal, writeLocal } from './storage'

/** A person's choice for a module, or one kind of event in it. */
export type NotifyLevel = 'on' | 'off'

/**
 * When Nest may notify you, as whole hours in Oslo time: from `starts` up to
 * `ends` (which can be past midnight). The same hour twice means all day.
 */
export interface NotifyHours {
  starts: number
  ends: number
}

export const DEFAULT_NOTIFY_HOURS: NotifyHours = { starts: 10, ends: 0 }

/** What the server needs to reach this device. */
export interface PushDevice {
  endpoint: string
  p256dh: string
  auth: string
}

/** 'needs-install': an iPhone in Safari, which only allows push from the Home Screen. */
export type PushSupport = 'ok' | 'needs-install' | 'unsupported'

const OWNER_KEY = 'nest.push.owner'

export function pushSupport(userAgent = navigator.userAgent): PushSupport {
  if (isIos(userAgent) && !isInstalled()) return 'needs-install'
  const ok = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
  return ok ? 'ok' : 'unsupported'
}

/** 'default' (not asked yet), 'granted' or 'denied'. */
export function pushPermission(): NotificationPermission {
  return 'Notification' in window ? Notification.permission : 'denied'
}

/** Who turned notifications on for this device, if anyone. */
export const pushOwner = () => readLocal(OWNER_KEY)
export const setPushOwner = (userId: string | null) => writeLocal(OWNER_KEY, userId)

/** The base64url public key as the bytes the browser wants. */
export function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const b64 = base64url.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((base64url.length + 3) % 4)
  const raw = atob(b64)
  const out = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i)
  return out
}

/** The browser's subscription in the shape the server stores. */
export function deviceOf(sub: PushSubscription): PushDevice | null {
  const json = sub.toJSON()
  const p256dh = json.keys?.p256dh
  const auth = json.keys?.auth
  return json.endpoint && p256dh && auth ? { endpoint: json.endpoint, p256dh, auth } : null
}

/** The service worker, or null if it isn't running within a few seconds. */
async function registration(): Promise<ServiceWorkerRegistration | null> {
  if (!('serviceWorker' in navigator)) return null
  const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), 5000))
  return Promise.race([navigator.serviceWorker.ready, timeout])
}

export async function currentSubscription(): Promise<PushSubscription | null> {
  const reg = await registration()
  return (await reg?.pushManager.getSubscription()) ?? null
}

/** Subscribes this browser (permission must already be granted). */
export async function subscribe(publicKey: string): Promise<PushSubscription> {
  const reg = await registration()
  if (!reg) throw new Error('no service worker')
  const existing = await reg.pushManager.getSubscription()
  if (existing) return existing
  return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) })
}

/** Plain-words help for a device where notifications were blocked. */
export function unblockHelp(userAgent = navigator.userAgent): string {
  if (isIos(userAgent)) return 'Open Settings, then Notifications, then Nest, and turn on Allow Notifications.'
  if (/android/i.test(userAgent)) {
    return isInstalled()
      ? 'Press and hold the Nest icon, tap App info, then Notifications, and turn them on.'
      : 'Tap the icon left of the web address, then Permissions or Notifications, and allow them.'
  }
  return 'Click the icon left of the web address, find Notifications and choose Allow.'
}
