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
        // 'any' y 'maskable' son archivos DISTINTOS a propósito: el maskable necesita
        // fondo opaco y margen de zona segura (Android lo recorta), mientras que el
        // normal puede ser transparente y usar todo el lienzo. Declarar el mismo PNG
        // transparente como 'any maskable' dejaba el icono recortado en el móvil.
        icons: [
          { src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/pwa-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: '/maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          { src: '/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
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
            //
            // Solo respuestas 200 con CORS: las <img> del catálogo llevan
            // crossOrigin="anonymous" (jsDelivr responde Access-Control-Allow-Origin: *).
            // Antes se guardaban respuestas OPACAS (status 0): un error del CDN quedaba
            // cacheado 30 días sin poder distinguirlo, y Chrome cuenta cada opaca como
            // ~7 MB de cuota del origen —el mismo donde vive el historial—.
            // El nombre cambió a -v2 porque una opaca servida a una petición CORS es un
            // error de red: la caché vieja rompería las imágenes. main.jsx la borra.
            urlPattern: /^https:\/\/cdn\.jsdelivr\.net\/gh\/hasaneyldrm\/exercises-dataset@/,
            handler: 'CacheFirst',
            options: {
              cacheName: 'catalogo-media-v2',
              expiration: { maxEntries: 150, maxAgeSeconds: 30 * 24 * 3600 },
              cacheableResponse: { statuses: [200] },
            },
          },
        ],
      },
    }),
  ],
})
