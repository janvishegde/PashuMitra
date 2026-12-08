import { db, ensureDbOpen, type PashuMitraDB } from '../db'
import {
  LocalStorageError,
  generateUuid,
  nowIsoUtc,
  type QueueActionType,
  type QueueEntityType,
  type SyncQueueItemRecord,
  type SyncStatus,
} from '../types'

export interface EnqueueActionInput {
  action_type: QueueActionType | string
  entity_type: QueueEntityType | string
  entity_id: string
  payload: Record<string, unknown>
  idempotency_key?: string
}

export interface QueueCounts {
  pending: number
  syncing: number
  completed: number
  failed: number
  dead_letter: number
  total: number
}

const ALLOWED_TRANSITIONS: Record<SyncStatus, ReadonlyArray<SyncStatus>> = {
  pending: ['syncing', 'failed', 'dead_letter'],
  syncing: ['completed', 'failed', 'dead_letter'],
  failed: ['syncing', 'dead_letter'],
  completed: [],
  dead_letter: [],
}

export function isValidQueueTransition(
  fromStatus: SyncStatus | string,
  toStatus: SyncStatus,
): boolean {
  const allowed = ALLOWED_TRANSITIONS[fromStatus as SyncStatus]
  return Array.isArray(allowed) && allowed.includes(toStatus)
}

function isConstraintError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    (error as { name?: string }).name === 'ConstraintError'
  )
}

