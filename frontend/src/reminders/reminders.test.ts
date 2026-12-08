import { describe, expect, it } from 'vitest'
import { addDays, computeReminders, reminderRules, type BreedingInput, type VaccinationInput } from './reminders'

const vac = (o: Partial<VaccinationInput> & { record_id: string }): VaccinationInput => ({
  animal_id: 'a1', vaccine_name: 'Test vaccine', given_on: '2026-01-01', next_due_on: null, ...o,
})
const br = (o: Partial<BreedingInput> & { record_id: string }): BreedingInput => ({
  animal_id: 'a1', event_type: 'insemination', event_on: '2026-01-01', ...o,
})

describe('rules file', () => {
  it('is marked unreviewed', () => {
    expect(reminderRules.review_status).toBe('unreviewed')
    expect(computeReminders([vac({ record_id: 'v', next_due_on: '2026-02-01' })], [], '2026-01-01')[0].reviewed).toBe(false)
  })
})

describe('addDays', () => {
  it('crosses month and leap boundaries', () => {
    expect(addDays('2026-01-31', 1)).toBe('2026-02-01')
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29')
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
  })
})

describe('vaccination reminders', () => {
  it('only come from a recorded due date', () => {
    expect(computeReminders([vac({ record_id: 'v' })], [], '2026-06-01')).toEqual([])
  })
  it('classify overdue, due soon and upcoming', () => {
    const r = computeReminders(
      [
        vac({ record_id: 'a', vaccine_name: 'A', next_due_on: '2026-05-31' }),
        vac({ record_id: 'b', vaccine_name: 'B', next_due_on: '2026-06-08' }),
        vac({ record_id: 'c', vaccine_name: 'C', next_due_on: '2026-06-09' }),
      ],
      [], '2026-06-01',
    )
    expect(r.map((x) => [x.detail, x.status, x.days_until])).toEqual([
      ['A', 'overdue', -1], ['B', 'due_soon', 7], ['C', 'upcoming', 8],
    ])
  })
  it('drop once the same vaccine is recorded again later', () => {
    const r = computeReminders(
      [
        vac({ record_id: 'a', next_due_on: '2026-05-31' }),
        vac({ record_id: 'b', vaccine_name: ' test VACCINE ', given_on: '2026-06-01' }),
      ],
      [], '2026-06-02',
    )
    expect(r).toEqual([])
  })
  it('a later record for a different animal does not cancel it', () => {
    const r = computeReminders(
      [vac({ record_id: 'a', next_due_on: '2026-05-31' }), vac({ record_id: 'b', animal_id: 'a2', given_on: '2026-06-01' })],
      [], '2026-06-02',
    )
    expect(r).toHaveLength(1)
  })
})

describe('breeding reminders', () => {
  it('insemination gives a pregnancy check and an expected calving date', () => {
    const r = computeReminders([], [br({ record_id: 'b' })], '2026-01-02')
    expect(r.map((x) => [x.kind, x.due_on])).toEqual([
      ['pregnancy_check', '2026-03-02'],
      ['expected_calving', addDays('2026-01-01', 283)],
    ])
  })
  it('a confirmed pregnancy removes the check but keeps expected calving', () => {
    const r = computeReminders([], [br({ record_id: 'b' }), br({ record_id: 'c', event_type: 'pregnancy_confirmed', event_on: '2026-03-05' })], '2026-03-06')
    expect(r.map((x) => x.kind)).toEqual(['expected_calving'])
  })
  it('calving or a new insemination closes the earlier cycle', () => {
    const calved = computeReminders([], [br({ record_id: 'b' }), br({ record_id: 'c', event_type: 'calving', event_on: '2026-10-10' })], '2026-10-11')
    expect(calved).toEqual([])
    const again = computeReminders([], [br({ record_id: 'b' }), br({ record_id: 'c', event_on: '2026-02-01' })], '2026-02-02')
    expect(again.every((x) => x.id.endsWith('c'))).toBe(true)
  })
  it('heat events alone create no reminder', () => {
    expect(computeReminders([], [br({ record_id: 'h', event_type: 'heat' })], '2026-01-02')).toEqual([])
  })
})
