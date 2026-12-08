import { describe, expect, it } from 'vitest'
import { layoutVets } from './mapLayout'

const user = { lat: 12.97, lon: 77.59 }
describe('layoutVets', () => {
  it('puts a northern vet above and an eastern vet right of the centre', () => {
    const [n, e] = layoutVets(user, [
      { vet_id: 'n', name: 'N', latitude: 13.07, longitude: 77.59 },
      { vet_id: 'e', name: 'E', latitude: 12.97, longitude: 77.69 },
    ])
    expect(n.y).toBeLessThan(150)
    expect(Math.abs(n.x - 150)).toBeLessThan(1)
    expect(e.x).toBeGreaterThan(150)
    expect(Math.abs(e.y - 150)).toBeLessThan(1)
  })
  it('keeps points inside the square and handles a vet at the user position', () => {
    const pts = layoutVets(user, [{ vet_id: 'a', name: 'A', latitude: 12.97, longitude: 77.59 }])
    expect(pts[0]).toMatchObject({ x: 150, y: 150 })
    expect(layoutVets(user, [])).toEqual([])
  })
})
