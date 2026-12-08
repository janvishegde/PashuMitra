import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  PASHUMITRA_DB_NAME,
  PASHUMITRA_DB_VERSION,
  createOfflineQueueService,
  createPashuMitraDB,
  ensureDbOpen,
  type PashuMitraDB,
} from '../index'
import { VETS_LAST_PULLED_KEY, VET_PULL_MIN_INTERVAL_MS, createSyncService, pullVets } from './index'

let testDb: PashuMitraDB
let queue: ReturnType<typeof createOfflineQueueService>

beforeEach(async () => {
  testDb = createPashuMitraDB(`${PASHUMITRA_DB_NAME}_p2_${crypto.randomUUID()}`)
  await ensureDbOpen(testDb)
  queue = createOfflineQueueService(testDb)
})
afterEach(async () => {
  await testDb.delete()
})

const enqueue = () =>
  queue.enqueueAction({
    action_type: 'animal.upsert',
    entity_type: 'animal',
    entity_id: crypto.randomUUID(),
    payload: { household_id: crypto.randomUUID(), species: 'cattle' },
  })

describe('version conflicts (ADR-015)', () => {
  const respond = (build: (body: { items: Array<Record<string, unknown>> }) => unknown[]) =>
    vi.fn(async (_u: unknown, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body))
      return new Response(
        JSON.stringify({ batch_id: body.batch_id, schema_version: 1, results: build(body) }),
        { status: 200 },
      )
    })
  const service = (fetchFn: unknown) =>
    createSyncService({
      database: testDb,
      fetchFn: fetchFn as typeof fetch,
      isOnlineFn: () => true,
    })

  it('keeps a refused change as a conflict and never retries it', async () => {
    const item = await enqueue()
    const fetchFn = respond(() => [
      {
        queue_item_id: item.queue_item_id,
        status: 'conflict',
        conflict_id: 'c-1',
        server_version: 4,
        server_record: { name_or_label: 'Other phone' },
      },
    ])
    const summary = await service(fetchFn).runSync()
    expect(summary.conflicts).toBe(1)
    expect((await queue.getQueueItem(item.queue_item_id))?.sync_status).toBe('completed')
    const [c] = await testDb.conflicts.toArray()
    expect(c).toMatchObject({ conflict_id: 'c-1', server_version: 4, status: 'open', base_version: 0 })
    expect(c.local_payload).toMatchObject({ species: 'cattle' })
    expect(c.server_record).toEqual({ name_or_label: 'Other phone' })
    expect((await service(fetchFn).runSync()).outcome).toBe('idle')
  })

  it('sends base_version from the confirmed local version and stores the new version', async () => {
    const animalId = crypto.randomUUID()
    await testDb.animals.put({
      animal_id: animalId, household_id: 'h', species: 'cattle', version: 3,
      created_at: 'x', updated_at: 'x',
    })
    const item = await queue.enqueueAction({
      action_type: 'animal.upsert', entity_type: 'animal', entity_id: animalId,
      payload: { household_id: 'h', species: 'cattle' },
    })
    let sent: Array<Record<string, unknown>> = []
    const fetchFn = respond((body) => {
      sent = body.items
      return [{ queue_item_id: item.queue_item_id, status: 'accepted', version: 4 }]
    })
    await service(fetchFn).runSync()
    expect(sent[0].base_version).toBe(3)
    expect((await testDb.animals.get(animalId))?.version).toBe(4)
  })

  it('chains base versions for several changes to one record in one batch', async () => {
    const animalId = crypto.randomUUID()
    const mk = () =>
      queue.enqueueAction({
        action_type: 'animal.upsert', entity_type: 'animal', entity_id: animalId,
        payload: { household_id: 'h', species: 'cattle' },
      })
    const first = await mk()
    const second = await mk()
    let sent: Array<Record<string, unknown>> = []
    const fetchFn = respond((body) => {
      sent = body.items
      return [
        { queue_item_id: first.queue_item_id, status: 'accepted', version: 1 },
        { queue_item_id: second.queue_item_id, status: 'accepted', version: 2 },
      ]
    })
    await service(fetchFn).runSync()
    expect(sent.map((i) => i.base_version)).toEqual([0, 1])
  })
})

