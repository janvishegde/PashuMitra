import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { PASHUMITRA_DB_NAME, createPashuMitraDB, ensureDbOpen, type PashuMitraDB } from '../offline/db'
import { MAX_PHOTO_BYTES, createPhotoService } from './photoService'

let d: PashuMitraDB
beforeEach(async () => {
  d = createPashuMitraDB(`${PASHUMITRA_DB_NAME}_ph_${crypto.randomUUID()}`)
  await ensureDbOpen(d)
})
afterEach(async () => { await d.delete() })

const img = (type = 'image/jpeg', size = 10) => new Blob([new Uint8Array(size)], { type })

describe('photoService', () => {
  it('refuses without consent, animal, image type or when too big', async () => {
    const s = createPhotoService(d)
    await expect(s.add('a', img(), false)).rejects.toMatchObject({ code: 'noConsent' })
    await expect(s.add('', img(), true)).rejects.toMatchObject({ code: 'noAnimal' })
    await expect(s.add('a', img('text/plain'), true)).rejects.toMatchObject({ code: 'notImage' })
    await expect(s.add('a', img('image/png', MAX_PHOTO_BYTES + 1), true)).rejects.toMatchObject({ code: 'tooBig' })
    expect(await s.count('a')).toBe(0)
  })
  it('saves with consent, counts per animal, never queues a sync, and can delete', async () => {
    const s = createPhotoService(d)
    await s.add('a', img(), true)
    await s.add('a', img(), true)
    await s.add('b', img(), true)
    expect(await s.count('a')).toBe(2)
    expect(await d.sync_queue.count()).toBe(0)
    await s.removeAll('a')
    expect(await s.count('a')).toBe(0)
    expect(await s.count('b')).toBe(1)
  })
})
