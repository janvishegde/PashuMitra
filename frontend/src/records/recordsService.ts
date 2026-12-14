import { db as defaultDb, ensureDbOpen, type PashuMitraDB } from '../offline/db'
import { createOfflineQueueService } from '../offline/queue'
import { localIso } from '../dates'
import {
  generateUuid, type BreedingEventType, type BreedingRecord, type HealthEventRecord,
  type HealthEventType, type VaccinationRecord,
} from '../offline/types'

export const BREEDING_EVENTS: BreedingEventType[] = ['heat', 'insemination', 'pregnancy_confirmed', 'calving']
/** The choices offered when logging. `follow_up` is added by the app, not picked here. */
export const HEALTH_EVENTS: HealthEventType[] = [
  'not_eating', 'fever', 'low_milk', 'loose_dung', 'cough', 'injury', 'vet_visit', 'other',
]
export const MAX_NOTES = 500

export class RecordError extends Error {
  readonly code:
    | 'noAnimal' | 'noName' | 'badDate' | 'dueBeforeGiven' | 'noEvent' | 'futureDate' | 'pastDate'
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

export interface HealthInput {
  animal_id: string
  event_type: string
  observed_on: string
  notes?: string
  follow_up_on?: string
  case_id?: string | null
}

export function validateHealthEvent(i: HealthInput, today = localIso()) {
  if (!i.animal_id) throw new RecordError('noAnimal')
  const type = i.event_type as HealthEventType
  if (type !== 'follow_up' && !HEALTH_EVENTS.includes(type)) throw new RecordError('noEvent')
  if (!isValidDate(i.observed_on)) throw new RecordError('badDate')
  if (i.observed_on > today) throw new RecordError('futureDate')
  const follow = i.follow_up_on?.trim() || null
  if (follow !== null) {
    if (!isValidDate(follow)) throw new RecordError('badDate')
    if (follow < today) throw new RecordError('pastDate')
  }
  return {
    animal_id: i.animal_id,
    case_id: i.case_id ?? null,
    event_type: type,
    observed_on: i.observed_on,
    notes: i.notes?.trim().slice(0, MAX_NOTES) || null,
    follow_up_on: follow,
    follow_up_done_on: null,
  }
}

export function createRecordsService(database: PashuMitraDB = defaultDb) {
  const queue = createOfflineQueueService(database)

  /** Changes one saved health event and queues the whole record (the server replaces it). */
  async function changeHealthEvent(recordId: string, change: Partial<HealthEventRecord>) {
    const opened = await ensureDbOpen(database)
    await opened.transaction('rw', opened.health_events, opened.sync_queue, async () => {
      const row = await opened.health_events.get(recordId)
      if (!row) throw new RecordError('noAnimal')
      const next = { ...row, ...change }
      await opened.health_events.put(next)
      await queue.enqueueAction({
        action_type: 'health.upsert', entity_type: 'health', entity_id: recordId,
        payload: {
          animal_id: next.animal_id, case_id: next.case_id ?? null, event_type: next.event_type,
          observed_on: next.observed_on, notes: next.notes ?? null,
          follow_up_on: next.follow_up_on ?? null,
          follow_up_done_on: next.follow_up_done_on ?? null,
        },
      })
    })
  }

  return {
    /** Closes a case on this phone and queues it. Its follow-ups are marked checked. */
    async closeCase(caseId: string): Promise<void> {
      const opened = await ensureDbOpen(database)
      await opened.transaction('rw', opened.cases, opened.health_events, opened.sync_queue, async () => {
        const row = await opened.cases.get(caseId)
        if (!row) return
        await opened.cases.put({ ...row, status: 'closed', updated_at: new Date().toISOString() })
        // The server keeps the checklist result and area, which are not repeated here.
        await queue.enqueueAction({
          action_type: 'case.upsert', entity_type: 'case', entity_id: caseId,
          payload: {
            animal_id: row.animal_id, farmer_observations: row.farmer_observations,
            status: 'closed', family_approval_status: row.family_approval_status,
          },
        })
        const waiting = await opened.health_events
          .filter((e) => e.case_id === caseId && !!e.follow_up_on && !e.follow_up_done_on)
          .toArray()
        for (const e of waiting) await changeHealthEvent(e.record_id, { follow_up_done_on: localIso() })
      })
    },
    async addHealthEvent(input: HealthInput): Promise<HealthEventRecord> {
      const clean = validateHealthEvent(input)
      const opened = await ensureDbOpen(database)
      const record: HealthEventRecord = { record_id: generateUuid(), ...clean, created_at: new Date().toISOString() }
      await opened.transaction('rw', opened.health_events, opened.sync_queue, async () => {
        await opened.health_events.put(record)
        await queue.enqueueAction({
          action_type: 'health.upsert', entity_type: 'health', entity_id: record.record_id, payload: { ...clean },
        })
      })
      return record
    },
    /** A reminder to look at a case again, on a day the farmer chose. */
    async addCaseFollowUp(animalId: string, caseId: string, on: string): Promise<HealthEventRecord> {
      return this.addHealthEvent({
        animal_id: animalId, case_id: caseId, event_type: 'follow_up', observed_on: localIso(), follow_up_on: on,
      })
    },
    async markFollowUpDone(recordId: string, on = localIso()): Promise<void> {
      await changeHealthEvent(recordId, { follow_up_done_on: on })
    },
    async rescheduleFollowUp(recordId: string, on: string, today = localIso()): Promise<void> {
      if (!isValidDate(on)) throw new RecordError('badDate')
      if (on < today) throw new RecordError('pastDate')
      await changeHealthEvent(recordId, { follow_up_on: on, follow_up_done_on: null })
    },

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
