import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  LocalStorageError,
  PASHUMITRA_DB_NAME,
  PASHUMITRA_DB_VERSION,
  createPashuMitraDB,
  createRepositories,
  ensureDbOpen,
  type PashuMitraDB,
} from './index'

describe('PashuMitra IndexedDB Local Storage Foundation', () => {
  let testDb: PashuMitraDB
  let repos: ReturnType<typeof createRepositories>

  beforeEach(async () => {
    const uniqueName = `${PASHUMITRA_DB_NAME}_test_${crypto.randomUUID()}`
    testDb = createPashuMitraDB(uniqueName)
    await ensureDbOpen(testDb)
    repos = createRepositories(testDb)
  })

  afterEach(async () => {
    await testDb.delete()
  })

  it('initializes the database with expected name, version, and stores', () => {
    expect(testDb.isOpen()).toBe(true)
    expect(testDb.verno).toBe(PASHUMITRA_DB_VERSION)
    const tableNames = testDb.tables.map((t) => t.name).sort()
    expect(tableNames).toEqual(['animals', 'breedings', 'cases', 'conflicts', 'health_events', 'meta', 'photos', 'questions', 'sync_queue', 'vaccinations', 'vets'])
  })

  it('creates, retrieves, lists, and deletes an Animal record', async () => {
    const created = await repos.animals.create({
      household_id: 'h-demo-001',
      species: 'cattle',
      name_or_label: 'Gauri',
      gov_tag_id: null,
      id_method: 'muzzle_match',
      id_confidence: 0.88,
      needs_user_confirmation: false,
    })

    expect(created.animal_id).toBeTruthy()
    expect(created.gov_tag_id).toBeNull()

    const fetched = await repos.animals.getById(created.animal_id)
    expect(fetched).toEqual(created)

    const all = await repos.animals.list()
    expect(all).toHaveLength(1)

    const deleted = await repos.animals.delete(created.animal_id)
    expect(deleted).toBe(true)
    expect(await repos.animals.getById(created.animal_id)).toBeNull()
  })

  it('creates and retrieves a Case record keeping observations separate from triage outputs', async () => {
    const created = await repos.cases.create({
      animal_id: 'a-demo-001',
      status: 'open',
      farmer_observations: 'Refusing feed since morning',
      observed_red_flags: ['refusing_feed'],
      family_approval_status: 'not_required',
    })

    expect(created.case_id).toBeTruthy()
    expect(created.triage_urgency).toBeUndefined()

    const fetched = await repos.cases.getById(created.case_id)
    expect(fetched?.farmer_observations).toBe('Refusing feed since morning')
    expect(fetched?.family_approval_status).toBe('not_required')
  })

  it('creates and retrieves a simulated Vet record', async () => {
    const created = await repos.vets.create({
      name: 'Dr. Demo Vet (SIMULATED)',
      role: 'veterinarian',
      contact_phone: '+91-00000-00000',
      latitude: 12.9716,
      longitude: 77.5946,
      service_area_label: 'Demo Block',
      is_available: true,
      is_simulated: true,
    })

    const fetched = await repos.vets.getById(created.vet_id)
    expect(fetched).toEqual(created)
    expect(fetched?.is_simulated).toBe(true)
  })

  it('creates and retrieves a SyncQueueItem record without running sync', async () => {
    const created = await repos.syncQueue.create({
      action_type: 'create_case',
      entity_type: 'case',
      entity_id: 'c-demo-001',
      payload: { animal_id: 'a-demo-001' },
      sync_status: 'pending',
    })

    expect(created.queue_item_id).toBeTruthy()
    expect(created.idempotency_key).toBeTruthy()
    expect(created.retry_count).toBe(0)

    const fetched = await repos.syncQueue.getById(created.queue_item_id)
    expect(fetched).toEqual(created)
  })

  it('updates an existing record without changing its primary key', async () => {
    const created = await repos.animals.create({
      household_id: 'h-demo-001',
      species: 'buffalo',
      name_or_label: 'Kali',
    })

    const updated = await repos.animals.update(created.animal_id, {
      gov_tag_id: 'IN-000000000099',
      needs_user_confirmation: false,
    })

    expect(updated.animal_id).toBe(created.animal_id)
    expect(updated.created_at).toBe(created.created_at)
    expect(updated.gov_tag_id).toBe('IN-000000000099')
  })

  it('handles missing record IDs safely across getById, update, and delete', async () => {
    expect(await repos.animals.getById('missing-id')).toBeNull()
    expect(await repos.animals.delete('missing-id')).toBe(false)

    await expect(
      repos.cases.update('missing-case-id', { status: 'closed' }),
    ).rejects.toMatchObject({
      name: 'LocalStorageError',
      code: 'NOT_FOUND',
    })

    try {
      await repos.cases.update('missing-case-id', { status: 'closed' })
    } catch (err) {
      expect(err).toBeInstanceOf(LocalStorageError)
    }
  })
})
