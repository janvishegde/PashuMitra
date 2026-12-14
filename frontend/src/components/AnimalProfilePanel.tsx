import { useEffect, useState, useSyncExternalStore } from 'react'
import { liveQuery } from 'dexie'
import { ageOf } from '../animals/age'
import { loadAnimalProfile, type AnimalProfile } from '../animals/animalProfile'
import { authStore } from '../auth/authStore'
import { createApiClient } from '../services/apiClient'
import { useI18n } from '../i18n/useI18n'

interface ServerChange {
  change_id: string
  entity_type: string
  version: number
  kind: string
  changes: Record<string, [unknown, unknown]>
  changed_by: string | null
  created_at: string
}


/** One animal's record: details, cases, vaccinations, breeding events and local changes. */
export function AnimalProfilePanel({ animalId, onClose }: { animalId: string; onClose: () => void }) {
  const [p, setP] = useState<AnimalProfile | null>(null)
  const { t } = useI18n()
  const auth = useSyncExternalStore(authStore.subscribe, authStore.getState)
  const show = (v: unknown) => (v === null || v === undefined || v === '' ? t('prof.empty') : String(v))
  const ageText = (born: string | null | undefined) => {
    const age = ageOf(born)
    if (!age) return t('prof.empty')
    const key = age.years === 0 ? 'age.m' : age.months === 0 ? 'age.y' : 'age.ym'
    return t(key, { y: age.years, m: age.months })
  }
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
      <h2 id="profile-heading">{p.animal.name_or_label || t('prof.unnamed')}</h2>
      <p>
        {p.animal.species} · {p.animal.gov_tag_id ? t('prof.tag', { tag: p.animal.gov_tag_id }) : t('prof.noTag')} ·{' '}
        {t('prof.photos', { n: p.photoCount })} · {p.animal.version ? t('prof.synced', { v: p.animal.version }) : t('prof.notSynced')}
      </p>
      <dl className="detail-list">
        <dt>{t('know.breed')}</dt><dd>{p.animal.breed || t('prof.empty')}</dd>
        <dt>{t('know.sex')}</dt><dd>{p.animal.sex ? t(`know.${p.animal.sex}`) : t('prof.empty')}</dd>
        <dt>{t('know.age')}</dt><dd>{ageText(p.animal.birth_date)}</dd>
      </dl>
      <h3>{t('prof.cases', { n: p.cases.length })}</h3>
      <ul>{p.cases.map((c) => <li key={c.case_id}>{c.created_at.slice(0, 10)} · {c.farmer_observations}{c.triage_urgency ? ` · ${c.triage_urgency}` : ''}</li>)}</ul>
      <h3>{t('prof.vacc', { n: p.vaccinations.length })}</h3>
      <ul>{p.vaccinations.map((v) => <li key={v.record_id}>{v.given_on} · {v.vaccine_name}{v.next_due_on ? ` · ${t('prof.next', { d: v.next_due_on })}` : ''}</li>)}</ul>
      <h3>{t('prof.breeding', { n: p.breedings.length })}</h3>
      <ul>{p.breedings.map((b) => <li key={b.record_id}>{b.event_on} · {t(`rec.event.${b.event_type}`)}</li>)}</ul>
      <h3>{t('prof.health', { n: p.events.length })}</h3>
      <ul>
        {p.events.map((e) => (
          <li key={e.record_id}>
            {e.observed_on} · {t(`health.type.${e.event_type}`)}{e.notes ? ` · ${e.notes}` : ''}
            {e.follow_up_on ? ` · ${t(e.follow_up_done_on ? 'health.checked' : 'follow.set', { d: e.follow_up_done_on ?? e.follow_up_on })}` : ''}
          </li>
        ))}
      </ul>
      <h3>{t('prof.local')}</h3>
      {p.localChanges.length === 0 ? <p>{t('prof.noneWaiting')}</p> : (
        <ul>{p.localChanges.map((c, i) => <li key={i}>{c.at.slice(0, 16)} · {c.action} · {c.status}</li>)}</ul>
      )}
      <h3>{t('prof.server')}</h3>
      {!auth.token ? <p>{t('prof.signIn')}</p> : history === null ? <p>{t('prof.unavailable')}</p> : history.length === 0 ? <p>{t('prof.noneYet')}</p> : (
        <ul>
          {history.map((h) => (
            <li key={h.change_id}>
              {h.created_at.slice(0, 16).replace('T', ' ')} · {h.changed_by ?? t('prof.someone')} · {t(h.kind === 'created' ? 'prof.created' : h.kind === 'deleted' ? 'prof.deleted' : 'prof.updated', { type: h.entity_type, v: h.version })}
              <ul>{Object.entries(h.changes).map(([field, [before, after]]) => <li key={field}>{field}: {show(before)} → {show(after)}</li>)}</ul>
            </li>
          ))}
        </ul>
      )}
      <p role="note">{t('prof.note')}</p>
      <button type="button" onClick={onClose}>{t('common.close')}</button>
    </section>
  )
}
