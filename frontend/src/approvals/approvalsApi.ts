import { authStore } from '../auth/authStore'
import { createApiClient } from '../services/apiClient'

export interface PendingApproval {
  run_id: string
  case_id: string
  objective: string
  action_id: string
  action_type: string
  is_simulated: boolean
  case_context: string
}

export interface ApprovalClient {
  getJson: <T>(path: string) => Promise<T>
  postJson: <T>(path: string, body: unknown) => Promise<T>
}

const defaultClient = (): ApprovalClient => createApiClient({ token: authStore.getToken() })

export function isPendingApproval(value: unknown): value is PendingApproval {
  if (typeof value !== 'object' || value === null) return false
  const v = value as Record<string, unknown>
  return (
    typeof v.run_id === 'string' &&
    typeof v.action_id === 'string' &&
    typeof v.action_type === 'string' &&
    typeof v.objective === 'string' &&
    typeof v.case_context === 'string'
  )
}

export async function fetchPendingApprovals(
  client: ApprovalClient = defaultClient(),
): Promise<PendingApproval[]> {
  const body = await client.getJson<unknown>('/api/v1/agent/approvals/pending')
  if (!Array.isArray(body)) throw new Error('Unexpected approvals response.')
  return body.filter(isPendingApproval)
}

/** Sends one decision about one specific action. The name is unverified until sign-in exists. */
export async function submitDecision(
  item: Pick<PendingApproval, 'run_id' | 'action_id'>,
  approved: boolean,
  approverName: string,
  client: ApprovalClient = defaultClient(),
): Promise<void> {
  const name = approverName.trim()
  if (!name) throw new RangeError('Enter your name to record who decided.')
  await client.postJson(`/api/v1/agent/runs/${item.run_id}/approval`, {
    action_id: item.action_id,
    approved,
    approver_label: name,
  })
}
