import { useEffect, useState, useSyncExternalStore, type FormEvent } from 'react'
import { authStore } from '../auth/authStore'
import { useI18n } from '../i18n/useI18n'
import type { StringKey } from '../i18n/i18n'
import { useRoles } from '../roles/useRoles'
import { createApiClient } from '../services/apiClient'
import { useTick } from '../useTick'
import { SimulatedBadge } from './SimulatedBadge'

interface Item {
  run_id: string
  case_id: string
  attempt_number: number
  outcome: string
  simulated: boolean
  can_answer: boolean
  summary: {
    animal: { species: string | null; name_or_label: string | null }
    farmer_observations: string
    disclaimer: string
  }
}
interface Note { note_id: string; kind: string; text: string; recorded_by: string }

/** For a verified vet: the cases that were sent to them, and the only place a diagnosis or
 * treatment can be recorded. The app itself never writes one. */
export function VetInboxPanel() {
  const { t } = useI18n()
  const { has } = useRoles()
  const auth = useSyncExternalStore(authStore.subscribe, authStore.getState)
  const [items, setItems] = useState<Item[]>([])
  const [notes, setNotes] = useState<Record<string, Note[]>>({})
  const [kind, setKind] = useState('treatment')
  const [text, setText] = useState('')
  const [saved, setSaved] = useState(false)
  const vet = has('vet')

  const [tick, setTick] = useState(0)
  const load = () => setTick((n) => n + 1)
  const poll = useTick()
  useEffect(() => {
    if (!vet || !auth.token) return
    let alive = true
    const api = createApiClient({ token: auth.token })
    api
      .getJson<Item[]>('/api/v1/vet/inbox')
      .then(async (inbox) => {
        const entries = await Promise.all(
          inbox.map(
            async (i) =>
              [i.case_id, await api.getJson<Note[]>(`/api/v1/cases/${i.case_id}/vet-notes`)] as const,
          ),
        )
        if (!alive) return
        setItems(inbox)
        setNotes(Object.fromEntries(entries))
      })
      .catch(() => alive && setItems([]))
    return () => {
      alive = false
    }
  }, [vet, auth.token, tick, poll])

  if (!vet) return null

  async function save(e: FormEvent, caseId: string) {
    e.preventDefault()
    await createApiClient({ token: auth.token }).postJson(`/api/v1/cases/${caseId}/vet-notes`, { kind, text })
    setText('')
    setSaved(true)
    load()
  }

  async function answer(runId: string, accept: boolean) {
    await createApiClient({ token: auth.token })
      .postJson(`/api/v1/vet/requests/${runId}/answer`, { accept })
      .catch(() => undefined) // already answered: the reload shows what happened
    load()
  }

  return (
    <section className="sign-in" aria-labelledby="vet-heading">
      <h2 id="vet-heading">{t('vet.title')}</h2>
      <p className="voice-note">{t('vet.own')}</p>
      {items.length === 0 ? <p>{t('vet.none')}</p> : null}
      <ul className="role-list">
        {items.map((i) => (
          <li key={i.run_id}>
            <strong>{i.summary.animal.name_or_label ?? i.summary.animal.species}</strong>{' '}
            · {t('vet.request', { n: String(i.attempt_number) })}
            {i.simulated ? <SimulatedBadge /> : null}
            <p>{i.summary.farmer_observations}</p>
            <p className="voice-note">{t('vet.farmer')}</p>
            {i.can_answer ? (
              <p className="tl-answer">
                <button type="button" className="btn-primary" onClick={() => void answer(i.run_id, true)}>
                  {t('vet.accept')}
                </button>
                <button type="button" onClick={() => void answer(i.run_id, false)}>{t('vet.decline')}</button>
              </p>
            ) : null}
            <h3>{t('vet.notes')}</h3>
            <ul>
              {(notes[i.case_id] ?? []).map((n) => (
                <li key={n.note_id}>
                  <strong>{t(`vet.kind.${n.kind}` as StringKey)}</strong>: {n.text} <em>({n.recorded_by})</em>
                </li>
              ))}
            </ul>
            <form onSubmit={(e) => void save(e, i.case_id)}>
              <label>
                {t('vet.noteKind')}
                <select value={kind} onChange={(e) => setKind(e.target.value)}>
                  {['diagnosis', 'treatment', 'follow_up'].map((k) => (
                    <option key={k} value={k}>{t(`vet.kind.${k}` as StringKey)}</option>
                  ))}
                </select>
              </label>
              <label>
                {t('vet.noteText')}
                <textarea value={text} maxLength={1000} onChange={(e) => setText(e.target.value)} />
              </label>
              <button type="submit" disabled={text.trim() === ''}>{t('vet.save')}</button>
            </form>
          </li>
        ))}
      </ul>
      {saved ? <p role="status" className="form-ok">{t('vet.saved')}</p> : null}
    </section>
  )
}
