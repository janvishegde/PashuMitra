import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { liveQuery } from 'dexie'
import { authStore } from '../auth/authStore'
import { db } from '../offline/db'
import type { CaseRecord } from '../offline/types'
import { API_BASE_URL } from '../config'
import { createApiClient } from '../services/apiClient'
import { SimulatedBadge } from './SimulatedBadge'

interface Claim {
  claim_id: string
  status: string
  payload: { family_input: Record<string, string | null>; documents?: Record<string, boolean> }
  missing_fields: string[]
  simulated_reference: string | null
  notice: string
}
interface Doc { key: string; label: string; provided: boolean }

const FIELDS: Array<[string, string]> = [
  ['insurer_name', 'Insurer'],
  ['policy_number', 'Policy number'],
  ['incident_date', 'Incident date (YYYY-MM-DD)'],
  ['incident_description', 'What happened'],
]

/** Insurance claim DRAFT for the latest case. Online only; nothing goes to an insurer. */
export function ClaimPanel() {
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
      try { await fn() } catch { setMsg('Could not reach the server, or this is not allowed.') }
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
    return <section><h2>Insurance claim draft</h2><p>The latest case has not reached the server yet. Sync first.</p></section>
  }

  return (
    <section aria-labelledby="claim-heading">
      <h2 id="claim-heading">Insurance claim draft <SimulatedBadge /></h2>
      <p role="note">Nothing is sent to an insurer. The family approves before any (simulated) submission.</p>
      {!claim ? (
        <button type="button" onClick={() => void run(async () => {
          await refresh(await api.postJson<Claim>('/api/v1/claims', { case_id: latest.case_id }))
        })}>Start a claim draft for the latest case</button>
      ) : (
        <>
          {FIELDS.map(([key, label]) => (
            <label key={key} style={{ display: 'block' }}>
              {label}{' '}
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
          <h3>Supporting documents (you keep the originals)</h3>
          <ul>
            {docs.map((d) => (
              <li key={d.key}><label>
                <input type="checkbox" checked={d.provided} disabled={claim.status !== 'draft'}
                  onChange={(e) => { const provided = e.target.checked; void run(async () => {
                    await refresh(await api.putJson<Claim>(`/api/v1/claims/${claim.claim_id}/documents/${d.key}`, { provided }))
                  }) }} /> {d.label}
              </label></li>
            ))}
          </ul>
          <p>Missing: {claim.missing_fields.join(', ') || 'nothing'}</p>
          {claim.status === 'draft' ? (
            <p>
              <button type="button" disabled={claim.missing_fields.length > 0} onClick={() => void run(async () => {
                await api.postJson(`/api/v1/claims/${claim.claim_id}/approval`, { approved: true, approver_label: auth.user?.display_name || 'Household owner' })
                await refresh(await api.postJson<Claim>(`/api/v1/claims/${claim.claim_id}/submit-simulated`, {}))
              })}>Approve and submit (simulated)</button>
            </p>
          ) : <p role="status">{claim.notice} Reference {claim.simulated_reference}.</p>}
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
            })}>Download draft (text)</button>
          </p>
        </>
      )}
      {msg ? <p role="alert">{msg}</p> : null}
    </section>
  )
}
