import { listActiveAnimals } from '../animals/activeHousehold'
import { useEffect, useState, type FormEvent } from 'react'
import { liveQuery } from 'dexie'
import { useI18n } from '../i18n/useI18n'
import { localIso } from '../dates'
import type { AnimalRecord } from '../offline/types'
import { BREEDING_EVENTS, RecordError, recordsService } from '../records/recordsService'

/** Forms for recording a vaccination or a breeding event. */
export function RecordsPanel() {
  const { t } = useI18n()
  const [animals, setAnimals] = useState<AnimalRecord[]>([])
  const [animalId, setAnimalId] = useState('')
  const [vName, setVName] = useState('')
  const [vGiven, setVGiven] = useState(() => localIso())
  const [vNext, setVNext] = useState('')
  const [bType, setBType] = useState<string>(BREEDING_EVENTS[0])
  const [bOn, setBOn] = useState(() => localIso())
  const [errorKey, setErrorKey] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    const subs = [
      liveQuery(() => listActiveAnimals()).subscribe({ next: setAnimals, error: () => {} }),
    ]
    return () => subs.forEach((s) => s.unsubscribe())
  }, [])

  const selected = animalId || animals[0]?.animal_id || ''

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
    </section>
  )
}
