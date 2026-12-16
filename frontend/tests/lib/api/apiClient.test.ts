import { afterEach, describe, expect, it, vi } from 'vitest'
import { apiClient, buildApiUrl } from '@/lib/api/apiClient'
import { API_ERROR_CODES, ApiError } from '@/lib/api/apiError'

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8' } })
}

function mockFetch(implementation: (...args: Parameters<typeof fetch>) => Promise<Response>) {
  const fetchMock = vi.fn(implementation)
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('buildApiUrl', () => {
  it('prefixes /api and skips empty query values', () => {
    expect(buildApiUrl('/assets', { page: 2, search: '', status: undefined, open: false, x: null })).toBe(
      '/api/assets?page=2&open=false',
    )
    expect(buildApiUrl('auth/me')).toBe('/api/auth/me')
  })
})

describe('apiClient requests', () => {
  it('sends same-origin credentials and JSON, and returns the parsed envelope', async () => {
    const fetchMock = mockFetch(async () => jsonResponse(200, { success: true, data: { ok: 1 } }))
    const result = await apiClient.post<{ success: true; data: { ok: number } }>('/auth/login', { identifier: 'a', password: 'b' })

    expect(result.data.ok).toBe(1)
    const [url, init] = fetchMock.mock.calls[0]!
    expect(url).toBe('/api/auth/login')
    expect(init?.credentials).toBe('same-origin')
    expect(init?.method).toBe('POST')
    expect((init?.headers as Record<string, string>)['Content-Type']).toBe('application/json')
    expect(init?.body).toBe(JSON.stringify({ identifier: 'a', password: 'b' }))
  })

  it('omits Content-Type and body when there is no body', async () => {
    const fetchMock = mockFetch(async () => jsonResponse(200, { success: true, data: null }))
    await apiClient.get('/auth/me')
    const init = fetchMock.mock.calls[0]![1]
    expect(init?.body).toBeUndefined()
    expect((init?.headers as Record<string, string>)['Content-Type']).toBeUndefined()
  })
})

describe('apiClient errors', () => {
  it('maps the backend failure envelope to ApiError (status, code, field errors)', async () => {
    mockFetch(async () =>
      jsonResponse(422, {
        success: false,
        code: 'EMPLOYEE_NOT_ACTIVE',
        message: 'Employee is not eligible.',
        errors: { employeeId: ['Employee is not eligible.'] },
      }),
    )
    const error = await apiClient.post('/users', {}).catch((caught: unknown) => caught)
    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({
      status: 422,
      code: 'EMPLOYEE_NOT_ACTIVE',
      message: 'Employee is not eligible.',
      fieldErrors: { employeeId: ['Employee is not eligible.'] },
    })
  })

  it('recognises 401, PASSWORD_CHANGE_REQUIRED and plain 403', async () => {
    mockFetch(async () => jsonResponse(401, { success: false, message: 'Authentication required' }))
    const unauthenticated = (await apiClient.get('/auth/me').catch((caught: unknown) => caught)) as ApiError
    expect(unauthenticated.isUnauthenticated).toBe(true)

    mockFetch(async () =>
      jsonResponse(403, { success: false, code: 'PASSWORD_CHANGE_REQUIRED', message: 'You must change your password' }),
    )
    const mustChange = (await apiClient.get('/assets').catch((caught: unknown) => caught)) as ApiError
    expect(mustChange.isPasswordChangeRequired).toBe(true)
    expect(mustChange.isForbidden).toBe(false)

    mockFetch(async () => jsonResponse(403, { success: false, message: 'Forbidden' }))
    const forbidden = (await apiClient.get('/users').catch((caught: unknown) => caught)) as ApiError
    expect(forbidden.isForbidden).toBe(true)
    expect(forbidden.isRetryable).toBe(false)
  })

  it('maps a network failure to NETWORK_ERROR (retryable)', async () => {
    mockFetch(async () => {
      throw new TypeError('Failed to fetch')
    })
    const error = (await apiClient.get('/auth/me').catch((caught: unknown) => caught)) as ApiError
    expect(error.status).toBe(0)
    expect(error.code).toBe(API_ERROR_CODES.networkError)
    expect(error.isConnectivityProblem).toBe(true)
    expect(error.isRetryable).toBe(true)
  })

  it('maps a non-JSON response (proxy 502 with backend down) to UNEXPECTED_RESPONSE', async () => {
    mockFetch(async () => new Response('<html>Bad Gateway</html>', { status: 502, headers: { 'Content-Type': 'text/html' } }))
    const error = (await apiClient.get('/auth/me').catch((caught: unknown) => caught)) as ApiError
    expect(error.status).toBe(502)
    expect(error.code).toBe(API_ERROR_CODES.unexpectedResponse)
    expect(error.isConnectivityProblem).toBe(true)
  })

  it('rethrows aborts unchanged so TanStack Query can cancel', async () => {
    mockFetch(async () => {
      throw new DOMException('aborted', 'AbortError')
    })
    const error = await apiClient.get('/auth/me').catch((caught: unknown) => caught)
    expect(error).toBeInstanceOf(DOMException)
  })
})
