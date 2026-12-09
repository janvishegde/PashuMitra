import rulesJson from './triage-rules.json'

/**
 * Deterministic warning-sign checklist (BL-5.1/5.4). It never names a disease,
 * never suggests a medicine or dose, and never says an animal is "fine":
 * the best outcome is "monitor", with a reminder that a vet is the authority.
 */

export type Answer = 'yes' | 'no' | 'unsure'
export type Urgency = 'urgent' | 'see_vet_soon' | 'monitor' | 'incomplete'
export type QuestionLevel = 'urgent' | 'soon'

export interface TriageQuestion {
  id: string
  text: string
  text_kn: string
  text_hi: string
  level: QuestionLevel
}

export interface TriageRules {
  rules_version: string
  review_status: string
  review_note: string
  questions: TriageQuestion[]
  messages: Record<Urgency, { en: string; kn: string; hi: string }>
}

export interface TriageResult {
  urgency: Urgency
  matched_question_ids: string[]
  unanswered_ids: string[]
  message: { en: string; kn: string; hi: string }
  rules_version: string
  /** True only after veterinary sign-off (MV-5.1). Callers must show a notice while false. */
  reviewed: boolean
}

export const triageRules = rulesJson as TriageRules

export function evaluateTriage(
  answers: Readonly<Record<string, Answer | undefined>>,
  rules: TriageRules = triageRules,
): TriageResult {
  const matched: string[] = []
  const unanswered: string[] = []
  let urgentHit = false
  let soonHit = false

  for (const q of rules.questions) {
    const a = answers[q.id]
    if (a === undefined) {
      unanswered.push(q.id)
    } else if (a === 'yes') {
      matched.push(q.id)
      if (q.level === 'urgent') urgentHit = true
      else soonHit = true
    } else if (a === 'unsure') {
      // "Cannot check" is treated as a warning, never as "no". For urgent signs
      // we err on the side of calling a vet: a needless call costs far less than a missed one.
      matched.push(q.id)
      if (q.level === 'urgent') urgentHit = true
      else soonHit = true
    }
  }

  // A confirmed or uncheckable urgent sign escalates immediately, even with unanswered questions.
  let urgency: Urgency
  if (urgentHit) urgency = 'urgent'
  else if (unanswered.length > 0) urgency = 'incomplete'
  else if (soonHit) urgency = 'see_vet_soon'
  else urgency = 'monitor'

  return {
    urgency,
    matched_question_ids: matched,
    unanswered_ids: unanswered,
    message: rules.messages[urgency],
    rules_version: rules.rules_version,
    reviewed: rules.review_status === 'reviewed',
  }
}

/** Payload for `Case.triage_metadata` (BL-5.3). Contains no diagnosis fields. */
export function buildTriageMetadata(
  result: TriageResult,
  answers: Readonly<Record<string, Answer | undefined>>,
) {
  return {
    kind: 'warning_sign_checklist',
    urgency: result.urgency,
    matched_question_ids: result.matched_question_ids,
    answers: Object.fromEntries(Object.entries(answers).filter(([, v]) => v !== undefined)),
    rules_version: result.rules_version,
    rules_reviewed: result.reviewed,
    evaluated_at: new Date().toISOString(),
  }
}

export function summariseObservations(
  result: TriageResult,
  rules: TriageRules = triageRules,
): string {
  const lines = rules.questions
    .filter((q) => result.matched_question_ids.includes(q.id))
    .map((q) => q.text)
  return lines.length > 0 ? `Farmer reported: ${lines.join(' ')}` : 'Farmer reported no warning signs.'
}
