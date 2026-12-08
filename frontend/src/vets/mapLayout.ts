import { haversineKm } from './nearbyVets'

export interface MapPoint { id: string; label: string; x: number; y: number; distanceKm: number }

/**
 * Lays vets out around the user on a plain square (no map tiles, so it works offline).
 * North is up. Distances are scaled so the farthest vet sits near the edge. This is a
 * schematic, not a street map: it shows direction and relative distance only.
 */
export function layoutVets(
  user: { lat: number; lon: number },
  vets: ReadonlyArray<{ vet_id: string; name: string; latitude: number; longitude: number }>,
  size = 300,
): MapPoint[] {
  const half = size / 2
  const rows = vets.map((v) => {
    const dx = (v.longitude - user.lon) * Math.cos((user.lat * Math.PI) / 180)
    const dy = v.latitude - user.lat
    return { v, dx, dy, km: haversineKm(user.lat, user.lon, v.latitude, v.longitude) }
  })
  const maxMag = Math.max(1e-9, ...rows.map((r) => Math.hypot(r.dx, r.dy)))
  const scale = (half * 0.85) / maxMag
  return rows.map((r) => ({
    id: r.v.vet_id,
    label: r.v.name,
    x: half + r.dx * scale,
    y: half - r.dy * scale,
    distanceKm: r.km,
  }))
}
