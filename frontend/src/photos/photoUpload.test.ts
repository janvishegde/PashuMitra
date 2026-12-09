import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { PASHUMITRA_DB_NAME, createPashuMitraDB, ensureDbOpen, type PashuMitraDB } from '../offline/db'
import { forgetUploads, pendingUploadCount, uploadPendingPhotos } from './photoUpload'

let d: PashuMitraDB
beforeEach(async () => {
  d = createPashuMitraDB(`${PASHUMITRA_DB_NAME}_pu_${crypto.randomUUID()}`)
  await ensureDbOpen(d)
})
afterEach(async () => { await d.delete() })

const photo = (id: string, over: Record<string, unknown> = {}) => ({
  photo_id: id, animal_id: 'a1', image: new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: 'image/jpeg' }),
  consent_given: true, embedding: null, created_at: `2026-12-09T10:00:0${id.slice(-1)}Z`, ...over,
})
const reply = (status: number, text = '') => (async () => new Response(text, { status })) as unknown as typeof fetch
const opts = (fetchFn: typeof fetch, token: string | null = 't') => ({ database: d, fetchFn, token, baseUrl: 'http://x' })

describe('uploadPendingPhotos', () => {
  it('uploads waiting photos with the token and marks them uploaded', async () => {
    await d.photos.bulkPut([photo('p1'), photo('p2')])
    const calls: Array<{ url: string; auth: string; method: string }> = []
    const f = (async (url: string, init: RequestInit) => {
      calls.push({ url, auth: (init.headers as Record<string, string>).Authorization, method: String(init.method) })
      return new Response('{}', { status: 201 })
    }) as unknown as typeof fetch
    const r = await uploadPendingPhotos(opts(f))
    expect(r).toMatchObject({ uploaded: 2, rejected: 0, remaining: 0 })
    expect(calls[0]).toMatchObject({ method: 'PUT', auth: 'Bearer t' })
    expect(calls[0].url).toBe('http://x/api/v1/photos/p1?animal_id=a1')
    expect((await d.photos.get('p1'))?.uploaded_at).toBeTruthy()
    expect(await pendingUploadCount(d)).toBe(0)
  })
  it('sends nothing for photos without the owner’s consent or already uploaded', async () => {
    await d.photos.bulkPut([photo('p1', { consent_given: false }), photo('p2', { uploaded_at: 'x' })])
    let called = 0
    const f = (async () => { called += 1; return new Response('', { status: 201 }) }) as unknown as typeof fetch
    const r = await uploadPendingPhotos(opts(f))
    expect(called).toBe(0)
    expect(r.remaining).toBe(0)
  })
  it('does nothing when signed out', async () => {
    await d.photos.put(photo('p1'))
    const r = await uploadPendingPhotos(opts(reply(201), null))
    expect(r).toMatchObject({ uploaded: 0, remaining: 1, stoppedBecause: 'signedOut' })
  })
  it('stops and keeps photos when the household has not turned on backup', async () => {
    await d.photos.bulkPut([photo('p1'), photo('p2')])
    const r = await uploadPendingPhotos(opts(reply(403, 'NO_CONSENT: photo backup is not allowed.')))
    expect(r).toMatchObject({ uploaded: 0, remaining: 2, stoppedBecause: 'needsConsent' })
    expect((await d.photos.get('p1'))?.uploaded_at).toBeUndefined()
  })
  it('keeps photos for later when offline, on server errors, or when the animal is not synced yet', async () => {
    await d.photos.put(photo('p1'))
    const boom = (async () => { throw new TypeError('offline') }) as unknown as typeof fetch
    expect((await uploadPendingPhotos(opts(boom))).stoppedBecause).toBe('offline')
    expect((await uploadPendingPhotos(opts(reply(503)))).stoppedBecause).toBe('offline')
    expect((await uploadPendingPhotos(opts(reply(404)))).stoppedBecause).toBe('animalNotSynced')
    expect(await pendingUploadCount(d)).toBe(1)
  })
  it('marks permanently refused photos and never retries them', async () => {
    await d.photos.bulkPut([photo('p1'), photo('p2')])
    const r = await uploadPendingPhotos(opts(reply(415)))
    expect(r).toMatchObject({ rejected: 2, remaining: 0 })
    expect((await d.photos.get('p1'))?.upload_error).toBe('http_415')
    expect(await pendingUploadCount(d)).toBe(0)
  })
  it('keeps going after a rejected photo and uploads the rest', async () => {
    await d.photos.bulkPut([photo('p1'), photo('p2')])
    let n = 0
    const f = (async () => new Response('', { status: ++n === 1 ? 415 : 201 })) as unknown as typeof fetch
    expect(await uploadPendingPhotos(opts(f))).toMatchObject({ uploaded: 1, rejected: 1, remaining: 0 })
  })
  it('forgetUploads makes uploaded photos eligible again after consent was withdrawn', async () => {
    await d.photos.put(photo('p1', { uploaded_at: '2026-12-09T10:00:00Z' }))
    expect(await pendingUploadCount(d)).toBe(0)
    await forgetUploads(d)
    expect(await pendingUploadCount(d)).toBe(1)
  })
})
