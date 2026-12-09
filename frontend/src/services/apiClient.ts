import { API_BASE_URL, normalizeBaseUrl } from '../config'

export const DEFAULT_API_TIMEOUT_MS = 10_000

export type ApiErrorKind = 'network' | 'timeout' | 'http' | 'parse'

export class ApiError extends Error {
  kind: ApiErrorKind
  status: number | null

  constructor(kind: ApiErrorKind, message: string, status: number | null = null) {
    super(message)
    this.name = 'ApiError'
    this.kind = kind
    this.status = status
  }
}

export interface ApiClientOptions {
  baseUrl?: string
  timeoutMs?: number
  fetchFn?: typeof fetch
  /** Bearer token; defaults to none. Pass the signed-in token for protected endpoints. */
  token?: string | null
}

/**
 * Minimal typed JSON client for the PashuMitra backend.
 * Maps every failure to an ApiError so callers can decide what is retryable.
 */
export function createApiClient(options: ApiClientOptions = {}) {
  const baseUrl = normalizeBaseUrl(options.baseUrl ?? API_BASE_URL)
  const timeoutMs = options.timeoutMs ?? DEFAULT_API_TIMEOUT_MS
  const doFetch: typeof fetch =
    options.fetchFn ?? ((input, init) => fetch(input, init))

  async function request<T>(
    method: 'GET' | 'POST' | 'PUT' | 'DELETE',
    path: string,
    body?: unknown,
  ): Promise<T> {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)

    let response: Response
    try {
      response = await doFetch(`${baseUrl}${path}`, {
        method,
        headers: {
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
          ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: controller.signal,
      })
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        throw new ApiError('timeout', 'Request timed out.')
      }
      throw new ApiError('network', 'Network error.')
    } finally {
      clearTimeout(timer)
    }

    if (!response.ok) {
      throw new ApiError(
        'http',
        `Server returned HTTP ${response.status}.`,
        response.status,
      )
    }

    if (response.status === 204) return undefined as T
    try {
      return (await response.json()) as T
    } catch {
      throw new ApiError('parse', 'Malformed JSON in server response.')
    }
  }

  return {
    baseUrl,
    getJson<T>(path: string): Promise<T> {
      return request<T>('GET', path)
    },
    postJson<T>(path: string, body: unknown): Promise<T> {
      return request<T>('POST', path, body)
    },
    putJson<T>(path: string, body: unknown): Promise<T> {
      return request<T>('PUT', path, body)
    },
    /** For endpoints that answer 204 No Content. */
    deleteRequest(path: string): Promise<void> {
      return request<void>('DELETE', path)
    },
    /** True only if the backend itself answers; navigator.onLine cannot tell. */
    async isBackendReachable(): Promise<boolean> {
      try {
        await request<unknown>('GET', '/health')
        return true
      } catch {
        return false
      }
    },
  }
}

export const apiClient = createApiClient()
