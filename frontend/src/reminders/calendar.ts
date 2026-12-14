import type { Reminder } from './reminders'

export interface GivenDose {
  animal_id: string
  vaccine_name: string
  given_on: string
}

export interface CalendarEntry {
  animal_id: string
  vaccine: string
  kind: 'due' | 'given'
}

/** A month as weeks of YYYY-MM-DD, Monday first; null outside the month. `month` is 0-11. */
export function monthWeeks(year: number, month: number): (string | null)[][] {
  const pad = (n: number) => String(n).padStart(2, '0')
  const lead = (new Date(Date.UTC(year, month, 1)).getUTCDay() + 6) % 7
  const length = new Date(Date.UTC(year, month + 1, 0)).getUTCDate()
  const cells: (string | null)[] = Array<null>(lead).fill(null)
  for (let d = 1; d <= length; d++) cells.push(`${year}-${pad(month + 1)}-${pad(d)}`)
  while (cells.length % 7) cells.push(null)
  return Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7))
}

/** Vaccinations by day: doses the farmer recorded as given, and the due dates they entered.
 * A due date already covered by a later dose is left out (computeReminders decides that). */
export function vaccinationDays(given: GivenDose[], reminders: Reminder[]): Map<string, CalendarEntry[]> {
  const days = new Map<string, CalendarEntry[]>()
  const add = (day: string, entry: CalendarEntry) => days.set(day, [...(days.get(day) ?? []), entry])
  for (const r of reminders) {
    if (r.kind === 'vaccination_due') add(r.due_on, { animal_id: r.animal_id, vaccine: r.detail, kind: 'due' })
  }
  for (const g of given) add(g.given_on, { animal_id: g.animal_id, vaccine: g.vaccine_name, kind: 'given' })
  return days
}
