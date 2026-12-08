import { db as defaultDb, ensureDbOpen, type PashuMitraDB } from '../offline/db'
import { generateUuid, type PhotoRecord } from '../offline/types'

export const MAX_PHOTO_BYTES = 3 * 1024 * 1024

export class PhotoError extends Error {
  readonly code: 'noAnimal' | 'noConsent' | 'notImage' | 'tooBig'
  constructor(code: PhotoError['code']) {
    super(code)
    this.code = code
  }
}

/** Reference photos live only in this phone's storage. Nothing here queues a sync. */
export function createPhotoService(database: PashuMitraDB = defaultDb) {
  return {
    async add(animalId: string, image: Blob, consentGiven: boolean, embedding: number[] | null = null): Promise<PhotoRecord> {
      if (!animalId) throw new PhotoError('noAnimal')
      if (!consentGiven) throw new PhotoError('noConsent')
      if (!image.type.startsWith('image/')) throw new PhotoError('notImage')
      if (image.size > MAX_PHOTO_BYTES) throw new PhotoError('tooBig')
      await ensureDbOpen(database)
      const rec: PhotoRecord = {
        photo_id: generateUuid(),
        animal_id: animalId,
        image,
        consent_given: true,
        embedding,
        created_at: new Date().toISOString(),
      }
      await database.photos.put(rec)
      return rec
    },
    async references(): Promise<Array<{ animal_id: string; vector: number[] }>> {
      await ensureDbOpen(database)
      const all = await database.photos.toArray()
      return all.flatMap((p) => (p.embedding ? [{ animal_id: p.animal_id, vector: p.embedding }] : []))
    },
    async count(animalId: string): Promise<number> {
      await ensureDbOpen(database)
      return database.photos.where('animal_id').equals(animalId).count()
    },
    async removeAll(animalId: string): Promise<void> {
      await ensureDbOpen(database)
      await database.photos.where('animal_id').equals(animalId).delete()
    },
  }
}

export const photoService = createPhotoService()
