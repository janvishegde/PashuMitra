import { useEffect, useState, useSyncExternalStore } from 'react'
import { authStore } from '../auth/authStore'
import { useI18n } from '../i18n/useI18n'
import { createApiClient } from '../services/apiClient'
import { SimulatedBadge } from './SimulatedBadge'

export interface InsurerClaim {
  claim_id: string
  reference: string
  species: string
  insurer_name: string | null
  received_on: string
}

/** Claims a family approved and sent. Every one is SIMULATED; no names or places are shown. */
export function InsurerPanel() {
  const { t } = useI18n()
  const auth = useSyncExternalStore(authStore.subscribe, authStore.getState)
  const [claims, setClaims] = useState<InsurerClaim[]>([])
  useEffect(() => {
    let alive = true
    createApiClient({ token: auth.token })
      .getJson<InsurerClaim[]>('/api/v1/insurer/claims')
      .then((c) => alive && setClaims(c))
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [auth.token])
  return (
    <section className="sign-in" aria-labelledby="ins-heading">
      <h2 id="ins-heading">{t('ins.title')}</h2>
      <p className="voice-note">{t('ins.note')}</p>
      {claims.length === 0 ? <p>{t('ins.none')}</p> : null}
      <ul className="role-list">
        {claims.map((c) => (
          <li key={c.claim_id}>
            <strong>{c.reference}</strong> · {c.species} · {c.received_on.slice(0, 10)} <SimulatedBadge />
            <p>{c.insurer_name ?? ''} {t('ins.received')}</p>
          </li>
        ))}
      </ul>
    </section>
  )
}
