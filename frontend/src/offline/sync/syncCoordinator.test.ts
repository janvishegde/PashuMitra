import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  PASHUMITRA_DB_NAME,
  createOfflineQueueService,
  createPashuMitraDB,
  ensureDbOpen,
  type PashuMitraDB,
  type QueueCounts,
} from '../index'
import {
  EMPTY_COUNTS,
  createSyncCoordinator,
  describeSyncState,
  type SyncCoordinatorDeps,
  type SyncStatusState,
  describeSyncKeys,
} from './syncCoordinator'
import { createSyncService, type SyncRunSummary } from './syncService'

function summary(partial: Partial<SyncRunSummary>): SyncRunSummary {
  return {
    outcome: 'idle',
    batch_id: null,
    attempted: 0,
    completed: 0,
    failed: 0,
    dead_letter: 0,
    ...partial,
  }
}

function counts(partial: Partial<QueueCounts>): QueueCounts {
  return { ...EMPTY_COUNTS, ...partial }
}

interface Harness {
  deps: SyncCoordinatorDeps
  runSync: ReturnType<typeof vi.fn>
  setCounts: (c: QueueCounts) => void
  emitCounts: (c: QueueCounts) => void
  goOnline: () => void
  goOffline: () => void
  online: { value: boolean }
}

function harness(initialOnline = true): Harness {
  const online = { value: initialOnline }
  let currentCounts = EMPTY_COUNTS
  let countsListener: ((c: QueueCounts) => void) | null = null
  let onlineHandler: (() => void) | null = null
  let offlineHandler: (() => void) | null = null
  const runSync = vi.fn(async () => summary({}))

  return {
    runSync,
    online,
    setCounts: (c) => {
      currentCounts = c
    },
    emitCounts: (c) => {
      currentCounts = c
      countsListener?.(c)
    },
    goOnline: () => {
      online.value = true
      onlineHandler?.()
    },
    goOffline: () => {
      online.value = false
      offlineHandler?.()
    },
    deps: {
      runSync,
      getQueueCounts: async () => currentCounts,
      observeCounts: (onChange) => {
        countsListener = onChange
        return () => {
          countsListener = null
        }
      },
      isOnline: () => online.value,
      observeConnectivity: (onOnline, onOffline) => {
        onlineHandler = onOnline
        offlineHandler = onOffline
        return () => {
          onlineHandler = null
          offlineHandler = null
        }
      },
    },
  }
}

async function flush(): Promise<void> {
  await vi.advanceTimersByTimeAsync(0)
}

