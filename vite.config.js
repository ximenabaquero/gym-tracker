import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        name: 'XIME Gym Tracker',
        short_name: 'XIME',
        description: 'Trackea tu entrenamiento semana a semana',
        theme_color: '#0a0a0f',
        background_color: '#0a0a0f',
        display: 'standalone',
        orientation: 'portrait',
        start_url: '/',
        icons: [
          { src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: '/pwa-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' },
          { src: '/icon.svg', sizes: 'any', type: 'image/svg+xml' },
        ],
      },
      workbox: {
        // Ojo: el catálogo (.json) queda fuera del precache a propósito —
        // se descarga bajo demanda y se cachea en runtime.
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
        runtimeCaching: [
          {
            // Datos del catálogo (índice + detalles): offline tras el primer uso.
            urlPattern: /\/catalogo-[a-z]+\.v\d+\.json$/,
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'catalogo-datos' },
          },
          {
            // GIFs y thumbnails del dataset (jsDelivr, commit pineado):
            // los ya vistos funcionan offline; maxEntries acota el disco.
            urlPattern: /^https:\/\/cdn\.jsdelivr\.net\/gh\/hasaneyldrm\/exercises-dataset@/,
            handler: 'CacheFirst',
            options: {
              cacheName: 'catalogo-media',
              expiration: { maxEntries: 150, maxAgeSeconds: 30 * 24 * 3600 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
      },
    }),
  ],
})
