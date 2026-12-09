import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { PASHUMITRA_DB_NAME, createPashuMitraDB, ensureDbOpen, type PashuMitraDB } from '../offline/db'
import {
  enableNotifications, isNotifyEnabled, notifyDueReminders, setNotifyEnabled,
  type Notifier, type NotifySupport,
} from './phoneNotify'

let d: PashuMitraDB
beforeEach(async () => {
  d = createPashuMitraDB(`${PASHUMITRA_DB_NAME}_pn_${crypto.randomUUID()}`)
  await ensureDbOpen(d)
})
afterEach(async () => { await d.delete() })

function fakeNotifier(initial: NotifySupport, answer: NotifySupport = 'granted') {
  const shown: Array<{ title: string; body: string; tag: string }> = []
  let state = initial
  const n: Notifier = {
    permission: () => state,
    request: async () => { state = answer; return state },
    show: async (title, body, tag) => { shown.push({ title, body, tag }) },
  }
  return { n, shown }
}
const t = (k: 'notify.title' | 'notify.body') => (k === 'notify.title' ? 'T' : '{n} due')
const seed = async () => {
  await d.vaccinations.put({ record_id: 'v1', animal_id: 'a', vaccine_name: 'FMD', given_on: '2026-01-01', next_due_on: '2026-12-01', created_at: 'x' })
  await d.vaccinations.put({ record_id: 'v2', animal_id: 'a', vaccine_name: 'HS', given_on: '2026-01-01', next_due_on: '2027-06-01', created_at: 'x' })
}

describe('phone notifications', () => {
  it('sends nothing unless permission is granted AND the user turned it on', async () => {
    await seed()
    const denied = fakeNotifier('denied')
    await setNotifyEnabled(true, d)
    expect(await notifyDueReminders({ database: d, notifier: denied.n, today: '2026-12-09', translateFn: t })).toBe(0)
    const off = fakeNotifier('granted')
    await setNotifyEnabled(false, d)
    expect(await notifyDueReminders({ database: d, notifier: off.n, today: '2026-12-09', translateFn: t })).toBe(0)
    expect(denied.shown.length + off.shown.length).toBe(0)
  })
  it('announces overdue reminders once, as a single summary, and not the upcoming ones', async () => {
    await seed()
    await setNotifyEnabled(true, d)
    const { n, shown } = fakeNotifier('granted')
    const opts = { database: d, notifier: n, today: '2026-12-09', translateFn: t }
    expect(await notifyDueReminders(opts)).toBe(1)
    expect(shown).toEqual([{ title: 'T', body: '1 due', tag: 'pashumitra-reminders' }])
    expect(await notifyDueReminders(opts)).toBe(0) // not nagged again
    expect(shown).toHaveLength(1)
  })
  it('announces again when a reminder moves from due soon to overdue', async () => {
    await d.vaccinations.put({ record_id: 'v1', animal_id: 'a', vaccine_name: 'FMD', given_on: '2026-01-01', next_due_on: '2026-12-12', created_at: 'x' })
    await setNotifyEnabled(true, d)
    const { n, shown } = fakeNotifier('granted')
    const opts = { database: d, notifier: n, translateFn: t }
    expect(await notifyDueReminders({ ...opts, today: '2026-12-09' })).toBe(1) // due soon
    expect(await notifyDueReminders({ ...opts, today: '2026-12-10' })).toBe(0)
    expect(await notifyDueReminders({ ...opts, today: '2026-12-13' })).toBe(1) // now overdue
    expect(shown).toHaveLength(2)
  })
  it('does not mark reminders as announced if showing the notification fails', async () => {
    await seed()
    await setNotifyEnabled(true, d)
    const broken: Notifier = { permission: () => 'granted', request: async () => 'granted', show: async () => { throw new Error('blocked') } }
    await expect(notifyDueReminders({ database: d, notifier: broken, today: '2026-12-09', translateFn: t })).rejects.toThrow('blocked')
    const ok = fakeNotifier('granted')
    expect(await notifyDueReminders({ database: d, notifier: ok.n, today: '2026-12-09', translateFn: t })).toBe(1)
  })
  it('enabling asks permission once and only stores "on" when granted', async () => {
    const refused = fakeNotifier('default', 'denied')
    expect(await enableNotifications(refused.n, d)).toBe('denied')
    expect(await isNotifyEnabled(d)).toBe(false)
    const accepted = fakeNotifier('default', 'granted')
    expect(await enableNotifications(accepted.n, d)).toBe('granted')
    expect(await isNotifyEnabled(d)).toBe(true)
  })
  it('real wording is neutral, says draft, and exists in Kannada', async () => {
    const { translate } = await import('../i18n/i18n')
    expect(translate('en', 'notify.body')).toMatch(/not checked by a vet/)
    expect(translate('kn', 'notify.body')).not.toBe(translate('en', 'notify.body'))
  })
})
