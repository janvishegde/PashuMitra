import { describe, expect, it, vi } from 'vitest'
import { createRolesStore, type MyRole } from './rolesStore'

function fakeAuth(token: string | null) {
  let current = token
  const listeners = new Set<() => void>()
  return {
    getToken: () => current,
    subscribe(l: () => void) {
      listeners.add(l)
      return () => void listeners.delete(l)
    },
    sign(next: string | null) {
      current = next
      listeners.forEach((l) => l())
    },
  }
}

const role = (status: MyRole['status'], name = 'vet'): MyRole => ({
  role_id: `id-${name}`, role: name, status, scope_type: null, scope_id: null,
  details: null, note: null, created_at: '2026-12-16T00:00:00Z',
})

describe('rolesStore', () => {
  it('counts only a verified role as held', async () => {
    const auth = fakeAuth('t')
    const getJson = vi.fn().mockResolvedValue([role('pending', 'vet'), role('active', 'driver')])
    const store = createRolesStore(auth, () => ({ getJson }) as never)
    await store.refresh()
    expect(store.has('driver')).toBe(true)
    expect(store.has('vet')).toBe(false)
  })

  it('forgets roles on sign-out and reloads on sign-in', async () => {
    const auth = fakeAuth('t')
    const getJson = vi.fn().mockResolvedValue([role('active', 'driver')])
    const store = createRolesStore(auth, () => ({ getJson }) as never)
    await store.refresh()
    auth.sign(null)
    await Promise.resolve()
    expect(store.getState().roles).toEqual([])
    auth.sign('t2')
    await vi.waitFor(() => expect(store.has('driver')).toBe(true))
  })

  it('keeps what it knew when the server cannot be reached', async () => {
    const auth = fakeAuth('t')
    const getJson = vi.fn().mockResolvedValueOnce([role('active', 'driver')]).mockRejectedValue(new Error('x'))
    const store = createRolesStore(auth, () => ({ getJson }) as never)
    await store.refresh()
    await store.refresh()
    expect(store.has('driver')).toBe(true)
  })

  it('sends the request with the notice accepted, then reloads', async () => {
    const auth = fakeAuth('t')
    const postJson = vi.fn().mockResolvedValue({})
    const getJson = vi.fn().mockResolvedValue([role('pending', 'driver')])
    const store = createRolesStore(auth, () => ({ getJson, postJson }) as never)
    await store.request('driver', { vehicle_type: 'Pickup' })
    expect(postJson).toHaveBeenCalledWith('/api/v1/roles/requests', {
      role: 'driver', details: { vehicle_type: 'Pickup' }, accepted_notice: true,
    })
    expect(store.getState().roles[0]?.status).toBe('pending')
  })
})
