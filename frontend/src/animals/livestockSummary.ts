import type { AnimalRecord, CaseRecord } from '../offline/types'
import type { Reminder } from '../reminders/reminders'

export type AnimalStatus = 'healthy' | 'attention' | 'vaccine_due'

export interface AnimalSummary {
  status: AnimalStatus
  /** The open case, if any. */
  activeCaseId?: string
  /** The most urgent vaccination reminder, if any (overdue first, then due soon). */
  vaccine?: Reminder
  /** A follow-up the farmer asked for that is due today or earlier. */
  followUp?: Reminder
}

export interface LivestockSummary {
  byAnimal: Map<string, AnimalSummary>
  total: number
  cattle: number
  buffalo: number
  attentionIds: string[]
  vaccinesNeeded: number
  vaccinesOverdue: number
  activeCases: number
}

const CLOSED = new Set(['resolved', 'closed'])

/**
 * Works out each animal's status from data already on the phone: an animal needs attention while
 * it has an open case, and shows "vaccine due" when a recorded vaccination is overdue or due soon.
 * It never decides anything medical.
 */
export function summarizeLivestock(
  animals: AnimalRecord[],
  cases: CaseRecord[],
  reminders: Reminder[],
): LivestockSummary {
  const ids = new Set(animals.map((a) => a.animal_id))
  const openCases = cases.filter((c) => ids.has(c.animal_id) && !CLOSED.has(String(c.status)))
  const vaccines = reminders.filter(
    (r) => r.kind === 'vaccination_due' && ids.has(r.animal_id) && r.status !== 'upcoming',
  )
  const byAnimal = new Map<string, AnimalSummary>()
  for (const a of animals) {
    const open = openCases.find((c) => c.animal_id === a.animal_id)
    const vaccine = vaccines
      .filter((r) => r.animal_id === a.animal_id)
      .sort((x, y) => x.days_until - y.days_until)[0]
    const followUp = reminders.find(
      (r) => r.kind === 'follow_up' && r.animal_id === a.animal_id && r.days_until <= 0,
    )
    byAnimal.set(a.animal_id, {
      status: open || followUp ? 'attention' : vaccine ? 'vaccine_due' : 'healthy',
      activeCaseId: open?.case_id,
      vaccine,
      followUp,
    })
  }
  return {
    byAnimal,
    total: animals.length,
    cattle: animals.filter((a) => a.species !== 'buffalo').length,
    buffalo: animals.filter((a) => a.species === 'buffalo').length,
    attentionIds: animals
      .filter((a) => byAnimal.get(a.animal_id)?.status !== 'healthy')
      .map((a) => a.animal_id),
    vaccinesNeeded: vaccines.length,
    vaccinesOverdue: vaccines.filter((r) => r.status === 'overdue').length,
    activeCases: openCases.length,
  }
}