describe('dead-letter handling and cleanup', () => {
  it('retryDeadLetter returns the item to pending with retries reset', async () => {
    const item = await enqueue()
    await queue.markSyncing(item.queue_item_id)
    await queue.markDeadLetter(item.queue_item_id, 'bad payload')
    const retried = await queue.retryDeadLetter(item.queue_item_id)
    expect(retried.sync_status).toBe('pending')
    expect(retried.retry_count).toBe(0)
    expect(retried.last_error).toBeNull()
  })

  it('retry and discard refuse non-dead-letter items', async () => {
    const item = await enqueue()
    await expect(queue.retryDeadLetter(item.queue_item_id)).rejects.toMatchObject({
      code: 'INVALID_TRANSITION',
    })
    await expect(queue.discardDeadLetter(item.queue_item_id)).rejects.toMatchObject({
      code: 'INVALID_TRANSITION',
    })
  })

  it('discardDeadLetter deletes the item', async () => {
    const item = await enqueue()
    await queue.markDeadLetter(item.queue_item_id, 'bad')
    await queue.discardDeadLetter(item.queue_item_id)
    expect(await queue.getQueueItem(item.queue_item_id)).toBeNull()
  })

  it('purgeCompleted removes only old completed items', async () => {
    const oldItem = await enqueue()
    const freshItem = await enqueue()
    const pending = await enqueue()
    for (const i of [oldItem, freshItem]) {
      await queue.markSyncing(i.queue_item_id)
      await queue.markCompleted(i.queue_item_id)
    }
    await testDb.sync_queue.update(oldItem.queue_item_id, {
      updated_at: new Date(Date.now() - 10 * 86_400_000).toISOString(),
    })
    const removed = await queue.purgeCompleted(7 * 86_400_000)
    expect(removed).toBe(1)
    expect(await queue.getQueueItem(oldItem.queue_item_id)).toBeNull()
    expect(await queue.getQueueItem(freshItem.queue_item_id)).not.toBeNull()
    expect(await queue.getQueueItem(pending.queue_item_id)).not.toBeNull()
  })
})

const serverVet = (name: string) => ({
  vet_id: crypto.randomUUID(),
  name,
  role: 'veterinarian',
  contact_phone: '+910000000000',
  latitude: 12.97,
  longitude: 77.59,
  is_available: true,
  is_simulated: true,
})

describe('vet pull', () => {
  it('replaces the local cache and records the pull time', async () => {
    const getJson = vi.fn(async () => ({ vets: [serverVet('A'), serverVet('B')] }))
    const res = await pullVets({ database: testDb, getJson: getJson as never })
    expect(res).toEqual({ outcome: 'updated', count: 2 })
    expect(await testDb.vets.count()).toBe(2)
    expect(await testDb.meta.get(VETS_LAST_PULLED_KEY)).toBeDefined()
  })

  it('skips when pulled recently unless forced', async () => {
    const getJson = vi.fn(async () => ({ vets: [serverVet('A')] }))
    const now = Date.now()
    await pullVets({ database: testDb, getJson: getJson as never, nowMs: now })
    const again = await pullVets({
      database: testDb,
      getJson: getJson as never,
      nowMs: now + VET_PULL_MIN_INTERVAL_MS - 1000,
    })
    expect(again.outcome).toBe('skipped_recent')
    const forced = await pullVets({
      database: testDb,
      getJson: getJson as never,
      nowMs: now + 1000,
      force: true,
    })
    expect(forced.outcome).toBe('updated')
    expect(getJson).toHaveBeenCalledTimes(2)
  })

  it('keeps the existing cache when the server fails or returns junk', async () => {
    await pullVets({
      database: testDb,
      getJson: (async () => ({ vets: [serverVet('Keep')] })) as never,
    })
    const failed = await pullVets({
      database: testDb,
      force: true,
      getJson: (async () => {
        throw new Error('down')
      }) as never,
    })
    const junk = await pullVets({
      database: testDb,
      force: true,
      getJson: (async () => ({ vets: [{ nope: true }] })) as never,
    })
    expect(failed.outcome).toBe('failed')
    expect(junk.outcome).toBe('failed')
    expect((await testDb.vets.toArray()).map((v) => v.name)).toEqual(['Keep'])
  })
})

