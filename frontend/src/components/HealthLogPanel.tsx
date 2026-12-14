import { useState, type FormEvent } from 'react'
import { useLiveRecords, todayIso } from '../data/useLiveRecords'
import { useI18n } from '../i18n/useI18n'
import { HEALTH_EVENTS, MAX_NOTES, RecordError, recordsService } from '../records/recordsService'
import { VoiceInput } from './VoiceInput'

const SHOWN = 8

/** What the farmer noticed, typed or spoken, with an optional day to look again.
 * A diary only: the app does not interpret any of it. */
export function HealthLogPanel() {
  const { t } = useI18n()
  const { animals, events, nameOf } = useLiveRecords()
  const [animalId, setAnimalId] = useState('')
  const [type, setType] = useState<string>(HEALTH_EVENTS[0])
  const [seenOn, setSeenOn] = useState(todayIso)
  const [notes, setNotes] = useState('')
  const [followUp, setFollowUp] = useState('')
  const [errorKey, setErrorKey] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const selected = animalId || animals[0]?.animal_id || ''

  async function save(e: FormEvent) {
    e.preventDefault()
    setErrorKey(null)
    setSaved(false)
    try {
      await recordsService.addHealthEvent({
        animal_id: selected, event_type: type, observed_on: seenOn, notes, follow_up_on: followUp,
      })
      setSaved(true)
      setNotes('')
      setFollowUp('')
    } catch (err) {
      setErrorKey(err instanceof RecordError ? `rec.err.${err.code}` : 'rec.err.failed')
    }
  }

  // Follow-up entries are only a date on a case; they are listed with the reminders instead.
  const recent = events
    .filter((ev) => ev.event_type !== 'follow_up')
    .sort((a, b) => b.observed_on.localeCompare(a.observed_on) || b.created_at.localeCompare(a.created_at))
    .slice(0, SHOWN)

  return (
    <section aria-labelledby="health-heading" className="records-panel health-log">
      <h2 id="health-heading">{t('health.title')}</h2>
      <p className="muted">{t('health.note')}</p>
      {animals.length === 0 ? (
        <p>{t('rec.noAnimals')}</p>
      ) : (
        <form onSubmit={(e) => void save(e)}>
          <label>
            {t('rec.animal')}
            <select value={selected} onChange={(e) => setAnimalId(e.target.value)}>
              {animals.map((a) => (
                <option key={a.animal_id} value={a.animal_id}>{a.name_or_label || t('know.unnamed')}</option>
              ))}
            </select>
          </label>
          <label>
            {t('health.what')}
            <select value={type} onChange={(e) => setType(e.target.value)}>
              {HEALTH_EVENTS.map((ev) => (
                <option key={ev} value={ev}>{t(`health.type.${ev}` as never)}</option>
              ))}
            </select>
          </label>
          <label>
            {t('health.seenOn')}
            <input type="date" value={seenOn} max={todayIso()} onChange={(e) => setSeenOn(e.target.value)} />
          </label>
          <label>
            {t('health.notes')}
            <textarea value={notes} maxLength={MAX_NOTES} rows={3} onChange={(e) => setNotes(e.target.value)} />
          </label>
          <VoiceInput onTranscript={(said) => setNotes((old) => `${old} ${said}`.trim().slice(0, MAX_NOTES))} />
          <label>
            {t('health.followUpOn')}
            <input type="date" value={followUp} min={todayIso()} onChange={(e) => setFollowUp(e.target.value)} />
          </label>
          <button type="submit">{t('health.save')}</button>
          {errorKey ? <p role="alert" className="form-error">{t(errorKey as never)}</p> : null}
          {saved ? <p role="status" className="form-ok">{t('rec.saved')}</p> : null}
        </form>
      )}
      <h3>{t('health.recent')}</h3>
      {recent.length === 0 ? (
        <p>{t('health.none')}</p>
      ) : (
        <ul className="animal-list">
          {recent.map((ev) => (
            <li key={ev.record_id}>
              <strong>{nameOf(ev.animal_id) || t('know.unnamed')}</strong>
              <span>{t(`health.type.${ev.event_type}` as never)}</span>
              <span>{ev.observed_on}</span>
              {ev.notes ? <span>{ev.notes}</span> : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
