import { useEffect, useState } from 'react'
import { liveQuery } from 'dexie'
import { loadAnimalProfile, type AnimalProfile } from '../animals/animalProfile'

/** One animal's record: details, cases, vaccinations, breeding events and local changes. */
export function AnimalProfilePanel({ animalId, onClose }: { animalId: string; onClose: () => void }) {
  const [p, setP] = useState<AnimalProfile | null>(null)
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
      <p role="note">Recorded facts only, not a diagnosis.</p>
      <button type="button" onClick={onClose}>Close</button>
    </section>
  )
}
