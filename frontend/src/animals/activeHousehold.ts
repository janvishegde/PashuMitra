import { db as defaultDb, ensureDbOpen, type PashuMitraDB } from '../offline/db'
import { generateUuid, nowIsoUtc, type AnimalRecord } from '../offline/types'

export const ACTIVE_HOUSEHOLD_KEY = 'household_id'

/**
 * The household this phone is working on right now. A paravet switches between households
 * (BL-9.3); everything on screen and every new record then belongs to the active one.
 * Records of other households stay on the phone but are not shown or mixed in.
 */
export async function getActiveHouseholdId(database: PashuMitraDB = defaultDb): Promise<string | null> {
  await ensureDbOpen(database)
  return (await database.meta.get(ACTIVE_HOUSEHOLD_KEY))?.value ?? null
}

export async function setActiveHouseholdId(
  householdId: string,
  database: PashuMitraDB = defaultDb,
): Promise<void> {
  await ensureDbOpen(database)
  await database.meta.put({ key: ACTIVE_HOUSEHOLD_KEY, value: householdId, updated_at: nowIsoUtc() })
}

/**
 * After signing in, the phone works on the signed-in person's own household, even if someone
 * else's animals were on screen before. It stays where it is while there are unsent changes, so
 * nothing typed offline drops out of sight before it has been saved.
 */
export async function adoptHousehold(
  households: Array<{ household_id: string; role?: string }>,
  database: PashuMitraDB = defaultDb,
): Promise<void> {
  // The phone's own id and the household being worked in are one stored value.
  const current = await getActiveHouseholdId(database)
  if (households.some((h) => h.household_id === current)) return
  const unsent = (await database.sync_queue.toArray()).some((q) => String(q.sync_status) !== 'synced' && String(q.sync_status) !== 'completed')
  if (unsent && (await database.animals.count()) > 0) return
  const owned = households.filter((h) => h.role === 'owner')
  const pick = owned.length === 1 ? owned[0] : households.length === 1 ? households[0] : undefined
  if (pick) await setActiveHouseholdId(pick.household_id, database)
}

/**
 * After logging out, the next person must not see the last one's animals. The phone moves to a
 * new, empty household; nothing is deleted, and it stays put while something is still unsent.
 */
export async function leaveHousehold(database: PashuMitraDB = defaultDb): Promise<void> {
  await ensureDbOpen(database)
  const unsent = (await database.sync_queue.toArray()).some((q) => !['synced', 'completed'].includes(String(q.sync_status)))
  if (!unsent) await setActiveHouseholdId(generateUuid(), database)
}

/** Animals of the active household only. With no active household yet, all local animals. */
export async function listActiveAnimals(database: PashuMitraDB = defaultDb): Promise<AnimalRecord[]> {
  // No ensureDbOpen here: awaiting a non-Dexie promise inside liveQuery loses its tracking.
  return database.transaction('r', database.meta, database.animals, async () => {
    const active = (await database.meta.get(ACTIVE_HOUSEHOLD_KEY))?.value ?? null
    const all = (await database.animals.toArray()).filter((a) => !a.deleted_at)
    return active ? all.filter((a) => a.household_id === active) : all
  })
}

export async function listLocalHouseholds(database: PashuMitraDB = defaultDb): Promise<string[]> {
  await ensureDbOpen(database)
  const ids = new Set((await database.animals.toArray()).map((a) => a.household_id))
  const active = await getActiveHouseholdId(database)
  if (active) ids.add(active)
  return [...ids]
}
