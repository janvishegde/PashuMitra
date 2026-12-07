import type { Table } from 'dexie'
import { ensureDbOpen, type PashuMitraDB } from './db'
import { LocalStorageError, nowIsoUtc } from './types'

export interface StoreRepository<TRecord, TCreateInput, TUpdateInput> {
  create: (input: TCreateInput) => Promise<TRecord>
  getById: (id: string) => Promise<TRecord | null>
  list: () => Promise<TRecord[]>
  update: (id: string, patch: TUpdateInput) => Promise<TRecord>
  delete: (id: string) => Promise<boolean>
}

interface RepositoryConfig<TRecord extends object, TCreateInput> {
  entityName: string
  idField: keyof TRecord & string
  getTable: (database: PashuMitraDB) => Table<TRecord, string>
  buildNewRecord: (input: TCreateInput) => TRecord
  hasUpdatedAt: boolean
}

export function createStoreRepository<
  TRecord extends object,
  TCreateInput,
  TUpdateInput extends object,
>(
  database: PashuMitraDB,
  config: RepositoryConfig<TRecord, TCreateInput>,
): StoreRepository<TRecord, TCreateInput, TUpdateInput> {
  const { entityName, idField, getTable, buildNewRecord, hasUpdatedAt } = config

  async function withTable<TResult>(
    action: string,
    fn: (table: Table<TRecord, string>) => Promise<TResult>,
  ): Promise<TResult> {
    const openedDb = await ensureDbOpen(database)
    try {
      return await fn(getTable(openedDb))
    } catch (error) {
      if (error instanceof LocalStorageError) {
        throw error
      }
      throw new LocalStorageError(
        'OPERATION_FAILED',
        `Failed to ${action} ${entityName}.`,
        error,
      )
    }
  }

  return {
    async create(input: TCreateInput): Promise<TRecord> {
      const record = buildNewRecord(input)
      return withTable('create', async (table) => {
        await table.add(record)
        return record
      })
    },

    async getById(id: string): Promise<TRecord | null> {
      return withTable('read', async (table) => {
        const record = await table.get(id)
        return record ?? null
      })
    },

    async list(): Promise<TRecord[]> {
      return withTable('list', async (table) => table.toArray())
    },

    async update(id: string, patch: TUpdateInput): Promise<TRecord> {
      return withTable('update', async (table) => {
        const existing = await table.get(id)
        if (!existing) {
          throw new LocalStorageError(
            'NOT_FOUND',
            `${entityName} with ID "${id}" was not found.`,
          )
        }

        // Preserve existing primary key and created_at; never generate a new ID on update.
        const updated: TRecord = {
          ...existing,
          ...patch,
          [idField]: existing[idField],
          ...(hasUpdatedAt ? { updated_at: nowIsoUtc() } : {}),
        }

        await table.put(updated)
        return updated
      })
    },

    async delete(id: string): Promise<boolean> {
      return withTable('delete', async (table) => {
        const existing = await table.get(id)
        if (!existing) {
          return false
        }
        await table.delete(id)
        return true
      })
    },
  }
}
