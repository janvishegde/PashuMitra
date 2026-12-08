import type { ManifestOptions } from 'vite-plugin-pwa'

/** Web app manifest, shared by vite.config.ts and the manifest test. */
export const pwaManifest = {
  id: '/',
  name: 'PashuMitra',
  short_name: 'PashuMitra',
  description: 'Voice-first, offline-first livestock health assistant.',
  theme_color: '#1b5e20',
  background_color: '#f7f9f7',
  display: 'standalone',
  orientation: 'portrait',
  start_url: '/',
  scope: '/',
  icons: [
    { src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
    { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
    {
      src: 'icon-maskable-512.png',
      sizes: '512x512',
      type: 'image/png',
      purpose: 'maskable',
    },
  ],
} satisfies Partial<ManifestOptions>
