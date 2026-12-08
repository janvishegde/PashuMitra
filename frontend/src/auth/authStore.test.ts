import { describe, expect, it } from 'vitest'
import { ApiError, type createApiClient } from '../services/apiClient'
import { createAuthStore, type KeyValueStorage } from './authStore'

function mem(): KeyValueStorage & { data: Map<string, string> } {
  const data = new Map<string, string>()
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  }
}

type Call = { path: string; body: unknown; token: string | null }
function fakeApi(handler: (path: string, body: unknown) => unknown) {
  const calls: Call[] = []
  const clientFor = (token: string | null) =>
    ({
      postJson: async (path: string, body: unknown) => {
        calls.push({ path, body, token })
        return handler(path, body)
      },
    }) as unknown as ReturnType<typeof createApiClient>
  return { calls, clientFor }
}

const USER = { user_id: 'u1', phone: '+919845012345', display_name: null }

describe('auth store', () => {
  it('requests a code without a token and exposes the mock code', async () => {
    const api = fakeApi(() => ({ provider: 'MOCK', expires_in: 300, mock_code: '123456', notice: 'x' }))
    const store = createAuthStore(mem(), api.clientFor)
    const res = await store.requestCode('9845012345')
    expect(res.mock_code).toBe('123456')
    expect(api.calls[0]).toMatchObject({ path: '/api/v1/auth/otp/request', token: null })
  })

  it('stores the session on verify, persists it, and clears it on sign-out', async () => {
    const storage = mem()
    const api = fakeApi(() => ({ token: 'tok', provider: 'MOCK', user: USER }))
    const store = createAuthStore(storage, api.clientFor)
    let notified = 0
    store.subscribe(() => (notified += 1))
    await store.verifyCode('9845012345', '123456')
    expect(store.getToken()).toBe('tok')
    expect(createAuthStore(storage, api.clientFor).getToken()).toBe('tok') // survives reload
    store.signOut()
    expect(store.getToken()).toBeNull()
    expect(storage.data.size).toBe(0)
    expect(notified).toBe(2)
  })

  it('sends the token when saving a name and claiming a household', async () => {
    const api = fakeApi((path) =>
      path.endsWith('verify') ? { token: 'tok', provider: 'MOCK', user: USER } : { ...USER, display_name: 'Asha' },
    )
    const store = createAuthStore(mem(), api.clientFor)
    await store.verifyCode('9845012345', '123456')
    await store.setDisplayName('Asha')
    expect(store.getState().user?.display_name).toBe('Asha')
    expect(await store.claimHousehold('h1')).toBe('claimed')
    expect(api.calls.slice(1).every((c) => c.token === 'tok')).toBe(true)
  })

  it('reports an already-owned household instead of failing', async () => {
    const store = createAuthStore(mem(), () =>
      ({
        postJson: async () => {
          throw new ApiError('http', 'conflict', 409)
        },
      }) as unknown as ReturnType<typeof createApiClient>,
    )
    expect(await store.claimHousehold('h1')).toBe('already_claimed')
  })

  it('ignores a corrupt stored value', () => {
    const storage = mem()
    storage.setItem('pashumitra_auth', '{not json')
    expect(createAuthStore(storage).getToken()).toBeNull()
  })
})
