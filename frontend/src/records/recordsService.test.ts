import 'fake-indexeddb/auto'
import { localIso } from '../dates'
import { computeReminders, reminderRules } from '../reminders/reminders'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { PASHUMITRA_DB_NAME, createPashuMitraDB, ensureDbOpen, type PashuMitraDB } from '../offline'
import { RecordError, createRecordsService, isValidDate, validateBreeding, validateHealthEvent, validateVaccination } from './recordsService'

let testDb: PashuMitraDB
let svc: ReturnType<typeof createRecordsService>
beforeEach(async () => {
  testDb = createPashuMitraDB(`${PASHUMITRA_DB_NAME}_rec_${crypto.randomUUID()}`)
  await ensureDbOpen(testDb)
  svc = createRecordsService(testDb)
})
afterEach(async () => {
  await testDb.delete()
})

describe('validation', () => {
  it('checks real calendar dates', () => {
    expect(isValidDate('2026-02-28')).toBe(true)
    expect(isValidDate('2026-02-30')).toBe(false)
    expect(isValidDate('28/02/2026')).toBe(false)
  })
  it('rejects bad vaccination input with a code', () => {
    const ok = { animal_id: 'a', vaccine_name: 'V', given_on: '2026-01-10' }
    expect(() => validateVaccination({ ...ok, animal_id: '' })).toThrowError(RecordError)
    expect(() => validateVaccination({ ...ok, vaccine_name: '  ' })).toThrowError(RecordError)
    expect(() => validateVaccination({ ...ok, given_on: 'x' })).toThrowError(RecordError)
    expect(() => validateVaccination({ ...ok, next_due_on: '2026-01-01' })).toThrowError(RecordError)
    expect(validateVaccination({ ...ok, next_due_on: ' ' }).next_due_on).toBeNull()
  })
  it('rejects unknown breeding events', () => {
    expect(() => validateBreeding({ animal_id: 'a', event_type: 'magic', event_on: '2026-01-01' })).toThrowError(RecordError)
  })
})

describe('saving', () => {
  it('stores a vaccination and queues exactly one sync item', async () => {
    const r = await svc.addVaccination({ animal_id: 'a1', vaccine_name: ' Test vaccine ', given_on: '2026-01-10', next_due_on: '2026-07-10' })
    expect((await testDb.vaccinations.get(r.record_id))?.vaccine_name).toBe('Test vaccine')
    const items = await testDb.sync_queue.toArray()
    expect(items).toHaveLength(1)
    expect(items[0]).toMatchObject({ action_type: 'vaccination.upsert', entity_type: 'vaccination', entity_id: r.record_id })
    expect(items[0].payload).toMatchObject({ animal_id: 'a1', next_due_on: '2026-07-10' })
  })
  it('stores a breeding event and queues it', async () => {
    const r = await svc.addBreeding({ animal_id: 'a1', event_type: 'insemination', event_on: '2026-01-10' })
    expect((await testDb.breedings.toArray())[0].record_id).toBe(r.record_id)
    expect((await testDb.sync_queue.toArray())[0].action_type).toBe('breeding.upsert')
  })
  it('saves nothing when validation fails', async () => {
    await expect(svc.addBreeding({ animal_id: 'a1', event_type: 'heat', event_on: 'bad' })).rejects.toThrowError(RecordError)
    expect(await testDb.breedings.count()).toBe(0)
    expect(await testDb.sync_queue.count()).toBe(0)
  })
})

describe('reschedule and mark done', () => {
  it('reschedules the same record (queued as an update) and marks done as a new given-today record', async () => {
    const d = createPashuMitraDB(`${PASHUMITRA_DB_NAME}_rs_${crypto.randomUUID()}`)
    await ensureDbOpen(d)
    const svc = createRecordsService(d)
    const v = await svc.addVaccination({ animal_id: 'a', vaccine_name: 'FMD', given_on: '2026-06-01', next_due_on: '2026-12-01' })
    await svc.rescheduleVaccination(v.record_id, '2026-12-20')
    expect((await d.vaccinations.get(v.record_id))?.next_due_on).toBe('2026-12-20')
    expect((await d.sync_queue.where('entity_id').equals(v.record_id).count())).toBe(2)
    await expect(svc.rescheduleVaccination(v.record_id, '2026-01-01')).rejects.toMatchObject({ code: 'dueBeforeGiven' })
    await expect(svc.rescheduleVaccination(v.record_id, 'nope')).rejects.toMatchObject({ code: 'badDate' })
    const done = await svc.markVaccinationDone(v.record_id, '2026-12-10')
    expect(done).toMatchObject({ vaccine_name: 'FMD', given_on: '2026-12-10', next_due_on: null })
    await d.delete()
  })
})

describe('health log and follow-ups', () => {
  const base = { animal_id: 'a', event_type: 'not_eating', observed_on: '2026-12-10' }
  const tomorrow = () => localIso(new Date(Date.now() + 86_400_000))

  it('refuses future sightings, past follow-up days and unknown types', () => {
    const today = '2026-12-14'
    expect(() => validateHealthEvent({ ...base, observed_on: '2026-12-15' }, today)).toThrowError(/futureDate/)
    expect(() => validateHealthEvent({ ...base, follow_up_on: '2026-12-13' }, today)).toThrowError(/pastDate/)
    expect(() => validateHealthEvent({ ...base, event_type: 'mastitis' }, today)).toThrowError(/noEvent/)
    expect(validateHealthEvent({ ...base, notes: '  ', follow_up_on: ' ' }, today)).toMatchObject({
      notes: null, follow_up_on: null,
    })
  })

  it('queues the whole record on every change and drops the reminder once checked', async () => {
    const rec = await svc.addCaseFollowUp('a', 'case-1', tomorrow())
    const due = async () =>
      computeReminders([], [], localIso(), reminderRules, await testDb.health_events.toArray())
    expect((await due()).map((r) => [r.kind, r.days_until])).toEqual([['follow_up', 1]])

    await svc.markFollowUpDone(rec.record_id)
    expect(await due()).toEqual([])
    const queued = await testDb.sync_queue.toArray()
    expect(queued.map((q) => q.action_type)).toEqual(['health.upsert', 'health.upsert'])
    const changes = queued.map((q) => q.payload).filter((p) => p.follow_up_done_on !== null)
    expect(changes).toHaveLength(1)
    expect(changes[0]).toMatchObject({ animal_id: 'a', case_id: 'case-1', event_type: 'follow_up' })
  })
})

describe('closing a case', () => {
  it('queues the closed case without touching the checklist result, and ends its follow-ups', async () => {
    await testDb.cases.put({
      case_id: 'c1', animal_id: 'a', status: 'open', farmer_observations: 'Not eating',
      family_approval_status: 'not_required', triage_urgency: 'monitor',
      created_at: '2026-12-01T00:00:00Z', updated_at: '2026-12-01T00:00:00Z',
    })
    const follow = await svc.addCaseFollowUp('a', 'c1', localIso())
    await svc.closeCase('c1')

    expect((await testDb.cases.get('c1'))?.status).toBe('closed')
    expect((await testDb.health_events.get(follow.record_id))?.follow_up_done_on).toBe(localIso())
    const sent = (await testDb.sync_queue.toArray()).find((q) => q.action_type === 'case.upsert')
    expect(sent?.payload).toEqual({
      animal_id: 'a', farmer_observations: 'Not eating', status: 'closed',
      family_approval_status: 'not_required',
    })
  })
})

