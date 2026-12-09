import { authStore } from '../auth/authStore'
import { API_BASE_URL } from '../config'
import { db as defaultDb, ensureDbOpen, type PashuMitraDB } from '../offline/db'
import type { PhotoRecord } from '../offline/types'

/**
 * Backs up consented photos to the server, one request each, raw bytes. Only photos the owner
 * agreed to keep are sent, and only while the household's photo_backup consent is on (the
 * server checks it and refuses otherwise). Photos are not queued; this is a separate, explicit
 * action so a photo is never sent by surprise.
 */
export type UploadStop = 'needsConsent' | 'signedOut' | 'forbidden' | 'offline' | 'animalNotSynced'

export interface UploadResult {
  uploaded: number
  /** Refused for good (wrong type, too big, id clash). Will not be retried. */
  rejected: number
  /** Still waiting: retry later. */
  remaining: number
  stoppedBecause?: UploadStop
}

export const MAX_UPLOADS_PER_RUN = 20
const PERMANENT = new Set([409, 413, 415, 422])

export async function uploadPendingPhotos(
  options: {
    database?: PashuMitraDB
    fetchFn?: typeof fetch
    token?: string | null
    baseUrl?: string
  } = {},
): Promise<UploadResult> {
  const database = options.database ?? defaultDb
  const fetchFn = options.fetchFn ?? ((...a: Parameters<typeof fetch>) => fetch(...a))
  const token = options.token === undefined ? authStore.getToken() : options.token
  const base = options.baseUrl ?? API_BASE_URL
  await ensureDbOpen(database)

  const waiting = (await database.photos.toArray()).filter(
    (p) => p.consent_given && !p.uploaded_at && !p.upload_error,
  )
  const result: UploadResult = { uploaded: 0, rejected: 0, remaining: waiting.length }
  if (!token) return { ...result, stoppedBecause: 'signedOut' }

  for (const photo of waiting.slice(0, MAX_UPLOADS_PER_RUN)) {
    let res: Response
    try {
      res = await fetchFn(
        `${base}/api/v1/photos/${photo.photo_id}?animal_id=${encodeURIComponent(photo.animal_id)}`,
        {
          method: 'PUT',
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': photo.image.type || 'image/jpeg' },
          body: photo.image,
        },
      )
    } catch {
      return { ...result, stoppedBecause: 'offline' }
    }
    if (res.status === 200 || res.status === 201) {
      await database.photos.update(photo.photo_id, { uploaded_at: new Date().toISOString() })
      result.uploaded += 1
      result.remaining -= 1
      continue
    }
    if (res.status === 401) return { ...result, stoppedBecause: 'signedOut' }
    if (res.status === 403) {
      const text = await res.text().catch(() => '')
      return { ...result, stoppedBecause: text.includes('NO_CONSENT') ? 'needsConsent' : 'forbidden' }
    }
    if (res.status === 404) return { ...result, stoppedBecause: 'animalNotSynced' }
    if (PERMANENT.has(res.status)) {
      await database.photos.update(photo.photo_id, { upload_error: `http_${res.status}` })
      result.rejected += 1
      result.remaining -= 1
      continue
    }
    return { ...result, stoppedBecause: 'offline' } // 5xx, 429 and anything unknown: try later
  }
  return result
}

/** Owner withdrew photo backup: the server deleted its copies, so forget what was uploaded. */
export async function forgetUploads(database: PashuMitraDB = defaultDb): Promise<void> {
  await ensureDbOpen(database)
  await database.photos.toCollection().modify((p: PhotoRecord) => {
    p.uploaded_at = null
  })
}

export async function pendingUploadCount(database: PashuMitraDB = defaultDb): Promise<number> {
  await ensureDbOpen(database)
  return (await database.photos.toArray()).filter(
    (p) => p.consent_given && !p.uploaded_at && !p.upload_error,
  ).length
}
