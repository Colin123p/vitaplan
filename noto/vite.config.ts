import { defineConfig, loadEnv } from 'vite'
import preact from '@preact/preset-vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig(({ mode }) => {
  const url = loadEnv(mode, process.cwd()).VITE_SUPABASE_URL || ''
  return {
    base: './',
    build: { target: 'es2022', chunkSizeWarningLimit: 1200 },
    server: { host: '127.0.0.1' },
    preview: { host: '127.0.0.1' },
    plugins: [
      preact(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: ['icon-apple.png'],
        workbox: { globPatterns: ['**/*.{js,css,html,woff2,png}'] },
        manifest: {
          name: 'Noto', short_name: 'Noto', description: 'Notizen gemeinsam schreiben, egal auf welchem Gerät.', lang: 'de',
          id: './', start_url: './', scope: './', display: 'standalone', background_color: '#f4f5f6', theme_color: '#f4f5f6',
          icons: [
            { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
            { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
            { src: 'icon-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          ],
        },
      }),
      {
        name: 'csp', apply: 'build',
        transformIndexHtml: () => [{ tag: 'meta', injectTo: 'head-prepend', attrs: {
          'http-equiv': 'Content-Security-Policy',
          content: `default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; connect-src 'self' ${url} ${url.replace(/^http/, 'ws')}; object-src 'none'; base-uri 'none'; form-action 'none'`,
        } }],
      },
    ],
  }
})