export function createOfflineQueueService(database: PashuMitraDB = db) {
  async function transitionStatus(
    queueItemId: string,
    targetStatus: SyncStatus,
    buildPatch: (existing: SyncQueueItemRecord, now: string) => Partial<SyncQueueItemRecord>,
    expectedRetryCount?: number,
  ): Promise<SyncQueueItemRecord> {
    const openedDb = await ensureDbOpen(database)

    return openedDb.transaction('rw', openedDb.sync_queue, async () => {
      const existing = await openedDb.sync_queue.get(queueItemId)
      if (!existing) {
        throw new LocalStorageError(
          'NOT_FOUND',
          `Queue item "${queueItemId}" was not found.`,
        )
      }

      if (
        expectedRetryCount !== undefined &&
        existing.retry_count !== expectedRetryCount
      ) {
        throw new LocalStorageError(
          'STALE_ATTEMPT',
          `Stale sync attempt for queue item "${queueItemId}".`,
        )
      }

      if (!isValidQueueTransition(existing.sync_status, targetStatus)) {
        throw new LocalStorageError(
          'INVALID_TRANSITION',
          `Invalid queue transition from "${existing.sync_status}" to "${targetStatus}".`,
        )
      }

      const now = nowIsoUtc()
      const patch = buildPatch(existing, now)

      // Preserve immutable identity, payload, and created_at fields.
      const updated: SyncQueueItemRecord = {
        ...existing,
        ...patch,
        queue_item_id: existing.queue_item_id,
        idempotency_key: existing.idempotency_key,
        payload: existing.payload,
        created_at: existing.created_at,
        sync_status: targetStatus,
        updated_at: now,
      }

      await openedDb.sync_queue.put(updated)
      return updated
    })
  }

  return {
    async enqueueAction(
      input: EnqueueActionInput,
    ): Promise<SyncQueueItemRecord> {
      if (!input.action_type || !input.entity_type || !input.entity_id) {
        throw new LocalStorageError(
          'VALIDATION_ERROR',
          'action_type, entity_type, and entity_id are required to enqueue an action.',
        )
      }

      const openedDb = await ensureDbOpen(database)
      const idempotencyKey = input.idempotency_key ?? generateUuid()
      const now = nowIsoUtc()

      const newItem: SyncQueueItemRecord = {
        queue_item_id: generateUuid(),
        idempotency_key: idempotencyKey,
        action_type: input.action_type,
        entity_type: input.entity_type,
        entity_id: input.entity_id,
        payload: input.payload,
        sync_status: 'pending',
        retry_count: 0,
        last_error: null,
        created_at: now,
        updated_at: now,
        last_attempt_at: null,
      }

      try {
        return await openedDb.transaction(
          'rw',
          openedDb.sync_queue,
          async () => {
            const existing = await openedDb.sync_queue
              .where('idempotency_key')
              .equals(idempotencyKey)
              .first()

            if (existing) {
              throw new LocalStorageError(
                'DUPLICATE_IDEMPOTENCY_KEY',
                `Queue item with idempotency_key "${idempotencyKey}" already exists.`,
              )
            }

            await openedDb.sync_queue.add(newItem)
            return newItem
          },
        )
      } catch (error) {
        if (error instanceof LocalStorageError) {
          throw error
        }
        if (isConstraintError(error)) {
          throw new LocalStorageError(
            'DUPLICATE_IDEMPOTENCY_KEY',
            `Queue item with idempotency_key "${idempotencyKey}" already exists.`,
            error,
          )
        }
        throw new LocalStorageError(
          'OPERATION_FAILED',
          'Failed to enqueue offline action.',
          error,
        )
      }
    },

    async getQueueItem(
      queueItemId: string,
    ): Promise<SyncQueueItemRecord | null> {
      const openedDb = await ensureDbOpen(database)
      const item = await openedDb.sync_queue.get(queueItemId)
      return item ?? null
    },

    async listQueueItems(): Promise<SyncQueueItemRecord[]> {
      const openedDb = await ensureDbOpen(database)
      return openedDb.sync_queue.orderBy('created_at').toArray()
    },

    async listQueueItemsByStatus(
      status: SyncStatus,
    ): Promise<SyncQueueItemRecord[]> {
      const openedDb = await ensureDbOpen(database)
      const items = await openedDb.sync_queue
        .where('sync_status')
        .equals(status)
        .toArray()
      return items.sort((a, b) => a.created_at.localeCompare(b.created_at))
    },

    async getPendingQueueItems(): Promise<SyncQueueItemRecord[]> {
      return this.listQueueItemsByStatus('pending')
    },

    async getRetryableQueueItems(): Promise<SyncQueueItemRecord[]> {
      const openedDb = await ensureDbOpen(database)
      const items = await openedDb.sync_queue
        .where('sync_status')
        .anyOf(['pending', 'failed'])
        .toArray()
      return items.sort((a, b) => a.created_at.localeCompare(b.created_at))
    },

    async recoverInterruptedSyncingItems(): Promise<number> {
      const openedDb = await ensureDbOpen(database)
      return openedDb.transaction('rw', openedDb.sync_queue, async () => {
        const stuck = await openedDb.sync_queue
          .where('sync_status')
          .equals('syncing')
          .toArray()
        const now = nowIsoUtc()
        for (const item of stuck) {
          await openedDb.sync_queue.put({
            ...item,
            sync_status: 'failed',
            retry_count: item.retry_count + 1,
            last_error: 'Interrupted during previous sync attempt.',
            updated_at: now,
          })
        }
        return stuck.length
      })
    },

    async getQueueCounts(): Promise<QueueCounts> {
      const openedDb = await ensureDbOpen(database)
      const items = await openedDb.sync_queue.toArray()

      const counts: QueueCounts = {
        pending: 0,
        syncing: 0,
        completed: 0,
        failed: 0,
        dead_letter: 0,
        total: items.length,
      }

      for (const item of items) {
        if (item.sync_status in counts && item.sync_status !== 'total') {
          counts[item.sync_status as keyof Omit<QueueCounts, 'total'>] += 1
        }
      }

      return counts
    },

    async markSyncing(queueItemId: string): Promise<SyncQueueItemRecord> {
      return transitionStatus(queueItemId, 'syncing', (_existing, now) => ({
        last_attempt_at: now,
      }))
    },

    async markCompleted(
      queueItemId: string,
      expectedRetryCount?: number,
    ): Promise<SyncQueueItemRecord> {
      return transitionStatus(
        queueItemId,
        'completed',
        () => ({
          last_error: null,
        }),
        expectedRetryCount,
      )
    },

    async markRetryableFailure(
      queueItemId: string,
      errorMessage: string,
      expectedRetryCount?: number,
    ): Promise<SyncQueueItemRecord> {
      return transitionStatus(
        queueItemId,
        'failed',
        (existing, now) => ({
          retry_count: existing.retry_count + 1,
          last_error: errorMessage,
          last_attempt_at: now,
        }),
        expectedRetryCount,
      )
    },

    /** Owner-initiated retry of a dead-lettered item: back to pending, retries reset. */
    async retryDeadLetter(queueItemId: string): Promise<SyncQueueItemRecord> {
      const openedDb = await ensureDbOpen(database)
      return openedDb.transaction('rw', openedDb.sync_queue, async () => {
        const existing = await openedDb.sync_queue.get(queueItemId)
        if (!existing) {
          throw new LocalStorageError('NOT_FOUND', `Queue item "${queueItemId}" was not found.`)
        }
        if (existing.sync_status !== 'dead_letter') {
          throw new LocalStorageError(
            'INVALID_TRANSITION',
            `Only dead_letter items can be retried (found "${existing.sync_status}").`,
          )
        }
        const updated: SyncQueueItemRecord = {
          ...existing,
          sync_status: 'pending',
          retry_count: 0,
          last_error: null,
          updated_at: nowIsoUtc(),
        }
        await openedDb.sync_queue.put(updated)
        return updated
      })
    },

    /** Removes a dead-lettered item the owner chose to give up on. */
    async discardDeadLetter(queueItemId: string): Promise<void> {
      const openedDb = await ensureDbOpen(database)
      await openedDb.transaction('rw', openedDb.sync_queue, async () => {
        const existing = await openedDb.sync_queue.get(queueItemId)
        if (!existing) return
        if (existing.sync_status !== 'dead_letter') {
          throw new LocalStorageError(
            'INVALID_TRANSITION',
            `Only dead_letter items can be discarded (found "${existing.sync_status}").`,
          )
        }
        await openedDb.sync_queue.delete(queueItemId)
      })
    },

    /** Deletes completed items older than olderThanMs; returns how many were removed. */
    async purgeCompleted(olderThanMs: number, nowMs: number = Date.now()): Promise<number> {
      const openedDb = await ensureDbOpen(database)
      const cutoff = new Date(nowMs - olderThanMs).toISOString()
      return openedDb.transaction('rw', openedDb.sync_queue, async () => {
        const stale = await openedDb.sync_queue
          .where('sync_status')
          .equals('completed')
          .filter((item) => item.updated_at < cutoff)
          .primaryKeys()
        await openedDb.sync_queue.bulkDelete(stale)
        return stale.length
      })
    },

    async markDeadLetter(
      queueItemId: string,
      errorMessage: string,
      expectedRetryCount?: number,
    ): Promise<SyncQueueItemRecord> {
      return transitionStatus(
        queueItemId,
        'dead_letter',
        (_existing, now) => ({
          last_error: errorMessage,
          last_attempt_at: now,
        }),
        expectedRetryCount,
      )
    },
  }
}

