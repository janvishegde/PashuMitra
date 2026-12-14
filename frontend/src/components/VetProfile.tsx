import { useState } from 'react'
import { buildCaseSummary } from '../cases/caseSummary'
import { askVet, requestErrorKey, type RequestErrorKey } from '../cases/caseRequest'
import { useLiveRecords } from '../data/useLiveRecords'
import { useI18n } from '../i18n/useI18n'
import type { NearbyVet } from '../vets/nearbyVets'

const CLOSED = new Set(['resolved', 'closed'])

/** One vet's details, and the request to them: what would be shared, who gets it and what it
 * costs, before anything is asked of the family. */
export function VetProfile({
  vet,
  position,
  onAsked,
  onCheckSigns,
}: {
  vet: NearbyVet
  position: { lat: number; lon: number } | null
  onAsked: (caseId: string) => void
  onCheckSigns?: () => void
}) {
  const { t } = useI18n()
  const { animals, cases, nameOf } = useLiveRecords()
  const [picked, setPicked] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const [error, setError] = useState<RequestErrorKey | null>(null)

  const ids = new Set(animals.map((a) => a.animal_id))
  const open = cases
    .filter((c) => ids.has(c.animal_id) && !CLOSED.has(String(c.status)))
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
  const record = open.find((c) => c.case_id === picked) ?? open[0]
  const urgent = record?.triage_urgency === 'urgent'

  async function ask() {
    if (!record) return
    setBusy(true)
    setError(null)
    setDone(false)
    try {
      await askVet({
        caseId: record.case_id,
        vetId: vet.vet_id,
        objective: t('request.objective', { vet: vet.name, animal: nameOf(record.animal_id) || t('know.unnamed') }),
        urgent,
        position,
      })
      setDone(true)
      onAsked(record.case_id)
    } catch (e) {
      setError(requestErrorKey(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="vet-profile">
      <p>{t('vet.availability')}</p>
      {vet.is_simulated ? <p className="voice-note">{t('vet.fake')}</p> : null}
      <a className="vet-call" href={`tel:${vet.contact_phone}`}>{t('vet.call', { phone: vet.contact_phone })}</a>
      <h3>{t('request.title')}</h3>
      {!record ? (
        <>
          <p>{t('request.noCase')}</p>
          {onCheckSigns ? <button type="button" onClick={onCheckSigns}>{t('request.checklist')}</button> : null}
        </>
      ) : (
        <>
          <label>
            {t('request.case')}
            <select value={record.case_id} onChange={(e) => { setPicked(e.target.value); setDone(false) }}>
              {open.map((c) => (
                <option key={c.case_id} value={c.case_id}>
                  {nameOf(c.animal_id) || t('know.unnamed')} · {c.created_at.slice(0, 10)}
                </option>
              ))}
            </select>
          </label>
          {urgent ? <p className="triage-notice" role="alert">{t('request.urgent')}</p> : null}
          <p><strong>{t('request.shared')}</strong></p>
          <pre className="share-preview">
            {buildCaseSummary(animals.find((a) => a.animal_id === record.animal_id), record, null, false).lines.join('\n')}
          </pre>
          <p>{t('request.to', { vet: vet.name })}</p>
          <p>{t('request.cost')}</p>
          <p className="voice-note">{t('request.sim')}</p>
          <button type="button" className="btn-primary" disabled={busy || done} onClick={() => void ask()}>
            {t(urgent ? 'request.sendUrgent' : 'request.send')}
          </button>
        </>
      )}
      {done ? <p role="status" className="form-ok">{t('request.done')}</p> : null}
      {error ? <p role="alert" className="form-error">{t(error)}</p> : null}
    </div>
  )
}
