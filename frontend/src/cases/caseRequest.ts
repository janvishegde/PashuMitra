import { authStore } from '../auth/authStore'
import { ApiError, createApiClient } from '../services/apiClient'

/** Asking a vet for help, and following what happened. Needs the internet: nothing here is
 * queued for later, so a request is never sent long after the family meant it. */
export interface TimelineEvent {
  at: string
  kind: string
  vet_name: string | null
  by: string | null
  verified: boolean | null
  simulated: boolean
  text?: string | null
}

export interface CaseTimelineData {
  case_id: string
  state: string
  run_id: string | null
  action_id: string | null
  events: TimelineEvent[]
}

export const VET_REQUEST_ACTION = 'vet_request_send'

const client = () => createApiClient({ token: authStore.getToken() })

export const fetchTimeline = (caseId: string) =>
  client().getJson<CaseTimelineData>(`/api/v1/cases/${caseId}/timeline`)

export async function askVet(input: {
  caseId: string
  vetId: string
  objective: string
  urgent: boolean
  position: { lat: number; lon: number } | null
}): Promise<void> {
  await client().postJson('/api/v1/agent/runs', {
    case_id: input.caseId,
    vet_id: input.vetId,
    objective: input.objective,
    requested_action_type: VET_REQUEST_ACTION,
    // Case details leave the family, so the owner must approve (urgent cases excepted, ADR-016).
    involves_personal_data: true,
    urgent_warning_signs: input.urgent,
    ...(input.position ? { latitude: input.position.lat, longitude: input.position.lon } : {}),
  })
}

/** Carries out an approved request. The server refuses without a matching approval. */
export async function sendApproved(runId: string): Promise<void> {
  await client().postJson(`/api/v1/agent/runs/${runId}/execute`, {})
}

export type RequestErrorKey =
  | 'request.offline'
  | 'request.notSynced'
  | 'request.already'
  | 'request.notMember'
  | 'request.failed'
  | 'auth.signInFirst'

export function requestErrorKey(e: unknown): RequestErrorKey {
  if (!(e instanceof ApiError)) return 'request.failed'
  if (e.kind === 'network' || e.kind === 'timeout') return 'request.offline'
  if (e.status === 401) return 'auth.signInFirst'
  if (e.status === 403) return 'request.notMember'
  if (e.status === 404) return 'request.notSynced'
  if (e.status === 409) return 'request.already'
  return 'request.failed'
}
