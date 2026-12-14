import { ageOf, birthDateFromAge } from './age'
import { db, ensureDbOpen, type PashuMitraDB } from '../offline/db'
import { createOfflineQueueService } from '../offline/queue'
import { createRepositories } from '../offline/repositories'
import { generateUuid, nowIsoUtc, type AnimalRecord } from '../offline/types'

export const HOUSEHOLD_ID_KEY = 'household_id'
export const SPECIES_OPTIONS = ['cattle', 'buffalo'] as const

export type AnimalFormErrorCode =
  | 'SPECIES_REQUIRED'
  | 'NAME_TOO_LONG'
  | 'TAG_TOO_LONG'
  | 'TAG_INVALID'
  | 'DUPLICATE_TAG'
  | 'AGE_INVALID'
  | 'NOT_FOUND'

export class AnimalFormError extends Error {
  readonly code: AnimalFormErrorCode
  constructor(code: AnimalFormErrorCode, message: string) {
    super(message)
    this.name = 'AnimalFormError'
    this.code = code
  }
}

export interface AnimalFormInput {
  species: string
  name_or_label?: string
  gov_tag_id?: string
  /** Left out means "do not change"; null clears it. */
  breed?: string | null
  sex?: 'female' | 'male' | null
  birth_date?: string | null
}

/** The optional details as typed into a form. */
export interface AnimalDetails {
  breed: string
  sex: '' | 'female' | 'male'
  years: string
  months: string
}

export const EMPTY_DETAILS: AnimalDetails = { breed: '', sex: '', years: '', months: '' }
export const MAX_AGE_YEARS = 40

export function detailsOf(animal: AnimalRecord, today = new Date()): AnimalDetails {
  const age = ageOf(animal.birth_date, today)
  return {
    breed: animal.breed ?? '',
    sex: animal.sex ?? '',
    years: age ? String(age.years) : '',
    months: age ? String(age.months) : '',
  }
}

export function detailsInput(details: AnimalDetails, current?: AnimalRecord, today = new Date()) {
  const base = { breed: details.breed.trim() || null, sex: details.sex || null }
  // An untouched age keeps the stored date, so it does not drift each time the animal is edited.
  const before = current ? detailsOf(current, today) : null
  if (before && before.years === details.years && before.months === details.months) {
    return { ...base, birth_date: current?.birth_date ?? null }
  }
  if (!details.years.trim() && !details.months.trim()) return { ...base, birth_date: null }
  const years = Number(details.years || 0)
  const months = Number(details.months || 0)
  const total = years * 12 + months
  const whole = [years, months].every((n) => Number.isInteger(n) && n >= 0)
  if (!whole || total > MAX_AGE_YEARS * 12) {
    throw new AnimalFormError('AGE_INVALID', 'Age must be whole numbers, up to 40 years.')
  }
  return { ...base, birth_date: birthDateFromAge(total, today) }
}

function optionalDetails(input: AnimalFormInput) {
  const out: Pick<AnimalFormInput, 'breed' | 'sex' | 'birth_date'> = {}
  if (input.breed !== undefined) out.breed = input.breed?.trim().slice(0, 80) || null
  if (input.sex !== undefined) out.sex = input.sex
  if (input.birth_date !== undefined) out.birth_date = input.birth_date
  return out
}

/** Tags are compared without spaces/dashes and case. Empty means "no tag". */
export function normalizeTag(raw: string | null | undefined): string | null {
  const cleaned = (raw ?? '').replace(/[\s-]+/g, '').toUpperCase()
  return cleaned === '' ? null : cleaned
}

export function validateAnimalInput(input: AnimalFormInput): {
  species: string
  name_or_label: string | null
  gov_tag_id: string | null
  breed?: string | null
  sex?: 'female' | 'male' | null
  birth_date?: string | null
} {
  const species = input.species.trim().toLowerCase()
  if (!species) throw new AnimalFormError('SPECIES_REQUIRED', 'Choose the animal type.')

  const name = (input.name_or_label ?? '').trim()
  if (name.length > 120) {
    throw new AnimalFormError('NAME_TOO_LONG', 'Name is too long (max 120 letters).')
  }

  const tag = normalizeTag(input.gov_tag_id)
  if (tag !== null) {
    if (tag.length > 64) throw new AnimalFormError('TAG_TOO_LONG', 'Tag number is too long.')
    // The real Karnataka tag format is unverified (MV-3.x), so only reject junk characters.
    if (!/^[A-Z0-9]+$/.test(tag)) {
      throw new AnimalFormError('TAG_INVALID', 'Tag number can only have letters and digits.')
    }
  }
  return { species, name_or_label: name === '' ? null : name, gov_tag_id: tag, ...optionalDetails(input) }
}

