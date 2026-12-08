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
  return { species, name_or_label: name === '' ? null : name, gov_tag_id: tag }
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
          },
        })
        return animal
      })
    },

    async listAnimals(): Promise<AnimalRecord[]> {
      const opened = await ensureDbOpen(database)
      const all = await opened.animals.toArray()
      return all.sort((a, b) => b.created_at.localeCompare(a.created_at))
    },
  }
}

export const animalService = createAnimalService()
