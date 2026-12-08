import { describe, expect, it } from 'vitest'
import { buildTriageMetadata, evaluateTriage, summariseObservations, triageRules, type Answer } from './triage'

const allNo = (): Record<string, Answer> =>
  Object.fromEntries(triageRules.questions.map((q) => [q.id, 'no' as Answer]))

describe('triage rules file', () => {
  it('is marked unreviewed and result.reviewed is false', () => {
    expect(triageRules.review_status).toBe('unreviewed')
    expect(evaluateTriage(allNo()).reviewed).toBe(false)
  })
  it('has English and Kannada text for every question and message', () => {
    for (const q of triageRules.questions) {
      expect(q.text.length).toBeGreaterThan(5)
      expect(q.text_kn.length).toBeGreaterThan(3)
    }
    for (const m of Object.values(triageRules.messages)) {
      expect(m.en).not.toBe('')
      expect(m.kn).not.toBe('')
    }
  })
  it('contains no diagnosis, medicine or dosage wording', () => {
    const text = JSON.stringify(triageRules).toLowerCase()
    for (const bad of ['diagnos', 'prescri', 'dose', 'dosage', ' mg', ' ml', 'tablet', 'injection', 'antibiotic', 'you have', 'probably has', 'disease']) {
      expect(text).not.toContain(bad)
    }
  })
})

describe('evaluateTriage', () => {
  it('every urgent question answered yes escalates to urgent', () => {
    for (const q of triageRules.questions.filter((x) => x.level === 'urgent')) {
      const r = evaluateTriage({ ...allNo(), [q.id]: 'yes' })
      expect(r.urgency, q.id).toBe('urgent')
      expect(r.matched_question_ids).toContain(q.id)
    }
  })
  it('urgent yes escalates even when other questions are unanswered', () => {
    expect(evaluateTriage({ cannot_stand: 'yes' }).urgency).toBe('urgent')
  })
  it('unanswered questions give incomplete, never monitor', () => {
    const r = evaluateTriage({ cannot_stand: 'no' })
    expect(r.urgency).toBe('incomplete')
    expect(r.unanswered_ids.length).toBe(triageRules.questions.length - 1)
    expect(evaluateTriage({}).urgency).toBe('incomplete')
  })
  it('"unsure" on an urgent question is never treated as no (urgent questions escalate)', () => {
    const r = evaluateTriage({ ...allNo(), hard_breathing: 'unsure' })
    expect(r.urgency).toBe('urgent')
    expect(r.matched_question_ids).toContain('hard_breathing')
  })
  it('"unsure" on a non-urgent question gives see_vet_soon', () => {
    expect(evaluateTriage({ ...allNo(), limping: 'unsure' }).urgency).toBe('see_vet_soon')
  })
  it('a "soon" sign gives see_vet_soon', () => {
    expect(evaluateTriage({ ...allNo(), limping: 'yes' }).urgency).toBe('see_vet_soon')
  })
  it('monitor only when everything is answered no, and still says a vet is the authority', () => {
    const r = evaluateTriage(allNo())
    expect(r.urgency).toBe('monitor')
    expect(r.message.en).toMatch(/does not replace a vet/)
  })
  it('urgent message tells the farmer to call a vet and give no medicine', () => {
    const m = evaluateTriage({ cannot_stand: 'yes' }).message.en
    expect(m).toMatch(/Call a vet now/)
    expect(m).toMatch(/Do not give any medicine/)
  })
})

describe('case payloads', () => {
  it('metadata has no diagnosis fields and records the rule version', () => {
    const answers = { ...allNo(), limping: 'yes' as Answer }
    const meta = buildTriageMetadata(evaluateTriage(answers), answers)
    expect(Object.keys(meta).sort()).toEqual([
      'answers', 'evaluated_at', 'kind', 'matched_question_ids', 'rules_reviewed', 'rules_version', 'urgency',
    ])
    expect(meta.rules_reviewed).toBe(false)
  })
  it('observation summary is non-empty in both cases', () => {
    expect(summariseObservations(evaluateTriage({ ...allNo(), limping: 'yes' }))).toMatch(/limping/)
    expect(summariseObservations(evaluateTriage(allNo()))).toMatch(/no warning signs/)
  })
})
