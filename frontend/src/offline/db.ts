import Dexie, { type Table } from 'dexie'
import {
  LocalStorageError,
  type AnimalRecord,
  type CaseRecord,
  type BreedingRecord,
  type HealthEventRecord,
  type ConflictRecord,
  type PhotoRecord,
  type MetaRecord,
  type QuestionRecord,
  type SyncQueueItemRecord,
  type VaccinationRecord,
  type VetRecord,
} from './types'

export const PASHUMITRA_DB_NAME = 'pashumitra_local'
export const PASHUMITRA_DB_VERSION = 7

export class PashuMitraDB extends Dexie {
  animals!: Table<AnimalRecord, string>
  cases!: Table<CaseRecord, string>
  vets!: Table<VetRecord, string>
  sync_queue!: Table<SyncQueueItemRecord, string>
  meta!: Table<MetaRecord, string>
  questions!: Table<QuestionRecord, string>
  conflicts!: Table<ConflictRecord, string>
  photos!: Table<PhotoRecord, string>
  vaccinations!: Table<VaccinationRecord, string>
  breedings!: Table<BreedingRecord, string>
  health_events!: Table<HealthEventRecord, string>

  constructor(dbName: string = PASHUMITRA_DB_NAME) {
    super(dbName)

    // Schema changes must add a new version and never modify an older one, so
    // existing user records are preserved on upgrade (tested in dbUpgrade.test.ts).
    const stores = {
      animals: 'animal_id, household_id, species, gov_tag_id, updated_at',
      cases:
        'case_id, animal_id, status, assigned_vet_id, family_approval_status, updated_at',
      vets: 'vet_id, role, is_available, is_simulated',
      sync_queue:
        'queue_item_id, &idempotency_key, sync_status, entity_type, entity_id, created_at, updated_at',
    }

    // Version 1: initial offline-first stores and indexes.
    this.version(1).stores(stores)

    // Version 2: small key-value `meta` store (e.g. last vet pull time).
    this.version(2).stores({ ...stores, meta: 'key' })

    // Version 3: farmer questions saved while offline, answered when the network returns.
    this.version(3).stores({
      ...stores,
      meta: 'key',
      questions: 'question_id, status, created_at',
    })

    // Version 4: changes the server refused as version conflicts, kept for resolution.
    this.version(4).stores({
      ...stores,
      meta: 'key',
      questions: 'question_id, status, created_at',
      conflicts: 'conflict_id, entity_id, status, created_at',
    })

    // Version 5: vaccination and breeding records.
    this.version(5).stores({
      ...stores,
      meta: 'key',
      questions: 'question_id, status, created_at',
      conflicts: 'conflict_id, entity_id, status, created_at',
      vaccinations: 'record_id, animal_id, given_on',
      breedings: 'record_id, animal_id, event_on',
    })

    // Version 6: animal reference photos, kept on this phone only.
    this.version(6).stores({
      ...stores,
      meta: 'key',
      questions: 'question_id, status, created_at',
      conflicts: 'conflict_id, entity_id, status, created_at',
      vaccinations: 'record_id, animal_id, given_on',
      breedings: 'record_id, animal_id, event_on',
      photos: 'photo_id, animal_id, created_at',
    })

    // Version 7: health events and follow-up dates.
    this.version(PASHUMITRA_DB_VERSION).stores({
      ...stores,
      meta: 'key',
      questions: 'question_id, status, created_at',
      conflicts: 'conflict_id, entity_id, status, created_at',
      vaccinations: 'record_id, animal_id, given_on',
      breedings: 'record_id, animal_id, event_on',
      photos: 'photo_id, animal_id, created_at',
      health_events: 'record_id, animal_id, observed_on',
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
