import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  PASHUMITRA_DB_NAME,
  createOfflineQueueService,
  createPashuMitraDB,
  ensureDbOpen,
  type PashuMitraDB,
} from '../index'
import { createSyncService } from './index'

describe('PashuMitra Frontend Sync Engine', () => {
  let testDb: PashuMitraDB
  let queue: ReturnType<typeof createOfflineQueueService>

  beforeEach(async () => {
    const dbName = `${PASHUMITRA_DB_NAME}_sync_test_${crypto.randomUUID()}`
    testDb = createPashuMitraDB(dbName)
    await ensureDbOpen(testDb)
    queue = createOfflineQueueService(testDb)
  })

  afterEach(async () => {
    await testDb.delete()
  })

  it('1. selects pending items in creation order', async () => {
    const first = await queue.enqueueAction({
      action_type: 'animal.upsert',
      entity_type: 'animal',
      entity_id: crypto.randomUUID(),
      payload: { household_id: crypto.randomUUID(), species: 'cattle' },
    })
    const second = await queue.enqueueAction({
      action_type: 'animal.upsert',
      entity_type: 'animal',
      entity_id: crypto.randomUUID(),
      payload: { household_id: crypto.randomUUID(), species: 'goat' },
    })

    let sentIds: string[] = []
    const fetchMock = vi.fn(async (_url, init) => {
      const body = JSON.parse(String(init?.body))
      sentIds = body.items.map(
        (i: { queue_item_id: string }) => i.queue_item_id,
      )
      return new Response(
        JSON.stringify({
          batch_id: body.batch_id,
          schema_version: 1,
          results: body.items.map((i: { queue_item_id: string }) => ({
            queue_item_id: i.queue_item_id,
            status: 'accepted',
          })),
        }),
        { status: 200 },
      )
    })

    const sync = createSyncService({
      database: testDb,
      fetchFn: fetchMock as unknown as typeof fetch,
      isOnlineFn: () => true,
    })

    const summary = await sync.runSync()
    expect(summary.outcome).toBe('completed')
    expect(sentIds).toEqual([first.queue_item_id, second.queue_item_id])
  })

  it('2. does not send requests when offline', async () => {
    await queue.enqueueAction({
      action_type: 'animal.upsert',
      entity_type: 'animal',
      entity_id: crypto.randomUUID(),
      payload: { household_id: crypto.randomUUID(), species: 'cattle' },
    })

    const fetchMock = vi.fn()
    const sync = createSyncService({
      database: testDb,
      fetchFn: fetchMock as unknown as typeof fetch,
      isOnlineFn: () => false,
    })

    const summary = await sync.runSync()
    expect(summary.outcome).toBe('offline')
    expect(fetchMock).not.toHaveBeenCalled()
    expect((await queue.getPendingQueueItems())).toHaveLength(1)
  })

  it('3-4. marks accepted and duplicate server responses as completed', async () => {
    const a1 = await queue.enqueueAction({
      action_type: 'animal.upsert',
      entity_type: 'animal',
      entity_id: crypto.randomUUID(),
      payload: { household_id: crypto.randomUUID(), species: 'cattle' },
    })
    const a2 = await queue.enqueueAction({
      action_type: 'animal.upsert',
      entity_type: 'animal',
      entity_id: crypto.randomUUID(),
      payload: { household_id: crypto.randomUUID(), species: 'buffalo' },
    })

    const fetchMock = vi.fn(async (_url, init) => {
      const body = JSON.parse(String(init?.body))
      return new Response(
        JSON.stringify({
          batch_id: body.batch_id,
          schema_version: 1,
          results: [
            { queue_item_id: a1.queue_item_id, status: 'accepted' },
            { queue_item_id: a2.queue_item_id, status: 'duplicate' },
          ],
        }),
        { status: 200 },
      )
    })

    const sync = createSyncService({
      database: testDb,
      fetchFn: fetchMock as unknown as typeof fetch,
      isOnlineFn: () => true,
    })

    const summary = await sync.runSync()
    expect(summary.outcome).toBe('completed')
    expect(summary.completed).toBe(2)
    expect((await queue.getQueueItem(a1.queue_item_id))?.sync_status).toBe(
      'completed',
    )
    expect((await queue.getQueueItem(a2.queue_item_id))?.sync_status).toBe(
      'completed',
    )
  })

  it('5-6. marks retryable_error as failed and permanent_error as dead_letter', async () => {
    const retryItem = await queue.enqueueAction({
      action_type: 'animal.upsert',
      entity_type: 'animal',
      entity_id: crypto.randomUUID(),
      payload: {},
    })
    const badItem = await queue.enqueueAction({
      action_type: 'unsupported.action',
      entity_type: 'animal',
      entity_id: crypto.randomUUID(),
      payload: {},
    })

    const fetchMock = vi.fn(async (_url, init) => {
      const body = JSON.parse(String(init?.body))
      return new Response(
        JSON.stringify({
          batch_id: body.batch_id,
          schema_version: 1,
          results: [
            {
              queue_item_id: retryItem.queue_item_id,
              status: 'retryable_error',
              message: 'DB busy',
            },
            {
              queue_item_id: badItem.queue_item_id,
              status: 'permanent_error',
              message: 'Unsupported action',
            },
          ],
        }),
        { status: 200 },
      )
    })

    const sync = createSyncService({
      database: testDb,
      fetchFn: fetchMock as unknown as typeof fetch,
      isOnlineFn: () => true,
    })

    const summary = await sync.runSync()
    expect(summary.outcome).toBe('failed')
    expect(summary.failed).toBe(1)
    expect(summary.dead_letter).toBe(1)

    const updatedRetry = await queue.getQueueItem(retryItem.queue_item_id)
    expect(updatedRetry?.sync_status).toBe('failed')
    expect(updatedRetry?.retry_count).toBe(1)

    const updatedDead = await queue.getQueueItem(badItem.queue_item_id)
    expect(updatedDead?.sync_status).toBe('dead_letter')
  })

  it('7. network timeout marks items failed and never completed', async () => {
    const item = await queue.enqueueAction({
      action_type: 'animal.upsert',
      entity_type: 'animal',
      entity_id: crypto.randomUUID(),
      payload: {},
    })

    const fetchMock = vi.fn(
      (_url, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            const abortErr = new Error('Aborted')
            abortErr.name = 'AbortError'
            reject(abortErr)
          })
        }),
    )

    const sync = createSyncService({
      database: testDb,
      timeoutMs: 15,
      fetchFn: fetchMock as unknown as typeof fetch,
      isOnlineFn: () => true,
    })

    const summary = await sync.runSync()
    expect(summary.outcome).toBe('failed')
    expect(summary.error).toContain('timed out')

    const stored = await queue.getQueueItem(item.queue_item_id)
    expect(stored?.sync_status).toBe('failed')
    expect(stored?.retry_count).toBe(1)
  })

  it('8. malformed response marks items failed and never completed', async () => {
    const item = await queue.enqueueAction({
      action_type: 'animal.upsert',
      entity_type: 'animal',
      entity_id: crypto.randomUUID(),
      payload: {},
    })

    const fetchMock = vi.fn(
      async () => new Response('not-valid-json', { status: 200 }),
    )

    const sync = createSyncService({
      database: testDb,
      fetchFn: fetchMock as unknown as typeof fetch,
      isOnlineFn: () => true,
    })

    const summary = await sync.runSync()
    expect(summary.outcome).toBe('failed')
    expect((await queue.getQueueItem(item.queue_item_id))?.sync_status).toBe(
      'failed',
    )
  })

  it('9. prevents overlapping sync runs', async () => {
    await queue.enqueueAction({
      action_type: 'animal.upsert',
      entity_type: 'animal',
      entity_id: crypto.randomUUID(),
      payload: {},
    })

    let resolveFetch!: (value: Response) => void
    let notifyFetchStarted!: () => void
    const fetchStarted = new Promise<void>((resolve) => {
      notifyFetchStarted = resolve
    })
    const fetchMock = vi.fn<typeof fetch>(
      () =>
        new Promise<Response>((resolve) => {
          resolveFetch = resolve
          notifyFetchStarted()
        }),
    )

    const sync = createSyncService({
      database: testDb,
      fetchFn: fetchMock as unknown as typeof fetch,
      isOnlineFn: () => true,
    })

    const firstRun = sync.runSync()
    await fetchStarted
    const secondRun = await sync.runSync()
    expect(secondRun.outcome).toBe('already_running')
    expect(fetchMock).toHaveBeenCalledTimes(1)

    const body = JSON.parse(String(fetchMock.mock.calls[0][1]?.body))
    resolveFetch(
      new Response(
        JSON.stringify({
          batch_id: body.batch_id,
          schema_version: 1,
          results: [
            {
              queue_item_id: body.items[0].queue_item_id,
              status: 'accepted',
            },
          ],
        }),
        { status: 200 },
      ),
    )

    const firstResult = await firstRun
    expect(firstResult.outcome).toBe('completed')
  })

  it('10. partial batch success preserves correct item statuses', async () => {
    const okItem = await queue.enqueueAction({
      action_type: 'animal.upsert',
      entity_type: 'animal',
      entity_id: crypto.randomUUID(),
      payload: {},
    })
    const retryItem = await queue.enqueueAction({
      action_type: 'case.upsert',
      entity_type: 'case',
      entity_id: crypto.randomUUID(),
      payload: {},
    })
    const deadItem = await queue.enqueueAction({
      action_type: 'bad.action',
      entity_type: 'case',
      entity_id: crypto.randomUUID(),
      payload: {},
    })

    const fetchMock = vi.fn(async (_url, init) => {
      const body = JSON.parse(String(init?.body))
      return new Response(
        JSON.stringify({
          batch_id: body.batch_id,
          schema_version: 1,
          results: [
            { queue_item_id: okItem.queue_item_id, status: 'accepted' },
            {
              queue_item_id: retryItem.queue_item_id,
              status: 'retryable_error',
            },
            {
              queue_item_id: deadItem.queue_item_id,
              status: 'permanent_error',
            },
          ],
        }),
        { status: 200 },
      )
    })

    const sync = createSyncService({
      database: testDb,
      fetchFn: fetchMock as unknown as typeof fetch,
      isOnlineFn: () => true,
    })

    const summary = await sync.runSync()
    expect(summary.outcome).toBe('partial')
    expect(summary.completed).toBe(1)
    expect(summary.failed).toBe(1)
    expect(summary.dead_letter).toBe(1)

    expect((await queue.getQueueItem(okItem.queue_item_id))?.sync_status).toBe(
      'completed',
    )
    expect(
      (await queue.getQueueItem(retryItem.queue_item_id))?.sync_status,
    ).toBe('failed')
    expect(
      (await queue.getQueueItem(deadItem.queue_item_id))?.sync_status,
    ).toBe('dead_letter')
  })

  it('11. recovers stuck syncing items after crash and retries them on next runSync', async () => {
    const stuck = await queue.enqueueAction({
      action_type: 'animal.upsert',
      entity_type: 'animal',
      entity_id: crypto.randomUUID(),
      payload: { household_id: crypto.randomUUID(), species: 'cattle' },
    })
    await queue.markSyncing(stuck.queue_item_id)

    const fetchMock = vi.fn<typeof fetch>(async (_url, init) => {
      const body = JSON.parse(String(init?.body))
      return new Response(
        JSON.stringify({
          batch_id: body.batch_id,
          schema_version: 1,
          results: [
            { queue_item_id: stuck.queue_item_id, status: 'accepted' },
          ],
        }),
        { status: 200 },
      )
    })

    const sync = createSyncService({
      database: testDb,
      fetchFn: fetchMock,
      isOnlineFn: () => true,
    })

    const summary = await sync.runSync()
    expect(summary.outcome).toBe('completed')
    expect(summary.completed).toBe(1)

    const finalItem = await queue.getQueueItem(stuck.queue_item_id)
    expect(finalItem?.sync_status).toBe('completed')
    expect(finalItem?.retry_count).toBe(1)
  })

  it('12. handles missing item IDs, unknown item IDs, duplicate response IDs, and missing results safely', async () => {
    const itemA = await queue.enqueueAction({
      action_type: 'animal.upsert',
      entity_type: 'animal',
      entity_id: crypto.randomUUID(),
      payload: {},
    })
    const itemB = await queue.enqueueAction({
      action_type: 'animal.upsert',
      entity_type: 'animal',
      entity_id: crypto.randomUUID(),
      payload: {},
    })

    const fetchMock = vi.fn<typeof fetch>(async (_url, init) => {
      const body = JSON.parse(String(init?.body))
      return new Response(
        JSON.stringify({
          batch_id: body.batch_id,
          schema_version: 1,
          results: [
            // Missing IDs
            { queue_item_id: null, idempotency_key: null, status: 'accepted' },
            // Unknown ID
            { queue_item_id: crypto.randomUUID(), status: 'accepted' },
            // Duplicate conflicting IDs for itemA
            { queue_item_id: itemA.queue_item_id, status: 'accepted' },
            { queue_item_id: itemA.queue_item_id, status: 'retryable_error' },
            // itemB omitted entirely
          ],
        }),
        { status: 200 },
      )
    })

    const sync = createSyncService({
      database: testDb,
      fetchFn: fetchMock,
      isOnlineFn: () => true,
    })

    const summary = await sync.runSync()
    expect(summary.outcome).toBe('failed')
    expect(summary.completed).toBe(0)
    expect(summary.failed).toBe(2)

    expect((await queue.getQueueItem(itemA.queue_item_id))?.sync_status).toBe(
      'failed',
    )
    expect((await queue.getQueueItem(itemB.queue_item_id))?.sync_status).toBe(
      'failed',
    )
  })

  it('keeps changes queued and flags sign-in when the server answers 401', async () => {
    const item = await queue.enqueueAction({
      action_type: 'animal.upsert',
      entity_type: 'animal',
      entity_id: crypto.randomUUID(),
      payload: {},
    })
    const sync = createSyncService({
      database: testDb,
      fetchFn: (async () => new Response('{}', { status: 401 })) as unknown as typeof fetch,
      isOnlineFn: () => true,
    })

    const result = await sync.runSync()

    expect(result.needsSignIn).toBe(true)
    expect((await queue.getQueueItem(item.queue_item_id))?.sync_status).toBe('failed')
  })
})
