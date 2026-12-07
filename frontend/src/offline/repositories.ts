import { db, type PashuMitraDB } from './db'
import { createStoreRepository } from './repositoryBase'
import {
  generateUuid,
  nowIsoUtc,
  type AnimalRecord,
  type CaseRecord,
  type SyncQueueItemRecord,
  type VetRecord,
} from './types'

export type CreateAnimalInput = Omit<
  AnimalRecord,
  'animal_id' | 'created_at' | 'updated_at'
> & {
  animal_id?: string
}

export type UpdateAnimalInput = Partial<
  Omit<AnimalRecord, 'animal_id' | 'created_at' | 'updated_at'>
>

export type CreateCaseInput = Omit<
  CaseRecord,
  'case_id' | 'created_at' | 'updated_at'
> & {
  case_id?: string
}

export type UpdateCaseInput = Partial<
  Omit<CaseRecord, 'case_id' | 'created_at' | 'updated_at'>
>

export type CreateVetInput = Omit<VetRecord, 'vet_id'> & {
  vet_id?: string
}

export type UpdateVetInput = Partial<Omit<VetRecord, 'vet_id'>>

export type CreateSyncQueueItemInput = Omit<
  SyncQueueItemRecord,
  'queue_item_id' | 'idempotency_key' | 'retry_count' | 'created_at' | 'updated_at'
> & {
  queue_item_id?: string
  idempotency_key?: string
  retry_count?: number
}

export type UpdateSyncQueueItemInput = Partial<
  Omit<
    SyncQueueItemRecord,
    'queue_item_id' | 'idempotency_key' | 'created_at' | 'updated_at'
  >
>

export function createRepositories(database: PashuMitraDB = db) {
  const animals = createStoreRepository<
    AnimalRecord,
    CreateAnimalInput,
    UpdateAnimalInput
  >(database, {
    entityName: 'Animal',
    idField: 'animal_id',
    getTable: (d) => d.animals,
    hasUpdatedAt: true,
    buildNewRecord: (input) => {
      const now = nowIsoUtc()
      return {
        ...input,
        animal_id: input.animal_id ?? generateUuid(),
        created_at: now,
        updated_at: now,
      }
    },
  })

  const cases = createStoreRepository<
    CaseRecord,
    CreateCaseInput,
    UpdateCaseInput
  >(database, {
    entityName: 'Case',
    idField: 'case_id',
    getTable: (d) => d.cases,
    hasUpdatedAt: true,
    buildNewRecord: (input) => {
      const now = nowIsoUtc()
      return {
        ...input,
        case_id: input.case_id ?? generateUuid(),
        created_at: now,
        updated_at: now,
      }
    },
  })

  const vets = createStoreRepository<VetRecord, CreateVetInput, UpdateVetInput>(
    database,
    {
      entityName: 'Vet',
      idField: 'vet_id',
      getTable: (d) => d.vets,
      hasUpdatedAt: false,
      buildNewRecord: (input) => ({
        ...input,
        vet_id: input.vet_id ?? generateUuid(),
      }),
    },
  )

  const syncQueue = createStoreRepository<
    SyncQueueItemRecord,
    CreateSyncQueueItemInput,
    UpdateSyncQueueItemInput
  >(database, {
    entityName: 'SyncQueueItem',
    idField: 'queue_item_id',
    getTable: (d) => d.sync_queue,
    hasUpdatedAt: true,
    buildNewRecord: (input) => {
      const now = nowIsoUtc()
      return {
        ...input,
        queue_item_id: input.queue_item_id ?? generateUuid(),
        idempotency_key: input.idempotency_key ?? generateUuid(),
        retry_count: input.retry_count ?? 0,
        created_at: now,
        updated_at: now,
      }
    },
  })

  return { animals, cases, vets, syncQueue }
}

const defaultRepositories = createRepositories(db)

export const animalRepository = defaultRepositories.animals
export const caseRepository = defaultRepositories.cases
export const vetRepository = defaultRepositories.vets
export const syncQueueRepository = defaultRepositories.syncQueue
