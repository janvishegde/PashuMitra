import { describe, expect, it } from 'vitest'
import type { AnimalRecord, CaseRecord } from '../offline/types'
import type { Reminder } from '../reminders/reminders'
import { summarizeLivestock } from './livestockSummary'

const animal = (id: string, species = 'cattle'): AnimalRecord => ({
  animal_id: id, household_id: 'h', species, created_at: 'x', updated_at: 'x',
})
const caseOf = (id: string, animal_id: string, status: string): CaseRecord => ({
  case_id: id, animal_id, status, farmer_observations: '', family_approval_status: 'not_required',
  created_at: 'x', updated_at: 'x',
})
const vacc = (animal_id: string, status: Reminder['status'], days: number): Reminder => ({
  id: `vac:${animal_id}`, animal_id, kind: 'vaccination_due', detail: 'FMD', due_on: '2026-12-10',
  status, days_until: days, reviewed: false,
})

describe('summarizeLivestock', () => {
  it('marks open cases and due vaccines, and counts them', () => {
    const s = summarizeLivestock(
      [animal('a'), animal('b'), animal('c', 'buffalo'), animal('d')],
      [caseOf('1', 'a', 'open'), caseOf('2', 'b', 'resolved'), caseOf('3', 'ghost', 'open')],
      [vacc('c', 'overdue', -2), vacc('d', 'upcoming', 20), vacc('a', 'due_soon', 3)],
    )
    expect(s.byAnimal.get('a')?.status).toBe('attention') // open case wins over a due vaccine
    expect(s.byAnimal.get('b')?.status).toBe('healthy') // resolved case
    expect(s.byAnimal.get('c')?.status).toBe('vaccine_due')
    expect(s.byAnimal.get('d')?.status).toBe('healthy') // not due yet
    expect(s).toMatchObject({ total: 4, cattle: 3, buffalo: 1, activeCases: 1, vaccinesNeeded: 2, vaccinesOverdue: 1 })
    expect(s.attentionIds.sort()).toEqual(['a', 'c'])
  })
  it('handles an empty herd', () => {
    expect(summarizeLivestock([], [], [])).toMatchObject({ total: 0, activeCases: 0, attentionIds: [] })
  })
})
