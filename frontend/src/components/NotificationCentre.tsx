import { useEffect, useState } from 'react'
import { liveQuery } from 'dexie'
import { useI18n } from '../i18n/useI18n'
import { db } from '../offline/db'
import type { BreedingRecord, VaccinationRecord } from '../offline/types'
import { computeReminders } from '../reminders/reminders'
import type { StringKey } from '../i18n/i18n'

/** Overdue and due-soon reminders, shown in the app only (no phone notifications yet). */
export function NotificationCentre() {
  const { t } = useI18n()
  const [vaccs, setVaccs] = useState<VaccinationRecord[]>([])
  const [breeds, setBreeds] = useState<BreedingRecord[]>([])
  const [today] = useState(() => new Date().toISOString().slice(0, 10))
  useEffect(() => {
    const subs = [
      liveQuery(() => db.vaccinations.toArray()).subscribe({ next: setVaccs, error: () => {} }),
      liveQuery(() => db.breedings.toArray()).subscribe({ next: setBreeds, error: () => {} }),
    ]
    return () => subs.forEach((s) => s.unsubscribe())
  }, [])
  const items = computeReminders(vaccs, breeds, today).filter(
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
    </section>
  )
}
