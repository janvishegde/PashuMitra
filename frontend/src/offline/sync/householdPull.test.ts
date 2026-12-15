import { beforeEach, describe, expect, it, vi } from 'vitest'
import { pullMyHouseholds, resetHouseholdPullThrottle } from './householdPull'

const ok = (applied: number) => ({ outcome: 'updated' as const, applied, skippedUnsent: 0 })
beforeEach(() => resetHouseholdPullThrottle())

describe('pullMyHouseholds', () => {
  it('does nothing when signed out', async () => {
    const list = vi.fn()
    expect(await pullMyHouseholds({ getToken: () => null, listHouseholds: list })).toMatchObject({ ran: false })
    expect(list).not.toHaveBeenCalled()
  })
  it('pulls each household and totals what changed', async () => {
    const pull = vi.fn(async (id: string) => ok(id === 'a' ? 2 : 3))
    const r = await pullMyHouseholds({
      getToken: () => 't', listHouseholds: async () => [{ household_id: 'a' }, { household_id: 'b' }], pull, adopt: async () => {},
    })
    expect(r).toEqual({ ran: true, applied: 5, failed: 0 })
    expect(pull).toHaveBeenCalledTimes(2)
  })
  it('counts failures and keeps going', async () => {
    const pull = vi.fn(async (id: string) => (id === 'a' ? { outcome: 'failed' as const, applied: 0, skippedUnsent: 0 } : ok(1)))
    const r = await pullMyHouseholds({
      getToken: () => 't', listHouseholds: async () => [{ household_id: 'a' }, { household_id: 'b' }], pull, adopt: async () => {},
    })
    expect(r).toEqual({ ran: true, applied: 1, failed: 1 })
  })
  it('never throws when listing households fails', async () => {
    const r = await pullMyHouseholds({ getToken: () => 't', listHouseholds: async () => { throw new Error('offline') } })
    expect(r).toEqual({ ran: true, applied: 0, failed: 1 })
  })
  it('is throttled between runs', async () => {
    let clock = 1_000_000
    const deps = { getToken: () => 't', listHouseholds: async () => [], adopt: async () => {}, now: () => clock, minGapMs: 60_000 }
    expect((await pullMyHouseholds(deps)).ran).toBe(true)
    clock += 30_000
    expect((await pullMyHouseholds(deps)).ran).toBe(false)
    clock += 31_000
    expect((await pullMyHouseholds(deps)).ran).toBe(true)
  })
})
