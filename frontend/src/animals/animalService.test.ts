import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { PASHUMITRA_DB_NAME, createPashuMitraDB, ensureDbOpen, type PashuMitraDB } from '../offline'
import { createAnimalService, normalizeTag, validateAnimalInput } from './animalService'

let testDb: PashuMitraDB
let svc: ReturnType<typeof createAnimalService>

beforeEach(async () => {
  testDb = createPashuMitraDB(`${PASHUMITRA_DB_NAME}_animals_${crypto.randomUUID()}`)
  await ensureDbOpen(testDb)
  svc = createAnimalService(testDb)
})
afterEach(async () => {
  await testDb.delete()
})

describe('validation', () => {
  it('normalizes tags', () => {
    expect(normalizeTag(' ka-12 34 ')).toBe('KA1234')
    expect(normalizeTag('  ')).toBeNull()
  })
  it('rejects missing species, long names, junk tags', () => {
    expect(() => validateAnimalInput({ species: ' ' })).toThrowError(/animal type/)
    expect(() => validateAnimalInput({ species: 'cattle', name_or_label: 'x'.repeat(121) })).toThrowError(/too long/)
    expect(() => validateAnimalInput({ species: 'cattle', gov_tag_id: 'KA#1' })).toThrowError(/letters and digits/)
  })
})

describe('registerAnimal', () => {
  it('saves locally and queues one animal.upsert with the same id', async () => {
    const animal = await svc.registerAnimal({ species: 'Cattle', name_or_label: ' Gauri ', gov_tag_id: 'ka 001' })
    expect(animal.species).toBe('cattle')
    expect(animal.name_or_label).toBe('Gauri')
    expect(animal.gov_tag_id).toBe('KA001')
    const queued = await testDb.sync_queue.toArray()
    expect(queued).toHaveLength(1)
    expect(queued[0]).toMatchObject({
      action_type: 'animal.upsert',
      entity_id: animal.animal_id,
      sync_status: 'pending',
    })
    expect(queued[0].payload).toMatchObject({ species: 'cattle', gov_tag_id: 'KA001' })
  })

  it('uses one stable household id across animals', async () => {
    const a = await svc.registerAnimal({ species: 'cattle' })
    const b = await svc.registerAnimal({ species: 'buffalo' })
    expect(a.household_id).toBe(b.household_id)
    expect(a.household_id).toBe(await svc.getHouseholdId())
  })

  it('rejects a duplicate tag (ignoring spaces and case) and saves nothing extra', async () => {
    await svc.registerAnimal({ species: 'cattle', gov_tag_id: 'KA001' })
    await expect(svc.registerAnimal({ species: 'cattle', gov_tag_id: 'ka-001' })).rejects.toMatchObject({
      code: 'DUPLICATE_TAG',
    })
    expect(await testDb.animals.count()).toBe(1)
    expect(await testDb.sync_queue.count()).toBe(1)
  })

  it('allows several animals without a tag and lists newest first', async () => {
    await svc.registerAnimal({ species: 'cattle', name_or_label: 'First' })
    await new Promise((r) => setTimeout(r, 5))
    await svc.registerAnimal({ species: 'cattle', name_or_label: 'Second' })
    expect((await svc.listAnimals()).map((a) => a.name_or_label)).toEqual(['Second', 'First'])
  })
})
