import { authStore } from '../../auth/authStore'
import { API_BASE_URL } from '../../config'
import { db, type PashuMitraDB } from '../db'
import { createOfflineQueueService } from '../queue'
import { generateUuid, type SyncQueueItemRecord } from '../types'

export const DEFAULT_SYNC_BATCH_SIZE = 50
export const DEFAULT_SYNC_TIMEOUT_MS = 10_000

export type ServerItemResultStatus =
  | 'accepted'
  | 'duplicate'
  | 'conflict'
  | 'retryable_error'
  | 'permanent_error'

export interface ServerSyncItemResult {
  queue_item_id?: string | null
  idempotency_key?: string | null
  status: ServerItemResultStatus
  entity_id?: string | null
  error_code?: string | null
  message?: string | null
  version?: number | null
  conflict_id?: string | null
  server_version?: number | null
  server_record?: Record<string, unknown> | null
}

export interface ServerSyncBatchResponse {
  batch_id: string
  schema_version: number
  results: ServerSyncItemResult[]
}

export interface SyncRunSummary {
  outcome:
    | 'idle'
    | 'offline'
    | 'already_running'
    | 'completed'
    | 'partial'
    | 'failed'
  batch_id: string | null
  attempted: number
  completed: number
  failed: number
  dead_letter: number
  /** Items the server refused as version conflicts (kept in the `conflicts` table). */
  conflicts?: number
  error?: string
  /** The server wants a signed-in user. Nothing is lost: the items stay queued. */
  needsSignIn?: boolean
}

export interface SyncServiceOptions {
  database?: PashuMitraDB
  baseUrl?: string
  batchSize?: number
  timeoutMs?: number
  fetchFn?: typeof fetch
  isOnlineFn?: () => boolean
  /** Bearer token for the sync request; defaults to the signed-in user's. */
  getToken?: () => string | null
}

function defaultIsOnline(): boolean {
  if (typeof navigator === 'undefined') {
    return true
  }
  return navigator.onLine
}

function isValidServerResponse(
  data: unknown,
): data is ServerSyncBatchResponse {
  if (typeof data !== 'object' || data === null) {
    return false
  }
  const obj = data as Record<string, unknown>
  return Array.isArray(obj.results)
}

/**
 * The version each queued change is based on: the server version the phone last confirmed for
 * that record, plus one for each earlier change to the same record in this batch (an accepted
 * update adds exactly one). A record never synced has no version and is based on 0 (create).
 */
async function computeBaseVersions(
  database: PashuMitraDB,
  items: SyncQueueItemRecord[],
): Promise<Map<string, number>> {
  const result = new Map<string, number>()
  const seen = new Map<string, number>()
  for (const item of items) {
    const key = `${item.entity_type}:${item.entity_id}`
    const earlier = seen.get(key) ?? 0
    const confirmed = await localVersion(database, item.entity_type, item.entity_id)
    result.set(item.queue_item_id, confirmed + earlier)
    seen.set(key, earlier + 1)
  }
  return result
}

async function localVersion(database: PashuMitraDB, type: string, id: string): Promise<number> {
  const row =
    type === 'animal'
      ? await database.animals.get(id)
      : type === 'case'
        ? await database.cases.get(id)
        : type === 'vaccination'
          ? await database.vaccinations.get(id)
          : type === 'breeding'
            ? await database.breedings.get(id)
            : type === 'health'
              ? await database.health_events.get(id)
              : undefined
  return row?.version ?? 0
}

async function recordServerVersion(
  database: PashuMitraDB,
  item: SyncQueueItemRecord,
  version: number,
): Promise<void> {
  if (item.entity_type === 'animal') await database.animals.update(item.entity_id, { version })
  else if (item.entity_type === 'case') await database.cases.update(item.entity_id, { version })
  else if (item.entity_type === 'vaccination')
    await database.vaccinations.update(item.entity_id, { version })
  else if (item.entity_type === 'breeding')
    await database.breedings.update(item.entity_id, { version })
  else if (item.entity_type === 'health')
    await database.health_events.update(item.entity_id, { version })
}

