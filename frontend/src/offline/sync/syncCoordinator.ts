import { SYNC_RETRY_BASE_MS, SYNC_RETRY_MAX_MS } from '../../config'
import type { QueueCounts } from '../queue'
import type { SyncRunSummary } from './syncService'

export type SyncPhase = 'synced' | 'pending' | 'syncing' | 'offline' | 'error'

export interface SyncStatusState {
  phase: SyncPhase
  online: boolean
  counts: QueueCounts
  lastSyncAt: string | null
  lastError: string | null
}

export interface SyncCoordinatorDeps {
  runSync: () => Promise<SyncRunSummary>
  getQueueCounts: () => Promise<QueueCounts>
  /** Calls onChange with fresh counts whenever the queue changes. Returns unsubscribe. */
  observeCounts: (onChange: (counts: QueueCounts) => void) => () => void
  isOnline: () => boolean
  /** Subscribes to browser online/offline events. Returns unsubscribe. */
  observeConnectivity: (onOnline: () => void, onOffline: () => void) => () => void
  now?: () => Date
}

export interface SyncCoordinatorOptions {
  retryBaseMs?: number
  retryMaxMs?: number
}

export const EMPTY_COUNTS: QueueCounts = {
  pending: 0,
  syncing: 0,
  completed: 0,
  failed: 0,
  dead_letter: 0,
  total: 0,
}

export function derivePhase(
  state: Pick<SyncStatusState, 'online' | 'counts' | 'lastError'>,
  isSyncing: boolean,
): SyncPhase {
  if (isSyncing) return 'syncing'
  const waiting =
    state.counts.pending + state.counts.syncing + state.counts.failed
  if (!state.online) return 'offline'
  if (state.counts.dead_letter > 0 || state.lastError) return 'error'
  if (waiting > 0) return 'pending'
  return 'synced'
}

/** Plain-language text for farmers; avoids technical terms. */
export function describeSyncState(state: SyncStatusState): {
  label: string
  detail: string
} {
  const waiting =
    state.counts.pending + state.counts.syncing + state.counts.failed

  switch (state.phase) {
    case 'syncing':
      return { label: 'Sending…', detail: 'Sending saved changes to the server.' }
    case 'offline':
      return waiting > 0
        ? {
            label: `${waiting} saved on phone`,
            detail: 'No internet. Saved changes will be sent when you are online.',
          }
        : { label: 'Offline', detail: 'No internet. Everything is saved on this phone.' }
    case 'error':
      return state.counts.dead_letter > 0
        ? {
            label: 'Needs attention',
            detail: `${state.counts.dead_letter} change(s) could not be accepted by the server.`,
          }
        : {
            label: waiting > 0 ? `${waiting} waiting` : 'Will retry',
            detail: 'Could not reach the server. Trying again soon.',
          }
    case 'pending':
      return {
        label: `${waiting} waiting to send`,
        detail: 'Saved on this phone. Will be sent automatically.',
      }
    case 'synced':
    default:
      return { label: 'All saved', detail: 'Everything is saved and sent.' }
  }
}

export function createSyncCoordinator(
  deps: SyncCoordinatorDeps,
  options: SyncCoordinatorOptions = {},
) {
  const retryBaseMs = options.retryBaseMs ?? SYNC_RETRY_BASE_MS
  const retryMaxMs = options.retryMaxMs ?? SYNC_RETRY_MAX_MS
  const now = deps.now ?? (() => new Date())

  const listeners = new Set<() => void>()
  let state: SyncStatusState = {
    phase: 'synced',
    online: deps.isOnline(),
    counts: EMPTY_COUNTS,
    lastSyncAt: null,
    lastError: null,
  }

  let isSyncing = false
  let startCount = 0
  let retryAttempt = 0
  let retryTimer: ReturnType<typeof setTimeout> | null = null
  let stopCounts: (() => void) | null = null
  let stopConnectivity: (() => void) | null = null

  function setState(patch: Partial<Omit<SyncStatusState, 'phase'>>): void {
    const next = { ...state, ...patch }
    state = { ...next, phase: derivePhase(next, isSyncing) }
    listeners.forEach((listener) => listener())
  }

  function clearRetry(): void {
    if (retryTimer !== null) {
      clearTimeout(retryTimer)
      retryTimer = null
    }
  }

  function scheduleRetry(): void {
    clearRetry()
    retryAttempt += 1
    const delay = Math.min(retryBaseMs * 2 ** (retryAttempt - 1), retryMaxMs)
    retryTimer = setTimeout(() => {
      retryTimer = null
      void syncNow()
    }, delay)
  }

  async function syncNow(): Promise<SyncRunSummary | null> {
    if (isSyncing) return null
    if (!deps.isOnline()) {
      setState({ online: false })
      return null
    }

    isSyncing = true
    setState({ online: true })

    let summary: SyncRunSummary | null = null
    let thrown: string | null = null
    try {
      summary = await deps.runSync()
    } catch (error) {
      thrown = error instanceof Error ? error.message : 'Unexpected sync error.'
    } finally {
      isSyncing = false
    }

    const counts = await deps.getQueueCounts().catch(() => state.counts)
    const failedRun =
      thrown !== null ||
      summary?.outcome === 'failed' ||
      summary?.outcome === 'partial'

    if (failedRun) {
      setState({
        counts,
        lastError: thrown ?? summary?.error ?? 'Some changes could not be sent.',
      })
      scheduleRetry()
      return summary
    }

    // already_running / offline outcomes change nothing about retry state.
    if (summary?.outcome === 'completed' || summary?.outcome === 'idle') {
      retryAttempt = 0
      clearRetry()
      setState({
        counts,
        lastError: null,
        lastSyncAt:
          summary.outcome === 'completed' ? now().toISOString() : state.lastSyncAt,
      })
      // More items than one batch: keep going until the queue is drained.
      if (summary.outcome === 'completed' && counts.pending > 0) {
        setTimeout(() => void syncNow(), 0)
      }
      return summary
    }

    setState({ counts })
    return summary
  }

  function handleCounts(counts: QueueCounts): void {
    const hadPending = state.counts.pending
    setState({ counts })
    // New work appeared while online: send it. Failed items are left to the
    // backoff timer so a broken server is not hammered.
    if (
      counts.pending > hadPending &&
      state.online &&
      !isSyncing &&
      retryTimer === null
    ) {
      void syncNow()
    }
  }

  return {
    getState(): SyncStatusState {
      return state
    },

    subscribe(listener: () => void): () => void {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },

    /** Safe to call repeatedly; each start() needs a matching stop(). */
    start(): void {
      startCount += 1
      if (startCount > 1) return

      setState({ online: deps.isOnline() })
      stopCounts = deps.observeCounts(handleCounts)
      stopConnectivity = deps.observeConnectivity(
        () => {
          setState({ online: true })
          retryAttempt = 0
          clearRetry()
          void syncNow()
        },
        () => {
          clearRetry()
          setState({ online: false })
        },
      )
      void syncNow()
    },

    stop(): void {
      if (startCount === 0) return
      startCount -= 1
      if (startCount > 0) return
      clearRetry()
      stopCounts?.()
      stopConnectivity?.()
      stopCounts = null
      stopConnectivity = null
    },

    /** Manual "send now" action. Resets backoff. */
    async syncNow(): Promise<SyncRunSummary | null> {
      retryAttempt = 0
      clearRetry()
      return syncNow()
    },
  }
}

export type SyncCoordinator = ReturnType<typeof createSyncCoordinator>
