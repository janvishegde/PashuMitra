import { ApiError } from './apiClient'

/** The message when the server wants a signed-in user, or null for any other failure. */
export function accessErrorKey(e: unknown): 'auth.signInFirst' | null {
  return e instanceof ApiError && e.status === 401 ? 'auth.signInFirst' : null
}

/** For an approve or reject call, where a refusal means the caller is not the owner. */
export function decisionErrorKey(e: unknown): 'auth.signInFirst' | 'approvals.ownerOnly' | null {
  if (e instanceof ApiError && e.status === 403) return 'approvals.ownerOnly'
  return accessErrorKey(e)
}