const defaultQueueService = createOfflineQueueService(db)

export const enqueueAction =
  defaultQueueService.enqueueAction.bind(defaultQueueService)
export const getQueueItem =
  defaultQueueService.getQueueItem.bind(defaultQueueService)
export const listQueueItems =
  defaultQueueService.listQueueItems.bind(defaultQueueService)
export const listQueueItemsByStatus =
  defaultQueueService.listQueueItemsByStatus.bind(defaultQueueService)
export const getPendingQueueItems =
  defaultQueueService.getPendingQueueItems.bind(defaultQueueService)
export const getRetryableQueueItems =
  defaultQueueService.getRetryableQueueItems.bind(defaultQueueService)
export const recoverInterruptedSyncingItems =
  defaultQueueService.recoverInterruptedSyncingItems.bind(defaultQueueService)
export const getQueueCounts =
  defaultQueueService.getQueueCounts.bind(defaultQueueService)
export const markSyncing =
  defaultQueueService.markSyncing.bind(defaultQueueService)
export const markCompleted =
  defaultQueueService.markCompleted.bind(defaultQueueService)
export const markRetryableFailure =
  defaultQueueService.markRetryableFailure.bind(defaultQueueService)
export const retryDeadLetter =
  defaultQueueService.retryDeadLetter.bind(defaultQueueService)
export const discardDeadLetter =
  defaultQueueService.discardDeadLetter.bind(defaultQueueService)
export const purgeCompleted =
  defaultQueueService.purgeCompleted.bind(defaultQueueService)
export const markDeadLetter =
  defaultQueueService.markDeadLetter.bind(defaultQueueService)
