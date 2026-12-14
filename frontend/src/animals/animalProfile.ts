import { db as defaultDb, ensureDbOpen, type PashuMitraDB } from '../offline/db'
import type {
  AnimalRecord, BreedingRecord, CaseRecord, HealthEventRecord, SyncQueueItemRecord,
  VaccinationRecord,
} from '../offline/types'

export interface AnimalProfile {
  animal: AnimalRecord
  cases: CaseRecord[]
  vaccinations: VaccinationRecord[]
  breedings: BreedingRecord[]
  events: HealthEventRecord[]
  photoCount: number
  /** Changes made on THIS phone that are still in the queue (completed ones are purged
   * after a week). The server keeps no edit history yet (BL-3.12 partial). */
  localChanges: Array<{ at: string; action: string; status: string }>
}

export async function loadAnimalProfile(
  animalId: string,
  database: PashuMitraDB = defaultDb,
): Promise<AnimalProfile | null> {
  await ensureDbOpen(database)
  const animal = await database.animals.get(animalId)
  if (!animal) return null
  const [cases, vaccinations, breedings, photoCount, queue, events] = await Promise.all([
    database.cases.where('animal_id').equals(animalId).toArray(),
    database.vaccinations.where('animal_id').equals(animalId).toArray(),
    database.breedings.where('animal_id').equals(animalId).toArray(),
    database.photos.where('animal_id').equals(animalId).count(),
    database.sync_queue.where('entity_id').equals(animalId).toArray(),
    database.health_events.where('animal_id').equals(animalId).toArray(),
  ])
  const byDateDesc = <T,>(key: (x: T) => string) => (a: T, b: T) => key(b).localeCompare(key(a))
  return {
    animal,
    cases: cases.sort(byDateDesc((c) => c.created_at)),
    vaccinations: vaccinations.sort(byDateDesc((v) => v.given_on)),
    breedings: breedings.sort(byDateDesc((b) => b.event_on)),
    photoCount,
    events: events.sort(byDateDesc((e) => e.observed_on)),
    localChanges: (queue as SyncQueueItemRecord[])
      .sort(byDateDesc((q) => q.created_at))
      .map((q) => ({ at: q.created_at, action: q.action_type, status: String(q.sync_status) })),
  }
}
