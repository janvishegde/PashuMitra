import { db as defaultDb, ensureDbOpen, type PashuMitraDB } from './db'
import { createOfflineQueueService } from './queue'
import type { ConflictRecord } from './types'

/**
 * Resolving a version conflict (ADR-015). The person chooses explicitly; nothing is merged or
 * overwritten silently. Both choices first move the local version to the server's, so the next
 * change is based on what the server really holds.
 */
export type ConflictChoice = 'keep_mine' | 'use_server'

const TABLES: Record<string, 'animals' | 'cases' | 'vaccinations' | 'breedings' | 'health_events'> = {
  animal: 'animals',
  case: 'cases',
  vaccination: 'vaccinations',
  breeding: 'breedings',
  health: 'health_events',
}

/** The server's record in the shape kept on the phone. */
function savedValues(record: Record<string, unknown> | null): Record<string, unknown> {
  if (!record) return {}
  const { triage_metadata, ...values } = record
  const urgency = (triage_metadata as { urgency?: unknown } | null | undefined)?.urgency
  return urgency ? { ...values, triage_urgency: urgency } : values
}

export async function listOpenConflicts(database: PashuMitraDB = defaultDb): Promise<ConflictRecord[]> {
  await ensureDbOpen(database)
  return database.conflicts.where('status').equals('open').toArray()
}

export async function resolveConflict(
  conflictId: string,
  choice: ConflictChoice,
  database: PashuMitraDB = defaultDb,
): Promise<void> {
  await ensureDbOpen(database)
  const conflict = await database.conflicts.get(conflictId)
  if (!conflict || conflict.status !== 'open') return
  const table = TABLES[conflict.entity_type]
  if (table) {
    // Keeping mine: only the version moves. Using the saved record: its values replace mine, or
    // the next edit would silently push my discarded values over it.
    const saved = choice === 'use_server' ? savedValues(conflict.server_record) : {}
    await (database[table] as unknown as { update: (id: string, c: object) => Promise<number> }).update(
      conflict.entity_id,
      { ...saved, version: conflict.server_version },
    )
  }
  if (choice === 'keep_mine') {
    await createOfflineQueueService(database).enqueueAction({
      action_type: `${conflict.entity_type}.upsert`,
      entity_type: conflict.entity_type as never,
      entity_id: conflict.entity_id,
      payload: conflict.local_payload,
    })
  }
  await database.conflicts.update(conflictId, { status: 'resolved' })
}
