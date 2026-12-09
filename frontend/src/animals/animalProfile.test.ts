import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { PASHUMITRA_DB_NAME, createPashuMitraDB, ensureDbOpen, type PashuMitraDB } from '../offline/db'
import { createOfflineQueueService } from '../offline/queue'
import { loadAnimalProfile } from './animalProfile'

let d: PashuMitraDB
beforeEach(async () => {
  d = createPashuMitraDB(`${PASHUMITRA_DB_NAME}_ap_${crypto.randomUUID()}`)
  await ensureDbOpen(d)
})
afterEach(async () => { await d.delete() })

describe('loadAnimalProfile', () => {
  it('returns null for an unknown animal', async () => {
    expect(await loadAnimalProfile('nope', d)).toBeNull()
  })
  it('collects records for one animal only, newest first, with local changes', async () => {
    await d.animals.bulkPut([
      { animal_id: 'a', household_id: 'h', species: 'cattle', created_at: 'x', updated_at: 'x' },
      { animal_id: 'b', household_id: 'h', species: 'cattle', created_at: 'x', updated_at: 'x' },
    ])
    await d.vaccinations.bulkPut([
      { record_id: 'v1', animal_id: 'a', vaccine_name: 'Old', given_on: '2026-01-01', created_at: 'x' },
      { record_id: 'v2', animal_id: 'a', vaccine_name: 'New', given_on: '2026-06-01', created_at: 'x' },
      { record_id: 'v3', animal_id: 'b', vaccine_name: 'Other', given_on: '2026-06-01', created_at: 'x' },
    ])
    await createOfflineQueueService(d).enqueueAction({
      action_type: 'animal.upsert', entity_type: 'animal', entity_id: 'a', payload: { household_id: 'h', species: 'cattle' },
    })
    const p = await loadAnimalProfile('a', d)
    expect(p?.vaccinations.map((v) => v.vaccine_name)).toEqual(['New', 'Old'])
    expect(p?.localChanges).toHaveLength(1)
    expect(p?.localChanges[0].status).toBe('pending')
    expect(p?.photoCount).toBe(0)
  })
})
