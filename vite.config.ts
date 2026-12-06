import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.png', 'apple-touch-icon.png', 'logo/*.png'],
      manifest: {
        name: 'Bereanos | Leitura',
        short_name: 'Bereanos',
        description: 'Progresso de leitura coletivo do Clube do Livro Bereanos',
        theme_color: '#1B2A4A',
        background_color: '#1B2A4A',
        display: 'standalone',
        start_url: '/',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
        ]
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
        runtimeCaching: [
          // fontes do app e dos cartões: ficam no aparelho e valem sem internet
          { urlPattern: ({ url }) => url.origin === 'https://fonts.googleapis.com', handler: 'StaleWhileRevalidate', options: { cacheName: 'fontes-css' } },
          {
            urlPattern: ({ url }) => url.origin === 'https://fonts.gstatic.com',
            handler: 'CacheFirst',
            options: { cacheName: 'fontes', cacheableResponse: { statuses: [0, 200] }, expiration: { maxEntries: 60, maxAgeSeconds: 60 * 60 * 24 * 365 } }
          },
          // Capas e fotos ficam no aparelho. Os documentos do clube (links
          // assinados, /object/sign/) não: cada link é novo e os PDFs enchiam o celular.
          {
            urlPattern: ({ url }) => /\.supabase\.co$/i.test(url.hostname) && url.pathname.startsWith('/storage/') && !url.pathname.includes('/object/sign/'),
            handler: 'CacheFirst',
            options: {
              cacheName: 'supabase-storage-cache',
              expiration: { maxEntries: 100, maxAgeSeconds: 60 * 60 * 24 * 30 }
            }
          }
        ]
      }
    })
  ],
  build: {
    rollupOptions: {
      output: {
        // bibliotecas em arquivos separados: mudam pouco e ficam em cache entre as versões do app
        manualChunks: {
          react: ['react', 'react-dom'],
          supabase: ['@supabase/supabase-js'],
          dexie: ['dexie']
        }
      }
    }
  }
})
