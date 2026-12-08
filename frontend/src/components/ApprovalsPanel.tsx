import { useEffect, useState } from 'react'
import { useI18n } from '../i18n/useI18n'
import {
  fetchPendingApprovals,
  submitDecision,
  type PendingApproval,
} from '../approvals/approvalsApi'

/** Family approval list. Needs the internet; nothing is approved offline. */
export function ApprovalsPanel() {
  const { t } = useI18n()
  const [items, setItems] = useState<PendingApproval[] | null>(null)
  const [name, setName] = useState('')
  type ErrorKey = 'approvals.offline' | 'approvals.needName' | 'approvals.failed'
  const [error, setError] = useState<ErrorKey | null>(null)

  const [reload, setReload] = useState(0)

  useEffect(() => {
    let alive = true
    fetchPendingApprovals()
      .then((list) => {
        if (!alive) return
        setItems(list)
        setError(null)
      })
      .catch(() => {
        if (!alive) return
        setItems(null)
        setError('approvals.offline')
      })
    return () => {
      alive = false
    }
  }, [reload])

  async function decide(item: PendingApproval, approved: boolean) {
    try {
      await submitDecision(item, approved, name)
      setReload((n) => n + 1)
    } catch (e) {
      setError(e instanceof RangeError ? 'approvals.needName' : 'approvals.failed')
    }
  }

  return (
    <section className="approvals-panel" aria-labelledby="approvals-heading">
      <h2 id="approvals-heading">{t('approvals.title')}</h2>
      {error ? <p role="alert" className="form-error">{t(error)}</p> : null}
      {items && items.length === 0 ? <p>{t('approvals.none')}</p> : null}
      {items && items.length > 0 ? (
        <>
          <label className="animal-form">
            {t('approvals.yourName')}
            <input value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
          </label>
          <ul className="animal-list">
            {items.map((i) => (
              <li key={`${i.run_id}-${i.action_id}`}>
                <strong>{i.objective}</strong>
                <span>{i.case_context}</span>
                {i.is_simulated ? <span className="coming-soon-pill">SIMULATED</span> : null}
                <button type="button" onClick={() => void decide(i, true)}>{t('approvals.approve')}</button>
                <button type="button" onClick={() => void decide(i, false)}>{t('approvals.reject')}</button>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </section>
  )
}
