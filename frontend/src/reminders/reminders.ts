import rulesJson from './reminder-rules.json'

/**
 * Reminder engine (BL-5.10). Pure and deterministic. It does NOT decide what an animal needs:
 * vaccination reminders come only from a due date that a person recorded, and the breeding
 * intervals are unreviewed placeholders (MV-5.3), flagged on every reminder.
 */
export interface ReminderRules {
  rules_version: string
  review_status: string
  due_soon_days: number
  breeding: {
    pregnancy_check_after_insemination_days: number
    expected_calving_after_insemination_days: number
  }
}
export const reminderRules = rulesJson as ReminderRules

export interface VaccinationInput {
  record_id: string
  animal_id: string
  vaccine_name: string
  given_on: string
  next_due_on?: string | null
}
export interface BreedingInput {
  record_id: string
  animal_id: string
  event_type: string
  event_on: string
}

export interface FollowUpInput {
  record_id: string
  animal_id: string
  event_type: string
  follow_up_on?: string | null
  follow_up_done_on?: string | null
}

export type ReminderKind = 'vaccination_due' | 'pregnancy_check' | 'expected_calving' | 'follow_up'
export type ReminderStatus = 'overdue' | 'due_soon' | 'upcoming'

export interface Reminder {
  id: string
  animal_id: string
  kind: ReminderKind
  detail: string
  due_on: string
  status: ReminderStatus
  days_until: number
  /** False until a veterinarian approves the rules (MV-5.3). */
  reviewed: boolean
}

const DAY_MS = 86_400_000
const toDay = (iso: string) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10))

export function addDays(iso: string, days: number): string {
  return new Date(toDay(iso) + days * DAY_MS).toISOString().slice(0, 10)
}

function classify(due: string, today: string, soon: number): { status: ReminderStatus; days: number } {
  const days = Math.round((toDay(due) - toDay(today)) / DAY_MS)
  return { status: days < 0 ? 'overdue' : days <= soon ? 'due_soon' : 'upcoming', days }
}

export function computeReminders(
  vaccinations: VaccinationInput[],
  breedings: BreedingInput[],
  today: string,
  rules: ReminderRules = reminderRules,
  followUps: FollowUpInput[] = [],
): Reminder[] {
  const reviewed = rules.review_status === 'reviewed'
  const out: Reminder[] = []
  const push = (r: Omit<Reminder, 'status' | 'days_until' | 'reviewed'>) => {
    const c = classify(r.due_on, today, rules.due_soon_days)
    out.push({ ...r, status: c.status, days_until: c.days, reviewed })
  }

  for (const v of vaccinations) {
    if (!v.next_due_on) continue
    const name = v.vaccine_name.trim().toLowerCase()
    const doneLater = vaccinations.some(
      (o) =>
        o.animal_id === v.animal_id &&
        o.record_id !== v.record_id &&
        o.vaccine_name.trim().toLowerCase() === name &&
        o.given_on > v.given_on,
    )
    if (!doneLater) {
      push({ id: `vac:${v.record_id}`, animal_id: v.animal_id, kind: 'vaccination_due', detail: v.vaccine_name, due_on: v.next_due_on })
    }
  }

  for (const b of breedings) {
    if (b.event_type !== 'insemination') continue
    const later = breedings.filter((o) => o.animal_id === b.animal_id && o.event_on > b.event_on)
    const calved = later.some((o) => o.event_type === 'calving')
    const confirmed = later.some((o) => o.event_type === 'pregnancy_confirmed' || o.event_type === 'calving')
    const reinseminated = later.some((o) => o.event_type === 'insemination')
    if (calved || reinseminated) continue
    if (!confirmed) {
      push({ id: `preg:${b.record_id}`, animal_id: b.animal_id, kind: 'pregnancy_check', detail: b.event_on, due_on: addDays(b.event_on, rules.breeding.pregnancy_check_after_insemination_days) })
    }
    push({ id: `calv:${b.record_id}`, animal_id: b.animal_id, kind: 'expected_calving', detail: b.event_on, due_on: addDays(b.event_on, rules.breeding.expected_calving_after_insemination_days) })
  }

  // Only dates the farmer chose; nothing here decides when an animal should be checked.
  for (const f of followUps) {
    if (!f.follow_up_on || f.follow_up_done_on) continue
    push({ id: `follow:${f.record_id}`, animal_id: f.animal_id, kind: 'follow_up', detail: f.event_type, due_on: f.follow_up_on })
  }

  return out.sort((a, b) => a.due_on.localeCompare(b.due_on) || a.id.localeCompare(b.id))
}
