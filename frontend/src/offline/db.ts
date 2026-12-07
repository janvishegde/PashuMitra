import Dexie, { type Table } from 'dexie'
import {
  LocalStorageError,
  type AnimalRecord,
  type CaseRecord,
  type SyncQueueItemRecord,
  type VetRecord,
} from './types'

export const PASHUMITRA_DB_NAME = 'pashumitra_local'
export const PASHUMITRA_DB_VERSION = 1

export class PashuMitraDB extends Dexie {
  animals!: Table<AnimalRecord, string>
  cases!: Table<CaseRecord, string>
  vets!: Table<VetRecord, string>
  sync_queue!: Table<SyncQueueItemRecord, string>

  constructor(dbName: string = PASHUMITRA_DB_NAME) {
    super(dbName)

    // Version 1: Initial offline-first stores and indexes.
    // Future schema changes must increment the version number and provide
    // non-destructive .upgrade() handlers so user records are preserved.
    this.version(PASHUMITRA_DB_VERSION).stores({
      animals: 'animal_id, household_id, species, gov_tag_id, updated_at',
      cases:
        'case_id, animal_id, status, assigned_vet_id, family_approval_status, updated_at',
      vets: 'vet_id, role, is_available, is_simulated',
      sync_queue:
        'queue_item_id, &idempotency_key, sync_status, entity_type, entity_id, created_at, updated_at',
    })
  }
}

export function createPashuMitraDB(
  dbName: string = PASHUMITRA_DB_NAME,
): PashuMitraDB {
  return new PashuMitraDB(dbName)
}

export const db = createPashuMitraDB()

/**
 * Safely opens the IndexedDB database, wrapping initialization failures in
 * LocalStorageError so callers do not crash on blocked or unavailable storage.
 */
export async function ensureDbOpen(
  database: PashuMitraDB = db,
): Promise<PashuMitraDB> {
  try {
    if (!database.isOpen()) {
      await database.open()
    }
    return database
  } catch (error) {
    throw new LocalStorageError(
      'DB_INIT_FAILED',
      'Failed to initialize PashuMitra local IndexedDB storage.',
      error,
    )
  }
}
