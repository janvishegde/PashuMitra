import { createApiClient, ApiError } from '../services/apiClient'

/**
 * Sign-in state (BL-11.1/11.16, ADR-020). The backend uses a MOCK one-time-code provider:
 * no SMS is sent and the code is shown on screen. This is development sign-in, not
 * production authentication. The token is kept in localStorage, which any script on the page
 * could read; a safer store is a later decision.
 */
export interface AuthUser {
  user_id: string
  phone: string
  display_name: string | null
  /** False until first-time details have been given. */
  registered?: boolean
}

/** What is asked the first time. No identity numbers. */
export interface ProfileDetails {
  display_name: string
  village: string
  taluk: string
  district: string
  pin_code?: string
  language: string
  animals_count?: number
  consent: boolean
}

export interface AuthState {
  token: string | null
  user: AuthUser | null
  provider: string | null
}

export interface KeyValueStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

const STORAGE_KEY = 'pashumitra_auth'

export interface OtpRequestResult {
  provider: string
  expires_in: number
  mock_code: string | null
  notice: string
}

export type AuthApi = ReturnType<typeof createApiClient>

function memoryStorage(): KeyValueStorage {
  const map = new Map<string, string>()
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => void map.set(k, v),
    removeItem: (k) => void map.delete(k),
  }
}

function defaultStorage(): KeyValueStorage {
  try {
    if (typeof localStorage !== 'undefined') return localStorage
  } catch {
    // storage blocked: fall through to memory
  }
  return memoryStorage()
}

export function createAuthStore(
  storage: KeyValueStorage = defaultStorage(),
  clientFor: (token: string | null) => AuthApi = (t) => createApiClient({ token: t }),
) {
  let state: AuthState = load()
  const listeners = new Set<() => void>()

  function load(): AuthState {
    try {
      const raw = storage.getItem(STORAGE_KEY)
      if (raw) {
        const parsed = JSON.parse(raw) as AuthState
        if (typeof parsed.token === 'string') return parsed
      }
    } catch {
      // corrupt value: treated as signed out
    }
    return { token: null, user: null, provider: null }
  }

  function set(next: AuthState) {
    state = next
    if (next.token) storage.setItem(STORAGE_KEY, JSON.stringify(next))
    else storage.removeItem(STORAGE_KEY)
    listeners.forEach((l) => l())
  }

  return {
    getState: (): AuthState => state,
    getToken: (): string | null => state.token,
    subscribe(listener: () => void): () => void {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },

    requestCode(phone: string): Promise<OtpRequestResult> {
      return clientFor(null).postJson<OtpRequestResult>('/api/v1/auth/otp/request', { phone })
    },

    async verifyCode(phone: string, code: string): Promise<void> {
      const res = await clientFor(null).postJson<{ token: string; provider: string; user: AuthUser }>(
        '/api/v1/auth/otp/verify',
        { phone, code },
      )
      set({ token: res.token, user: res.user, provider: res.provider })
    },

    async setDisplayName(name: string): Promise<void> {
      const user = await clientFor(state.token).postJson<AuthUser>('/api/v1/auth/profile', {
        display_name: name,
      })
      set({ ...state, user })
    },

    async register(details: ProfileDetails): Promise<void> {
      const user = await clientFor(state.token).postJson<AuthUser>('/api/v1/auth/profile', details)
      set({ ...state, user })
    },

    /** Makes the signed-in user the owner of this phone's household (ADR-019). */
    async claimHousehold(householdId: string): Promise<'claimed' | 'already_claimed'> {
      try {
        await clientFor(state.token).postJson('/api/v1/auth/households', {
          household_id: householdId,
        })
        return 'claimed'
      } catch (e) {
        if (e instanceof ApiError && e.status === 409) return 'already_claimed'
        throw e
      }
    },

    signOut(): void {
      set({ token: null, user: null, provider: null })
    },
  }
}

export const authStore = createAuthStore()
