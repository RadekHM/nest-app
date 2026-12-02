/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// The app is served from https://radekhm.github.io/nest-app/, so every
// asset and route lives under /nest-app/.
const base = '/nest-app/'

export default defineConfig({
  base,
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      // Our own service worker (src/sw.ts): the same offline caching as the
      // generated one, plus push notifications.
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      // Keep the Nunito font on the phone too, so the app looks the same
      // without signal (Latin letters, plus the extended set for names).
      injectManifest: {
        globPatterns: ['**/*.{js,css,html}', 'assets/nunito-latin-*.woff2'],
      },
      includeAssets: ['favicon.svg', 'apple-touch-icon.png', 'badge-96.png'],
      manifest: {
        name: 'Nest',
        short_name: 'Nest',
        description: 'Our home, lists and money in one cosy place.',
        lang: 'en',
        start_url: base,
        scope: base,
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#F2F5EE',
        theme_color: '#F2F5EE',
        // Android: Nest shows up in the Share menu (the Temu app, shops,
        // the browser). What's shared opens in Wishes, in its add box.
        share_target: {
          action: base,
          method: 'GET',
          params: { title: 'shared_title', text: 'shared_text', url: 'shared_url' },
        },
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
  },
})
