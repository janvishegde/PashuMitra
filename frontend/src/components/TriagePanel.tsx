import { useEffect, useState } from 'react'
import { liveQuery } from 'dexie'
import { listActiveAnimals } from '../animals/activeHousehold'
import { useI18n } from '../i18n/useI18n'
import type { AnimalRecord } from '../offline/types'
import { evaluateTriage, triageRules, type Answer } from '../triage/triage'
import { triageCaseService } from '../triage/triageCase'
import { speaker } from '../voice/speak'
import { SpeakButton } from './SpeakButton'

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

/** The emergency warning-sign checklist (rules from the triage engine) with save-as-case. */
export function TriagePanel({ onFindVet }: { onFindVet?: () => void }) {
  const { t, lang, bcp47 } = useI18n()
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
  const message = result.message[lang]
  const urgent = result.urgency === 'urgent'

  // An urgent warning is read out as soon as the answers call for it.
  useEffect(() => {
    if (urgent) void speaker.speak('triage', message, bcp47)
    return () => speaker.stop()
  }, [urgent, message, bcp47])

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
    <section aria-labelledby="triage-heading" className="ask-card ask-card--warn">
      <h2 id="triage-heading" className="card-title"><span aria-hidden="true">🚨 </span>{t('ask.checklistTitle')}</h2>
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
            <p>{lang === 'kn' ? q.text_kn : lang === 'hi' ? q.text_hi : q.text}</p>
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
      <div role="status" aria-live="polite" className={`triage-result triage-result--${result.urgency}`}>
        {message}
      </div>
      {result.urgency !== 'incomplete' ? <SpeakButton id="triage" text={message} /> : null}
      {result.urgency === 'urgent' && onFindVet ? (
        <button type="button" onClick={onFindVet}>{t('ask.findVet')}</button>
      ) : null}
      <label className="consent-row">
        <input type="checkbox" checked={shareArea} onChange={(e) => setShareArea(e.target.checked)} />
        {t('watch.area')}
      </label>
      <button type="button" disabled={!animalId || result.urgency === 'incomplete'} onClick={() => void save()}>
        {t('watch.save')}
      </button>
      {saved ? <p role="status" className="form-ok">{t('watch.saved')}</p> : null}
      {error ? <p role="alert" className="form-error">{error}</p> : null}
    </section>
  )
}
