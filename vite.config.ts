import tailwindcss from '@tailwindcss/vite'
import basicSsl from '@vitejs/plugin-basic-ssl'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { defineConfig } from 'vitest/config'

const pwa = VitePWA({
  // An update waits until the app is closed, so it never interrupts a message.
  registerType: 'prompt',
  injectRegister: 'script-defer',
  workbox: { globPatterns: ['**/*.{html,js,css,svg,png}'] },
  manifest: {
    name: 'beepboopbeep',
    short_name: 'beepboop',
    description: 'Send text between devices using only sound.',
    start_url: './',
    scope: './',
    display: 'standalone',
    background_color: '#1b1b1d',
    theme_color: '#1b1b1d',
    icons: [
      { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  },
})

export default defineConfig({
  // Relative URLs, so the build can be hosted from any sub-path.
  base: './',
  // Phones only allow the mic over HTTPS, so dev and preview use a self-signed certificate.
  plugins: [react(), tailwindcss(), basicSsl(), pwa],
  worker: { format: 'es' },
  test: {
    include: ['tests/**/*.test.ts'],
    testTimeout: 60_000,
    // More workers are slower on laptops: heavy maths on every core causes throttling.
    maxWorkers: 4,
  },
})
