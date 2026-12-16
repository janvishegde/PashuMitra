import { liveQuery } from 'dexie'
import { authStore } from '../../auth/authStore'
import { db } from '../db'
import { getQueueCounts, purgeCompleted } from '../queue'
import { createSyncCoordinator } from './syncCoordinator'
import { runSync } from './syncService'
import { pullMyHouseholds, resetHouseholdPullThrottle } from './householdPull'
import { pullVets } from './vetPull'

const COMPLETED_RETENTION_MS = 7 * 24 * 60 * 60_000

/** App-wide coordinator wired to the real queue, database and browser events. */
export const defaultSyncCoordinator = createSyncCoordinator({
  async runSync() {
    const summary = await runSync()
    if (summary.outcome === 'completed' || summary.outcome === 'idle') {
      // Housekeeping; both are best-effort and must never fail a sync run.
      void purgeCompleted(COMPLETED_RETENTION_MS).catch(() => {})
      void pullVets()
      // Only after our own changes went up, so a download never races an unsent edit.
      if (summary.outcome === 'idle' || (await getQueueCounts()).pending === 0) {
        void pullMyHouseholds()
      }
    }
    return summary
  },
  getQueueCounts,
  observeCounts(onChange) {
    // liveQuery re-fires whenever sync_queue changes; the count is only a signal.
    const subscription = liveQuery(() => db.sync_queue.count()).subscribe({
      next: () => {
        void getQueueCounts().then(onChange)
      },
      error: () => {},
    })
    return () => subscription.unsubscribe()
  },
  isVisible: () => typeof document === 'undefined' || document.visibilityState === 'visible',
  isOnline: () => (typeof navigator === 'undefined' ? true : navigator.onLine),
  observeConnectivity(onOnline, onOffline) {
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)
    // Returning to the app is the only "background" trigger a PWA reliably has
    // (true Background Sync is Chromium-only and deferred, BL-2.7).
    const onVisible = () => {
      if (document.visibilityState === 'visible' && navigator.onLine) onOnline()
    }
    document.addEventListener('visibilitychange', onVisible)
    // Signing in: send what is waiting and fetch the household's records straight away.
    let token = authStore.getToken()
    const stopAuth = authStore.subscribe(() => {
      const next = authStore.getToken()
      if (next && next !== token) {
        resetHouseholdPullThrottle()
        // Download everything again, so what is on screen matches the server.
        void db.meta.where('key').startsWith('records_cursor:').delete().finally(onOnline)
      }
      token = next
    })
    // Changes made elsewhere show up without the user doing anything.
    const timer = window.setInterval(onVisible, 30_000)
    return () => {
      window.clearInterval(timer)
      stopAuth()
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
    }
  },
})
