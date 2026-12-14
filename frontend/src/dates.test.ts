import { describe, expect, it } from 'vitest'
import { localIso } from './dates'

describe('localIso', () => {
  it('uses the phone calendar just after midnight', () => {
    expect(localIso(new Date(2026, 11, 14, 0, 5))).toBe('2026-12-14')
    expect(localIso(new Date(2026, 0, 3, 23, 59))).toBe('2026-01-03')
  })
})
