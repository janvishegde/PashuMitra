import { authStore, type AuthApi } from '../auth/authStore'
import { createApiClient } from '../services/apiClient'

/**
 * Platform roles for the signed-in user (ADR-022). The server decides everything: this only
 * shows what the server says and sends requests. A role that is still pending gives no access.
 */
export interface MyRole {
  role_id: string
  role: string
  status: 'pending' | 'active' | 'rejected' | 'suspended'
  scope_type: string | null
  scope_id: string | null
  details: Record<string, string> | null
  note: string | null
  created_at: string
}

export interface RoleField {
  key: string
  required: boolean
  max_length: number
  choices: string[] | null
}
export interface RoleForm {
  role: string
  fields: RoleField[]
}
export interface RoleForms {
  notice_version: string
  forms: RoleForm[]
  reserved: string[]
}

export interface RolesState {
  roles: MyRole[]
  loaded: boolean
}

type ClientFor = (token: string | null) => AuthApi

export function createRolesStore(
  auth: Pick<typeof authStore, 'getToken' | 'subscribe'> = authStore,
  clientFor: ClientFor = (token) => createApiClient({ token }),
) {
  let state: RolesState = { roles: [], loaded: false }
  const listeners = new Set<() => void>()
  let lastToken = auth.getToken()

  function set(next: RolesState) {
    state = next
    listeners.forEach((l) => l())
  }

  async function refresh(): Promise<void> {
    const token = auth.getToken()
    if (!token) {
      set({ roles: [], loaded: false })
      return
    }
    try {
      const roles = await clientFor(token).getJson<MyRole[]>('/api/v1/roles/mine')
      set({ roles, loaded: true })
    } catch {
      // offline or signed out elsewhere: keep what we last knew
      set({ ...state, loaded: true })
    }
  }

  auth.subscribe(() => {
    const token = auth.getToken()
    if (token !== lastToken) {
      lastToken = token
      void refresh()
    }
  })

  return {
    getState: (): RolesState => state,
    subscribe(listener: () => void): () => void {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
    refresh,
    /** True only for a role the server has verified. */
    has: (role: string): boolean => state.roles.some((r) => r.role === role && r.status === 'active'),
    forms: (): Promise<RoleForms> => clientFor(auth.getToken()).getJson<RoleForms>('/api/v1/roles/forms'),
    async request(role: string, details: Record<string, string>): Promise<void> {
      await clientFor(auth.getToken()).postJson('/api/v1/roles/requests', {
        role,
        details,
        accepted_notice: true,
      })
      await refresh()
    },
  }
}

export const rolesStore = createRolesStore()
