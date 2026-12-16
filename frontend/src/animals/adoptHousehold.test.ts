import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { PASHUMITRA_DB_NAME, createPashuMitraDB, ensureDbOpen, type PashuMitraDB } from '../offline'
import { adoptHousehold, getActiveHouseholdId, leaveHousehold, listActiveAnimals, setActiveHouseholdId } from './activeHousehold'
import { createAnimalService } from './animalService'

let db: PashuMitraDB
beforeEach(async () => {
  db = createPashuMitraDB(`${PASHUMITRA_DB_NAME}_adopt_${crypto.randomUUID()}`)
  await ensureDbOpen(db)
})
afterEach(async () => {
  await db.delete()
})

describe('adopting the signed-in household', () => {
  it('a fresh phone takes the one household its user owns, and new animals join it', async () => {
    await adoptHousehold([{ household_id: 'helped', role: 'paravet' }, { household_id: 'home', role: 'owner' }], db)
    expect(await getActiveHouseholdId(db)).toBe('home')
    const animal = await createAnimalService(db).registerAnimal({ species: 'cattle', name_or_label: 'New' })
    expect(animal.household_id).toBe('home')
    expect((await listActiveAnimals(db)).map((a) => a.name_or_label)).toEqual(['New'])
  })

  it('leaves a phone alone when it already has animals', async () => {
    const own = await createAnimalService(db).registerAnimal({ species: 'cattle' })
    await adoptHousehold([{ household_id: 'home', role: 'owner' }], db)
    expect(await getActiveHouseholdId(db)).toBe(own.household_id)
    expect((await listActiveAnimals(db)).map((a) => a.animal_id)).toEqual([own.animal_id])
  })

  it('replaces the unused id of a phone that has saved nothing', async () => {
    await createAnimalService(db).getHouseholdId()
    await adoptHousehold([{ household_id: 'home', role: 'owner' }], db)
    expect(await getActiveHouseholdId(db)).toBe('home')
  })

  it('keeps a chosen household and does not guess between several', async () => {
    await adoptHousehold([{ household_id: 'a', role: 'owner' }, { household_id: 'b', role: 'owner' }], db)
    expect(await getActiveHouseholdId(db)).toBeNull()
    await setActiveHouseholdId('b', db)
    await adoptHousehold([{ household_id: 'a', role: 'owner' }, { household_id: 'b', role: 'member' }], db)
    expect(await getActiveHouseholdId(db)).toBe('b')
  })

  it('after logging out shows nothing, but keeps what has not been sent', async () => {
    await createAnimalService(db).registerAnimal({ species: 'cattle' })
    await leaveHousehold(db)
    expect(await listActiveAnimals(db)).toHaveLength(1) // still waiting to be sent
    await db.sync_queue.clear()
    await leaveHousehold(db)
    expect(await listActiveAnimals(db)).toHaveLength(0)
    expect(await db.animals.count()).toBe(1) // nothing deleted
  })
})
