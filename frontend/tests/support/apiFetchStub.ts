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
}

export interface StubbedApiResponse {
  status: number
  body: unknown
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
      }
      requests.push(request)
      const response = handler(request) ?? { status: 404, body: { success: false, message: 'Route not found' } }
      return new Response(JSON.stringify(response.body), {
        status: response.status,
        headers: { 'content-type': 'application/json' },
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
