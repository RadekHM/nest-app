/// <reference lib="webworker" />
// Nest's service worker. It keeps the app working offline (the same caching
// the generated one did) and shows push notifications.
import { clientsClaim } from 'workbox-core'
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching'
import { NavigationRoute, registerRoute } from 'workbox-routing'
import { CacheFirst } from 'workbox-strategies'
import { ExpirationPlugin } from 'workbox-expiration'
import { CacheableResponsePlugin } from 'workbox-cacheable-response'
import { openUrl, readPush } from './lib/push-message'

declare const self: ServiceWorkerGlobalScope & {
  __WB_MANIFEST: Array<{ url: string; revision: string | null }>
}

// A new version takes over straight away, as before.
self.skipWaiting()
clientsClaim()

cleanupOutdatedCaches()
precacheAndRoute(self.__WB_MANIFEST)
registerRoute(new NavigationRoute(createHandlerBoundToURL('index.html')))

// Daily Champ portraits come from Riot's Data Dragon. Keep them on the phone,
// so they show at once and without signal.
registerRoute(
  /^https:\/\/ddragon\.leagueoflegends\.com\/cdn\/[^/]+\/img\/champion\//,
  new CacheFirst({
    cacheName: 'champion-portraits',
    plugins: [
      new ExpirationPlugin({ maxEntries: 400, maxAgeSeconds: 60 * 60 * 24 * 90 }),
      new CacheableResponsePlugin({ statuses: [0, 200] }),
    ],
  }),
)

// Recipe photos, for the same reasons. Their links change every few days but
// a photo never does, so it's kept by its address without the link's key.
registerRoute(
  /^https:\/\/[a-z0-9]+\.supabase\.co\/storage\/v1\/object\/sign\/recipe-photos\//,
  new CacheFirst({
    cacheName: 'recipe-photos',
    plugins: [
      { cacheKeyWillBeUsed: async ({ request }) => request.url.split('?')[0] },
      new ExpirationPlugin({ maxEntries: 300 }),
      new CacheableResponsePlugin({ statuses: [200] }),
    ],
  }),
)

/** Shows how many Nest notifications are waiting, on the app icon. */
async function updateBadge() {
  const nav = self.navigator as WorkerNavigator & { setAppBadge?: (n?: number) => Promise<void> }
  if (!nav.setAppBadge) return
  const shown = await self.registration.getNotifications()
  await nav.setAppBadge(shown.length).catch(() => undefined)
}

self.addEventListener('push', (event) => {
  const message = readPush(event.data?.text())
  event.waitUntil(
    (async () => {
      // Same tag = the newer one replaces the older, without buzzing again.
      await self.registration.showNotification(message.title, {
        body: message.body,
        tag: message.tag,
        icon: 'icon-192.png',
        badge: 'badge-96.png',
        data: { url: message.url },
      })
      await updateBadge()
    })(),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = openUrl(self.registration.scope, event.notification.data?.url)
  event.waitUntil(
    (async () => {
      await updateBadge()
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      const open = windows.find((w) => w.url.startsWith(self.registration.scope))
      if (open) {
        // Nest is already open: bring it forward and let it change screen.
        await open.focus()
        open.postMessage({ type: 'open', url })
        return
      }
      await self.clients.openWindow(url)
    })(),
  )
})

self.addEventListener('notificationclose', (event) => {
  event.waitUntil(updateBadge())
})
