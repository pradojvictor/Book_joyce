import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

const DAY = 60 * 60 * 24;

export default defineConfig({
  plugins: [
    react(),
    // Vira "app" no celular: ícone próprio, abre em tela cheia e funciona sem internet
    // (o site fica guardado no aparelho; a lista vem do cache do Firestore).
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'script-defer',
      manifest: {
        id: '/',
        name: 'Minha Biblioteca',
        short_name: 'Biblioteca',
        description: 'Sua estante, os livros que você já leu e a sua lista de desejos, em qualquer lugar.',
        lang: 'pt-BR',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#1f1915',
        theme_color: '#f6f0e6',
        categories: ['books', 'lifestyle'],
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        shortcuts: [
          { name: 'Buscar livros', short_name: 'Buscar', url: '/#/buscar', icons: [{ src: '/icon-192.png', sizes: '192x192' }] },
          { name: 'Lista de desejos', short_name: 'Desejos', url: '/#/desejos', icons: [{ src: '/icon-192.png', sizes: '192x192' }] },
        ],
      },
      workbox: {
        // o site todo fica guardado; o leitor de código de barras (WebAssembly) só quando usado
        // os ícones do manifesto entram sozinhos; aqui só o do iPhone
        globPatterns: ['**/*.{js,css,html,svg,woff2}', 'apple-touch-icon.png'],
        globIgnores: ['**/zxing*'],
        navigateFallback: '/index.html',
        // /__/ é a página de login do Firebase: nunca responde do cache
        navigateFallbackDenylist: [/^\/__\//],
        cleanupOutdatedCaches: true,
        runtimeCaching: [
          {
            // capas da Open Library (aceitam CORS: dá para guardar sem ocupar espaço à toa)
            urlPattern: ({ url }) => url.hostname === 'covers.openlibrary.org',
            handler: 'CacheFirst',
            options: {
              cacheName: 'capas-open-library',
              fetchOptions: { mode: 'cors', credentials: 'omit' },
              expiration: { maxEntries: 800, maxAgeSeconds: 180 * DAY, purgeOnQuotaError: true },
              cacheableResponse: { statuses: [200] },
            },
          },
          {
            // capas do Google Books (sem CORS: guarda menos)
            urlPattern: ({ url }) => url.hostname === 'books.google.com' && url.pathname.startsWith('/books/'),
            handler: 'CacheFirst',
            options: {
              cacheName: 'capas-google',
              expiration: { maxEntries: 150, maxAgeSeconds: 90 * DAY, purgeOnQuotaError: true },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
          {
            urlPattern: ({ url }) => url.hostname === 'fonts.googleapis.com',
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'fontes-css' },
          },
          {
            urlPattern: ({ url }) => url.hostname === 'fonts.gstatic.com',
            handler: 'CacheFirst',
            options: {
              cacheName: 'fontes',
              expiration: { maxEntries: 20, maxAgeSeconds: 365 * DAY },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
          {
            // leitor de código de barras (só baixa quando a câmera é aberta)
            urlPattern: ({ url, sameOrigin }) => sameOrigin && /zxing.*\.wasm$/.test(url.pathname),
            handler: 'CacheFirst',
            options: { cacheName: 'leitor-codigo-de-barras', expiration: { maxEntries: 2 } },
          },
        ],
      },
    }),
  ],
  test: {
    // Estes precisam dos emuladores do Firebase: rodam à parte com `npm run test:emulators`.
    exclude: ['node_modules/**', 'tests/**/*.rules.test.js', 'tests/**/*.emulator.test.js'],
  },
});
