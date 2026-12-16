import { useEffect, useState } from 'react'
import {
  fetchTimeline, requestErrorKey, sendApproved, type CaseTimelineData, type RequestErrorKey,
} from '../cases/caseRequest'
import { useLiveRecords } from '../data/useLiveRecords'
import { useI18n } from '../i18n/useI18n'
import { recordsService } from '../records/recordsService'
import { useTick } from '../useTick'
import { stepStyle } from '../cases/stepStyle'
import { Icon } from './Icon'
import { SimulatedBadge } from './SimulatedBadge'

const CLOSED = new Set(['resolved', 'closed'])

/** What has happened to a case, in order and in plain words. */
export function CaseTimeline({
  caseId,
  onPick,
  refreshKey,
  onChange,
}: {
  caseId: string
  onPick: (caseId: string) => void
  refreshKey: number
  onChange: () => void
}) {
  const { t, bcp47 } = useI18n()
  const { animals, cases, nameOf } = useLiveRecords()
  const [data, setData] = useState<CaseTimelineData | null>(null)
  const [error, setError] = useState<RequestErrorKey | null>(null)
  const [confirming, setConfirming] = useState(false)

  const ids = new Set(animals.map((a) => a.animal_id))
  const mine = cases
    .filter((c) => ids.has(c.animal_id))
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
  const record =
    mine.find((c) => c.case_id === caseId) ?? mine.find((c) => !CLOSED.has(String(c.status))) ?? mine[0]
  const id = record?.case_id
  const version = record?.version
  const tick = useTick()

  useEffect(() => {
    if (!id) return
    let live = true
    fetchTimeline(id)
      .then((d) => {
        if (!live) return
        setData(d)
        setError(null)
      })
      .catch((e) => {
        if (!live) return
        setData(null)
        setError(requestErrorKey(e))
      })
    return () => { live = false }
    // `version` changes when the case reaches the server, so the list catches up by itself.
  }, [id, version, refreshKey, tick])

  if (!record) return null
  const shown = data?.case_id === record.case_id ? data : null
  const closed = CLOSED.has(String(record.status))
  const state = closed ? 'closed' : shown?.state
  const when = (iso: string) =>
    new Intl.DateTimeFormat(bcp47, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso))

  async function send() {
    if (!shown?.run_id) return
    setError(null)
    try {
      await sendApproved(shown.run_id)
    } catch (e) {
      setError(requestErrorKey(e))
    }
    onChange()
  }

  async function close() {
    setConfirming(false)
    await recordsService.closeCase(record!.case_id)
    onChange()
  }

  return (
    <section aria-labelledby="timeline-heading" className="records-panel">
      <h2 id="timeline-heading">{t('tl.title')}</h2>
      <label>
        {t('request.case')}
        <select value={record.case_id} onChange={(e) => { onPick(e.target.value); setConfirming(false) }}>
          {mine.map((c) => (
            <option key={c.case_id} value={c.case_id}>
              {nameOf(c.animal_id) || t('know.unnamed')} · {c.created_at.slice(0, 10)}
            </option>
          ))}
        </select>
      </label>
      <p className="muted">{record.farmer_observations}</p>
      {state ? <p role="status" className={`tl-state tl-state--${state}`}>{t(`tl.state.${state}` as never)}</p> : null}
      {shown ? (
        <ol className="timeline">
          {shown.events.map((e, i) => (
            <li key={i} className={`tl-step tl-step--${stepStyle(e.kind).tone}${i === shown.events.length - 1 ? ' tl-step--now' : ''}`}>
              <span className="tl-dot"><Icon name={stepStyle(e.kind).icon} size={20} /></span>
              <div className="tl-body">
              <span className="mono muted">{when(e.at)}</span>
              <strong>
                {t(`tl.event.${e.kind}` as never, { vet: e.vet_name ?? t('tl.aVet'), by: e.by ?? t('prof.someone') })}
                {e.verified === false ? ` ${t('tl.unverified')}` : ''}
              </strong>
                {e.text ? <q className="tl-note">{e.text}</q> : null}
              <SimulatedBadge show={e.simulated} />
              </div>
            </li>
          ))}
        </ol>
      ) : (
        <p>{t('tl.recorded', { d: record.created_at.slice(0, 10) })}</p>
      )}
      {error ? <p role="note" className="voice-note">{t(error)}</p> : null}
      {!closed && shown?.state === 'approved_not_sent' ? (
        <button type="button" className="btn-primary" onClick={() => void send()}>{t('tl.sendNow')}</button>
      ) : null}
      <button type="button" onClick={onChange}>{t('tl.refresh')}</button>
      {closed ? null : confirming ? (
        <div role="group" aria-label={t('tl.close')}>
          <p>{t('tl.closeConfirm')}</p>
          <button type="button" onClick={() => void close()}>{t('tl.yes')}</button>
          <button type="button" onClick={() => setConfirming(false)}>{t('tl.no')}</button>
        </div>
      ) : (
        <button type="button" onClick={() => setConfirming(true)}>{t('tl.close')}</button>
      )}
    </section>
  )
}
