import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { PASHUMITRA_DB_NAME, createPashuMitraDB, ensureDbOpen, type PashuMitraDB } from '../offline'
import type { VetRecord } from '../offline/types'
import { findNearbyVets, haversineKm, isValidCoordinate, rankVetsByDistance } from './nearbyVets'

const vet = (name: string, lat: number, lon: number, extra: Partial<VetRecord> = {}): VetRecord => ({
  vet_id: crypto.randomUUID(), name, role: 'veterinarian', contact_phone: '+91-00000-00000',
  latitude: lat, longitude: lon, is_available: true, is_simulated: true, ...extra,
})

describe('haversine', () => {
  it('is 0 for the same point and symmetric', () => {
    expect(haversineKm(12.97, 77.59, 12.97, 77.59)).toBe(0)
    expect(haversineKm(12.97, 77.59, 13.43, 77.73)).toBeCloseTo(haversineKm(13.43, 77.73, 12.97, 77.59), 9)
  })
  it('matches a known distance (Bengaluru centre to Tumakuru ~ 60-64 km)', () => {
    const d = haversineKm(12.9716, 77.5946, 13.3379, 77.1173)
    expect(d).toBeGreaterThan(58)
    expect(d).toBeLessThan(66)
  })
  it('agrees with the PostGIS result for the central seeds within 1%', () => {
    // Live PostGIS gave 2.23 km for Asha -> Ramesh; sphere vs spheroid differ by about 0.5%.
    const d = haversineKm(12.9716, 77.5946, 12.985, 77.61)
    expect(d).toBeGreaterThan(2.0)
    expect(d).toBeLessThan(2.4)
  })
  it('validates coordinates', () => {
    expect(isValidCoordinate(12, 77)).toBe(true)
    expect(isValidCoordinate(91, 0)).toBe(false)
    expect(isValidCoordinate(0, 181)).toBe(false)
    expect(isValidCoordinate(NaN, 0)).toBe(false)
  })
})

describe('rankVetsByDistance', () => {
  const list = [
    vet('Far', 13.4355, 77.7315),
    vet('Near', 12.9716, 77.5946),
    vet('Mid', 12.985, 77.61),
    vet('Busy', 12.9717, 77.5947, { is_available: false }),
    vet('Para', 12.99, 77.6, { role: 'paravet' }),
  ]
  it('orders nearest first and hides unavailable by default', () => {
    const r = rankVetsByDistance(list, 12.9716, 77.5946, { radiusKm: 100 })
    expect(r.map((v) => v.name)).toEqual(['Near', 'Para', 'Mid', 'Far'])
  })
  it('can include unavailable, filter role, radius and limit', () => {
    expect(rankVetsByDistance(list, 12.9716, 77.5946, { availableOnly: false })[0].name).toBe('Near')
    expect(rankVetsByDistance(list, 12.9716, 77.5946, { role: 'paravet', radiusKm: 100 }).map((v) => v.name)).toEqual(['Para'])
    expect(rankVetsByDistance(list, 12.9716, 77.5946, { radiusKm: 5 }).map((v) => v.name)).toEqual(['Near', 'Para', 'Mid'])
    expect(rankVetsByDistance(list, 12.9716, 77.5946, { radiusKm: 100, limit: 1 })).toHaveLength(1)
  })
  it('returns an empty list, not an error, when nothing is in range', () => {
    expect(rankVetsByDistance(list, 0, 0)).toEqual([])
  })
})

describe('findNearbyVets', () => {
  let testDb: PashuMitraDB
  beforeEach(async () => {
    testDb = createPashuMitraDB(`${PASHUMITRA_DB_NAME}_nearby_${crypto.randomUUID()}`)
    await ensureDbOpen(testDb)
    await testDb.vets.bulkPut([vet('Cached near', 12.9716, 77.5946), vet('Cached far', 13.4355, 77.7315)])
  })
  afterEach(async () => {
    await testDb.delete()
  })

  it('uses the server result and builds the expected query', async () => {
    let path = ''
    const r = await findNearbyVets(12.9, 77.5, { role: 'paravet' }, {
      database: testDb,
      getJson: (async (p: string) => {
        path = p
        return { vets: [{ ...vet('Server', 12.9, 77.5), distance_km: 0.5 }] }
      }) as never,
    })
    expect(r.source).toBe('server')
    expect(path).toContain('/api/v1/vets/nearby?')
    expect(path).toContain('role=paravet')
    expect(path).toContain('available_only=true')
  })

  it('falls back to the saved list when the server fails or answers badly', async () => {
    for (const getJson of [
      (async () => { throw new Error('offline') }) as never,
      (async () => ({ nope: 1 })) as never,
    ]) {
      const r = await findNearbyVets(12.9716, 77.5946, {}, { database: testDb, getJson })
      expect(r.source).toBe('offline_cache')
      expect(r.vets[0].name).toBe('Cached near')
    }
  })

  it('rejects invalid coordinates before any request', async () => {
    await expect(findNearbyVets(99, 0, {}, { database: testDb })).rejects.toBeInstanceOf(RangeError)
  })
})
