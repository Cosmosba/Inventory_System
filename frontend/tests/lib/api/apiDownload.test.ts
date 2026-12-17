import { afterEach, describe, expect, it, vi } from 'vitest'
import { apiDownload, readContentDispositionFilename } from '@/lib/api/apiClient'
import { ApiError } from '@/lib/api/apiError'

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('readContentDispositionFilename', () => {
  it('reads quoted, unquoted and RFC 5987 encoded names', () => {
    expect(readContentDispositionFilename('attachment; filename="assets-inventory-20261217.csv"')).toBe('assets-inventory-20261217.csv')
    expect(readContentDispositionFilename('attachment; filename=stock-summary-20261217.xlsx')).toBe('stock-summary-20261217.xlsx')
    expect(readContentDispositionFilename("attachment; filename=\"fallback.csv\"; filename*=UTF-8''r%C3%A9sum%C3%A9%20ventes.csv")).toBe('résumé ventes.csv')
    expect(readContentDispositionFilename('attachment; filename="a;b.csv"')).toBe('a;b.csv')
  })

  it('drops directory parts and returns null when no usable name is given', () => {
    expect(readContentDispositionFilename('attachment; filename="../../etc/passwd"')).toBe('passwd')
    expect(readContentDispositionFilename('attachment; filename=C:\\temp\\report.csv')).toBe('report.csv')
    // Inside quotes a backslash escapes the next character (RFC 6266 quoted-string).
    expect(readContentDispositionFilename('attachment; filename="say \\"hi\\".csv"')).toBe('say "hi".csv')
    expect(readContentDispositionFilename('attachment')).toBeNull()
    expect(readContentDispositionFilename('attachment; filename=""')).toBeNull()
    expect(readContentDispositionFilename(null)).toBeNull()
  })
})

describe('apiDownload', () => {
  it('returns the file and its name, sending the session cookie', async () => {
    const fetchMock = vi.fn(async () =>
      new Response('a,b\n1,2\n', { status: 200, headers: { 'content-type': 'text/csv', 'content-disposition': 'attachment; filename="x.csv"' } }),
    )
    vi.stubGlobal('fetch', fetchMock)
    const file = await apiDownload('/reports/exports/stock-summary', { query: { format: 'csv' } })
    expect(file!.filename).toBe('x.csv')
    expect(await file!.blob.text()).toBe('a,b\n1,2\n')
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('/api/reports/exports/stock-summary?format=csv')
    expect(init.credentials).toBe('same-origin')
  })

  it('returns null for 204 No Content', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 204 })))
    await expect(apiDownload('/imports/batches/b/errors.csv')).resolves.toBeNull()
  })

  it('throws the backend’s error with its code, data and Retry-After', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(JSON.stringify({ success: false, code: 'EXPORT_CONCURRENCY_LIMIT', message: 'Busy', data: { active: 3 } }), {
          status: 503,
          headers: { 'content-type': 'application/json', 'retry-after': '10' },
        }),
      ),
    )
    const error = await apiDownload('/reports/exports/assets-inventory').catch((caught: unknown) => caught)
    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({ status: 503, code: 'EXPORT_CONCURRENCY_LIMIT', retryAfterSeconds: 10, data: { active: 3 } })
  })

  it('reports a download cut off part-way as interrupted, never as a file', async () => {
    const body = new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('a,b\n'))
        controller.error(new TypeError('socket hang up'))
      },
    })
    vi.stubGlobal('fetch', vi.fn(async () => new Response(body, { status: 200, headers: { 'content-type': 'text/csv' } })))
    await expect(apiDownload('/reports/exports/stock-movements')).rejects.toMatchObject({ status: 0, message: 'The download was interrupted before it finished.' })
  })
})
