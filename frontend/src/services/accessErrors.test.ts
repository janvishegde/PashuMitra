import { describe, expect, it } from 'vitest'
import { accessErrorKey, decisionErrorKey } from './accessErrors'
import { ApiError } from './apiClient'

const http = (status: number) => new ApiError('http', 'x', status)

describe('access errors', () => {
  it('asks for sign-in on 401 only', () => {
    expect(accessErrorKey(http(401))).toBe('auth.signInFirst')
    expect(accessErrorKey(http(403))).toBeNull()
    expect(accessErrorKey(new Error('boom'))).toBeNull()
  })

  it('says only the owner can approve when a decision is refused', () => {
    expect(decisionErrorKey(http(403))).toBe('approvals.ownerOnly')
    expect(decisionErrorKey(http(401))).toBe('auth.signInFirst')
    expect(decisionErrorKey(http(500))).toBeNull()
  })
})
