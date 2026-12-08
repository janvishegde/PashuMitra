import { describe, expect, it } from 'vitest'
import { buildCaseSummary } from './caseSummary'

const animal = { animal_id: 'a', household_id: 'h', species: 'cattle', name_or_label: 'Gauri', gov_tag_id: 'KA1', created_at: 'x', updated_at: 'x' }
const c = { case_id: 'c', animal_id: 'a', status: 'open', farmer_observations: 'Cannot stand', family_approval_status: 'pending', triage_urgency: 'urgent', created_at: 'x', updated_at: 'x' }
const loc = { lat: 12.97123, lon: 77.59456 }

describe('buildCaseSummary', () => {
  it('omits location unless shared', () => {
    const s = buildCaseSummary(animal, c, loc, false)
    expect(s.includesLocation).toBe(false)
    expect(s.lines.join('\n')).not.toContain('12.97')
    expect(s.lines).toContain('Location: not shared')
  })
  it('includes location when shared and states it is not a diagnosis', () => {
    const s = buildCaseSummary(animal, c, loc, true)
    expect(s.lines.join('\n')).toContain('Location: 12.9712, 77.5946')
    expect(s.lines.at(-1)).toMatch(/not a diagnosis/)
    expect(s.lines).toContain('Ear tag: KA1')
  })
  it('does not share when no location is known', () => {
    expect(buildCaseSummary(animal, c, null, true).includesLocation).toBe(false)
  })
})
