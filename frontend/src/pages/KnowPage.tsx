import { OffersPanel } from '../components/OffersPanel'
import { PhotoPanel } from '../components/PhotoPanel'
import { AnimalProfilePanel } from '../components/AnimalProfilePanel'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import {
  SPECIES_OPTIONS, AnimalFormError, EMPTY_DETAILS, animalService, detailsInput,
} from '../animals/animalService'
import { AnimalDetailFields } from '../components/AnimalDetailFields'
import { AnimalListItem } from '../components/AnimalListItem'
import { VoiceInput } from '../components/VoiceInput'
import { useI18n } from '../i18n/useI18n'
import { isUrgentOpen } from '../offers/offersLogic'
import { Icon } from '../components/Icon'
import { useLiveRecords } from '../data/useLiveRecords'
import { useAnimalPhotos } from '../data/useAnimalPhotos'

/** Where a shortcut on Home should land. */
export type KnowTarget = { to: 'add' | 'photo' } | { to: 'animal'; id: string }

export function KnowPage({ target }: { target?: KnowTarget }) {
  const { t } = useI18n()
  const { animals: all, cases, summary, reminders } = useLiveRecords()
  const photos = useAnimalPhotos()
  const animals = [...all].sort((a, b) => b.created_at.localeCompare(a.created_at))
  const [species, setSpecies] = useState<string>(SPECIES_OPTIONS[0])
  const [name, setName] = useState('')
  const [tag, setTag] = useState('')
  const [details, setDetails] = useState(EMPTY_DETAILS)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const [openId, setOpenId] = useState<string | null>(target?.to === 'animal' ? target.id : null)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<'all' | 'healthy' | 'attention'>('all')
  const [kind, setKind] = useState('all')
  const addRef = useRef<HTMLFormElement>(null)
  const photoRef = useRef<HTMLDivElement>(null)
  const show = (el: HTMLElement | null) => el?.scrollIntoView?.({ behavior: 'smooth' })

  useEffect(() => {
    if (target?.to === 'add') show(addRef.current)
    if (target?.to === 'photo') show(photoRef.current)
  }, [target])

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
    if (kind !== 'all' && a.species !== kind) return false
    return !q || `${a.name_or_label ?? ''} ${a.gov_tag_id ?? ''}`.toLowerCase().includes(q)
  })
  return (
    <section className="know-page" aria-labelledby="know-heading">
      <div className="page-head">
        <div>
          <h1 id="know-heading">{t('know.yourAnimals')} ({animals.length})</h1>
          <p className="page-sub">{t('know.sub')}</p>
        </div>
        <div className="page-actions">
          <button type="button" onClick={() => show(photoRef.current)}>
            <Icon name="scan" size={18} /> {t('know.identify')}
          </button>
          <button type="button" className="btn-primary" onClick={() => show(addRef.current)}>
            <Icon name="plus" size={18} /> {t('home.addAnimal')}
          </button>
        </div>
      </div>

      <OffersPanel openCase={cases.some(isUrgentOpen)} />

      <div className="filters">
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
        <select aria-label={t('know.byStatus')} value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)}>
          <option value="all">{t('know.allStatuses')}</option>
          <option value="healthy">{t('status.healthy')}</option>
          <option value="attention">{t('status.attention')}</option>
        </select>
        <select aria-label={t('know.bySpecies')} value={kind} onChange={(e) => setKind(e.target.value)}>
          <option value="all">{t('know.allSpecies')}</option>
          <option value="cattle">{t('know.cow')}</option>
          <option value="buffalo">{t('know.buffalo')}</option>
        </select>
      </div>

      {animals.length === 0 ? (
        <div className="empty"><Icon name="paw" size={28} /><p>{t('know.empty')}</p></div>
      ) : shown.length === 0 ? (
        <div className="empty"><Icon name="search" size={28} /><p>{t('know.noMatch')}</p></div>
      ) : (
        <ul className="animal-list">
          {shown.map((a) => (
            <AnimalListItem
              key={a.animal_id}
              animal={a}
              summary={summary.byAnimal.get(a.animal_id)}
              photo={photos.get(a.animal_id)}
              nextVaccine={reminders.find((r) => r.kind === 'vaccination_due' && r.animal_id === a.animal_id)}
              onOpen={() => setOpenId(a.animal_id)}
            />
          ))}
        </ul>
      )}
      {openId ? <AnimalProfilePanel animalId={openId} onClose={() => setOpenId(null)} /> : null}

      <form className="animal-form card" id="add" ref={addRef} onSubmit={onSubmit}>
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
