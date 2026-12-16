import { listActiveAnimals } from '../animals/activeHousehold'
import { useEffect, useState, type ChangeEvent } from 'react'
import { liveQuery } from 'dexie'
import { useI18n } from '../i18n/useI18n'
import type { StringKey } from '../i18n/i18n'
import type { AnimalRecord } from '../offline/types'
import { identifyWithEmbedder, type IdentificationDecision } from '../identification/identification'
import { onnxEmbedder } from '../identification/onnxEmbedder'
import { PhotoError, photoService } from '../photos/photoService'
import { savePhoto } from '../photos/savePhoto'
import { pendingUploadCount, uploadPendingPhotos } from '../photos/photoUpload'

/** Saves reference photos on the phone. Matching needs a model that does not exist yet. */
export function PhotoPanel() {
  const { t } = useI18n()
  const [animals, setAnimals] = useState<AnimalRecord[]>([])
  const [animalId, setAnimalId] = useState('')
  const [consent, setConsent] = useState(false)
  const [msg, setMsg] = useState<StringKey | null>(null)
  const [count, setCount] = useState(0)
  const [decision, setDecision] = useState<IdentificationDecision | null>(null)
  const [waiting, setWaiting] = useState(0)
  const [backupMsg, setBackupMsg] = useState<string | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [chosen, setChosen] = useState<File | null>(null)
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview) }, [preview])

  useEffect(() => {
    const sub = liveQuery(() => listActiveAnimals()).subscribe({ next: setAnimals, error: () => {} })
    return () => sub.unsubscribe()
  }, [])
  const selected = animalId || animals[0]?.animal_id || ''
  useEffect(() => {
    let live = true
    void photoService.count(selected).then((n) => live && setCount(n))
    return () => { live = false }
  }, [selected, msg])

  useEffect(() => {
    let live = true
    void pendingUploadCount().then((n) => live && setWaiting(n))
    return () => { live = false }
  }, [msg, backupMsg])

  async function backUp() {
    const r = await uploadPendingPhotos()
    const parts: string[] = []
    if (r.uploaded) parts.push(t('photo.backup.done').replace('{n}', String(r.uploaded)))
    if (r.rejected) parts.push(t('photo.backup.rejected').replace('{n}', String(r.rejected)))
    if (r.stoppedBecause) parts.push(t(`photo.backup.${r.stoppedBecause}` as StringKey))
    setBackupMsg(parts.join(' ') || t('photo.backup.done').replace('{n}', '0'))
  }

  function onFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setMsg(null)
    setChosen(file)
    setPreview(URL.createObjectURL(file))
  }

  async function save() {
    if (!chosen) return
    setMsg(null)
    try {
      await savePhoto(selected, chosen, consent)
      setChosen(null)
      setMsg('photo.saved')
    } catch (err) {
      setMsg(err instanceof PhotoError ? (`photo.err.${err.code}` as StringKey) : 'photo.err.notImage')
    }
  }

  async function onIdentify(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setChosen(null)
    setPreview(URL.createObjectURL(file))
    // The photo is only compared in memory; it is not saved.
    setDecision(await identifyWithEmbedder(onnxEmbedder, file, await photoService.references()))
  }
  const nameOf = (id: string) => animals.find((a) => a.animal_id === id)?.name_or_label || id.slice(0, 6)

  return (
    <section aria-labelledby="photo-heading">
      <h2 id="photo-heading">{t('photo.title')}</h2>
      <p role="note">{t('photo.note')}</p>
      <p>
        {t('photo.backup.waiting')}: {waiting}{' '}
        <button type="button" disabled={waiting === 0} onClick={() => void backUp()}>{t('photo.backup.button')}</button>
      </p>
      {backupMsg ? <p role="status">{backupMsg}</p> : null}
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
        <input type="file" accept="image/*" onChange={onFile} />
      </label>
      {preview ? <img className="photo-preview" src={preview} alt={t('photo.previewAlt')} /> : null}
      {chosen ? (
        <button type="button" className="btn-primary" onClick={() => void save()}>{t('photo.save')}</button>
      ) : null}
      {msg ? <p role="status">{t(msg)}</p> : null}
      <p>{t('photo.count')}: {count}</p>
      <label>
        {t('photo.who')}{' '}
        <input type="file" accept="image/*" onChange={(e) => void onIdentify(e)} />
      </label>
      {decision ? (
        <p role="status">
          {decision.kind === 'match' ? t('photo.match', { name: nameOf(decision.animal_id), score: decision.score.toFixed(2) }) : null}
          {decision.kind === 'confirm' ? t('photo.maybe', { list: decision.candidates.map((c) => `${nameOf(c.animal_id)} ${c.score.toFixed(2)}`).join(', ') }) : null}
          {decision.kind === 'unknown' ? t('photo.unknown') : null}
          {decision.kind === 'unavailable' ? decision.reason : null}
        </p>
      ) : null}
      {decision && (decision.kind === 'match' || decision.kind === 'confirm') ? (
        <p>
          {(decision.kind === 'match' ? [decision.animal_id] : decision.candidates.map((c) => c.animal_id)).map((id) => (
            <button key={id} type="button" onClick={() => { setAnimalId(id); setDecision(null) }}>
              {t('photo.yes', { name: nameOf(id) })}
            </button>
          ))}{' '}
          <button type="button" onClick={() => setDecision(null)}>{t('photo.none')}</button>
        </p>
      ) : null}
    </section>
  )
}
