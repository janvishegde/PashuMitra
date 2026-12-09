import { db, ensureDbOpen, type PashuMitraDB } from '../offline/db'
import { createOfflineQueueService } from '../offline/queue'
import { createRepositories } from '../offline/repositories'
import { LocalStorageError, type CaseRecord } from '../offline/types'
import {
  buildTriageMetadata,
  evaluateTriage,
  summariseObservations,
  type Answer,
} from './triage'

/**
 * Evaluates the checklist and saves it as a case for the animal, queued for sync.
 * Refuses to save an incomplete checklist so a half-answered form is never recorded as "ok".
 */
export function createTriageCaseService(database: PashuMitraDB = db) {
  const repos = createRepositories(database)
  const queue = createOfflineQueueService(database)

  return {
    async saveChecklistAsCase(
      animalId: string,
      answers: Readonly<Record<string, Answer | undefined>>,
      /** Optional position. The server keeps only a ~11 km area, and only with consent. */
      position?: { latitude: number; longitude: number } | null,
    ): Promise<CaseRecord> {
      const result = evaluateTriage(answers)
      if (result.urgency === 'incomplete') {
        throw new LocalStorageError('VALIDATION_ERROR', 'Answer every question before saving.')
      }
      const opened = await ensureDbOpen(database)
      return opened.transaction('rw', opened.animals, opened.cases, opened.sync_queue, async () => {
        if (!(await opened.animals.get(animalId))) {
          throw new LocalStorageError('NOT_FOUND', 'Animal not found.')
        }
        const observations = summariseObservations(result)
        const metadata = buildTriageMetadata(result, answers)
        const created = await repos.cases.create({
          animal_id: animalId,
          status: 'open',
          farmer_observations: observations,
          triage_urgency: result.urgency,
          triage_escalation_required: result.urgency === 'urgent',
          family_approval_status: 'not_required',
        })
        await queue.enqueueAction({
          action_type: 'case.upsert',
          entity_type: 'case',
          entity_id: created.case_id,
          payload: {
            animal_id: animalId,
            farmer_observations: observations,
            status: 'open',
            family_approval_status: 'not_required',
            triage_metadata: metadata,
            ...(position ? { latitude: position.latitude, longitude: position.longitude } : {}),
          },
        })
        return created
      })
    },
  }
}

export const triageCaseService = createTriageCaseService()