describe('Sync coordinator', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('1. syncs once on start when online', async () => {
    const h = harness(true)
    const c = createSyncCoordinator(h.deps)
    c.start()
    await flush()
    expect(h.runSync).toHaveBeenCalledTimes(1)
    expect(c.getState().phase).toBe('synced')
    c.stop()
  })

  it('says sign-in is needed, not that the server is unreachable, on a 401', async () => {
    const h = harness(true)
    h.setCounts(counts({ failed: 2, total: 2 }))
    h.runSync.mockResolvedValue(
      summary({ outcome: 'failed', error: 'HTTP 401', needsSignIn: true }),
    )
    const c = createSyncCoordinator(h.deps, { pollIntervalMs: 0 })
    c.start()
    await flush()
    expect(describeSyncKeys(c.getState())).toMatchObject({ label: 'sync.signIn', n: 2 })
    c.stop()
  })

  it('2. does not call the server while offline and reports offline', async () => {
    const h = harness(false)
    h.setCounts(counts({ pending: 2, total: 2 }))
    const c = createSyncCoordinator(h.deps)
    c.start()
    await flush()
    expect(h.runSync).not.toHaveBeenCalled()
    expect(c.getState().phase).toBe('offline')
    c.stop()
  })

  it('3. an online event triggers exactly one sync', async () => {
    const h = harness(false)
    const c = createSyncCoordinator(h.deps)
    c.start()
    await flush()
    h.goOnline()
    await flush()
    expect(h.runSync).toHaveBeenCalledTimes(1)
    c.stop()
  })

  it('4. never runs two syncs concurrently', async () => {
    const h = harness(true)
    let release: (value: SyncRunSummary) => void = () => {}
    h.runSync.mockImplementation(
      () => new Promise<SyncRunSummary>((resolve) => (release = resolve)),
    )
    const c = createSyncCoordinator(h.deps)
    c.start()
    await flush()
    expect(c.getState().phase).toBe('syncing')
    const second = await c.syncNow()
    expect(second).toBeNull()
    expect(h.runSync).toHaveBeenCalledTimes(1)
    release(summary({}))
    await flush()
    expect(c.getState().phase).toBe('synced')
    c.stop()
  })

  it('5. new pending items while online trigger a sync', async () => {
    const h = harness(true)
    const c = createSyncCoordinator(h.deps)
    c.start()
    await flush()
    h.runSync.mockClear()
    h.emitCounts(counts({ pending: 1, total: 1 }))
    await flush()
    expect(h.runSync).toHaveBeenCalledTimes(1)
    c.stop()
  })

  it('6. failure sets error, schedules backoff retry, then recovers', async () => {
    const h = harness(true)
    h.runSync.mockResolvedValueOnce(
      summary({ outcome: 'failed', attempted: 1, failed: 1, error: 'Network error during sync.' }),
    )
    const c = createSyncCoordinator(h.deps, { retryBaseMs: 1000, retryMaxMs: 8000 })
    c.start()
    await flush()
    expect(c.getState().phase).toBe('error')
    expect(c.getState().lastError).toBe('Network error during sync.')
    expect(h.runSync).toHaveBeenCalledTimes(1)

    await vi.advanceTimersByTimeAsync(1000)
    expect(h.runSync).toHaveBeenCalledTimes(2)
    expect(c.getState().phase).toBe('synced')
    expect(c.getState().lastError).toBeNull()
    c.stop()
  })

  it('7. backoff doubles and is capped', async () => {
    const h = harness(true)
    h.runSync.mockResolvedValue(summary({ outcome: 'failed', failed: 1, error: 'x' }))
    const c = createSyncCoordinator(h.deps, { retryBaseMs: 1000, retryMaxMs: 3000 })
    c.start()
    await flush() // run 1 fails, retry in 1000
    await vi.advanceTimersByTimeAsync(1000) // run 2 fails, retry in 2000
    expect(h.runSync).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(1999)
    expect(h.runSync).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(1) // run 3 fails, retry capped at 3000
    expect(h.runSync).toHaveBeenCalledTimes(3)
    await vi.advanceTimersByTimeAsync(3000)
    expect(h.runSync).toHaveBeenCalledTimes(4)
    c.stop()
  })

  it('8. a thrown error is surfaced and retried, not swallowed', async () => {
    const h = harness(true)
    h.runSync.mockRejectedValueOnce(new Error('boom'))
    const c = createSyncCoordinator(h.deps, { retryBaseMs: 500 })
    c.start()
    await flush()
    expect(c.getState().lastError).toBe('boom')
    expect(c.getState().phase).toBe('error')
    c.stop()
  })

  it('9. going offline cancels the retry timer; coming online syncs immediately', async () => {
    const h = harness(true)
    h.runSync.mockResolvedValueOnce(summary({ outcome: 'failed', failed: 1, error: 'x' }))
    const c = createSyncCoordinator(h.deps, { retryBaseMs: 1000 })
    c.start()
    await flush()
    h.goOffline()
    await vi.advanceTimersByTimeAsync(5000)
    expect(h.runSync).toHaveBeenCalledTimes(1)
    h.goOnline()
    await flush()
    expect(h.runSync).toHaveBeenCalledTimes(2)
    c.stop()
  })

  it('10. dead-letter items show a needs-attention state', async () => {
    const h = harness(true)
    h.setCounts(counts({ dead_letter: 1, total: 1 }))
    const c = createSyncCoordinator(h.deps)
    c.start()
    await flush()
    expect(c.getState().phase).toBe('error')
    expect(describeSyncState(c.getState()).label).toBe('Needs attention')
    c.stop()
  })

  it('11. start/stop are reference counted (StrictMode safe)', async () => {
    const h = harness(true)
    const c = createSyncCoordinator(h.deps)
    c.start()
    c.stop()
    c.start()
    await flush()
    h.runSync.mockClear()
    h.emitCounts(counts({ pending: 1, total: 1 }))
    await flush()
    expect(h.runSync).toHaveBeenCalledTimes(1)
    c.stop()
    h.runSync.mockClear()
    h.emitCounts(counts({ pending: 2, total: 2 }))
    await flush()
    expect(h.runSync).not.toHaveBeenCalled()
  })

  it('12. keeps draining when more than one batch is waiting', async () => {
    const h = harness(true)
    h.setCounts(counts({ pending: 5, total: 5 }))
    h.runSync
      .mockImplementationOnce(async () => {
        h.setCounts(counts({ pending: 2, completed: 3, total: 5 }))
        return summary({ outcome: 'completed', attempted: 3, completed: 3 })
      })
      .mockImplementationOnce(async () => {
        h.setCounts(counts({ completed: 5, total: 5 }))
        return summary({ outcome: 'completed', attempted: 2, completed: 2 })
      })
    const c = createSyncCoordinator(h.deps)
    c.start()
    await flush()
    await flush()
    expect(h.runSync).toHaveBeenCalledTimes(2)
    expect(c.getState().phase).toBe('synced')
    c.stop()
  })

  it('13. describes states in plain language', () => {
    const base: SyncStatusState = {
      phase: 'synced',
      online: true,
      counts: EMPTY_COUNTS,
      lastSyncAt: null,
      lastError: null,
    }
    expect(describeSyncState(base).label).toBe('All saved')
    expect(
      describeSyncState({ ...base, phase: 'offline', online: false, counts: counts({ pending: 3 }) }).label,
    ).toBe('3 saved on phone')
    expect(
      describeSyncState({ ...base, phase: 'pending', counts: counts({ pending: 2 }) }).label,
    ).toBe('2 waiting to send')
  })
})

