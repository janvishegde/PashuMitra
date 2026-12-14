import { describe, expect, it } from 'vitest'
import { monthWeeks, vaccinationDays } from './calendar'
import { computeReminders } from './reminders'

describe('monthWeeks', () => {
  it('lays a month out from Monday, including a leap February', () => {
    const weeks = monthWeeks(2028, 1) // 1 February 2028 is a Tuesday
    expect(weeks[0]).toEqual([null, '2028-02-01', '2028-02-02', '2028-02-03', '2028-02-04', '2028-02-05', '2028-02-06'])
    expect(weeks.flat().filter(Boolean)).toHaveLength(29)
    expect(weeks.every((w) => w.length === 7)).toBe(true)
  })
})

describe('vaccinationDays', () => {
  it('shows recorded doses and entered due dates, not a due date already covered', () => {
    const dose = (record_id: string, given_on: string, next_due_on: string | null) =>
      ({ record_id, animal_id: 'a', vaccine_name: 'FMD', given_on, next_due_on })
    const all = [dose('1', '2026-01-05', '2026-07-05'), dose('2', '2026-07-01', '2027-01-01')]
    const days = vaccinationDays(all, computeReminders(all, [], '2026-07-02'))
    expect([...days.keys()].sort()).toEqual(['2026-01-05', '2026-07-01', '2027-01-01'])
    expect(days.get('2027-01-01')).toEqual([{ animal_id: 'a', vaccine: 'FMD', kind: 'due' }])
  })
})
