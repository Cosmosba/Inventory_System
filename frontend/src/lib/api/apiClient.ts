import { API_ERROR_CODES, ApiError } from './apiError'
import type { ApiFailureResponse } from './apiResponse.types'

/**
 * The single HTTP client for the backend API.
 *
 * - Requests are relative (`/api/...`). In development Vite proxies them to the
 *   backend; in production the frontend and API must be served from the same
 *   site (see README). The backend URL is never hard-coded in feature code.
 * - File uploads (multipart) and file downloads (blobs) go through the same
 *   request path, so they share the cookie, the error mapping and the
 *   session-expiry handling.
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
  /** Sent as multipart/form-data (the browser sets the boundary). Not combined with `body`. */
  formData?: FormData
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

async function send(
  path: string,
  { method = 'GET', body, formData, query, signal }: ApiRequestOptions,
  accept: string,
): Promise<Response> {
  const headers: Record<string, string> = { Accept: accept }
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  try {
    return await fetch(buildApiUrl(path, query), {
      method,
      headers,
      body: formData ?? (body === undefined ? undefined : JSON.stringify(body)),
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
}

function readRetryAfter(response: Response): number | undefined {
  const value = response.headers.get('retry-after')
  if (!value || !/^\d+$/.test(value.trim())) return undefined
  return Number(value.trim())
}

/** The ApiError for a response that is not a success: the backend's failure envelope, or an unexpected answer. */
function toApiError(response: Response, parsedBody: unknown): ApiError {
  if (isFailureEnvelope(parsedBody)) {
    return new ApiError({
      status: response.status,
      message: parsedBody.message,
      code: parsedBody.code,
      fieldErrors: parsedBody.errors,
      data: parsedBody.data,
      retryAfterSeconds: readRetryAfter(response),
    })
  }
  // Not the backend's envelope: typically the dev proxy reporting that the
  // backend is down (502/504), or an HTML error page from infrastructure.
  return new ApiError({
    status: response.status,
    code: API_ERROR_CODES.unexpectedResponse,
    message: `Unexpected response from the server (HTTP ${response.status}).`,
    retryAfterSeconds: readRetryAfter(response),
  })
}

async function readJson(response: Response): Promise<unknown> {
  const contentType = response.headers.get('content-type') ?? ''
  return contentType.includes('application/json') ? await response.json().catch(() => undefined) : undefined
}

/**
 * Sends a request and returns the parsed JSON body (the full success
 * envelope). Throws ApiError for HTTP errors, network failures and
 * non-JSON responses.
 */
export async function apiRequest<TResponse>(path: string, options: ApiRequestOptions = {}): Promise<TResponse> {
  const response = await send(path, options, 'application/json')
  const parsedBody = await readJson(response)
  if (response.ok && parsedBody !== undefined) {
    return parsedBody as TResponse
  }
  throw toApiError(response, parsedBody)
}

/** A file sent by the backend as an attachment. */
export interface DownloadedFile {
  blob: Blob
  /** The name from the Content-Disposition header, or null when it has none. */
  filename: string | null
}

/**
 * The filename of a Content-Disposition header: `filename*=UTF-8''…` when
 * present, else `filename="…"`. Any directory part is dropped. Null when the
 * header is missing or names no file.
 */
export function readContentDispositionFilename(header: string | null): string | null {
  if (!header) return null
  let name: string | null = null
  const extended = /filename\*\s*=\s*([^;]+)/i.exec(header)
  if (extended) {
    const value = extended[1]!.trim().replace(/^"(.*)"$/, '$1')
    const encoded = value.includes("''") ? value.slice(value.indexOf("''") + 2) : value
    try {
      name = decodeURIComponent(encoded)
    } catch {
      name = null
    }
  }
  if (!name) {
    const plain = /filename\s*=\s*("((?:[^"\\]|\\.)*)"|[^;]+)/i.exec(header)
    // Backslash escapes exist only inside a quoted string (RFC 6266 / RFC 9110 quoted-string).
    if (plain) name = plain[2] !== undefined ? plain[2].replace(/\\(.)/g, '$1').trim() : plain[1]!.trim()
  }
  if (!name) return null
  const baseName = name.split(/[/\\]/).pop()?.trim() ?? ''
  return baseName === '' ? null : baseName
}

/**
 * GETs a file. Resolves to null for 204 No Content (the backend has nothing
 * to send). Failures are thrown as ApiError exactly like JSON requests; a
 * download cut off part-way (e.g. a CSV export that failed while streaming)
 * is reported as a network failure, so a partial file is never saved.
 */
export async function apiDownload(
  path: string,
  options: Omit<ApiRequestOptions, 'method' | 'body' | 'formData'> = {},
): Promise<DownloadedFile | null> {
  const response = await send(path, { ...options, method: 'GET' }, '*/*')
  if (response.status === 204) return null
  if (!response.ok) throw toApiError(response, await readJson(response))
  let blob: Blob
  try {
    blob = await response.blob()
  } catch (cause) {
    if (cause instanceof DOMException && cause.name === 'AbortError') throw cause
    throw new ApiError({
      status: 0,
      code: API_ERROR_CODES.networkError,
      message: 'The download was interrupted before it finished.',
    })
  }
  return { blob, filename: readContentDispositionFilename(response.headers.get('content-disposition')) }
}

export const apiClient = {
  get: <TResponse>(path: string, options?: Omit<ApiRequestOptions, 'method' | 'body'>) =>
    apiRequest<TResponse>(path, { ...options, method: 'GET' }),
  post: <TResponse>(path: string, body?: unknown, options?: Omit<ApiRequestOptions, 'method' | 'body'>) =>
    apiRequest<TResponse>(path, { ...options, method: 'POST', body }),
  patch: <TResponse>(path: string, body?: unknown, options?: Omit<ApiRequestOptions, 'method' | 'body'>) =>
    apiRequest<TResponse>(path, { ...options, method: 'PATCH', body }),
  /** POST multipart/form-data (file uploads). */
  postForm: <TResponse>(path: string, formData: FormData, options?: Omit<ApiRequestOptions, 'method' | 'body' | 'formData'>) =>
    apiRequest<TResponse>(path, { ...options, method: 'POST', formData }),
  download: apiDownload,
}
