import { createApiClient } from '../services/apiClient'
import { db, ensureDbOpen, type PashuMitraDB } from '../offline/db'
import type { VetRecord } from '../offline/types'

export interface NearbyVet extends VetRecord {
  distance_km: number
}

export interface NearbyOptions {
  radiusKm?: number
  role?: 'veterinarian' | 'paravet'
  availableOnly?: boolean
  limit?: number
}

export interface NearbyResult {
  vets: NearbyVet[]
  /** `server` = live PostGIS ranking; `offline_cache` = approximate, from the phone's saved list. */
  source: 'server' | 'offline_cache'
}

const EARTH_RADIUS_KM = 6371.0088

export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const rad = (d: number) => (d * Math.PI) / 180
  const dLat = rad(lat2 - lat1)
  const dLon = rad(lon2 - lon1)
  const a =
    Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLon / 2) ** 2
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(a)))
}

export function isValidCoordinate(lat: number, lon: number): boolean {
  return Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180
}

/** Pure ranking used for the offline fallback; mirrors the server filters. */
export function rankVetsByDistance(
  vets: VetRecord[],
  lat: number,
  lon: number,
  { radiusKm = 50, role, availableOnly = true, limit = 10 }: NearbyOptions = {},
): NearbyVet[] {
  return vets
    .filter((v) => (!availableOnly || v.is_available) && (!role || v.role === role))
    .map((v) => ({
      ...v,
      distance_km: Math.round(haversineKm(lat, lon, v.latitude, v.longitude) * 100) / 100,
    }))
    .filter((v) => v.distance_km <= radiusKm)
    .sort((a, b) => a.distance_km - b.distance_km || a.name.localeCompare(b.name))
    .slice(0, limit)
}

export interface FindNearbyDeps {
  database?: PashuMitraDB
  getJson?: <T>(path: string) => Promise<T>
}

/**
 * Tries the server (accurate PostGIS ranking); on any failure falls back to the
 * saved vet list. The caller's coordinates are used for this request only and
 * are never stored.
 */
export async function findNearbyVets(
  lat: number,
  lon: number,
  options: NearbyOptions = {},
  deps: FindNearbyDeps = {},
): Promise<NearbyResult> {
  if (!isValidCoordinate(lat, lon)) throw new RangeError('Invalid coordinates.')
  const { radiusKm = 50, role, availableOnly = true, limit = 10 } = options
  const getJson = deps.getJson ?? (<T>(path: string) => createApiClient().getJson<T>(path))

  try {
    const query = new URLSearchParams({
      lat: String(lat),
      lon: String(lon),
      radius_km: String(radiusKm),
      available_only: String(availableOnly),
      limit: String(limit),
    })
    if (role) query.set('role', role)
    const body = await getJson<{ vets?: NearbyVet[] }>(`/api/v1/vets/nearby?${query}`)
    if (Array.isArray(body.vets)) return { vets: body.vets, source: 'server' }
  } catch {
    /* fall through to the offline cache */
  }

  const opened = await ensureDbOpen(deps.database ?? db)
  const cached = await opened.vets.toArray()
  return { vets: rankVetsByDistance(cached, lat, lon, options), source: 'offline_cache' }
}
