import { describe, expect, it } from 'vitest'
import { toCsv } from './adminCsv'

describe('toCsv', () => {
  it('quotes every value and keeps a formula as text', () => {
    expect(toCsv(['a', 'b'], [['say "hi"', '=1+1']])).toBe('"a","b"\r\n"say ""hi""","\'=1+1"')
  })
})
