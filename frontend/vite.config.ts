import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'
import { pwaManifest } from './pwa-manifest.ts'

const backendProxy = {
  '/api': 'http://localhost:8000',
  '/health': 'http://localhost:8000',
}

// https://vite.dev/config/
export default defineConfig({
  server: { proxy: backendProxy },
  preview: { proxy: backendProxy },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      manifest: pwaManifest,
      includeAssets: ['apple-touch-icon.png'],
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,jpg,ico,txt,woff2}'],
      },
    }),
  ],
})
