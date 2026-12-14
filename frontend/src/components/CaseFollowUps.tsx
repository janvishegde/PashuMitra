import { useState } from 'react'
import { useLiveRecords, todayIso } from '../data/useLiveRecords'
import { useI18n } from '../i18n/useI18n'
import type { CaseRecord } from '../offline/types'
import { RecordError, recordsService } from '../records/recordsService'

const CLOSED = new Set(['resolved', 'closed'])

/** Open cases, each with a day the farmer can choose to be reminded to look again. */
export function CaseFollowUps() {
  const { t } = useI18n()
  const { animals, cases, events, nameOf } = useLiveRecords()
  const ids = new Set(animals.map((a) => a.animal_id))
  const open = cases
    .filter((c) => ids.has(c.animal_id) && !CLOSED.has(String(c.status)))
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
  if (open.length === 0) return null

  return (
    <section aria-labelledby="follow-heading" className="records-panel">
      <h2 id="follow-heading">{t('follow.title')}</h2>
      <ul className="reminder-list">
        {open.map((c) => (
          <CaseRow
            key={c.case_id}
            record={c}
            who={nameOf(c.animal_id) || t('know.unnamed')}
            pending={events.find((e) => e.case_id === c.case_id && e.follow_up_on && !e.follow_up_done_on)?.follow_up_on}
          />
        ))}
      </ul>
    </section>
  )
}

function CaseRow({ record, who, pending }: { record: CaseRecord; who: string; pending?: string | null }) {
  const { t } = useI18n()
  const [date, setDate] = useState('')
  const [errorKey, setErrorKey] = useState<string | null>(null)

  async function set() {
    setErrorKey(null)
    try {
      await recordsService.addCaseFollowUp(record.animal_id, record.case_id, date)
      setDate('')
    } catch (e) {
      setErrorKey(e instanceof RecordError ? `rec.err.${e.code}` : 'rec.err.failed')
    }
  }

  return (
    <li className="reminder">
      <h3 className="card-title">{who}</h3>
      <p className="muted">{record.created_at.slice(0, 10)} · {record.farmer_observations}</p>
      {record.triage_urgency === 'urgent' ? <p className="triage-notice" role="note">{t('follow.urgent')}</p> : null}
      {pending ? (
        <p role="status">{t('follow.set', { d: pending })}</p>
      ) : (
        <div className="reminder-edit">
          <label>
            {t('health.followUpOn')}
            <input type="date" value={date} min={todayIso()} onChange={(e) => setDate(e.target.value)} />
          </label>
          <button type="button" disabled={!date} onClick={() => void set()}>{t('follow.add')}</button>
        </div>
      )}
      {errorKey ? <p role="alert" className="form-error">{t(errorKey as never)}</p> : null}
    </li>
  )
}
