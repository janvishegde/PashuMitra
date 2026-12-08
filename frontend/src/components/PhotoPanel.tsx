import { useEffect, useState, type ChangeEvent } from 'react'
import { liveQuery } from 'dexie'
import { useI18n } from '../i18n/useI18n'
import type { StringKey } from '../i18n/i18n'
import { db } from '../offline/db'
import type { AnimalRecord } from '../offline/types'
import { PhotoError, photoService } from '../photos/photoService'

/** Saves reference photos on the phone. Matching needs a model that does not exist yet. */
export function PhotoPanel() {
  const { t } = useI18n()
  const [animals, setAnimals] = useState<AnimalRecord[]>([])
  const [animalId, setAnimalId] = useState('')
  const [consent, setConsent] = useState(false)
  const [msg, setMsg] = useState<StringKey | null>(null)
  const [count, setCount] = useState(0)

  useEffect(() => {
    const sub = liveQuery(() => db.animals.toArray()).subscribe({ next: setAnimals, error: () => {} })
    return () => sub.unsubscribe()
  }, [])
  const selected = animalId || animals[0]?.animal_id || ''
  useEffect(() => {
    let live = true
    void photoService.count(selected).then((n) => live && setCount(n))
    return () => { live = false }
  }, [selected, msg])

  async function onFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    try {
      await photoService.add(selected, file, consent)
      setMsg('photo.saved')
    } catch (err) {
      setMsg(err instanceof PhotoError ? (`photo.err.${err.code}` as StringKey) : 'photo.err.notImage')
    }
  }

  return (
    <section aria-labelledby="photo-heading">
      <h2 id="photo-heading">{t('photo.title')}</h2>
      <p role="note">{t('photo.note')}</p>
      <select aria-label={t('rec.animal')} value={selected} onChange={(e) => setAnimalId(e.target.value)}>
        {animals.map((a) => (
          <option key={a.animal_id} value={a.animal_id}>{a.name_or_label || a.gov_tag_id || a.animal_id.slice(0, 6)}</option>
        ))}
      </select>
      <label>
        <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} /> {t('photo.consent')}
      </label>
      <label>
        {t('photo.take')}{' '}
        <input type="file" accept="image/*" capture="environment" onChange={(e) => void onFile(e)} />
      </label>
      {msg ? <p role="status">{t(msg)}</p> : null}
      <p>{t('photo.count')}: {count}</p>
    </section>
  )
}
