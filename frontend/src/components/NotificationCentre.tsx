import { useEffect, useState } from 'react'
import { liveQuery } from 'dexie'
import { useI18n } from '../i18n/useI18n'
import { db } from '../offline/db'
import type { BreedingRecord, HealthEventRecord, VaccinationRecord } from '../offline/types'
import { localIso } from '../dates'
import { computeReminders, reminderRules } from '../reminders/reminders'
import type { StringKey } from '../i18n/i18n'
import {
  browserNotifier,
  enableNotifications,
  isNotifyEnabled,
  notifyDueReminders,
  setNotifyEnabled,
  type NotifySupport,
} from '../reminders/phoneNotify'

/** Overdue and due-soon reminders, shown in the app only (no phone notifications yet). */
export function NotificationCentre() {
  const { t } = useI18n()
  const [vaccs, setVaccs] = useState<VaccinationRecord[]>([])
  const [breeds, setBreeds] = useState<BreedingRecord[]>([])
  const [events, setEvents] = useState<HealthEventRecord[]>([])
  const [today] = useState(() => localIso())
  const [enabled, setEnabled] = useState(false)
  const [support, setSupport] = useState<NotifySupport>(() => browserNotifier.permission())
  useEffect(() => {
    let live = true
    void isNotifyEnabled().then((v) => live && setEnabled(v))
    return () => { live = false }
  }, [])

  async function turnOn() {
    const state = await enableNotifications()
    setSupport(state)
    setEnabled(state === 'granted')
    if (state === 'granted') void notifyDueReminders().catch(() => {})
  }
  async function turnOff() {
    await setNotifyEnabled(false)
    setEnabled(false)
  }
  useEffect(() => {
    const subs = [
      liveQuery(() => db.vaccinations.toArray()).subscribe({ next: setVaccs, error: () => {} }),
      liveQuery(() => db.breedings.toArray()).subscribe({ next: setBreeds, error: () => {} }),
      liveQuery(() => db.health_events.toArray()).subscribe({ next: setEvents, error: () => {} }),
    ]
    return () => subs.forEach((s) => s.unsubscribe())
  }, [])
  const items = computeReminders(vaccs, breeds, today, reminderRules, events).filter(
    (r) => r.status !== 'upcoming',
  )
  return (
    <section aria-labelledby="notif-heading" className="settings-panel">
      <h2 id="notif-heading" className="section-heading">{t('notif.title')}</h2>
      {items.length === 0 ? <p>{t('notif.none')}</p> : (
        <ul>
          {items.map((r, i) => (
            <li key={i}>
              {t(`rec.kind.${r.kind}` as StringKey)} · {r.due_on} · {t(`rec.status.${r.status}` as StringKey)}
            </li>
          ))}
        </ul>
      )}
      {support === 'unsupported' ? <p>{t('notify.unsupported')}</p> : support === 'denied' ? <p role="alert">{t('notify.denied')}</p> : enabled ? (
        <>
          <p role="status">{t('notify.on')}</p>
          <button type="button" onClick={() => void turnOff()}>{t('notify.disable')}</button>
        </>
      ) : (
        <button type="button" onClick={() => void turnOn()}>{t('notify.enable')}</button>
      )}
    </section>
  )
}
