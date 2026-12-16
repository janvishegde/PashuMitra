/** Whether "who are you?" was already answered on this phone by this person. */
const key = (userId: string) => `pm.rolesAsked.${userId}`

export function wasRolesAsked(userId: string | null): boolean {
  try {
    return userId ? localStorage.getItem(key(userId)) === '1' : true
  } catch {
    return true
  }
}

export function markRolesAsked(userId: string | null): void {
  try {
    if (userId) localStorage.setItem(key(userId), '1')
  } catch {
    // storage blocked: the chooser will simply show again
  }
}
