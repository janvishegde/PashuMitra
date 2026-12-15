/** When the supplier offers panel may be shown, and how long a dismissal lasts. Kept apart from
 * the screen so the rules are tested on their own. */
export const DISMISS_DAYS = 7
export const DISMISS_KEY = 'pm.offers.dismissedUntil'
export const DISTRICT_KEY = 'pm.offers.district'

const DAY_MS = 24 * 60 * 60 * 1000

export interface PanelContext {
  /** Signed in with a role in a household: owner, member or paravet. */
  inHousehold: boolean
  /** An animal has an open health case: nothing else competes for attention. */
  openCase: boolean
  /** The microphone is listening. */
  voiceActive: boolean
  /** Dismissed until this time (ms since 1970), if ever. */
  dismissedUntil: number | null
  now: number
}

export function shouldShowOffers(c: PanelContext): boolean {
  if (!c.inHousehold || c.openCase || c.voiceActive) return false
  return c.dismissedUntil === null || c.now >= c.dismissedUntil
}

export function dismissUntil(now: number): number {
  return now + DISMISS_DAYS * DAY_MS
}

export function readDismissed(store: Pick<Storage, 'getItem'> = localStorage): number | null {
  try {
    const raw = store.getItem(DISMISS_KEY)
    const n = raw === null ? NaN : Number(raw)
    return Number.isFinite(n) ? n : null
  } catch {
    return null
  }
}
