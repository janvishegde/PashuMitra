import { useI18n } from '../i18n/useI18n'
import { useState, useSyncExternalStore } from 'react'
import { authStore } from '../auth/authStore'
import { createApiClient } from '../services/apiClient'
import { SimulatedBadge } from './SimulatedBadge'

interface HistoryEntry { state: string; event: string; outcome: string; timestamp: string; is_simulated: boolean }
interface Run {
  run_id: string; current_state: string; objective: string; approval_status: string
  external_response_status: string; last_error: string | null; action_history: HistoryEntry[]
  context: Record<string, unknown> | null
}
interface Attempt { attempt_number: number; vet_id: string | null; outcome: string; note: string | null; is_simulated: boolean }

/** Shows what the agent did for a run: state, step history and vet contact attempts. */
export function AgentRunViewer() {
  const { t } = useI18n()
  const auth = useSyncExternalStore(authStore.subscribe, authStore.getState)
  const [runId, setRunId] = useState('')
  const [run, setRun] = useState<Run | null>(null)
  const [attempts, setAttempts] = useState<Attempt[]>([])
  const [err, setErr] = useState(false)

  async function load() {
    setErr(false)
    try {
      const api = createApiClient({ token: auth.token })
      setRun(await api.getJson<Run>(`/api/v1/agent/runs/${runId.trim()}`))
      setAttempts(await api.getJson<Attempt[]>(`/api/v1/agent/runs/${runId.trim()}/contact-attempts`))
    } catch {
      setErr(true)
      setRun(null)
    }
  }

  return (
    <section aria-labelledby="run-heading">
      <h2 id="run-heading">{t('run.title')}</h2>
      <label>{t('run.id')} <input value={runId} onChange={(e) => setRunId(e.target.value)} /></label>{' '}
      <button type="button" disabled={!runId.trim()} onClick={() => void load()}>{t('run.show')}</button>
      {err ? <p role="alert">{t('run.err')}</p> : null}
      {run ? (
        <>
          <p><strong>{run.current_state}</strong> · {run.objective} · {t('run.summary', { a: run.approval_status, v: run.external_response_status })}</p>
          {run.last_error ? <p role="note">{t('run.lastError', { e: run.last_error })}</p> : null}
          <ol>
            {run.action_history.map((h, i) => (
              <li key={i}>{h.timestamp.slice(11, 19)} {h.state}: {h.event} → {h.outcome} {h.is_simulated ? <SimulatedBadge /> : null}</li>
            ))}
          </ol>
          {attempts.length ? (
            <>
              <h3>{t('run.attempts')}</h3>
              <ul>{attempts.map((a) => <li key={a.attempt_number}>#{a.attempt_number} {a.vet_id ? t('run.vet', { id: a.vet_id.slice(0, 8) }) : t('run.noVet')} · {a.outcome}{a.note ? ` · ${a.note}` : ''} <SimulatedBadge show={a.is_simulated} /></li>)}</ul>
            </>
          ) : null}
        </>
      ) : null}
    </section>
  )
}
