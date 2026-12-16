import { API_ERROR_CODES, ApiError } from './apiError'
import type { ApiFailureResponse } from './apiResponse.types'

/**
 * The single HTTP client for the backend API.
 *
 * - Requests are relative (`/api/...`). In development Vite proxies them to the
 *   backend; in production the frontend and API must be served from the same
 *   site (see README). The backend URL is never hard-coded in feature code.
 * - `credentials: 'same-origin'` sends the HttpOnly session cookie. The cookie
 *   is never read or stored by JavaScript.
 * - Every failure is thrown as ApiError.
 */

export const API_BASE_PATH = '/api'

type QueryValue = string | number | boolean | null | undefined

export interface ApiRequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  /** Serialized as JSON. */
  body?: unknown
  /** Appended as a query string; null/undefined/'' values are skipped. */
  query?: Record<string, QueryValue>
  signal?: AbortSignal
}

export function buildApiUrl(path: string, query?: Record<string, QueryValue>): string {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`
  const url = `${API_BASE_PATH}${normalizedPath}`
  if (!query) return url
  const searchParams = new URLSearchParams()
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === '') continue
    searchParams.append(key, String(value))
  }
  const queryString = searchParams.toString()
  return queryString ? `${url}?${queryString}` : url
}

function isFailureEnvelope(value: unknown): value is ApiFailureResponse {
  return (
    typeof value === 'object' &&
    value !== null &&
    (value as { success?: unknown }).success === false &&
    typeof (value as { message?: unknown }).message === 'string'
  )
}

/**
 * Sends a request and returns the parsed JSON body (the full success
 * envelope). Throws ApiError for HTTP errors, network failures and
 * non-JSON responses.
 */
export async function apiRequest<TResponse>(path: string, options: ApiRequestOptions = {}): Promise<TResponse> {
  const { method = 'GET', body, query, signal } = options
  const headers: Record<string, string> = { Accept: 'application/json' }
  if (body !== undefined) headers['Content-Type'] = 'application/json'

  let response: Response
  try {
    response = await fetch(buildApiUrl(path, query), {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: 'same-origin',
      signal,
    })
  } catch (cause) {
    if (cause instanceof DOMException && cause.name === 'AbortError') throw cause
    throw new ApiError({
      status: 0,
      code: API_ERROR_CODES.networkError,
      message: 'The server could not be reached.',
    })
  }

  const contentType = response.headers.get('content-type') ?? ''
  const parsedBody: unknown = contentType.includes('application/json')
    ? await response.json().catch(() => undefined)
    : undefined

  if (response.ok && parsedBody !== undefined) {
    return parsedBody as TResponse
  }

  if (isFailureEnvelope(parsedBody)) {
    throw new ApiError({
      status: response.status,
      message: parsedBody.message,
      code: parsedBody.code,
      fieldErrors: parsedBody.errors,
    })
  }

  // Not the backend's envelope: typically the dev proxy reporting that the
  // backend is down (502/504), or an HTML error page from infrastructure.
  throw new ApiError({
    status: response.status,
    code: API_ERROR_CODES.unexpectedResponse,
    message: `Unexpected response from the server (HTTP ${response.status}).`,
  })
}

export const apiClient = {
  get: <TResponse>(path: string, options?: Omit<ApiRequestOptions, 'method' | 'body'>) =>
    apiRequest<TResponse>(path, { ...options, method: 'GET' }),
  post: <TResponse>(path: string, body?: unknown, options?: Omit<ApiRequestOptions, 'method' | 'body'>) =>
    apiRequest<TResponse>(path, { ...options, method: 'POST', body }),
  patch: <TResponse>(path: string, body?: unknown, options?: Omit<ApiRequestOptions, 'method' | 'body'>) =>
    apiRequest<TResponse>(path, { ...options, method: 'PATCH', body }),
}
