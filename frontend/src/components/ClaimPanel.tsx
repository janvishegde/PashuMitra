import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { liveQuery } from 'dexie'
import { authStore } from '../auth/authStore'
import { db } from '../offline/db'
import type { CaseRecord } from '../offline/types'
import { API_BASE_URL } from '../config'
import { accessErrorKey, decisionErrorKey } from '../services/accessErrors'
import { createApiClient } from '../services/apiClient'
import { SimulatedBadge } from './SimulatedBadge'
import { useI18n } from '../i18n/useI18n'
import type { StringKey } from '../i18n/i18n'

interface Claim {
  claim_id: string
  status: string
  payload: { family_input: Record<string, string | null>; documents?: Record<string, boolean> }
  missing_fields: string[]
  simulated_reference: string | null
  notice: string
}
interface Doc { key: string; label: string; provided: boolean }

const FIELDS = ['insurer_name', 'policy_number', 'incident_date', 'incident_description'] as const

/** Insurance claim DRAFT for the latest case. Online only; nothing goes to an insurer. */
export function ClaimPanel() {
  const { t } = useI18n()
  const auth = useSyncExternalStore(authStore.subscribe, authStore.getState)
  const [latest, setLatest] = useState<CaseRecord | null>(null)
  const [claim, setClaim] = useState<Claim | null>(null)
  const [docs, setDocs] = useState<Doc[]>([])
  const [msg, setMsg] = useState<string | null>(null)
  const api = createApiClient({ token: auth.token })
  // Edits are sent one after another, so a slow earlier reply can never overwrite a newer one.
  const queue = useRef<Promise<void>>(Promise.resolve())

  useEffect(() => {
    const sub = liveQuery(async () => {
      const all = await db.cases.toArray()
      return all.sort((a, b) => b.created_at.localeCompare(a.created_at))[0] ?? null
    }).subscribe({ next: setLatest, error: () => {} })
    return () => sub.unsubscribe()
  }, [])

  function run(fn: () => Promise<void>): Promise<void> {
    setMsg(null)
    const next = queue.current.then(async () => {
      try { await fn() } catch (e) { setMsg(t(accessErrorKey(e) ?? 'claim.err')) }
    })
    queue.current = next
    return next
  }
  async function refresh(c: Claim) {
    setClaim(c)
    setDocs(await api.getJson<Doc[]>(`/api/v1/claims/${c.claim_id}/documents`))
  }
  if (!latest) return null
  if (!latest.version) {
    return <section><h2>{t('claim.title')}</h2><p>{t('claim.noSync')}</p></section>
  }

  return (
    <section aria-labelledby="claim-heading">
      <h2 id="claim-heading">{t('claim.title')} <SimulatedBadge /></h2>
      <p role="note">{t('claim.note')}</p>
      {!claim ? (
        <button type="button" onClick={() => void run(async () => {
          await refresh(await api.postJson<Claim>('/api/v1/claims', { case_id: latest.case_id }))
        })}>{t('claim.start')}</button>
      ) : (
        <>
          {FIELDS.map((key) => (
            <label key={key} style={{ display: 'block' }}>
              {t(`claim.f.${key}`)}{' '}
              <input defaultValue={claim.payload.family_input[key] ?? ''} disabled={claim.status !== 'draft'}
                onBlur={(e) => { const value = e.target.value; void run(async () => {
                  const r = await fetch(`${API_BASE_URL}/api/v1/claims/${claim.claim_id}`, {
                    method: 'PATCH',
                    headers: { 'Content-Type': 'application/json', ...(auth.token ? { Authorization: `Bearer ${auth.token}` } : {}) },
                    body: JSON.stringify({ [key]: value }),
                  })
                  if (!r.ok) throw new Error(String(r.status))
                  await refresh(await r.json())
                }) }} />
            </label>
          ))}
          <h3>{t('claim.docs')}</h3>
          <ul>
            {docs.map((d) => (
              <li key={d.key}><label>
                <input type="checkbox" checked={d.provided} disabled={claim.status !== 'draft'}
                  onChange={(e) => { const provided = e.target.checked; void run(async () => {
                    await refresh(await api.putJson<Claim>(`/api/v1/claims/${claim.claim_id}/documents/${d.key}`, { provided }))
                  }) }} /> {t(`claim.d.${d.key}` as StringKey)}
              </label></li>
            ))}
          </ul>
          <p>{t('claim.missing', { list: claim.missing_fields.map((f) => t(`claim.f.${f}` as StringKey)).join(', ') || t('claim.nothing') })}</p>
          {claim.status === 'draft' ? (
            <p>
              <button type="button" disabled={claim.missing_fields.length > 0} onClick={() => void run(async () => {
                try {
                  await api.postJson(`/api/v1/claims/${claim.claim_id}/approval`, { approved: true, approver_label: auth.user?.display_name || t('claim.owner') })
                } catch (e) {
                  const key = decisionErrorKey(e)
                  if (!key) throw e
                  setMsg(t(key))
                  return
                }
                await refresh(await api.postJson<Claim>(`/api/v1/claims/${claim.claim_id}/submit-simulated`, {}))
              })}>{t('claim.submit')}</button>
            </p>
          ) : <p role="status">{claim.notice} {t('claim.reference', { r: claim.simulated_reference ?? '' })}</p>}
          <p>
            <button type="button" onClick={() => void run(async () => {
              const r = await fetch(`${API_BASE_URL}/api/v1/claims/${claim.claim_id}/export`, {
                headers: auth.token ? { Authorization: `Bearer ${auth.token}` } : {},
              })
              if (!r.ok) throw new Error(String(r.status))
              const url = URL.createObjectURL(await r.blob())
              const a = document.createElement('a')
              a.href = url
              a.download = `claim-draft-${claim.claim_id}.txt`
              a.click()
              URL.revokeObjectURL(url)
            })}>{t('claim.download')}</button>
          </p>
        </>
      )}
      {msg ? <p role="alert">{msg}</p> : null}
    </section>
  )
}