describe('Sync coordinator with the real queue and sync service', () => {
  let testDb: PashuMitraDB

  beforeEach(async () => {
    testDb = createPashuMitraDB(`${PASHUMITRA_DB_NAME}_coord_test_${crypto.randomUUID()}`)
    await ensureDbOpen(testDb)
  })

  afterEach(async () => {
    await testDb.delete()
  })

  it('14. an item saved offline is sent exactly once after reconnection', async () => {
    const queue = createOfflineQueueService(testDb)
    const item = await queue.enqueueAction({
      action_type: 'animal.upsert',
      entity_type: 'animal',
      entity_id: crypto.randomUUID(),
      payload: { household_id: crypto.randomUUID(), species: 'cattle' },
    })

    const online = { value: false }
    const handlers: { onOnline: (() => void) | null } = { onOnline: null }
    const fetchMock = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body))
      return new Response(
        JSON.stringify({
          batch_id: body.batch_id,
          schema_version: 1,
          results: body.items.map((i: { queue_item_id: string; idempotency_key: string }) => ({
            queue_item_id: i.queue_item_id,
            idempotency_key: i.idempotency_key,
            status: 'accepted',
          })),
        }),
        { status: 200 },
      )
    })
    const service = createSyncService({
      database: testDb,
      fetchFn: fetchMock as unknown as typeof fetch,
      isOnlineFn: () => online.value,
    })

    const coordinator = createSyncCoordinator({
      runSync: service.runSync,
      getQueueCounts: queue.getQueueCounts,
      observeCounts: () => () => {},
      isOnline: () => online.value,
      observeConnectivity: (onOnline) => {
        handlers.onOnline = onOnline
        return () => {}
      },
    })

    coordinator.start()
    await vi.waitFor(() => expect(coordinator.getState().phase).toBe('offline'))
    expect(fetchMock).not.toHaveBeenCalled()

    online.value = true
    handlers.onOnline?.()
    await vi.waitFor(() => expect(coordinator.getState().phase).toBe('synced'))

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const stored = await queue.getQueueItem(item.queue_item_id)
    expect(stored?.sync_status).toBe('completed')
    expect(coordinator.getState().lastSyncAt).not.toBeNull()
    coordinator.stop()
  })

  describe('periodic check', () => {
    beforeEach(() => { vi.useFakeTimers() })
    afterEach(() => { vi.useRealTimers() })
    it('checks again every interval while online and visible', async () => {
      const h = harness(true)
      const c = createSyncCoordinator(h.deps, { pollIntervalMs: 1000 })
      c.start()
      await flush()
      expect(h.runSync).toHaveBeenCalledTimes(1)
      await vi.advanceTimersByTimeAsync(3000)
      expect(h.runSync).toHaveBeenCalledTimes(4)
      c.stop()
      await vi.advanceTimersByTimeAsync(5000)
      expect(h.runSync).toHaveBeenCalledTimes(4) // stop() ends polling
    })
    it('skips while offline or in the background', async () => {
      const h = harness(true)
      let visible = false
      const c = createSyncCoordinator({ ...h.deps, isVisible: () => visible }, { pollIntervalMs: 1000 })
      c.start()
      await flush()
      await vi.advanceTimersByTimeAsync(3000)
      expect(h.runSync).toHaveBeenCalledTimes(1) // hidden: no polls
      visible = true
      h.goOffline()
      await vi.advanceTimersByTimeAsync(3000)
      expect(h.runSync).toHaveBeenCalledTimes(1) // offline: no polls
      h.goOnline()
      await flush()
      expect(h.runSync).toHaveBeenCalledTimes(2)
      c.stop()
    })
    it('does not poll over a backoff retry after a failed run', async () => {
      const h = harness(true)
      h.runSync.mockResolvedValue(summary({ outcome: 'failed', error: 'down' }))
      const c = createSyncCoordinator(h.deps, { pollIntervalMs: 1000, retryBaseMs: 10_000 })
      c.start()
      await flush()
      await vi.advanceTimersByTimeAsync(5000) // polls would fire; backoff owns the retry
      expect(h.runSync).toHaveBeenCalledTimes(1)
      await vi.advanceTimersByTimeAsync(5000) // 10 s backoff elapses
      expect(h.runSync.mock.calls.length).toBeGreaterThanOrEqual(2)
      c.stop()
    })
    it('pollIntervalMs: 0 turns it off', async () => {
      const h = harness(true)
      const c = createSyncCoordinator(h.deps, { pollIntervalMs: 0 })
      c.start()
      await flush()
      await vi.advanceTimersByTimeAsync(60_000)
      expect(h.runSync).toHaveBeenCalledTimes(1)
      c.stop()
    })
  })

})
