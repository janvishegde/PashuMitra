import { describe, expect, it } from 'vitest'
import { ageOf, birthDateFromAge } from './age'
import { AnimalFormError, EMPTY_DETAILS, detailsInput } from './animalService'
import type { AnimalRecord } from '../offline/types'

const today = new Date(2026, 11, 14)
const animal = { birth_date: '2022-03-01', breed: 'Hallikar', sex: 'female' } as AnimalRecord

describe('age', () => {
  it('works out a birth month from an age and back', () => {
    expect(birthDateFromAge(18, today)).toBe('2025-06-01')
    expect(ageOf('2025-06-01', today)).toEqual({ years: 1, months: 6 })
    expect(ageOf(null, today)).toBeNull()
  })

  it('leaves the stored date alone when the age was not touched', () => {
    const typed = { ...EMPTY_DETAILS, years: '4', months: '9' }
    expect(detailsInput(typed, animal, today).birth_date).toBe('2022-03-01')
  })

  it('records no date when no age is given', () => {
    expect(detailsInput(EMPTY_DETAILS, undefined, today)).toEqual({
      breed: null,
      sex: null,
      birth_date: null,
    })
  })

  it.each([{ years: '-1' }, { years: '41' }, { months: '1.5' }])('refuses %o', (age) => {
    expect(() => detailsInput({ ...EMPTY_DETAILS, ...age }, undefined, today)).toThrow(AnimalFormError)
  })
})
