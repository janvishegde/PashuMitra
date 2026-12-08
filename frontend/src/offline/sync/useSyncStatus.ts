import { useEffect, useSyncExternalStore } from 'react'
import { defaultSyncCoordinator } from './defaultSyncCoordinator'
import type { SyncStatusState } from './syncCoordinator'

/**
 * Starts the app-wide sync coordinator while a component is mounted and
 * returns its live status. start()/stop() are reference counted, so this is
 * safe under React StrictMode and with several consumers.
 */
export function useSyncStatus(): {
  status: SyncStatusState
  syncNow: () => void
} {
  useEffect(() => {
    defaultSyncCoordinator.start()
    return () => defaultSyncCoordinator.stop()
  }, [])

  const status = useSyncExternalStore(
    defaultSyncCoordinator.subscribe,
    defaultSyncCoordinator.getState,
  )

  return {
    status,
    syncNow: () => {
      void defaultSyncCoordinator.syncNow()
    },
  }
}
