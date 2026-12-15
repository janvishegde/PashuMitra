import { authStore } from '../../auth/authStore'
import { createApiClient } from '../../services/apiClient'
import { db, ensureDbOpen, type PashuMitraDB } from '../db'
import { nowIsoUtc, type BreedingEventType, type HealthEventType } from '../types'

/**
 * Downloads a household's records from the server (BL-2.4) so a new or reset phone gets them.
 * Rules: a server row replaces the local one only when its version is newer, and never while
 * the phone still has an unsent change for that record (the queue wins; conflicts are handled
 * by version checks when it syncs). Fields the server does not hold (photos, local notes) stay.
 *
 * After the first full pull only changes since the previous pull are requested. The cursor is
 * the SERVER's `server_time` (never the phone's clock). It is not advanced when some rows were
 * skipped because of unsent local changes, so those rows are fetched again next time.
 */
export const recordsCursorKey = (householdId: string) => `records_cursor:${householdId}`

export interface RecordsPullResult {
  outcome: 'updated' | 'failed'
  applied: number
  skippedUnsent: number
  incremental?: boolean
  error?: string
}

interface Versioned { version?: number }
type Row = Record<string, unknown> & Versioned
interface Snapshot {
  server_time?: string
  animals: Row[]
  cases: Row[]
  vaccinations: Row[]
  breedings: Row[]
  /** Absent from an older server. */
  health_events?: Row[]
}

const UNSENT = new Set(['pending', 'syncing', 'failed', 'dead_letter'])

function isSnapshot(v: unknown): v is Snapshot {
  const s = v as Snapshot
  return !!s && ['animals', 'cases', 'vaccinations', 'breedings'].every((k) =>
    Array.isArray((s as unknown as Record<string, unknown>)[k]),
  )
}

export async function pullHouseholdRecords(
  householdId: string,
  options: {
    database?: PashuMitraDB
    getJson?: <T>(path: string) => Promise<T>
    /** Ignore the saved cursor and download everything again. */
    full?: boolean
  } = {},
): Promise<RecordsPullResult> {
  const database = options.database ?? db
  const getJson =
    options.getJson ??
    (<T>(path: string) => createApiClient({ token: authStore.getToken() }).getJson<T>(path))
  await ensureDbOpen(database)
  const cursor = options.full
    ? undefined
    : (await database.meta.get(recordsCursorKey(householdId)))?.value
  const incremental = Boolean(cursor)
  let body: unknown
  try {
    const query = cursor ? `?since=${encodeURIComponent(cursor)}` : ''
    body = await getJson(`/api/v1/sync/households/${householdId}/records${query}`)
  } catch (e) {
    return { outcome: 'failed', applied: 0, skippedUnsent: 0, error: String(e) }
  }
  if (!isSnapshot(body)) {
    return { outcome: 'failed', applied: 0, skippedUnsent: 0, error: 'Malformed response.' }
  }
  const unsent = new Set(
    (await database.sync_queue.toArray())
      .filter((q) => UNSENT.has(String(q.sync_status)))
      .map((q) => q.entity_id),
  )
  let applied = 0
  let skippedUnsent = 0
  const now = nowIsoUtc()

  async function merge<T extends Versioned>(
    table: { get: (id: string) => Promise<T | undefined>; put: (v: T) => Promise<unknown> },
    id: string,
    build: (existing: T | undefined) => T,
    serverVersion: number,
  ) {
    if (unsent.has(id)) {
      skippedUnsent += 1
      return
    }
    const existing = await table.get(id)
    if (existing && (existing.version ?? 0) >= serverVersion) return
    await table.put(build(existing))
    applied += 1
  }

  await database.transaction(
    'rw',
    [database.animals, database.cases, database.vaccinations, database.breedings,
      database.health_events, database.meta],
    async () => {
      for (const a of body.animals) {
        await merge(database.animals, String(a.animal_id), (ex) => ({
          ...ex,
          animal_id: String(a.animal_id),
          household_id: String(a.household_id),
          species: String(a.species),
          name_or_label: (a.name_or_label as string | null) ?? undefined,
          gov_tag_id: (a.gov_tag_id as string | null) ?? null,
          breed: (a.breed as string | null) ?? null,
          sex: (a.sex as 'female' | 'male' | null) ?? null,
          birth_date: (a.birth_date as string | null) ?? null,
          version: Number(a.version),
          deleted_at: (a.deleted_at as string | null) ?? null,
          created_at: ex?.created_at ?? String(a.created_at ?? now),
          updated_at: String(a.updated_at ?? now),
        }), Number(a.version))
      }
      for (const c of body.cases) {
        const meta = (c.triage_metadata ?? null) as Record<string, unknown> | null
        await merge(database.cases, String(c.case_id), (ex) => ({
          ...ex,
          case_id: String(c.case_id),
          animal_id: String(c.animal_id),
          status: String(c.status),
          farmer_observations: String(c.farmer_observations),
          triage_urgency: (meta?.urgency as string | undefined) ?? ex?.triage_urgency ?? null,
          family_approval_status: String(c.family_approval_status),
          version: Number(c.version),
          created_at: ex?.created_at ?? String(c.created_at ?? now),
          updated_at: String(c.updated_at ?? now),
        }), Number(c.version))
      }
      for (const v of body.vaccinations) {
        await merge(database.vaccinations, String(v.record_id), (ex) => ({
          ...ex,
          record_id: String(v.record_id),
          animal_id: String(v.animal_id),
          vaccine_name: String(v.vaccine_name),
          given_on: String(v.given_on),
          next_due_on: (v.next_due_on as string | null) ?? null,
          notes: (v.notes as string | null) ?? null,
          version: Number(v.version),
          created_at: ex?.created_at ?? String(v.created_at ?? now),
        }), Number(v.version))
      }
      for (const e of body.health_events ?? []) {
        await merge(database.health_events, String(e.record_id), (ex) => ({
          ...ex,
          record_id: String(e.record_id),
          animal_id: String(e.animal_id),
          case_id: (e.case_id as string | null) ?? null,
          event_type: String(e.event_type) as HealthEventType,
          observed_on: String(e.observed_on),
          notes: (e.notes as string | null) ?? null,
          follow_up_on: (e.follow_up_on as string | null) ?? null,
          follow_up_done_on: (e.follow_up_done_on as string | null) ?? null,
          version: Number(e.version),
          created_at: ex?.created_at ?? String(e.created_at ?? now),
        }), Number(e.version))
      }
      for (const b of body.breedings) {
        await merge(database.breedings, String(b.record_id), (ex) => ({
          ...ex,
          record_id: String(b.record_id),
          animal_id: String(b.animal_id),
          event_type: String(b.event_type) as BreedingEventType,
          event_on: String(b.event_on),
          notes: (b.notes as string | null) ?? null,
          version: Number(b.version),
          created_at: ex?.created_at ?? String(b.created_at ?? now),
        }), Number(b.version))
      }
      // Advance only when nothing was held back; otherwise refetch those rows next time.
      if (skippedUnsent === 0 && typeof body.server_time === 'string') {
        await database.meta.put({
          key: recordsCursorKey(householdId),
          value: body.server_time,
          updated_at: now,
        })
      }
    },
  )
  return { outcome: 'updated', applied, skippedUnsent, incremental }
}
