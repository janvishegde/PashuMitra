import { describe, expect, it, vi } from 'vitest'
import { normalizeBaseUrl } from '../config'
import { ApiError, createApiClient } from './apiClient'

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

describe('API client', () => {
  it('normalizes base URLs', () => {
    expect(normalizeBaseUrl('http://x.test///')).toBe('http://x.test')
    expect(normalizeBaseUrl(undefined)).toBe('')
    expect(normalizeBaseUrl('  ')).toBe('')
  })

  it('posts JSON to the configured base URL', async () => {
    const fetchFn = vi.fn(async () => jsonResponse({ ok: true }))
    const client = createApiClient({ baseUrl: 'http://api.test/', fetchFn })
    const result = await client.postJson<{ ok: boolean }>('/api/v1/x', { a: 1 })

    expect(result).toEqual({ ok: true })
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('http://api.test/api/v1/x')
    expect(init.method).toBe('POST')
    expect(init.body).toBe(JSON.stringify({ a: 1 }))
  })

  it('maps network failure, HTTP error and bad JSON to ApiError kinds', async () => {
    const network = createApiClient({
      fetchFn: vi.fn(async () => {
        throw new TypeError('failed')
      }),
    })
    await expect(network.getJson('/x')).rejects.toMatchObject({ kind: 'network' })

    const http = createApiClient({
      fetchFn: vi.fn(async () => jsonResponse({}, 503)),
    })
    await expect(http.getJson('/x')).rejects.toMatchObject({
      kind: 'http',
      status: 503,
    })

    const parse = createApiClient({
      fetchFn: vi.fn(async () => new Response('not json', { status: 200 })),
    })
    const error = await parse.getJson('/x').catch((e: unknown) => e)
    expect(error).toBeInstanceOf(ApiError)
    expect((error as ApiError).kind).toBe('parse')
  })

  it('maps an aborted request to a timeout', async () => {
    const fetchFn = vi.fn(
      (_input: RequestInfo | URL, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            const abort = new Error('aborted')
            abort.name = 'AbortError'
            reject(abort)
          })
        }),
    )
    const client = createApiClient({ timeoutMs: 5, fetchFn })
    await expect(client.getJson('/slow')).rejects.toMatchObject({ kind: 'timeout' })
  })

  it('reports backend reachability from /health only', async () => {
    const up = createApiClient({ fetchFn: vi.fn(async () => jsonResponse({ status: 'ok' })) })
    const down = createApiClient({ fetchFn: vi.fn(async () => jsonResponse({}, 500)) })
    expect(await up.isBackendReachable()).toBe(true)
    expect(await down.isBackendReachable()).toBe(false)
  })

  it('DELETE sends the token and accepts 204 No Content', async () => {
    const fetchFn = vi.fn(async () => new Response(null, { status: 204 }))
    const client = createApiClient({ baseUrl: 'http://api.test', fetchFn, token: 'tok' })
    await expect(client.deleteRequest('/api/v1/x/1')).resolves.toBeUndefined()
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('http://api.test/api/v1/x/1')
    expect(init.method).toBe('DELETE')
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer tok')
  })

  it('DELETE maps an HTTP error to ApiError', async () => {
    const fetchFn = vi.fn(async () => new Response('', { status: 403 }))
    const client = createApiClient({ baseUrl: 'http://api.test', fetchFn })
    await expect(client.deleteRequest('/x')).rejects.toMatchObject({ kind: 'http', status: 403 })
  })
})
