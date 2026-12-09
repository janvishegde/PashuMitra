import { listActiveAnimals } from '../animals/activeHousehold'
import { useEffect, useState, type FormEvent } from 'react'
import { liveQuery } from 'dexie'
import { useI18n } from '../i18n/useI18n'
import { db } from '../offline/db'
import type { AnimalRecord, BreedingRecord, VaccinationRecord } from '../offline/types'
import { computeReminders, reminderRules } from '../reminders/reminders'
import { BREEDING_EVENTS, RecordError, recordsService } from '../records/recordsService'

const today = () => new Date().toISOString().slice(0, 10)

/** Vaccination and breeding records plus the reminders worked out from them. */
export function RecordsPanel() {
  const { t } = useI18n()
  const [animals, setAnimals] = useState<AnimalRecord[]>([])
  const [vaccs, setVaccs] = useState<VaccinationRecord[]>([])
  const [breeds, setBreeds] = useState<BreedingRecord[]>([])
  const [animalId, setAnimalId] = useState('')
  const [vName, setVName] = useState('')
  const [vGiven, setVGiven] = useState(today())
  const [vNext, setVNext] = useState('')
  const [bType, setBType] = useState<string>(BREEDING_EVENTS[0])
  const [bOn, setBOn] = useState(today())
  const [errorKey, setErrorKey] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    const subs = [
      liveQuery(() => listActiveAnimals()).subscribe({ next: setAnimals, error: () => {} }),
      liveQuery(() => db.vaccinations.toArray()).subscribe({ next: setVaccs, error: () => {} }),
      liveQuery(() => db.breedings.toArray()).subscribe({ next: setBreeds, error: () => {} }),
    ]
    return () => subs.forEach((s) => s.unsubscribe())
  }, [])

  const selected = animalId || animals[0]?.animal_id || ''
  const nameOf = (id: string) => animals.find((a) => a.animal_id === id)?.name_or_label || t('know.unnamed')
  const reminders = computeReminders(vaccs, breeds, today())

  async function run(fn: () => Promise<unknown>) {
    setErrorKey(null)
    setSaved(false)
    try {
      await fn()
      setSaved(true)
    } catch (e) {
      setErrorKey(e instanceof RecordError ? `rec.err.${e.code}` : 'rec.err.failed')
    }
  }
  const addVacc = (e: FormEvent) => {
    e.preventDefault()
    void run(async () => {
      await recordsService.addVaccination({ animal_id: selected, vaccine_name: vName, given_on: vGiven, next_due_on: vNext })
      setVName('')
      setVNext('')
    })
  }
  const addBreed = (e: FormEvent) => {
    e.preventDefault()
    void run(() => recordsService.addBreeding({ animal_id: selected, event_type: bType, event_on: bOn }))
  }

  return (
    <section aria-labelledby="records-heading" className="records-panel">
      <h2 id="records-heading">{t('rec.title')}</h2>
      {animals.length === 0 ? (
        <p>{t('rec.noAnimals')}</p>
      ) : (
        <>
          <label>
            {t('rec.animal')}
            <select value={selected} onChange={(e) => setAnimalId(e.target.value)}>
              {animals.map((a) => (
                <option key={a.animal_id} value={a.animal_id}>{a.name_or_label || t('know.unnamed')}</option>
              ))}
            </select>
          </label>
          <form onSubmit={addVacc}>
            <h3>{t('rec.vaccination')}</h3>
            <label>{t('rec.vaccineName')}<input value={vName} maxLength={120} onChange={(e) => setVName(e.target.value)} /></label>
            <label>{t('rec.givenOn')}<input type="date" value={vGiven} onChange={(e) => setVGiven(e.target.value)} /></label>
            <label>{t('rec.nextDue')}<input type="date" value={vNext} onChange={(e) => setVNext(e.target.value)} /></label>
            <button type="submit">{t('rec.save')}</button>
          </form>
          <form onSubmit={addBreed}>
            <h3>{t('rec.breeding')}</h3>
            <label>
              {t('rec.event')}
              <select value={bType} onChange={(e) => setBType(e.target.value)}>
                {BREEDING_EVENTS.map((ev) => (
                  <option key={ev} value={ev}>{t(`rec.event.${ev}` as never)}</option>
                ))}
              </select>
            </label>
            <label>{t('rec.eventOn')}<input type="date" value={bOn} onChange={(e) => setBOn(e.target.value)} /></label>
            <button type="submit">{t('rec.save')}</button>
          </form>
          {errorKey ? <p role="alert" className="form-error">{t(errorKey as never)}</p> : null}
          {saved ? <p role="status" className="form-ok">{t('rec.saved')}</p> : null}
        </>
      )}
      <h3>{t('rec.reminders')}</h3>
      {reminderRules.review_status !== 'reviewed' ? <p className="voice-note">{t('rec.unreviewed')}</p> : null}
      {reminders.length === 0 ? (
        <p>{t('rec.noReminders')}</p>
      ) : (
        <ul className="animal-list">
          {reminders.map((r) => (
            <li key={r.id} data-status={r.status}>
              <strong>{nameOf(r.animal_id)}</strong>
              <span>
                {t(`rec.kind.${r.kind}` as never)}
                {r.kind === 'vaccination_due' ? `: ${r.detail}` : ''}
              </span>
              <span>{r.due_on} · {t(`rec.status.${r.status}` as never)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
