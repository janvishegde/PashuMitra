import { listActiveAnimals } from '../animals/activeHousehold'
import { useEffect, useState } from 'react'
import { liveQuery } from 'dexie'
import { RecordsPanel } from '../components/RecordsPanel'
import { useI18n } from '../i18n/useI18n'
import type { AnimalRecord } from '../offline/types'
import { evaluateTriage, triageRules, type Answer } from '../triage/triage'
import { triageCaseService } from '../triage/triageCase'

const ANSWERS: Answer[] = ['yes', 'no', 'unsure']

/** One position fix, or null if unavailable or refused. Never blocks saving the case. */
function currentPosition(): Promise<{ latitude: number; longitude: number } | null> {
  return new Promise((resolve) => {
    if (!('geolocation' in navigator)) return resolve(null)
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ latitude: p.coords.latitude, longitude: p.coords.longitude }),
      () => resolve(null),
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 300_000 },
    )
  })
}

export function WatchPage() {
  const { t, lang } = useI18n()
  const [animals, setAnimals] = useState<AnimalRecord[]>([])
  const [animalId, setAnimalId] = useState('')
  const [answers, setAnswers] = useState<Record<string, Answer>>({})
  const [saved, setSaved] = useState(false)
  const [shareArea, setShareArea] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const sub = liveQuery(() => listActiveAnimals()).subscribe({ next: setAnimals, error: () => {} })
    return () => sub.unsubscribe()
  }, [])

  const result = evaluateTriage(answers)
  const label = (a: Answer) => t(`watch.${a}`)

  async function save() {
    setError(null)
    setSaved(false)
    try {
      const position = shareArea ? await currentPosition() : null
      await triageCaseService.saveChecklistAsCase(animalId, answers, position)
      setSaved(true)
      setAnswers({})
    } catch {
      setError(t('watch.saveFailed'))
    }
  }

  return (
    <section className="watch-page" aria-labelledby="watch-heading">
      <h1 id="watch-heading">{t('watch.title')}</h1>
      <p className="triage-notice" role="note">{t('watch.unreviewed')}</p>

      <label className="animal-form">
        {t('watch.animal')}
        <select value={animalId} onChange={(e) => setAnimalId(e.target.value)}>
          <option value="">—</option>
          {animals.map((a) => (
            <option key={a.animal_id} value={a.animal_id}>
              {a.name_or_label || t('know.unnamed')} ({a.gov_tag_id ?? t('know.noTag')})
            </option>
          ))}
        </select>
      </label>

      <ol className="triage-list">
        {triageRules.questions.map((q) => (
          <li key={q.id}>
            <p>{lang === 'kn' ? q.text_kn : q.text}</p>
            <div role="group" aria-label={q.text} className="triage-answers">
              {ANSWERS.map((a) => (
                <button
                  key={a}
                  type="button"
                  aria-pressed={answers[q.id] === a}
                  className={answers[q.id] === a ? 'triage-answer triage-answer--on' : 'triage-answer'}
                  onClick={() => setAnswers((prev) => ({ ...prev, [q.id]: a }))}
                >
                  {label(a)}
                </button>
              ))}
            </div>
          </li>
        ))}
      </ol>

      <div
        role="status"
        aria-live="polite"
        className={`triage-result triage-result--${result.urgency}`}
      >
        {lang === 'kn' ? result.message.kn : result.message.en}
      </div>

      <label className="consent-row">
        <input type="checkbox" checked={shareArea} onChange={(e) => setShareArea(e.target.checked)} />
        Add my approximate area (about 11 km) for the cooperative map. Kept only if the household agreed to location sharing.
      </label>
      <button
        type="button"
        disabled={!animalId || result.urgency === 'incomplete'}
        onClick={() => void save()}
      >
        {t('watch.save')}
      </button>
      {saved ? <p role="status" className="form-ok">{t('watch.saved')}</p> : null}
      {error ? <p role="alert" className="form-error">{error}</p> : null}
      <RecordsPanel />
    </section>
  )
}
