import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  LocalStorageError,
  PASHUMITRA_DB_NAME,
  createPashuMitraDB,
  ensureDbOpen,
  type PashuMitraDB,
} from '../index'
import { createOfflineQueueService } from './index'

const UUID_V4_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

describe('PashuMitra Persistent Offline Action Queue', () => {
  let dbName: string
  let testDb: PashuMitraDB
  let queue: ReturnType<typeof createOfflineQueueService>

  beforeEach(async () => {
    dbName = `${PASHUMITRA_DB_NAME}_queue_test_${crypto.randomUUID()}`
    testDb = createPashuMitraDB(dbName)
    await ensureDbOpen(testDb)
    queue = createOfflineQueueService(testDb)
  })

  afterEach(async () => {
    await testDb.delete()
  })

  it('1-2. enqueues a persistent pending item with valid UUIDs and UTC timestamps', async () => {
    const item = await queue.enqueueAction({
      action_type: 'create_case',
      entity_type: 'case',
      entity_id: 'case-001',
      payload: { farmer_observations: 'Refusing feed' },
    })

    expect(item.queue_item_id).toMatch(UUID_V4_REGEX)
    expect(item.idempotency_key).toMatch(UUID_V4_REGEX)
    expect(item.sync_status).toBe('pending')
    expect(item.retry_count).toBe(0)
    expect(item.last_error).toBeNull()
    expect(item.created_at).toMatch(/Z$/)
    expect(item.updated_at).toMatch(/Z$/)
  })

  it('3. preserves a caller-supplied idempotency_key', async () => {
    const customKey = crypto.randomUUID()
    const item = await queue.enqueueAction({
      action_type: 'create_animal',
      entity_type: 'animal',
      entity_id: 'animal-001',
      payload: { species: 'cattle' },
      idempotency_key: customKey,
    })

    expect(item.idempotency_key).toBe(customKey)
  })

  it('4. rejects duplicate idempotency keys without creating duplicate records', async () => {
    const customKey = crypto.randomUUID()
    const first = await queue.enqueueAction({
      action_type: 'create_animal',
      entity_type: 'animal',
      entity_id: 'animal-001',
      payload: { species: 'cattle' },
      idempotency_key: customKey,
    })

    await expect(
      queue.enqueueAction({
        action_type: 'create_animal',
        entity_type: 'animal',
        entity_id: 'animal-001',
        payload: { species: 'buffalo' },
        idempotency_key: customKey,
      }),
    ).rejects.toMatchObject({
      name: 'LocalStorageError',
      code: 'DUPLICATE_IDEMPOTENCY_KEY',
    })

    const all = await queue.listQueueItems()
    expect(all).toHaveLength(1)
    expect(all[0].queue_item_id).toBe(first.queue_item_id)
    expect(all[0].payload).toEqual({ species: 'cattle' })
  })

  it('5-6. retrieves, lists in creation order, filters by status, and computes queue counts', async () => {
    const item1 = await queue.enqueueAction({
      action_type: 'create_animal',
      entity_type: 'animal',
      entity_id: 'a-1',
      payload: { order: 1 },
    })
    const item2 = await queue.enqueueAction({
      action_type: 'create_case',
      entity_type: 'case',
      entity_id: 'c-1',
      payload: { order: 2 },
    })
    await queue.markSyncing(item2.queue_item_id)

    expect(await queue.getQueueItem(item1.queue_item_id)).toEqual(item1)
    expect(await queue.listQueueItems()).toHaveLength(2)

    const pending = await queue.getPendingQueueItems()
    expect(pending).toHaveLength(1)
    expect(pending[0].queue_item_id).toBe(item1.queue_item_id)

    const syncing = await queue.listQueueItemsByStatus('syncing')
    expect(syncing).toHaveLength(1)
    expect(syncing[0].queue_item_id).toBe(item2.queue_item_id)

    expect(await queue.getQueueCounts()).toEqual({
      pending: 1,
      syncing: 1,
      completed: 0,
      failed: 0,
      dead_letter: 0,
      total: 2,
    })
  })

  it('7. supports valid status transitions (pending -> syncing -> completed)', async () => {
    const item = await queue.enqueueAction({
      action_type: 'create_case',
      entity_type: 'case',
      entity_id: 'c-1',
      payload: { note: 'Fever' },
    })

    const syncing = await queue.markSyncing(item.queue_item_id)
    expect(syncing.sync_status).toBe('syncing')
    expect(syncing.last_attempt_at).toBeTruthy()
    expect(syncing.payload).toEqual(item.payload)
    expect(syncing.created_at).toBe(item.created_at)

    const completed = await queue.markCompleted(item.queue_item_id)
    expect(completed.sync_status).toBe('completed')
    expect(completed.last_error).toBeNull()
  })

  it('8. rejects invalid status transitions (e.g., pending -> completed)', async () => {
    const item = await queue.enqueueAction({
      action_type: 'create_case',
      entity_type: 'case',
      entity_id: 'c-1',
      payload: {},
    })

    await expect(
      queue.markCompleted(item.queue_item_id),
    ).rejects.toMatchObject({
      name: 'LocalStorageError',
      code: 'INVALID_TRANSITION',
    })
  })

  it('9. increments retry_count and records last_error on retryable failure, then allows re-syncing', async () => {
    const item = await queue.enqueueAction({
      action_type: 'create_case',
      entity_type: 'case',
      entity_id: 'c-1',
      payload: { v: 1 },
    })

    await queue.markSyncing(item.queue_item_id)
    const failed = await queue.markRetryableFailure(
      item.queue_item_id,
      'Network timeout',
    )

    expect(failed.sync_status).toBe('failed')
    expect(failed.retry_count).toBe(1)
    expect(failed.last_error).toBe('Network timeout')
    expect(failed.payload).toEqual({ v: 1 })
    expect(failed.created_at).toBe(item.created_at)

    const retrying = await queue.markSyncing(item.queue_item_id)
    expect(retrying.sync_status).toBe('syncing')
    expect(retrying.retry_count).toBe(1)
  })

  it('10. moves permanent failures to dead_letter and blocks further transitions', async () => {
    const item = await queue.enqueueAction({
      action_type: 'create_case',
      entity_type: 'case',
      entity_id: 'c-1',
      payload: { invalid: true },
    })

    await queue.markSyncing(item.queue_item_id)
    const dead = await queue.markDeadLetter(
      item.queue_item_id,
      '422 Unprocessable Entity',
    )

    expect(dead.sync_status).toBe('dead_letter')
    expect(dead.last_error).toBe('422 Unprocessable Entity')

    await expect(queue.markSyncing(item.queue_item_id)).rejects.toBeInstanceOf(
      LocalStorageError,
    )
  })

  it('11. prevents completed items from being reset or re-enqueued via status updates', async () => {
    const item = await queue.enqueueAction({
      action_type: 'record_approval',
      entity_type: 'approval',
      entity_id: 'c-1',
      payload: { approved: true },
    })

    await queue.markSyncing(item.queue_item_id)
    await queue.markCompleted(item.queue_item_id)

    await expect(queue.markSyncing(item.queue_item_id)).rejects.toMatchObject({
      code: 'INVALID_TRANSITION',
    })
    await expect(
      queue.markRetryableFailure(item.queue_item_id, 'err'),
    ).rejects.toMatchObject({
      code: 'INVALID_TRANSITION',
    })
    await expect(
      queue.markDeadLetter(item.queue_item_id, 'err'),
    ).rejects.toMatchObject({
      code: 'INVALID_TRANSITION',
    })
  })

  it('12. persists queue data across closing and reopening the database connection', async () => {
    const item = await queue.enqueueAction({
      action_type: 'paravet_batch_sync',
      entity_type: 'batch',
      entity_id: 'batch-001',
      payload: { count: 3 },
    })

    testDb.close()
    expect(testDb.isOpen()).toBe(false)

    const reopenedDb = createPashuMitraDB(dbName)
    await ensureDbOpen(reopenedDb)
    const reopenedQueue = createOfflineQueueService(reopenedDb)

    const fetched = await reopenedQueue.getQueueItem(item.queue_item_id)
    expect(fetched).toEqual(item)

    testDb = reopenedDb
  })

  it('13. prevents duplicate entries on concurrent enqueue attempts with the same idempotency_key', async () => {
    const sharedKey = crypto.randomUUID()

    const results = await Promise.allSettled([
      queue.enqueueAction({
        action_type: 'create_animal',
        entity_type: 'animal',
        entity_id: 'a-concurrent',
        payload: { attempt: 1 },
        idempotency_key: sharedKey,
      }),
      queue.enqueueAction({
        action_type: 'create_animal',
        entity_type: 'animal',
        entity_id: 'a-concurrent',
        payload: { attempt: 2 },
        idempotency_key: sharedKey,
      }),
    ])

    const fulfilled = results.filter((r) => r.status === 'fulfilled')
    const rejected = results.filter((r) => r.status === 'rejected')

    expect(fulfilled).toHaveLength(1)
    expect(rejected).toHaveLength(1)
    expect((rejected[0] as PromiseRejectedResult).reason).toMatchObject({
      name: 'LocalStorageError',
      code: 'DUPLICATE_IDEMPOTENCY_KEY',
    })

    expect(await queue.listQueueItems()).toHaveLength(1)
  })

  it('14. recovers interrupted syncing items and blocks stale attempt updates', async () => {
    const item = await queue.enqueueAction({
      action_type: 'animal.upsert',
      entity_type: 'animal',
      entity_id: crypto.randomUUID(),
      payload: { species: 'cattle' },
    })

    const syncing = await queue.markSyncing(item.queue_item_id)
    expect(syncing.retry_count).toBe(0)

    const recoveredCount = await queue.recoverInterruptedSyncingItems()
    expect(recoveredCount).toBe(1)

    const recovered = await queue.getQueueItem(item.queue_item_id)
    expect(recovered?.sync_status).toBe('failed')
    expect(recovered?.retry_count).toBe(1)

    // Late completion from attempt 0 must be rejected even if a new attempt starts
    await queue.markSyncing(item.queue_item_id)
    await expect(
      queue.markCompleted(item.queue_item_id, syncing.retry_count),
    ).rejects.toMatchObject({
      name: 'LocalStorageError',
      code: 'STALE_ATTEMPT',
    })
  })
})
