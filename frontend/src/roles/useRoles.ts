import { useEffect, useSyncExternalStore } from 'react'
import { authStore } from '../auth/authStore'
import { rolesStore } from './rolesStore'

/** The signed-in user's roles, refreshed when the component first shows. */
export function useRoles() {
  const auth = useSyncExternalStore(authStore.subscribe, authStore.getState)
  const state = useSyncExternalStore(rolesStore.subscribe, rolesStore.getState)
  useEffect(() => {
    if (auth.token && !rolesStore.getState().loaded) void rolesStore.refresh()
  }, [auth.token])
  return {
    signedIn: Boolean(auth.token),
    userId: auth.user?.user_id ?? null,
    roles: state.roles,
    loaded: state.loaded,
    has: (role: string) => state.roles.some((r) => r.role === role && r.status === 'active'),
  }
}
