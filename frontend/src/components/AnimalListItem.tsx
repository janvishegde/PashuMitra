import { useState, type FormEvent } from 'react'
import {
  AnimalFormError, SPECIES_OPTIONS, animalService, detailsInput, detailsOf,
} from '../animals/animalService'
import { AnimalDetailFields } from './AnimalDetailFields'
import { VoiceInput } from './VoiceInput'
import { useI18n } from '../i18n/useI18n'
import type { AnimalSummary } from '../animals/livestockSummary'
import type { AnimalRecord } from '../offline/types'
import { AnimalPhoto } from './AnimalPhoto'
import type { Reminder } from '../reminders/reminders'
import { useStatusNote } from '../data/useStatusNote'
import { StatusBadge } from './StatusBadge'


/** One saved animal with its Edit and Delete actions (delete asks first). */
export function AnimalListItem({
  animal,
  summary,
  photo,
  nextVaccine,
  onOpen,
}: {
  animal: AnimalRecord
  summary?: AnimalSummary
  photo?: string
  nextVaccine?: Reminder
  onOpen: () => void
}) {
  const { t } = useI18n()
  const note = useStatusNote()
  const [mode, setMode] = useState<'view' | 'edit' | 'confirm'>('view')
  const [species, setSpecies] = useState(animal.species)
  const [name, setName] = useState(animal.name_or_label ?? '')
  const [tag, setTag] = useState(animal.gov_tag_id ?? '')
  const [details, setDetails] = useState(() => detailsOf(animal))
  const [msg, setMsg] = useState<{ text: string; bad: boolean } | null>(null)
  const label = animal.name_or_label || t('know.unnamed')
  const speciesName = (s: string) => (s === 'buffalo' ? t('know.buffalo') : s === 'cattle' ? t('know.cow') : s)

  function startEdit() {
    setSpecies(animal.species)
    setName(animal.name_or_label ?? '')
    setTag(animal.gov_tag_id ?? '')
    setDetails(detailsOf(animal))
    setMsg(null)
    setMode('edit')
  }

  async function save(e: FormEvent) {
    e.preventDefault()
    setMsg(null)
    try {
      await animalService.updateAnimal(animal.animal_id, {
        species, name_or_label: name, gov_tag_id: tag, ...detailsInput(details, animal),
      })
      setMode('view')
      setMsg({ text: t('know.updated'), bad: false })
    } catch (err) {
      setMsg({ text: err instanceof AnimalFormError ? t(`err.${err.code}`) : t('know.saveFailed'), bad: true })
    }
  }

  async function remove() {
    try {
      await animalService.deleteAnimal(animal.animal_id)
    } catch {
      setMode('view')
      setMsg({ text: t('know.deleteFail'), bad: true })
    }
  }

  if (mode === 'edit') {
    return (
      <li className="animal-item animal-item--editing">
        <form className="animal-form" onSubmit={(e) => void save(e)} aria-label={t('know.editing', { name: label })}>
          <p className="animal-edit-title">{t('know.editing', { name: label })}</p>
          <label>
            {t('know.animalType')}
            <select value={species} onChange={(e) => setSpecies(e.target.value)}>
              {SPECIES_OPTIONS.map((s) => (
                <option key={s} value={s}>{speciesName(s)}</option>
              ))}
            </select>
          </label>
          <label>
            {t('know.name')}
            <input value={name} maxLength={120} onChange={(e) => setName(e.target.value)} />
          </label>
          <VoiceInput onTranscript={setName} />
          <label>
            {t('know.tag')}
            <input value={tag} onChange={(e) => setTag(e.target.value)} />
          </label>
          <AnimalDetailFields species={species} value={details} onChange={setDetails} />
          <div className="animal-actions">
            <button type="submit">{t('know.update')}</button>
            <button type="button" onClick={() => setMode('view')}>{t('know.cancel')}</button>
          </div>
          {msg?.bad ? <p role="alert" className="form-error">{msg.text}</p> : null}
        </form>
      </li>
    )
  }

  return (
    <li className={`animal-item${summary?.status === 'attention' ? ' animal-item--warn' : ''}`}>
      <div className="animal-cover">
        <AnimalPhoto url={photo} species={animal.species} id={animal.animal_id} breed={animal.breed} tag={animal.gov_tag_id} />
        {summary ? <StatusBadge status={summary.status} /> : null}
      </div>
      <div className="animal-main">
        <div className="animal-title">
          <button type="button" className="link-button animal-open" onClick={onOpen}>
            <strong>{label}</strong>
          </button>
          <span className="mono">{animal.gov_tag_id ? `${t('know.tagLabel')} ${animal.gov_tag_id}` : t('know.noTag')}</span>
        </div>
        <span className="muted">{speciesName(animal.species)}{animal.breed ? ` · ${animal.breed}` : ''}</span>
        <p className="animal-next">
          <span className="muted">{t('know.nextVaccine')} </span>
          <strong>{nextVaccine ? `${nextVaccine.detail} · ${nextVaccine.due_on}` : t('know.noneDue')}</strong>
        </p>
        {summary && summary.status !== 'healthy' ? <span className="animal-note">{note(summary)}</span> : null}
      </div>
      {mode === 'confirm' ? (
        <div className="animal-confirm" role="alertdialog" aria-label={t('know.deleteAsk', { name: label })}>
          <p>{t('know.deleteAsk', { name: label })}</p>
          <div className="animal-actions">
            <button type="button" className="danger" onClick={() => void remove()}>{t('know.deleteYes')}</button>
            <button type="button" onClick={() => setMode('view')}>{t('know.cancel')}</button>
          </div>
        </div>
      ) : (
        <div className="animal-actions">
          <button type="button" onClick={startEdit} aria-label={`${t('know.edit')}: ${label}`}>
            {t('know.edit')}
          </button>
          <button type="button" className="danger" onClick={() => setMode('confirm')} aria-label={`${t('know.delete')}: ${label}`}>
            {t('know.delete')}
          </button>
        </div>
      )}
      {msg ? <p role={msg.bad ? 'alert' : 'status'} className={msg.bad ? 'form-error' : 'form-ok'}>{msg.text}</p> : null}
    </li>
  )
}
