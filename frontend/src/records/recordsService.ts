import { db as defaultDb, ensureDbOpen, type PashuMitraDB } from '../offline/db'
import { createOfflineQueueService } from '../offline/queue'
import { generateUuid, type BreedingEventType, type BreedingRecord, type VaccinationRecord } from '../offline/types'

export const BREEDING_EVENTS: BreedingEventType[] = ['heat', 'insemination', 'pregnancy_confirmed', 'calving']

export class RecordError extends Error {
  readonly code: 'noAnimal' | 'noName' | 'badDate' | 'dueBeforeGiven' | 'noEvent'
  constructor(code: RecordError['code']) {
    super(code)
    this.code = code
  }
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
export function isValidDate(value: string): boolean {
  if (!DATE_RE.test(value)) return false
  const d = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value
}

export interface VaccinationInput {
  animal_id: string
  vaccine_name: string
  given_on: string
  next_due_on?: string
  notes?: string
}
export interface BreedingInput {
  animal_id: string
  event_type: string
  event_on: string
  notes?: string
}

export function validateVaccination(i: VaccinationInput) {
  if (!i.animal_id) throw new RecordError('noAnimal')
  const name = i.vaccine_name.trim()
  if (!name || name.length > 120) throw new RecordError('noName')
  if (!isValidDate(i.given_on)) throw new RecordError('badDate')
  const next = i.next_due_on?.trim() || null
  if (next !== null) {
    if (!isValidDate(next)) throw new RecordError('badDate')
    if (next < i.given_on) throw new RecordError('dueBeforeGiven')
  }
  return { animal_id: i.animal_id, vaccine_name: name, given_on: i.given_on, next_due_on: next, notes: i.notes?.trim().slice(0, 300) || null }
}

export function validateBreeding(i: BreedingInput) {
  if (!i.animal_id) throw new RecordError('noAnimal')
  if (!BREEDING_EVENTS.includes(i.event_type as BreedingEventType)) throw new RecordError('noEvent')
  if (!isValidDate(i.event_on)) throw new RecordError('badDate')
  return { animal_id: i.animal_id, event_type: i.event_type as BreedingEventType, event_on: i.event_on, notes: i.notes?.trim().slice(0, 300) || null }
}

export function createRecordsService(database: PashuMitraDB = defaultDb) {
  const queue = createOfflineQueueService(database)
  return {
    /** Saves locally and queues for sync in one transaction. Works offline. */
    async addVaccination(input: VaccinationInput): Promise<VaccinationRecord> {
      const clean = validateVaccination(input)
      const opened = await ensureDbOpen(database)
      const record: VaccinationRecord = { record_id: generateUuid(), ...clean, created_at: new Date().toISOString() }
      await opened.transaction('rw', opened.vaccinations, opened.sync_queue, async () => {
        await opened.vaccinations.put(record)
        await queue.enqueueAction({
          action_type: 'vaccination.upsert', entity_type: 'vaccination', entity_id: record.record_id, payload: { ...clean },
        })
      })
      return record
    },
    /** Changes the next-due date of a saved vaccination; queued as an update of the same record. */
    async rescheduleVaccination(recordId: string, nextDueOn: string): Promise<void> {
      if (!isValidDate(nextDueOn)) throw new RecordError('badDate')
      const opened = await ensureDbOpen(database)
      await opened.transaction('rw', opened.vaccinations, opened.sync_queue, async () => {
        const row = await opened.vaccinations.get(recordId)
        if (!row) throw new RecordError('noAnimal')
        if (nextDueOn < row.given_on) throw new RecordError('dueBeforeGiven')
        await opened.vaccinations.put({ ...row, next_due_on: nextDueOn })
        await queue.enqueueAction({
          action_type: 'vaccination.upsert', entity_type: 'vaccination', entity_id: recordId,
          payload: {
            animal_id: row.animal_id, vaccine_name: row.vaccine_name, given_on: row.given_on,
            next_due_on: nextDueOn, notes: row.notes ?? null,
          },
        })
      })
    },
    /** "Mark done": records that the same vaccine was given on `givenOn`, which clears the reminder. */
    async markVaccinationDone(recordId: string, givenOn: string): Promise<VaccinationRecord> {
      const opened = await ensureDbOpen(database)
      const row = await opened.vaccinations.get(recordId)
      if (!row) throw new RecordError('noAnimal')
      return this.addVaccination({ animal_id: row.animal_id, vaccine_name: row.vaccine_name, given_on: givenOn })
    },
    async addBreeding(input: BreedingInput): Promise<BreedingRecord> {
      const clean = validateBreeding(input)
      const opened = await ensureDbOpen(database)
      const record: BreedingRecord = { record_id: generateUuid(), ...clean, created_at: new Date().toISOString() }
      await opened.transaction('rw', opened.breedings, opened.sync_queue, async () => {
        await opened.breedings.put(record)
        await queue.enqueueAction({
          action_type: 'breeding.upsert', entity_type: 'breeding', entity_id: record.record_id, payload: { ...clean },
        })
      })
      return record
    },
  }
}

export const recordsService = createRecordsService()
