import { describe, expect, it } from 'vitest'
import { DISMISS_DAYS, dismissUntil, isUrgentOpen, readDismissed, shouldShowOffers, type PanelContext } from './offersLogic'

const base: PanelContext = { inHousehold: true, openCase: false, voiceActive: false, dismissedUntil: null, now: 1_000 }

describe('shouldShowOffers', () => {
  it('shows for someone in a household when nothing else needs attention', () => {
    expect(shouldShowOffers(base)).toBe(true)
  })
  it('never shows to someone outside a household', () => {
    expect(shouldShowOffers({ ...base, inHousehold: false })).toBe(false)
  })
  it('never shows while an animal has an open urgent case', () => {
    expect(shouldShowOffers({ ...base, openCase: true })).toBe(false)
  })
  it('never shows while the microphone is listening', () => {
    expect(shouldShowOffers({ ...base, voiceActive: true })).toBe(false)
  })
  it('stays away for seven days after a dismissal, then returns', () => {
    const until = dismissUntil(1_000)
    expect(until - 1_000).toBe(DISMISS_DAYS * 24 * 60 * 60 * 1000)
    expect(shouldShowOffers({ ...base, dismissedUntil: until, now: until - 1 })).toBe(false)
    expect(shouldShowOffers({ ...base, dismissedUntil: until, now: until })).toBe(true)
  })
})

describe('readDismissed', () => {
  it('reads a stored time and ignores junk or a blocked store', () => {
    expect(readDismissed({ getItem: () => '123' })).toBe(123)
    expect(readDismissed({ getItem: () => 'soon' })).toBeNull()
    expect(readDismissed({ getItem: () => null })).toBeNull()
    expect(readDismissed({ getItem: () => { throw new Error('blocked') } })).toBeNull()
  })
})

describe('isUrgentOpen', () => {
  it('counts only an urgent case that is still open', () => {
    expect(isUrgentOpen({ status: 'open', triage_urgency: 'urgent' })).toBe(true)
    expect(isUrgentOpen({ status: 'closed', triage_urgency: 'urgent' })).toBe(false)
    expect(isUrgentOpen({ status: 'open', triage_urgency: 'see_vet_soon' })).toBe(false)
  })
})
