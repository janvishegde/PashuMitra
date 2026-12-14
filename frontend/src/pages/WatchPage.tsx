import { useState } from 'react'
import type { NavSection } from '../components/AppHeader'
import { Icon } from '../components/Icon'
import { CaseFollowUps } from '../components/CaseFollowUps'
import { HealthLogPanel } from '../components/HealthLogPanel'
import { RecordsPanel } from '../components/RecordsPanel'
import { VaccinationCalendar } from '../components/VaccinationCalendar'
import { useLiveRecords, todayIso } from '../data/useLiveRecords'
import { useI18n } from '../i18n/useI18n'
import { RecordError, recordsService } from '../records/recordsService'
import { reminderRules, type Reminder } from '../reminders/reminders'

/** WATCH: reminders, the vaccination calendar, the health log and the record forms. */
export function WatchPage({ onGoTo }: { onGoTo?: (s: NavSection) => void }) {
  const { t } = useI18n()
  const { reminders, nameOf, tagOf } = useLiveRecords()
  const [editing, setEditing] = useState<string | null>(null)
  const [date, setDate] = useState('')
  const [errorKey, setErrorKey] = useState<string | null>(null)

  const title = (r: Reminder) => {
    const name = nameOf(r.animal_id) || t('know.unnamed')
    const tag = tagOf(r.animal_id)
    const who = tag ? `${name} (${tag})` : name
    if (r.kind === 'vaccination_due') return t('watch.vaccLine', { who, vaccine: r.detail })
    if (r.kind === 'follow_up') return t('watch.followLine', { who, what: t(`health.type.${r.detail}` as never) })
    return r.kind === 'pregnancy_check' ? t('watch.pregLine', { who }) : t('watch.calvLine', { who })
  }
  const when = (r: Reminder) =>
    r.days_until < 0 ? t('watch.overdue', { n: -r.days_until }) : r.days_until === 0 ? t('watch.dueToday') : t('watch.dueIn', { n: r.days_until })

  async function run(fn: () => Promise<unknown>) {
    setErrorKey(null)
    try {
      await fn()
      setEditing(null)
    } catch (e) {
      setErrorKey(e instanceof RecordError ? `rec.err.${e.code}` : 'rec.err.failed')
    }
  }

  return (
    <section className="watch-page" aria-labelledby="watch-heading">
      <div className="page-head">
        <div>
          <p className="page-eyebrow">{t('nav.watch')} · {t('nav.watch.hint')}</p>
          <h1 id="watch-heading">{t('watch.pageTitle')}</h1>
        </div>
        <button type="button" className="pill-link" onClick={() => onGoTo?.('ask')}>
          <Icon name="alert" size={16} /> {t('watch.triagePill')}
        </button>
      </div>
      <p className="muted">{t('watch.reminderNote')}</p>
      {reminderRules.review_status !== 'reviewed' ? <p className="voice-note">{t('rec.unreviewed')}</p> : null}

      {reminders.length === 0 ? <p>{t('watch.noReminders')}</p> : null}
      <ul className="reminder-list">
        {reminders.map((r) => {
          // Only dates the farmer entered can be changed; breeding estimates cannot.
          const followUp = r.kind === 'follow_up'
          const editable = followUp || r.kind === 'vaccination_due'
          const recordId = r.id.slice(r.id.indexOf(':') + 1)
          return (
            <li key={r.id} className={`reminder reminder--${r.status}`}>
              <div className="reminder-top">
                <span className={`pill pill--${r.status}`}>{when(r)}</span>
                <span className="mono muted">{r.due_on}</span>
              </div>
              <h2 className="card-title">{title(r)}</h2>
              {editable ? (
                editing === r.id ? (
                  <div className="reminder-edit">
                    <label>
                      {t('watch.newDate')}
                      <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
                    </label>
                    <button type="button" onClick={() => void run(() => followUp
                      ? recordsService.rescheduleFollowUp(recordId, date)
                      : recordsService.rescheduleVaccination(recordId, date))}>
                      {t('watch.saveDate')}
                    </button>
                    <button type="button" onClick={() => setEditing(null)}>{t('know.cancel')}</button>
                  </div>
                ) : (
                  <div className="reminder-actions">
                    <button type="button" onClick={() => { setEditing(r.id); setDate(r.due_on); setErrorKey(null) }}>
                      {t('watch.reschedule')}
                    </button>
                    <button type="button" className="btn-primary" onClick={() => void run(() => followUp
                      ? recordsService.markFollowUpDone(recordId)
                      : recordsService.markVaccinationDone(recordId, todayIso()))}>
                      {t('watch.markDone')}
                    </button>
                  </div>
                )
              ) : null}
            </li>
          )
        })}
      </ul>
      {errorKey ? <p role="alert" className="form-error">{t(errorKey as never)}</p> : null}
      <CaseFollowUps />
      <VaccinationCalendar />
      <HealthLogPanel />
      <RecordsPanel />
    </section>
  )
}
