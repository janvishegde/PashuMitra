import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createPashuMitraDB, ensureDbOpen, PASHUMITRA_DB_NAME, type PashuMitraDB } from './db'
import { listOpenConflicts, resolveConflict } from './conflicts'

let d: PashuMitraDB
const id = 'a-1'
beforeEach(async () => {
  d = createPashuMitraDB(`${PASHUMITRA_DB_NAME}_c_${crypto.randomUUID()}`)
  await ensureDbOpen(d)
  await d.animals.put({ animal_id: id, household_id: 'h', species: 'cattle', version: 1, created_at: 'x', updated_at: 'x' })
  await d.conflicts.put({
    conflict_id: 'c1', queue_item_id: 'q', entity_type: 'animal', entity_id: id, base_version: 1,
    server_version: 4, local_payload: { household_id: 'h', species: 'cattle', name_or_label: 'Mine' },
    server_record: { name_or_label: 'Theirs' }, status: 'open', created_at: 'x',
  })
})
afterEach(async () => { await d.delete() })

describe('resolveConflict', () => {
  it('keep_mine moves the version and re-queues the local change', async () => {
    await resolveConflict('c1', 'keep_mine', d)
    expect((await d.animals.get(id))?.version).toBe(4)
    const q = await d.sync_queue.toArray()
    expect(q).toHaveLength(1)
    expect(q[0].payload).toMatchObject({ name_or_label: 'Mine' })
    expect(await listOpenConflicts(d)).toHaveLength(0)
  })
  it('use_server drops the change and queues nothing', async () => {
    await resolveConflict('c1', 'use_server', d)
    expect((await d.animals.get(id))?.version).toBe(4)
    expect((await d.animals.get(id))?.name_or_label).toBe('Theirs')
    expect(await d.sync_queue.count()).toBe(0)
    expect((await d.conflicts.get('c1'))?.status).toBe('resolved')
  })
  it('ignores an already resolved conflict', async () => {
    await resolveConflict('c1', 'use_server', d)
    await resolveConflict('c1', 'keep_mine', d)
    expect(await d.sync_queue.count()).toBe(0)
  })
})
