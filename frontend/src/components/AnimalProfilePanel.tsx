import { useEffect, useState, useSyncExternalStore } from 'react'
import { liveQuery } from 'dexie'
import { loadAnimalProfile, type AnimalProfile } from '../animals/animalProfile'
import { authStore } from '../auth/authStore'
import { createApiClient } from '../services/apiClient'

interface ServerChange {
  change_id: string
  entity_type: string
  version: number
  kind: string
  changes: Record<string, [unknown, unknown]>
  changed_by: string | null
  created_at: string
}

const show = (v: unknown) => (v === null || v === undefined || v === '' ? '(empty)' : String(v))

/** One animal's record: details, cases, vaccinations, breeding events and local changes. */
export function AnimalProfilePanel({ animalId, onClose }: { animalId: string; onClose: () => void }) {
  const [p, setP] = useState<AnimalProfile | null>(null)
  const auth = useSyncExternalStore(authStore.subscribe, authStore.getState)
  const [history, setHistory] = useState<ServerChange[] | null>(null)
  useEffect(() => {
    if (!auth.token) return
    let live = true
    createApiClient({ token: auth.token })
      .getJson<ServerChange[]>(`/api/v1/animals/${animalId}/history`)
      .then((h) => live && setHistory(h))
      .catch(() => live && setHistory(null)) // offline or not synced yet: the local list still shows
    return () => { live = false }
  }, [animalId, auth.token])
  useEffect(() => {
    const sub = liveQuery(() => loadAnimalProfile(animalId)).subscribe({ next: setP, error: () => {} })
    return () => sub.unsubscribe()
  }, [animalId])
  if (!p) return null
  return (
    <section aria-labelledby="profile-heading" className="settings-panel">
      <h2 id="profile-heading">{p.animal.name_or_label || 'Unnamed animal'}</h2>
      <p>
        {p.animal.species} · {p.animal.gov_tag_id ? `Tag ${p.animal.gov_tag_id}` : 'No tag'} ·{' '}
        {p.photoCount} photo(s) · {p.animal.version ? `synced v${p.animal.version}` : 'not synced yet'}
      </p>
      <h3>Health cases ({p.cases.length})</h3>
      <ul>{p.cases.map((c) => <li key={c.case_id}>{c.created_at.slice(0, 10)} · {c.farmer_observations}{c.triage_urgency ? ` · ${c.triage_urgency}` : ''}</li>)}</ul>
      <h3>Vaccinations ({p.vaccinations.length})</h3>
      <ul>{p.vaccinations.map((v) => <li key={v.record_id}>{v.given_on} · {v.vaccine_name}{v.next_due_on ? ` · next ${v.next_due_on}` : ''}</li>)}</ul>
      <h3>Breeding ({p.breedings.length})</h3>
      <ul>{p.breedings.map((b) => <li key={b.record_id}>{b.event_on} · {b.event_type}</li>)}</ul>
      <h3>Changes from this phone</h3>
      {p.localChanges.length === 0 ? <p>None waiting.</p> : (
        <ul>{p.localChanges.map((c, i) => <li key={i}>{c.at.slice(0, 16)} · {c.action} · {c.status}</li>)}</ul>
      )}
      <h3>Changes recorded on the server</h3>
      {!auth.token ? <p>Sign in to see who changed this animal.</p> : history === null ? <p>Not available now (offline, or this animal has not reached the server yet).</p> : history.length === 0 ? <p>None yet.</p> : (
        <ul>
          {history.map((h) => (
            <li key={h.change_id}>
              {h.created_at.slice(0, 16).replace('T', ' ')} · {h.changed_by ?? 'someone'} · {h.entity_type} {h.kind} (v{h.version})
              <ul>{Object.entries(h.changes).map(([field, [before, after]]) => <li key={field}>{field}: {show(before)} → {show(after)}</li>)}</ul>
            </li>
          ))}
        </ul>
      )}
      <p role="note">Recorded facts only, not a diagnosis.</p>
      <button type="button" onClick={onClose}>Close</button>
    </section>
  )
}
