import { registerSW } from 'virtual:pwa-register'

/**
 * Registers the generated PWA service worker for static shell caching.
 */
export function registerServiceWorker(): void {
  if ('serviceWorker' in navigator) {
    registerSW({
      immediate: true,
    })
  }
}