export function createSyncService(options: SyncServiceOptions = {}) {
  const database = options.database ?? db
  const baseUrl = (options.baseUrl ?? API_BASE_URL).replace(/\/$/, '')
  const batchSize = options.batchSize ?? DEFAULT_SYNC_BATCH_SIZE
  const timeoutMs = options.timeoutMs ?? DEFAULT_SYNC_TIMEOUT_MS
  const fetchFn = options.fetchFn ?? fetch
  const isOnlineFn = options.isOnlineFn ?? defaultIsOnline
  const getToken = options.getToken ?? (() => authStore.getToken())
  const queue = createOfflineQueueService(database)

  let isSyncInProgress = false

  async function markBatchRetryable(
    items: SyncQueueItemRecord[],
    reason: string,
  ): Promise<void> {
    for (const item of items) {
      await queue.markRetryableFailure(
        item.queue_item_id,
        reason,
        item.retry_count,
      )
    }
  }

  return {
    isRunning(): boolean {
      return isSyncInProgress
    },

    async runSync(): Promise<SyncRunSummary> {
      if (isSyncInProgress) {
        return {
          outcome: 'already_running',
          batch_id: null,
          attempted: 0,
          completed: 0,
          failed: 0,
          dead_letter: 0,
        }
      }

      if (!isOnlineFn()) {
        return {
          outcome: 'offline',
          batch_id: null,
          attempted: 0,
          completed: 0,
          failed: 0,
          dead_letter: 0,
        }
      }

      isSyncInProgress = true
      try {
        await queue.recoverInterruptedSyncingItems()
        const pendingItems = await queue.getRetryableQueueItems()
        const batchItems = pendingItems.slice(0, batchSize)

        if (batchItems.length === 0) {
          return {
            outcome: 'idle',
            batch_id: null,
            attempted: 0,
            completed: 0,
            failed: 0,
            dead_letter: 0,
          }
        }

        const syncingItems: SyncQueueItemRecord[] = []
        for (const item of batchItems) {
          syncingItems.push(await queue.markSyncing(item.queue_item_id))
        }

        const baseVersions = await computeBaseVersions(database, syncingItems)
        const batchId = generateUuid()
        const requestBody = {
          batch_id: batchId,
          schema_version: 1,
          items: syncingItems.map((item) => ({
            queue_item_id: item.queue_item_id,
            idempotency_key: item.idempotency_key,
            action_type: item.action_type,
            entity_type: item.entity_type,
            entity_id: item.entity_id,
            payload: item.payload,
            created_at: item.created_at,
            base_version: baseVersions.get(item.queue_item_id) ?? 0,
          })),
        }

        const controller = new AbortController()
        const timer = setTimeout(() => controller.abort(), timeoutMs)

        let response: Response
        try {
          response = await fetchFn(`${baseUrl}/api/v1/sync/batch`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...(getToken() ? { Authorization: `Bearer ${getToken()}` } : {}),
            },
            body: JSON.stringify(requestBody),
            signal: controller.signal,
          })
        } catch (error) {
          const message =
            error instanceof Error && error.name === 'AbortError'
              ? 'Sync request timed out.'
              : 'Network error during sync.'
          await markBatchRetryable(syncingItems, message)
          return {
            outcome: 'failed',
            batch_id: batchId,
            attempted: syncingItems.length,
            completed: 0,
            failed: syncingItems.length,
            dead_letter: 0,
            error: message,
          }
        } finally {
          clearTimeout(timer)
        }

        if (!response.ok) {
          const message = `Sync server returned HTTP ${response.status}.`
          await markBatchRetryable(syncingItems, message)
          return {
            outcome: 'failed',
            batch_id: batchId,
            attempted: syncingItems.length,
            completed: 0,
            failed: syncingItems.length,
            dead_letter: 0,
            error: message,
            needsSignIn: response.status === 401,
          }
        }

        let parsed: unknown
        try {
          parsed = await response.json()
        } catch {
          const message = 'Malformed JSON in sync response.'
          await markBatchRetryable(syncingItems, message)
          return {
            outcome: 'failed',
            batch_id: batchId,
            attempted: syncingItems.length,
            completed: 0,
            failed: syncingItems.length,
            dead_letter: 0,
            error: message,
          }
        }

        if (!isValidServerResponse(parsed)) {
          const message = 'Sync response missing results array.'
          await markBatchRetryable(syncingItems, message)
          return {
            outcome: 'failed',
            batch_id: batchId,
            attempted: syncingItems.length,
            completed: 0,
            failed: syncingItems.length,
            dead_letter: 0,
            error: message,
          }
        }

        const resultByQueueId = new Map<string, ServerSyncItemResult>()
        const duplicateQueueIds = new Set<string>()
        const resultByIdemKey = new Map<string, ServerSyncItemResult>()
        const duplicateIdemKeys = new Set<string>()

        for (const res of parsed.results) {
          if (res.queue_item_id) {
            if (resultByQueueId.has(res.queue_item_id)) {
              duplicateQueueIds.add(res.queue_item_id)
            } else {
              resultByQueueId.set(res.queue_item_id, res)
            }
          }
          if (res.idempotency_key) {
            if (resultByIdemKey.has(res.idempotency_key)) {
              duplicateIdemKeys.add(res.idempotency_key)
            } else {
              resultByIdemKey.set(res.idempotency_key, res)
            }
          }
        }

        let completedCount = 0
        let failedCount = 0
        let deadLetterCount = 0
        let conflictCount = 0

        for (const item of syncingItems) {
          if (
            duplicateQueueIds.has(item.queue_item_id) ||
            duplicateIdemKeys.has(item.idempotency_key)
          ) {
            await queue.markRetryableFailure(
              item.queue_item_id,
              'Duplicate per-item result in sync response.',
              item.retry_count,
            )
            failedCount += 1
            continue
          }

          const itemResult =
            resultByQueueId.get(item.queue_item_id) ??
            resultByIdemKey.get(item.idempotency_key)

          if (!itemResult) {
            await queue.markRetryableFailure(
              item.queue_item_id,
              'Missing per-item result in sync response.',
              item.retry_count,
            )
            failedCount += 1
            continue
          }

          if (itemResult.status === 'conflict') {
            // Nothing was applied. Keep the phone's change and the server's state; never retry
            // blindly, because that could overwrite someone else's edit (ADR-015).
            await database.conflicts.put({
              conflict_id: itemResult.conflict_id ?? generateUuid(),
              queue_item_id: item.queue_item_id,
              entity_type: item.entity_type,
              entity_id: item.entity_id,
              base_version: baseVersions.get(item.queue_item_id) ?? 0,
              server_version: itemResult.server_version ?? 0,
              local_payload: item.payload,
              server_record: itemResult.server_record ?? null,
              status: 'open',
              created_at: new Date().toISOString(),
            })
            await queue.markCompleted(item.queue_item_id, item.retry_count)
            conflictCount += 1
            completedCount += 1
          } else if (
            itemResult.status === 'accepted' ||
            itemResult.status === 'duplicate'
          ) {
            if (itemResult.status === 'accepted' && typeof itemResult.version === 'number') {
              await recordServerVersion(database, item, itemResult.version)
            }
            await queue.markCompleted(item.queue_item_id, item.retry_count)
            completedCount += 1
          } else if (itemResult.status === 'retryable_error') {
            await queue.markRetryableFailure(
              item.queue_item_id,
              itemResult.message ?? 'Retryable server error.',
              item.retry_count,
            )
            failedCount += 1
          } else if (
            itemResult.status === 'permanent_error' &&
            itemResult.error_code === 'FORBIDDEN'
          ) {
            // Usually recoverable: the user has not claimed this household yet (ACT page).
            // Keep the change and retry later instead of dead-lettering it.
            await queue.markRetryableFailure(
              item.queue_item_id,
              itemResult.message ?? 'Not allowed for this household yet.',
              item.retry_count,
            )
            failedCount += 1
          } else if (itemResult.status === 'permanent_error') {
            await queue.markDeadLetter(
              item.queue_item_id,
              itemResult.message ?? 'Permanent validation error.',
              item.retry_count,
            )
            deadLetterCount += 1
          } else {
            await queue.markRetryableFailure(
              item.queue_item_id,
              'Unrecognized per-item status in sync response.',
              item.retry_count,
            )
            failedCount += 1
          }
        }

        const outcome =
          failedCount === 0 && deadLetterCount === 0
            ? 'completed'
            : completedCount > 0
              ? 'partial'
              : 'failed'

        return {
          outcome,
          batch_id: batchId,
          attempted: syncingItems.length,
          completed: completedCount,
          failed: failedCount,
          dead_letter: deadLetterCount,
          conflicts: conflictCount,
        }
      } finally {
        isSyncInProgress = false
      }
    },
  }
}

const defaultSyncService = createSyncService()

export const runSync = defaultSyncService.runSync.bind(defaultSyncService)
export const isSyncRunning =
  defaultSyncService.isRunning.bind(defaultSyncService)
