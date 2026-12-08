import { createApiClient } from '../../services/apiClient'
import { db, ensureDbOpen, type PashuMitraDB } from '../db'
import { nowIsoUtc, type VetRecord } from '../types'

export const VETS_LAST_PULLED_KEY = 'vets_last_pulled_at'
/** Do not re-download the (small) vet directory more often than this. */
export const VET_PULL_MIN_INTERVAL_MS = 10 * 60_000

interface ServerVet {
  vet_id: string
  name: string
  role: string
  contact_phone: string
  latitude: number
  longitude: number
  is_available: boolean
  is_simulated: boolean
}

export interface VetPullResult {
  outcome: 'updated' | 'skipped_recent' | 'failed'
  count: number
  error?: string
}

export interface VetPullOptions {
  database?: PashuMitraDB
  getJson?: <T>(path: string) => Promise<T>
  nowMs?: number
  force?: boolean
}

function isServerVet(value: unknown): value is ServerVet {
  if (typeof value !== 'object' || value === null) return false
  const v = value as Record<string, unknown>
  return (
    typeof v.vet_id === 'string' &&
    typeof v.name === 'string' &&
    typeof v.role === 'string' &&
    typeof v.contact_phone === 'string' &&
    typeof v.latitude === 'number' &&
    typeof v.longitude === 'number' &&
    typeof v.is_available === 'boolean' &&
    typeof v.is_simulated === 'boolean'
  )
}

/**
 * Replaces the local vet cache with the server directory (server is the source
 * of truth for vets; the app never edits them). Never throws: a failed pull
 * leaves the existing offline cache untouched.
 */
export async function pullVets(options: VetPullOptions = {}): Promise<VetPullResult> {
  const database = options.database ?? db
  const nowMs = options.nowMs ?? Date.now()
  const getJson =
    options.getJson ?? (<T>(path: string) => createApiClient().getJson<T>(path))

  try {
    const openedDb = await ensureDbOpen(database)
    if (!options.force) {
      const last = await openedDb.meta.get(VETS_LAST_PULLED_KEY)
      if (last && nowMs - Date.parse(last.value) < VET_PULL_MIN_INTERVAL_MS) {
        return { outcome: 'skipped_recent', count: 0 }
      }
    }

    const body = await getJson<{ vets?: unknown }>('/api/v1/sync/vets')
    if (!body || !Array.isArray(body.vets) || !body.vets.every(isServerVet)) {
      return { outcome: 'failed', count: 0, error: 'Malformed vet directory response.' }
    }

    const records: VetRecord[] = body.vets.map((v) => ({
      vet_id: v.vet_id,
      name: v.name,
      role: v.role,
      contact_phone: v.contact_phone,
      latitude: v.latitude,
      longitude: v.longitude,
      is_available: v.is_available,
      is_simulated: v.is_simulated,
    }))

    await openedDb.transaction('rw', openedDb.vets, openedDb.meta, async () => {
      await openedDb.vets.clear()
      await openedDb.vets.bulkPut(records)
      await openedDb.meta.put({
        key: VETS_LAST_PULLED_KEY,
        value: new Date(nowMs).toISOString(),
        updated_at: nowIsoUtc(),
      })
    })
    return { outcome: 'updated', count: records.length }
  } catch (error) {
    return {
      outcome: 'failed',
      count: 0,
      error: error instanceof Error ? error.message : 'Vet pull failed.',
    }
  }
}
