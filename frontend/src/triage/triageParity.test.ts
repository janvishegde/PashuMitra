import fixtureFile from '../../../shared/triage-fixtures.json'
import { describe, expect, it } from 'vitest'
import { evaluateTriage, type Answer } from './triage'

interface Fixture {
  name: string
  answers: Record<string, Answer>
  expected_urgency: string
  expected_matched: string[]
}
const fixtures = (fixtureFile as { cases: Fixture[] }).cases

describe('shared triage fixtures (same file as the backend tests)', () => {
  it.each(fixtures)('$name', (c) => {
    const out = evaluateTriage(c.answers)
    expect(out.urgency).toBe(c.expected_urgency)
    expect([...out.matched_question_ids].sort()).toEqual(c.expected_matched)
  })
})
