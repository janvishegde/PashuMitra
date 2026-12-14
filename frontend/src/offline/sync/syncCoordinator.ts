import { SYNC_POLL_MS, SYNC_RETRY_BASE_MS, SYNC_RETRY_MAX_MS } from '../../config'
import type { QueueCounts } from '../queue'
import type { SyncRunSummary } from './syncService'

export type SyncPhase = 'synced' | 'pending' | 'syncing' | 'offline' | 'error'

export interface SyncStatusState {
  phase: SyncPhase
  online: boolean
  counts: QueueCounts
  lastSyncAt: string | null
  lastError: string | null
  needsSignIn?: boolean
}

export interface SyncCoordinatorDeps {
  runSync: () => Promise<SyncRunSummary>
  getQueueCounts: () => Promise<QueueCounts>
  /** Calls onChange with fresh counts whenever the queue changes. Returns unsubscribe. */
  observeCounts: (onChange: (counts: QueueCounts) => void) => () => void
  isOnline: () => boolean
  /** Subscribes to browser online/offline events. Returns unsubscribe. */
  observeConnectivity: (onOnline: () => void, onOffline: () => void) => () => void
  /** False while the app is in the background; polling pauses then. Default: always visible. */
  isVisible?: () => boolean
  now?: () => Date
}

export interface SyncCoordinatorOptions {
  retryBaseMs?: number
  retryMaxMs?: number
  /** 0 turns periodic checks off. */
  pollIntervalMs?: number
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
/** Same decisions as describeSyncState, but as translation keys so the UI can use any language. */
export function describeSyncKeys(state: SyncStatusState): {
  label: string
  detail: string
  n: number
  k: number
} {
  const waiting = state.counts.pending + state.counts.syncing + state.counts.failed
  const dead = state.counts.dead_letter
  switch (state.phase) {
    case 'syncing':
      return { label: 'sync.sending', detail: 'sync.sending.d', n: 0, k: 0 }
    case 'offline':
      return waiting > 0
        ? { label: 'sync.savedOnPhone', detail: 'sync.offline.d.waiting', n: waiting, k: 0 }
        : { label: 'conn.offline', detail: 'sync.offline.d', n: 0, k: 0 }
    case 'error':
      if (state.needsSignIn && dead === 0) {
        return { label: 'sync.signIn', detail: 'sync.signIn.d', n: waiting, k: 0 }
      }
      return dead > 0
        ? { label: 'sync.needs', detail: 'sync.needs.d', n: dead, k: 0 }
        : {
            label: waiting > 0 ? 'sync.waiting' : 'sync.retry',
            detail: 'sync.retry.d',
            n: waiting,
            k: 0,
          }
    case 'pending':
      return { label: 'sync.pending', detail: 'sync.pending.d', n: waiting, k: 0 }
    case 'synced':
    default:
      return { label: 'sync.synced', detail: 'sync.synced.d', n: 0, k: 0 }
  }
}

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
  const pollIntervalMs = options.pollIntervalMs ?? SYNC_POLL_MS
  const isVisible = deps.isVisible ?? (() => true)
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
  let pollTimer: ReturnType<typeof setInterval> | null = null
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
        needsSignIn: summary?.needsSignIn ?? false,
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
        needsSignIn: false,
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
      if (pollIntervalMs > 0) {
        // Periodic check while open. Skipped when offline, hidden, busy, or already backing off
        // (the backoff timer owns retries, so a broken server is not hammered).
        pollTimer = setInterval(() => {
          if (state.online && deps.isOnline() && isVisible() && !isSyncing && retryTimer === null) {
            void syncNow()
          }
        }, pollIntervalMs)
      }
    },

    stop(): void {
      if (startCount === 0) return
      startCount -= 1
      if (startCount > 0) return
      clearRetry()
      if (pollTimer !== null) clearInterval(pollTimer)
      pollTimer = null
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
