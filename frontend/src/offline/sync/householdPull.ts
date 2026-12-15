import { adoptHousehold } from '../../animals/activeHousehold'
import { authStore } from '../../auth/authStore'
import { RECORDS_PULL_MIN_GAP_MS } from '../../config'
import { createApiClient } from '../../services/apiClient'
import { pullHouseholdRecords, type RecordsPullResult } from './recordsPull'

/**
 * Downloads (incrementally) every household the signed-in person belongs to. Runs after a
 * successful upload sync, so local changes go up first and are never overwritten. Needs no
 * user action; does nothing when signed out; never throws.
 */
export interface HouseholdPullDeps {
  getToken?: () => string | null
  listHouseholds?: (token: string) => Promise<Array<{ household_id: string; role?: string }>>
  adopt?: (households: Array<{ household_id: string; role?: string }>) => Promise<void>
  pull?: (householdId: string) => Promise<RecordsPullResult>
  now?: () => number
  minGapMs?: number
}

let lastRunAt = 0

export function resetHouseholdPullThrottle(): void {
  lastRunAt = 0
}

export async function pullMyHouseholds(
  deps: HouseholdPullDeps = {},
): Promise<{ ran: boolean; applied: number; failed: number }> {
  const none = { ran: false, applied: 0, failed: 0 }
  const token = (deps.getToken ?? (() => authStore.getToken()))()
  if (!token) return none
  const now = (deps.now ?? Date.now)()
  if (now - lastRunAt < (deps.minGapMs ?? RECORDS_PULL_MIN_GAP_MS)) return none
  lastRunAt = now
  try {
    const households = await (
      deps.listHouseholds ??
      ((t: string) =>
        createApiClient({ token: t }).getJson<Array<{ household_id: string; role?: string }>>('/api/v1/auth/households'))
    )(token)
    await (deps.adopt ?? adoptHousehold)(households)
    const pull = deps.pull ?? ((id: string) => pullHouseholdRecords(id))
    let applied = 0
    let failed = 0
    for (const h of households) {
      const r = await pull(h.household_id)
      if (r.outcome === 'failed') failed += 1
      else applied += r.applied
    }
    return { ran: true, applied, failed }
  } catch {
    return { ran: true, applied: 0, failed: 1 }
  }
}
