import { vi } from 'vitest'

/**
 * Replaces `fetch` with a stub that answers API requests from a handler and
 * records them. These are MOCKED responses: tests using this stub check the
 * frontend's behaviour against the documented contract, not the real backend.
 */

export interface RecordedApiRequest {
  method: string
  /** Path without the /api prefix, e.g. "/employees". */
  path: string
  query: URLSearchParams
  body: unknown
  /** Multipart bodies (file uploads), as sent. */
  formData?: FormData
}

export interface StubbedApiResponse {
  status: number
  body: unknown
  /** Extra response headers, e.g. Content-Disposition or Retry-After. */
  headers?: Record<string, string>
  /** A non-JSON body (a file); `body` is ignored when set. Give its Content-Type in `headers`. */
  rawBody?: string
}

export type ApiStubHandler = (request: RecordedApiRequest) => StubbedApiResponse | undefined

export function stubApi(handler: ApiStubHandler): RecordedApiRequest[] {
  const requests: RecordedApiRequest[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input), 'http://localhost')
      const request: RecordedApiRequest = {
        method: init?.method ?? 'GET',
        path: url.pathname.replace(/^\/api/, ''),
        query: url.searchParams,
        body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
        formData: init?.body instanceof FormData ? init.body : undefined,
      }
      requests.push(request)
      const response: StubbedApiResponse = handler(request) ?? {
        status: 404,
        body: { success: false, message: 'Route not found' },
      }
      if (response.status === 204) return new Response(null, { status: 204, headers: response.headers })
      if (response.rawBody !== undefined) {
        return new Response(response.rawBody, { status: response.status, headers: response.headers })
      }
      return new Response(JSON.stringify(response.body), {
        status: response.status,
        headers: { 'content-type': 'application/json', ...response.headers },
      })
    }),
  )
  return requests
}

export function paginated<TItem>(items: TItem[], page = 1, pageSize = 20, total = items.length) {
  return {
    status: 200,
    body: { success: true, data: { items, total, page, pageSize, totalPages: Math.ceil(total / pageSize) } },
  }
}

export function success(data: unknown, status = 200): StubbedApiResponse {
  return { status, body: { success: true, data } }
}

export function failure(status: number, message: string, errors?: Record<string, string[]>): StubbedApiResponse {
  return { status, body: { success: false, message, ...(errors ? { errors } : {}) } }
}

/** A file attachment, as the backend sends exports, templates and error reports. */
export function fileResponse(content: string, filename: string | null, contentType = 'text/csv; charset=utf-8'): StubbedApiResponse {
  return {
    status: 200,
    body: undefined,
    rawBody: content,
    headers: {
      'content-type': contentType,
      ...(filename ? { 'content-disposition': `attachment; filename="${filename}"` } : {}),
    },
  }
}

/** A failure with a `code` (and optional `data` / headers), as the import and export endpoints send. */
export function codedFailure(
  status: number,
  code: string,
  message: string,
  extra: { data?: unknown; headers?: Record<string, string> } = {},
): StubbedApiResponse {
  return {
    status,
    body: { success: false, code, message, ...(extra.data !== undefined ? { data: extra.data } : {}) },
    headers: extra.headers,
  }
}
