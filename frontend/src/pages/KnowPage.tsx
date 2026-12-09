import { listActiveAnimals } from '../animals/activeHousehold'
import { PhotoPanel } from '../components/PhotoPanel'
import { AnimalProfilePanel } from '../components/AnimalProfilePanel'
import { useEffect, useState, type FormEvent } from 'react'
import { liveQuery } from 'dexie'
import { SPECIES_OPTIONS, AnimalFormError, animalService } from '../animals/animalService'
import { AskPanel } from '../components/AskPanel'
import { VoiceInput } from '../components/VoiceInput'
import { SUPPORTED_LANGUAGES, isLanguage } from '../i18n/i18n'
import { useI18n } from '../i18n/useI18n'
import type { AnimalRecord } from '../offline/types'

export function KnowPage() {
  const { t, lang, setLanguage } = useI18n()
  const [animals, setAnimals] = useState<AnimalRecord[]>([])
  const [species, setSpecies] = useState<string>(SPECIES_OPTIONS[0])
  const [name, setName] = useState('')
  const [tag, setTag] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const [openId, setOpenId] = useState<string | null>(null)

  useEffect(() => {
    const sub = liveQuery(() => listActiveAnimals()).subscribe({
      next: (rows) =>
        setAnimals([...rows].sort((a, b) => b.created_at.localeCompare(a.created_at))),
      error: () => {},
    })
    return () => sub.unsubscribe()
  }, [])

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    setError(null)
    setSaved(false)
    try {
      await animalService.registerAnimal({ species, name_or_label: name, gov_tag_id: tag })
      setName('')
      setTag('')
      setSaved(true)
    } catch (e) {
      setError(
        e instanceof AnimalFormError ? t(`err.${e.code}`) : t('know.saveFailed'),
      )
    }
  }

  return (
    <section className="know-page" aria-labelledby="know-heading">
      <h1 id="know-heading">{t('know.title')}</h1>
      <label className="lang-picker">
        {t('lang.label')}
        <select value={lang} onChange={(e) => isLanguage(e.target.value) && void setLanguage(e.target.value)}>
          {SUPPORTED_LANGUAGES.map((l) => (
            <option key={l.code} value={l.code}>{l.label}</option>
          ))}
        </select>
      </label>

      <form className="animal-form" onSubmit={onSubmit}>
        <label>
          {t('know.animalType')}
          <select value={species} onChange={(e) => setSpecies(e.target.value)}>
            {SPECIES_OPTIONS.map((s) => (
              <option key={s} value={s}>
                {s === 'cattle' ? t('know.cow') : t('know.buffalo')}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t('know.name')}
          <input value={name} maxLength={120} onChange={(e) => setName(e.target.value)} />
        </label>
        <label>
          {t('know.tag')}
          <input value={tag} onChange={(e) => setTag(e.target.value)} />
        </label>
        <VoiceInput onTranscript={setName} />
        <button type="submit">{t('know.save')}</button>
        {error ? <p role="alert" className="form-error">{error}</p> : null}
        {saved ? (
          <p role="status" className="form-ok">{t('know.saved')}</p>
        ) : null}
      </form>

      <h2>{t('know.listTitle')} ({animals.length})</h2>
      {animals.length === 0 ? (
        <p>{t('know.empty')}</p>
      ) : (
        <ul className="animal-list">
          {animals.map((a) => (
            <li key={a.animal_id}>
              <button type="button" className="link-button" onClick={() => setOpenId(a.animal_id)}>
                <strong>{a.name_or_label || t('know.unnamed')}</strong>
              </button>
              <span>{a.species}</span>
              <span>{a.gov_tag_id ? `${t('know.tagLabel')} ${a.gov_tag_id}` : t('know.noTag')}</span>
            </li>
          ))}
        </ul>
      )}
      {openId ? <AnimalProfilePanel animalId={openId} onClose={() => setOpenId(null)} /> : null}
      <PhotoPanel />
      <AskPanel />
    </section>
  )
}
