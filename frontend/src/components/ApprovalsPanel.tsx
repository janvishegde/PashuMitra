import { SimulatedBadge } from './SimulatedBadge'
import { useEffect, useState } from 'react'
import { authStore } from '../auth/authStore'
import { useI18n } from '../i18n/useI18n'
import {
  fetchPendingApprovals,
  submitDecision,
  type PendingApproval,
} from '../approvals/approvalsApi'
import { accessErrorKey, decisionErrorKey } from '../services/accessErrors'
import { sendApproved, VET_REQUEST_ACTION } from '../cases/caseRequest'

/** Family approval list. Needs the internet; nothing is approved offline. */
export function ApprovalsPanel({ refreshKey = 0, onDecided }: { refreshKey?: number; onDecided?: () => void }) {
  const { t } = useI18n()
  const [items, setItems] = useState<PendingApproval[] | null>(null)
  const [name, setName] = useState('')
  type ErrorKey =
    | 'approvals.offline'
    | 'approvals.needName'
    | 'approvals.failed'
    | 'approvals.sendFailed'
    | 'approvals.ownerOnly'
    | 'auth.signInFirst'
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
      .catch((e) => {
        if (!alive) return
        setItems(null)
        setError(accessErrorKey(e) ?? 'approvals.offline')
      })
    return () => {
      alive = false
    }
  }, [reload, refreshKey])

  async function decide(item: PendingApproval, approved: boolean) {
    try {
      // Signed in: the server records the verified owner and ignores this typed name.
      const signedInName = authStore.getState().user
      await submitDecision(
        item,
        approved,
        authStore.getToken() ? (signedInName?.display_name ?? signedInName?.phone ?? name) : name,
      )
      // Approving a request is what sends it. If sending fails the timeline offers it again.
      if (approved && item.action_type === VET_REQUEST_ACTION) {
        await sendApproved(item.run_id).catch(() => setError('approvals.sendFailed'))
      }
      setReload((n) => n + 1)
      onDecided?.()
    } catch (e) {
      setError(e instanceof RangeError ? 'approvals.needName' : (decisionErrorKey(e) ?? 'approvals.failed'))
    }
  }

  return (
    <section className="approvals-panel" aria-labelledby="approvals-heading">
      <h2 id="approvals-heading">{t('approvals.title')}</h2>
      {error ? <p role="alert" className="form-error">{t(error)}</p> : null}
      {items && items.length === 0 ? <p>{t('approvals.none')}</p> : null}
      {items && items.length > 0 ? (
        <>
          <p className="voice-note">{t('approvals.free')}</p>
          <label className="animal-form">
            {t('approvals.yourName')}
            <input value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
          </label>
          <ul className="animal-list">
            {items.map((i) => (
              <li key={`${i.run_id}-${i.action_id}`}>
                <strong>{i.objective}</strong>
                <span>{i.case_context}</span>
                <SimulatedBadge show={Boolean(i.is_simulated)} />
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
