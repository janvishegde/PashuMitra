import { describe, expect, it } from 'vitest'
import type { MyRole } from './rolesStore'
import { pickView, viewsFor } from './views'

const role = (name: string, status: MyRole['status'] = 'active'): MyRole => ({
  role_id: name, role: name, status, scope_type: null, scope_id: null, details: null, note: null,
  created_at: '2026-12-16T00:00:00Z',
})

describe('views', () => {
  it('gives only the household app to someone with no verified working role', () => {
    expect(viewsFor([])).toEqual(['household'])
    expect(viewsFor([role('driver', 'pending'), role('vet', 'suspended')])).toEqual(['household'])
    expect(pickView([role('driver', 'pending')], 'driver')).toBe('household')
  })
  it('opens a verified role in its own screen by default', () => {
    expect(pickView([role('driver')], null)).toBe('driver')
  })
  it('respects the remembered choice only while it is allowed', () => {
    expect(pickView([role('driver')], 'household')).toBe('household')
    expect(pickView([role('driver')], 'vet')).toBe('driver')
  })
  it('keeps a paravet, and the roles that have no screen now, in the household app', () => {
    expect(viewsFor([role('paravet'), role('insurer'), role('cooperative_staff')])).toEqual(['household'])
  })
  it('puts an operator on the administrator screen', () => {
    expect(viewsFor([role('operator')])).toEqual(['household', 'admin'])
  })
})