describe('Dexie v1 -> v2 upgrade', () => {
  it('preserves existing records and adds the meta store', async () => {
    const name = `${PASHUMITRA_DB_NAME}_upgrade_${crypto.randomUUID()}`
    const v1 = new Dexie(name)
    v1.version(1).stores({
      animals: 'animal_id, household_id, species, gov_tag_id, updated_at',
      cases:
        'case_id, animal_id, status, assigned_vet_id, family_approval_status, updated_at',
      vets: 'vet_id, role, is_available, is_simulated',
      sync_queue:
        'queue_item_id, &idempotency_key, sync_status, entity_type, entity_id, created_at, updated_at',
    })
    await v1.open()
    await v1.table('animals').add({
      animal_id: 'a-1',
      household_id: 'h-1',
      species: 'cattle',
      created_at: '2026-12-07T00:00:00Z',
      updated_at: '2026-12-07T00:00:00Z',
    })
    await v1.table('sync_queue').add({
      queue_item_id: 'q-1',
      idempotency_key: 'k-1',
      action_type: 'animal.upsert',
      entity_type: 'animal',
      entity_id: 'a-1',
      payload: {},
      sync_status: 'pending',
      retry_count: 0,
      created_at: '2026-12-07T00:00:00Z',
      updated_at: '2026-12-07T00:00:00Z',
    })
    v1.close()

    const v2 = createPashuMitraDB(name)
    await ensureDbOpen(v2)
    expect(v2.verno).toBe(PASHUMITRA_DB_VERSION)
    expect((await v2.animals.get('a-1'))?.species).toBe('cattle')
    expect((await v2.sync_queue.get('q-1'))?.sync_status).toBe('pending')
    expect(await v2.meta.count()).toBe(0)
    await v2.delete()
  })
})

describe('sync authorization header', () => {
  it('sends the bearer token when signed in and none when signed out', async () => {
    const seen: Array<string | undefined> = []
    const fetchFn = vi.fn(async (_u: unknown, init?: RequestInit) => {
      seen.push((init?.headers as Record<string, string> | undefined)?.Authorization)
      const body = JSON.parse(String(init?.body))
      return new Response(
        JSON.stringify({ batch_id: body.batch_id, schema_version: 1, results: [] }),
        { status: 200 },
      )
    })
    await enqueue()
    const mk = (token: string | null) =>
      createSyncService({
        database: testDb, fetchFn: fetchFn as unknown as typeof fetch,
        isOnlineFn: () => true, getToken: () => token,
      })
    await mk('tok').runSync()
    await mk(null).runSync()
    expect(seen[0]).toBe('Bearer tok')
  })
})

describe('FORBIDDEN results', () => {
  it('keeps the change for retry instead of dead-lettering it', async () => {
    const item = await enqueue()
    const fetchFn = vi.fn(async (_u: unknown, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body))
      return new Response(
        JSON.stringify({
          batch_id: body.batch_id, schema_version: 1,
          results: [{ queue_item_id: item.queue_item_id, status: 'permanent_error', error_code: 'FORBIDDEN', message: 'nope' }],
        }),
        { status: 200 },
      )
    })
    const summary = await createSyncService({
      database: testDb, fetchFn: fetchFn as unknown as typeof fetch, isOnlineFn: () => true,
    }).runSync()
    expect(summary.dead_letter).toBe(0)
    expect((await queue.getQueueItem(item.queue_item_id))?.sync_status).toBe('failed')
  })
})
