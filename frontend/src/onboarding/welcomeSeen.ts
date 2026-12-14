/** Whether the welcome screens have been shown on this phone. */
export const WELCOME_KEY = 'pm.welcomed'

export function hasSeenWelcome(): boolean {
  try {
    return localStorage.getItem(WELCOME_KEY) === '1'
  } catch {
    return false // storage blocked: showing the welcome again is harmless
  }
}

export function setWelcomeSeen(seen: boolean): void {
  try {
    if (seen) localStorage.setItem(WELCOME_KEY, '1')
    else localStorage.removeItem(WELCOME_KEY)
  } catch {
    /* nothing to remember it with */
  }
}
