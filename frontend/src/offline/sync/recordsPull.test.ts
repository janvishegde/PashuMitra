import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { PASHUMITRA_DB_NAME, createPashuMitraDB, ensureDbOpen, type PashuMitraDB } from '../db'
import { createOfflineQueueService } from '../queue'
import { pullHouseholdRecords, recordsCursorKey } from './recordsPull'

let d: PashuMitraDB
beforeEach(async () => {
  d = createPashuMitraDB(`${PASHUMITRA_DB_NAME}_rp_${crypto.randomUUID()}`)
  await ensureDbOpen(d)
})
afterEach(async () => { await d.delete() })

const snapshot = (name: string, version: number) => ({
  animals: [{ animal_id: 'a1', household_id: 'h', species: 'cattle', name_or_label: name, version }],
  cases: [{ case_id: 'c1', animal_id: 'a1', status: 'open', farmer_observations: 'Not eating',
    triage_metadata: { urgency: 'urgent' }, family_approval_status: 'not_required', version: 1 }],
  vaccinations: [{ record_id: 'v1', animal_id: 'a1', vaccine_name: 'FMD', given_on: '2026-06-01', next_due_on: null, version: 1 }],
  breedings: [{ record_id: 'b1', animal_id: 'a1', event_type: 'heat', event_on: '2026-09-01', version: 1 }],
})
const fake = (body: unknown) => (async () => body) as never

describe('pullHouseholdRecords', () => {
  it('fills an empty phone', async () => {
    const r = await pullHouseholdRecords('h', { database: d, getJson: fake(snapshot('Gauri', 2)) })
    expect(r).toMatchObject({ outcome: 'updated', applied: 4, skippedUnsent: 0 })
    expect((await d.animals.get('a1'))?.name_or_label).toBe('Gauri')
    expect((await d.cases.get('c1'))?.triage_urgency).toBe('urgent')
    expect((await d.vaccinations.get('v1'))?.vaccine_name).toBe('FMD')
  })
  it('only replaces with a newer version', async () => {
    await pullHouseholdRecords('h', { database: d, getJson: fake(snapshot('New', 2)) })
    const again = await pullHouseholdRecords('h', { database: d, getJson: fake(snapshot('Old', 1)) })
    expect(again.applied).toBe(0)
    expect((await d.animals.get('a1'))?.name_or_label).toBe('New')
  })
  it('never overwrites a record with an unsent local change', async () => {
    await d.animals.put({ animal_id: 'a1', household_id: 'h', species: 'cattle', name_or_label: 'Mine',
      version: 1, created_at: 'x', updated_at: 'x' })
    await createOfflineQueueService(d).enqueueAction({
      action_type: 'animal.upsert', entity_type: 'animal', entity_id: 'a1',
      payload: { household_id: 'h', species: 'cattle' },
    })
    const r = await pullHouseholdRecords('h', { database: d, getJson: fake(snapshot('Server', 5)) })
    expect(r.skippedUnsent).toBe(1)
    expect((await d.animals.get('a1'))?.name_or_label).toBe('Mine')
  })
  it('fails safely on errors or junk', async () => {
    const boom = (async () => { throw new Error('down') }) as never
    expect((await pullHouseholdRecords('h', { database: d, getJson: boom })).outcome).toBe('failed')
    expect((await pullHouseholdRecords('h', { database: d, getJson: fake({ nope: 1 }) })).outcome).toBe('failed')
    expect(await d.animals.count()).toBe(0)
  })

  describe('incremental pulls', () => {
    const withTime = (t: string, over: Record<string, unknown> = {}) => ({ ...snapshot('Gauri', 1), server_time: t, ...over })
    const recording = (body: unknown, seen: string[]) => (async (path: string) => { seen.push(path); return body }) as never

    it('first pull is full and remembers the server time; the next asks only for changes', async () => {
      const seen: string[] = []
      const first = await pullHouseholdRecords('h', { database: d, getJson: recording(withTime('2026-12-09T10:00:00+00:00'), seen) })
      expect(first.incremental).toBe(false)
      expect((await d.meta.get(recordsCursorKey('h')))?.value).toBe('2026-12-09T10:00:00+00:00')
      const empty = { server_time: '2026-12-09T11:00:00+00:00', animals: [], cases: [], vaccinations: [], breedings: [] }
      const second = await pullHouseholdRecords('h', { database: d, getJson: recording(empty, seen) })
      expect(second).toMatchObject({ outcome: 'updated', applied: 0, incremental: true })
      expect(seen[0]).toBe('/api/v1/sync/households/h/records')
      expect(seen[1]).toBe('/api/v1/sync/households/h/records?since=2026-12-09T10%3A00%3A00%2B00%3A00')
      expect((await d.meta.get(recordsCursorKey('h')))?.value).toBe('2026-12-09T11:00:00+00:00')
      expect(await d.animals.count()).toBe(1) // incremental pull did not remove anything
    })
    it('full: true ignores the saved cursor', async () => {
      await pullHouseholdRecords('h', { database: d, getJson: fake(withTime('t1')) })
      const seen: string[] = []
      const r = await pullHouseholdRecords('h', { database: d, full: true, getJson: recording(withTime('t2'), seen) })
      expect(r.incremental).toBe(false)
      expect(seen[0]).not.toContain('since')
    })
    it('a failed pull keeps the old cursor', async () => {
      await pullHouseholdRecords('h', { database: d, getJson: fake(withTime('t1')) })
      const boom = (async () => { throw new Error('down') }) as never
      await pullHouseholdRecords('h', { database: d, getJson: boom })
      expect((await d.meta.get(recordsCursorKey('h')))?.value).toBe('t1')
    })
    it('does not advance the cursor while a row was held back for an unsent change', async () => {
      await d.animals.put({ animal_id: 'a1', household_id: 'h', species: 'cattle', name_or_label: 'Mine',
        version: 1, created_at: 'x', updated_at: 'x' })
      await createOfflineQueueService(d).enqueueAction({
        action_type: 'animal.upsert', entity_type: 'animal', entity_id: 'a1',
        payload: { household_id: 'h', species: 'cattle' },
      })
      const r = await pullHouseholdRecords('h', { database: d, getJson: fake(withTime('t9', snapshot('Server', 5))) })
      expect(r.skippedUnsent).toBe(1)
      expect(await d.meta.get(recordsCursorKey('h'))).toBeUndefined()
    })
    it('keeps a separate cursor per household', async () => {
      await pullHouseholdRecords('h', { database: d, getJson: fake(withTime('tH')) })
      const seen: string[] = []
      await pullHouseholdRecords('other', { database: d, getJson: recording(withTime('tO'), seen) })
      expect(seen[0]).not.toContain('since')
    })
  })
  it('a deletion made on another phone hides the animal here', async () => {
    await pullHouseholdRecords('h', { database: d, getJson: fake(snapshot('Gauri', 1)) })
    const deleted = snapshot('Gauri', 2)
    deleted.animals[0] = { ...deleted.animals[0], deleted_at: '2026-12-10T10:00:00Z', gov_tag_id: null } as never
    await pullHouseholdRecords('h', { database: d, getJson: fake(deleted) })
    expect((await d.animals.get('a1'))?.deleted_at).toBe('2026-12-10T10:00:00Z')
    const { listActiveAnimals } = await import('../../animals/activeHousehold')
    expect(await listActiveAnimals(d)).toHaveLength(0)
  })
})
