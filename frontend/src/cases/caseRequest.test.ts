import { describe, expect, it } from 'vitest'
import { ApiError } from '../services/apiClient'
import { requestErrorKey } from './caseRequest'

describe('requestErrorKey', () => {
  it('says plainly why a request did not go through', () => {
    const http = (status: number) => new ApiError('http', 'x', status)
    expect(requestErrorKey(new ApiError('network', 'x'))).toBe('request.offline')
    expect(requestErrorKey(new ApiError('timeout', 'x'))).toBe('request.offline')
    expect([401, 403, 404, 409, 500].map((s) => requestErrorKey(http(s)))).toEqual([
      'auth.signInFirst', 'request.notMember', 'request.notSynced', 'request.already', 'request.failed',
    ])
    expect(requestErrorKey(new Error('x'))).toBe('request.failed')
  })
})
