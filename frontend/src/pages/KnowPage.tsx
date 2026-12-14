import { PhotoPanel } from '../components/PhotoPanel'
import { AnimalProfilePanel } from '../components/AnimalProfilePanel'
import { useRef, useState, type FormEvent } from 'react'
import {
  SPECIES_OPTIONS, AnimalFormError, EMPTY_DETAILS, animalService, detailsInput,
} from '../animals/animalService'
import { AnimalDetailFields } from '../components/AnimalDetailFields'
import { AnimalListItem } from '../components/AnimalListItem'
import { VoiceInput } from '../components/VoiceInput'
import { useI18n } from '../i18n/useI18n'
import { Icon } from '../components/Icon'
import { useLiveRecords } from '../data/useLiveRecords'

export function KnowPage() {
  const { t } = useI18n()
  const { animals: all, summary } = useLiveRecords()
  const animals = [...all].sort((a, b) => b.created_at.localeCompare(a.created_at))
  const [species, setSpecies] = useState<string>(SPECIES_OPTIONS[0])
  const [name, setName] = useState('')
  const [tag, setTag] = useState('')
  const [details, setDetails] = useState(EMPTY_DETAILS)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const [openId, setOpenId] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<'all' | 'healthy' | 'attention'>('all')
  const photoRef = useRef<HTMLDivElement>(null)

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    setError(null)
    setSaved(false)
    try {
      await animalService.registerAnimal({
        species, name_or_label: name, gov_tag_id: tag, ...detailsInput(details),
      })
      setDetails(EMPTY_DETAILS)
      setName('')
      setTag('')
      setSaved(true)
    } catch (e) {
      setError(e instanceof AnimalFormError ? t(`err.${e.code}`) : t('know.saveFailed'))
    }
  }

  const q = query.trim().toLowerCase()
  const shown = animals.filter((a) => {
    const st = summary.byAnimal.get(a.animal_id)?.status ?? 'healthy'
    if (filter === 'healthy' && st !== 'healthy') return false
    if (filter === 'attention' && st === 'healthy') return false
    return !q || `${a.name_or_label ?? ''} ${a.gov_tag_id ?? ''}`.toLowerCase().includes(q)
  })
  const nAttention = summary.attentionIds.length
  const chips: ReadonlyArray<['all' | 'healthy' | 'attention', string, number]> = [
    ['all', t('know.fAll'), animals.length],
    ['healthy', t('status.healthy'), animals.length - nAttention],
    ['attention', t('status.attention'), nAttention],
  ]

  return (
    <section className="know-page" aria-labelledby="know-heading">
      <div className="page-head">
        <div>
          <p className="page-eyebrow">{t('nav.know')} · {t('nav.know.hint')}</p>
          <h1 id="know-heading">{t('know.yourAnimals')} ({animals.length})</h1>
        </div>
        <button type="button" className="btn-primary" onClick={() => photoRef.current?.scrollIntoView?.({ behavior: 'smooth' })}>
          <Icon name="camera" size={18} /> {t('know.identify')}
        </button>
      </div>

      <div className="search-box">
        <Icon name="search" size={20} />
        <input
          type="search"
          aria-label={t('know.search')}
          placeholder={t('know.search')}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      <div className="chips" role="group" aria-label={t('know.yourAnimals')}>
        {chips.map(([id, label, n]) => (
          <button key={id} type="button" aria-pressed={filter === id} className={filter === id ? 'chip is-on' : 'chip'} onClick={() => setFilter(id)}>
            {label} ({n})
          </button>
        ))}
      </div>

      {animals.length === 0 ? (
        <p>{t('know.empty')}</p>
      ) : shown.length === 0 ? (
        <p>{t('know.noMatch')}</p>
      ) : (
        <ul className="animal-list">
          {shown.map((a) => (
            <AnimalListItem key={a.animal_id} animal={a} summary={summary.byAnimal.get(a.animal_id)} onOpen={() => setOpenId(a.animal_id)} />
          ))}
        </ul>
      )}
      {openId ? <AnimalProfilePanel animalId={openId} onClose={() => setOpenId(null)} /> : null}

      <form className="animal-form card" id="add" onSubmit={onSubmit}>
        <h2>{t('home.addAnimal')}</h2>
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
        <AnimalDetailFields species={species} value={details} onChange={setDetails} />
        <VoiceInput onTranscript={setName} />
        <button type="submit">{t('know.save')}</button>
        {error ? <p role="alert" className="form-error">{error}</p> : null}
        {saved ? <p role="status" className="form-ok">{t('know.saved')}</p> : null}
      </form>

      <div ref={photoRef}>
        <PhotoPanel />
      </div>
    </section>
  )
}
