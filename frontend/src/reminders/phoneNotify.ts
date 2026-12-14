import { localIso } from '../dates'
import { languageStore, translate } from '../i18n/i18n'
import { db as defaultDb, ensureDbOpen, type PashuMitraDB } from '../offline/db'
import { nowIsoUtc } from '../offline/types'
import { computeReminders, reminderRules, type Reminder } from './reminders'

/**
 * Phone notifications for due reminders, using the browser Notification API. HONEST LIMITS:
 * they can only appear while the app is open or running in the background of the phone. A
 * notification that arrives when the app is fully closed needs a push server, which does not
 * exist yet. Wording is neutral and says the reminders are drafts (MV-5.3).
 */
export const NOTIFY_ENABLED_KEY = 'notify_enabled'
export const MAX_REMINDERS_PER_NOTICE = 3

export type NotifySupport = 'unsupported' | 'default' | 'granted' | 'denied'

export interface Notifier {
  permission: () => NotifySupport
  request: () => Promise<NotifySupport>
  show: (title: string, body: string, tag: string) => Promise<void>
}

export const browserNotifier: Notifier = {
  permission() {
    return typeof Notification === 'undefined' ? 'unsupported' : (Notification.permission as NotifySupport)
  },
  async request() {
    if (typeof Notification === 'undefined') return 'unsupported'
    return (await Notification.requestPermission()) as NotifySupport
  },
  async show(title, body, tag) {
    const options = { body, tag, icon: '/icon-192.png' }
    // Installed PWAs on Android only show notifications through the service worker.
    const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : undefined
    if (reg) await reg.showNotification(title, options)
    else new Notification(title, options)
  },
}

export async function isNotifyEnabled(database: PashuMitraDB = defaultDb): Promise<boolean> {
  await ensureDbOpen(database)
  return (await database.meta.get(NOTIFY_ENABLED_KEY))?.value === 'true'
}

export async function setNotifyEnabled(on: boolean, database: PashuMitraDB = defaultDb): Promise<void> {
  await ensureDbOpen(database)
  await database.meta.put({ key: NOTIFY_ENABLED_KEY, value: String(on), updated_at: nowIsoUtc() })
}

/** Turning on needs a tap (a browser rule). Returns what the browser answered. */
export async function enableNotifications(
  notifier: Notifier = browserNotifier,
  database: PashuMitraDB = defaultDb,
): Promise<NotifySupport> {
  const state = notifier.permission() === 'default' ? await notifier.request() : notifier.permission()
  if (state === 'granted') await setNotifyEnabled(true, database)
  return state
}

const notifiedKey = (r: Reminder) => `notified:${r.id}:${r.status}`

/**
 * Sends ONE summary notification for reminders that are overdue or due soon and were not
 * announced before. Each reminder is announced once per status (due soon, then overdue), so a
 * user is not nagged on every check. Returns how many reminders were announced.
 */
export async function notifyDueReminders(
  options: {
    database?: PashuMitraDB
    notifier?: Notifier
    today?: string
    translateFn?: (key: 'notify.title' | 'notify.body') => string
  } = {},
): Promise<number> {
  const database = options.database ?? defaultDb
  const notifier = options.notifier ?? browserNotifier
  if (notifier.permission() !== 'granted' || !(await isNotifyEnabled(database))) return 0
  await ensureDbOpen(database)
  const today = options.today ?? localIso()
  const due = computeReminders(
    await database.vaccinations.toArray(),
    await database.breedings.toArray(),
    today,
    reminderRules,
    await database.health_events.toArray(),
  ).filter((r) => r.status !== 'upcoming')
  const fresh: Reminder[] = []
  for (const r of due) {
    if (!(await database.meta.get(notifiedKey(r)))) fresh.push(r)
  }
  if (fresh.length === 0) return 0
  const t = options.translateFn ?? ((key) => translate(languageStore.get(), key))
  const body = t('notify.body').replace('{n}', String(fresh.length))
  await notifier.show(t('notify.title'), body, 'pashumitra-reminders')
  for (const r of fresh) {
    await database.meta.put({ key: notifiedKey(r), value: today, updated_at: nowIsoUtc() })
  }
  return fresh.length
}
