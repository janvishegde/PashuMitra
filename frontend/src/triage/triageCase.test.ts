import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createAnimalService } from '../animals/animalService'
import { PASHUMITRA_DB_NAME, createPashuMitraDB, ensureDbOpen, type PashuMitraDB } from '../offline'
import { triageRules, type Answer } from './triage'
import { createTriageCaseService } from './triageCase'

let testDb: PashuMitraDB
beforeEach(async () => {
  testDb = createPashuMitraDB(`${PASHUMITRA_DB_NAME}_triage_${crypto.randomUUID()}`)
  await ensureDbOpen(testDb)
})
afterEach(async () => {
  await testDb.delete()
})

const allNo = (): Record<string, Answer> =>
  Object.fromEntries(triageRules.questions.map((q) => [q.id, 'no' as Answer]))

describe('saveChecklistAsCase', () => {
  it('saves an urgent case locally and queues case.upsert with triage metadata', async () => {
    const animal = await createAnimalService(testDb).registerAnimal({ species: 'cattle' })
    const saved = await createTriageCaseService(testDb).saveChecklistAsCase(animal.animal_id, {
      ...allNo(),
      cannot_stand: 'yes',
    })
    expect(saved.triage_urgency).toBe('urgent')
    expect(saved.triage_escalation_required).toBe(true)
    const queued = (await testDb.sync_queue.toArray()).filter((q) => q.action_type === 'case.upsert')
    expect(queued).toHaveLength(1)
    const meta = (queued[0].payload as { triage_metadata: { urgency: string } }).triage_metadata
    expect(meta.urgency).toBe('urgent')
  })

  it('refuses incomplete checklists and unknown animals, saving nothing', async () => {
    const svc = createTriageCaseService(testDb)
    const animal = await createAnimalService(testDb).registerAnimal({ species: 'cattle' })
    await expect(svc.saveChecklistAsCase(animal.animal_id, { cannot_stand: 'no' })).rejects.toMatchObject({ code: 'VALIDATION_ERROR' })
    await expect(svc.saveChecklistAsCase('missing', allNo())).rejects.toMatchObject({ code: 'NOT_FOUND' })
    expect(await testDb.cases.count()).toBe(0)
  })

  it('adds a position to the queued payload only when one is given', async () => {
    const svc = createTriageCaseService(testDb)
    const animal = await createAnimalService(testDb).registerAnimal({ species: 'cattle' })
    await svc.saveChecklistAsCase(animal.animal_id, allNo())
    await svc.saveChecklistAsCase(animal.animal_id, allNo(), { latitude: 12.97, longitude: 77.59 })
    const payloads = (await testDb.sync_queue.toArray())
      .filter((q) => q.action_type === 'case.upsert')
      .map((q) => q.payload as Record<string, unknown>)
    expect(payloads.filter((p) => 'latitude' in p)).toHaveLength(1)
    expect(payloads.find((p) => 'latitude' in p)).toMatchObject({ latitude: 12.97, longitude: 77.59 })
  })
})
