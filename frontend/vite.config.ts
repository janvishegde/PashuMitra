import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        name: 'PashuMitra',
        short_name: 'PashuMitra',
        description: 'Voice-first, offline-first livestock health assistant.',
        theme_color: '#1b5e20',
        background_color: '#f7f9f7',
        display: 'standalone',
        start_url: '/',
        scope: '/',
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico,txt,woff2}'],
      },
    }),
  ],
})