export function createAnimalService(database: PashuMitraDB = db) {
  const repos = createRepositories(database)
  const queue = createOfflineQueueService(database)

  async function getHouseholdId(): Promise<string> {
    const opened = await ensureDbOpen(database)
    return opened.transaction('rw', opened.meta, async () => {
      const existing = await opened.meta.get(HOUSEHOLD_ID_KEY)
      if (existing) return existing.value
      const value = generateUuid()
      await opened.meta.put({ key: HOUSEHOLD_ID_KEY, value, updated_at: nowIsoUtc() })
      return value
    })
  }

  return {
    getHouseholdId,

    /** Saves the animal locally and queues it for sync in one transaction. */
    async registerAnimal(input: AnimalFormInput): Promise<AnimalRecord> {
      const clean = validateAnimalInput(input)
      const household_id = await getHouseholdId()
      const opened = await ensureDbOpen(database)

      return opened.transaction('rw', opened.animals, opened.sync_queue, async () => {
        if (clean.gov_tag_id !== null) {
          const clash = (await opened.animals.toArray()).find(
            (a) => normalizeTag(a.gov_tag_id) === clean.gov_tag_id,
          )
          if (clash) {
            throw new AnimalFormError(
              'DUPLICATE_TAG',
              'An animal with this tag number is already saved.',
            )
          }
        }
        const animal = await repos.animals.create({
          household_id,
          species: clean.species,
          name_or_label: clean.name_or_label ?? undefined,
          gov_tag_id: clean.gov_tag_id,
          id_method: clean.gov_tag_id ? 'manual_tag' : 'new_enrolment',
          ...optionalDetails(input),
        })
        await queue.enqueueAction({
          action_type: 'animal.upsert',
          entity_type: 'animal',
          entity_id: animal.animal_id,
          payload: {
            household_id,
            species: animal.species,
            name_or_label: animal.name_or_label ?? null,
            gov_tag_id: animal.gov_tag_id ?? null,
            breed: animal.breed ?? null,
            sex: animal.sex ?? null,
            birth_date: animal.birth_date ?? null,
          },
        })
        return animal
      })
    },

    /**
     * Changes the name, tag or type of a saved animal. Saved on the phone at once and sent to the
     * server as an update based on the version this phone last saw (so a clash is detected).
     */
    async updateAnimal(animalId: string, input: AnimalFormInput): Promise<AnimalRecord> {
      const clean = validateAnimalInput(input)
      const opened = await ensureDbOpen(database)
      return opened.transaction('rw', opened.animals, opened.sync_queue, async () => {
        const current = await opened.animals.get(animalId)
        if (!current || current.deleted_at) {
          throw new AnimalFormError('NOT_FOUND', 'This animal is no longer saved.')
        }
        if (clean.gov_tag_id !== null) {
          const clash = (await opened.animals.toArray()).find(
            (a) =>
              a.animal_id !== animalId && !a.deleted_at && normalizeTag(a.gov_tag_id) === clean.gov_tag_id,
          )
          if (clash) {
            throw new AnimalFormError(
              'DUPLICATE_TAG',
              'An animal with this tag number is already saved.',
            )
          }
        }
        const updated: AnimalRecord = {
          ...current,
          species: clean.species,
          name_or_label: clean.name_or_label ?? undefined,
          gov_tag_id: clean.gov_tag_id,
          ...optionalDetails(input),
          updated_at: nowIsoUtc(),
        }
        await opened.animals.put(updated)
        await queue.enqueueAction({
          action_type: 'animal.upsert',
          entity_type: 'animal',
          entity_id: animalId,
          payload: {
            household_id: current.household_id,
            species: updated.species,
            name_or_label: updated.name_or_label ?? null,
            gov_tag_id: updated.gov_tag_id ?? null,
            breed: updated.breed ?? null,
            sex: updated.sex ?? null,
            birth_date: updated.birth_date ?? null,
          },
        })
        return updated
      })
    },

    /**
     * Deletes an animal. The record is kept on the phone and the server as "deleted" (its cases and
     * history are not erased); it disappears from lists, and its tag number becomes free.
     */
    async deleteAnimal(animalId: string): Promise<void> {
      const opened = await ensureDbOpen(database)
      await opened.transaction('rw', opened.animals, opened.sync_queue, async () => {
        const current = await opened.animals.get(animalId)
        if (!current || current.deleted_at) return
        await opened.animals.put({
          ...current,
          gov_tag_id: null,
          deleted_at: nowIsoUtc(),
          updated_at: nowIsoUtc(),
        })
        await queue.enqueueAction({
          action_type: 'animal.delete',
          entity_type: 'animal',
          entity_id: animalId,
          payload: {},
        })
      })
    },

    async listAnimals(): Promise<AnimalRecord[]> {
      const opened = await ensureDbOpen(database)
      const all = (await opened.animals.toArray()).filter((a) => !a.deleted_at)
      return all.sort((a, b) => b.created_at.localeCompare(a.created_at))
    },
  }
}

export const animalService = createAnimalService()
