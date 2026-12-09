import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { PASHUMITRA_DB_NAME, createPashuMitraDB, ensureDbOpen, type PashuMitraDB } from '../offline/db'
import { createAnimalService } from './animalService'
import { listActiveAnimals, listLocalHouseholds, setActiveHouseholdId } from './activeHousehold'

let d: PashuMitraDB
beforeEach(async () => {
  d = createPashuMitraDB(`${PASHUMITRA_DB_NAME}_ah_${crypto.randomUUID()}`)
  await ensureDbOpen(d)
})
afterEach(async () => { await d.delete() })

const animal = (id: string, household: string) => ({
  animal_id: id, household_id: household, species: 'cattle', created_at: 'x', updated_at: 'x',
})

describe('active household', () => {
  it('shows only the active household and switches cleanly', async () => {
    await d.animals.bulkPut([animal('a', 'h1'), animal('b', 'h2'), animal('c', 'h2')])
    expect(await listActiveAnimals(d)).toHaveLength(3) // nothing chosen yet
    await setActiveHouseholdId('h2', d)
    expect((await listActiveAnimals(d)).map((a) => a.animal_id).sort()).toEqual(['b', 'c'])
    await setActiveHouseholdId('h1', d)
    expect((await listActiveAnimals(d)).map((a) => a.animal_id)).toEqual(['a'])
    expect((await listLocalHouseholds(d)).sort()).toEqual(['h1', 'h2'])
  })
  it('new animals are registered into the active household', async () => {
    await setActiveHouseholdId('h2', d)
    const made = await createAnimalService(d).registerAnimal({ species: 'cattle' })
    expect(made.household_id).toBe('h2')
  })
})
