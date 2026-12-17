// @vitest-environment jsdom
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ReportCatalogPage, ReportPage } from '@/features/reports'
import {
  codedFailure,
  fileResponse,
  paginated,
  stubApi,
  success,
  type RecordedApiRequest,
  type StubbedApiResponse,
} from '../../support/apiFetchStub'
import { renderWithAppProviders } from '../../support/renderWithAppProviders'
import { ADMIN_SESSION, IT_STAFF_SESSION, REPORTS_EXPORTER_SESSION, REPORTS_VIEWER_SESSION } from '../../support/sessionFixtures'

/** Component tests with a MOCKED API (fetch stub), not the real backend. */

const ASSET_ID = '3f0c3c2e-5b0a-4a52-9d7c-1a2b3c4d5e6f'
const VENDOR_ID = '0b9f6b3e-6f1e-4c8a-9d55-2b1f8b7c1a01'

const REPORT_RESPONSES: Record<string, StubbedApiResponse> = {
  '/reports/assets/summary': success({
    summary: {
      total: 12,
      byStatus: [
        { status: 'AVAILABLE', count: 7 },
        { status: 'ASSIGNED', count: 5 },
      ],
      byCondition: [{ condition: 'GOOD', count: 12 }],
    },
  }),
  '/reports/maintenance/summary': success({
    summary: {
      total: 4,
      byStatus: [{ status: 'RESOLVED', count: 3 }, { status: 'REPORTED', count: 1 }],
      totalRepairCost: '310.50',
      recordsWithCost: 2,
      avgResolutionHours: 48,
    },
  }),
  '/reports/assets/expiring-warranties': paginated(
    [
      {
        id: ASSET_ID,
        assetTag: 'LAP-2026-000004',
        name: 'Field laptop',
        warrantyExpiryDate: '2027-01-20T00:00:00.000Z',
        status: 'ASSIGNED',
        condition: 'GOOD',
        categoryId: 'cat-1',
        categoryName: 'Laptops',
        currentLocationId: null,
        currentLocationName: null,
      },
    ],
    2,
    20,
    21,
  ),
  '/reports/purchases/summary': success({ summary: { byStatus: [{ status: 'CONFIRMED', count: 2, totalValue: '1200.00' }] } }),
  '/reports/assets/by-category': success({ items: [{ categoryId: 'cat-1', categoryName: 'Laptops', count: 9 }] }),
  [`/reports/assets/${ASSET_ID}/lifecycle`]: success({
    asset: { id: ASSET_ID, assetTag: 'LAP-2026-000004', name: 'Field laptop', status: 'ASSIGNED', condition: 'GOOD', categoryId: 'cat-1', categoryName: 'Laptops' },
    events: [
      { eventType: 'ASSET_REGISTERED', eventDate: '2026-01-05T10:00:00.000Z', description: 'Asset registered', sourceId: ASSET_ID, sourceType: 'asset', actor: 'fixture.user', metadata: {} },
      { eventType: 'ASSIGNED', eventDate: '2026-02-01T09:00:00.000Z', description: 'Assigned to Ama Mensah', sourceId: 'as-1', sourceType: 'assignment', actor: null, metadata: {} },
    ],
    total: 2,
    page: 1,
    pageSize: 20,
    totalPages: 1,
  }),
}

function reportApi(handler?: (request: RecordedApiRequest) => StubbedApiResponse | undefined) {
  return stubApi((request) => handler?.(request) ?? (request.method === 'GET' ? REPORT_RESPONSES[request.path] : undefined))
}

const exportRequests = (requests: RecordedApiRequest[]) => requests.filter((request) => request.path.startsWith('/reports/exports/'))
const clickedAnchor = () => vi.mocked(HTMLAnchorElement.prototype.click).mock.contexts.at(-1) as HTMLAnchorElement

const renderReport = (reportId: string, session = ADMIN_SESSION, search = '') =>
  renderWithAppProviders(<ReportPage />, { session, path: '/reports/:reportId', url: `/reports/${reportId}${search}` })

beforeEach(() => {
  URL.createObjectURL = vi.fn(() => 'blob:report-test')
  URL.revokeObjectURL = vi.fn()
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)
})

describe('report catalogue (mocked API)', () => {
  it('lists the reports by area, marking downloads', () => {
    stubApi(() => undefined)
    renderWithAppProviders(<ReportCatalogPage />, { session: REPORTS_EXPORTER_SESSION, path: '/reports', url: '/reports' })
    for (const heading of ['Assets', 'Assignments', 'Maintenance', 'Stock', 'Purchasing']) {
      expect(screen.getByRole('heading', { name: heading })).toBeTruthy()
    }
    const inventory = screen.getByRole('link', { name: /Asset inventory/ })
    expect(inventory.getAttribute('href')).toBe('/reports/asset-inventory')
    expect(within(inventory).getByText('Export only')).toBeTruthy()
    expect(within(screen.getByRole('link', { name: /Asset summary/ })).queryByText('CSV · Excel')).toBeNull()
    expect(within(screen.getByRole('link', { name: /Assets by category/ })).getByText('CSV · Excel')).toBeTruthy()
  })

  it('hides download-only reports from users who may not export', () => {
    stubApi(() => undefined)
    renderWithAppProviders(<ReportCatalogPage />, { session: REPORTS_VIEWER_SESSION, path: '/reports', url: '/reports' })
    expect(screen.queryByRole('link', { name: /Asset inventory/ })).toBeNull()
    expect(screen.getByRole('link', { name: /Asset summary/ })).toBeTruthy()
    expect(screen.queryByText('CSV · Excel')).toBeNull()
  })
})

describe('report pages (mocked API)', () => {
  it('shows the backend’s figures, linking to module lists the user may open', async () => {
    const requests = reportApi()
    renderReport('asset-summary')
    const list = await screen.findByRole('list', { name: 'Assets by status' })
    expect(within(list).getByRole('link', { name: 'Available' }).getAttribute('href')).toBe('/assets?status=AVAILABLE')
    const registered = screen.getByRole('region', { name: 'Registered assets' })
    expect(within(registered).getByText('Total assets').nextElementSibling!.textContent).toBe('12')
    expect(requests.filter((request) => request.path === '/reports/assets/summary')).toHaveLength(1)
  })

  it('shows figures without module links to a user who may only view reports', async () => {
    reportApi()
    renderReport('asset-summary', REPORTS_VIEWER_SESSION)
    const list = await screen.findByRole('list', { name: 'Assets by status' })
    expect(within(list).queryAllByRole('link')).toHaveLength(0)
    expect(screen.queryByRole('button', { name: /Download/ })).toBeNull()
  })

  it('sends the date filters from the URL, dropping values the backend would refuse', async () => {
    const requests = reportApi()
    const { router } = renderReport('maintenance-summary', ADMIN_SESSION, '?dateFrom=2026-11-01&dateTo=31-12-2026')
    expect(await screen.findByText('2 days')).toBeTruthy()
    const query = requests.find((request) => request.path === '/reports/maintenance/summary')!.query
    expect(query.get('dateFrom')).toBe('2026-11-01')
    expect(query.has('dateTo')).toBe(false)
    fireEvent.change(screen.getByLabelText('To date'), { target: { value: '2026-11-30' } })
    await waitFor(() => expect(router.state.location.search).toContain('dateTo=2026-11-30'))
    await waitFor(() => expect(requests.at(-1)!.query.get('dateTo')).toBe('2026-11-30'))
  })

  it('pages the expiring warranties on the backend with the chosen window', async () => {
    const requests = reportApi()
    renderReport('expiring-warranties', ADMIN_SESSION, '?days=90&page=2')
    expect(await screen.findByRole('link', { name: 'Field laptop' })).toBeTruthy()
    const query = requests.find((request) => request.path === '/reports/assets/expiring-warranties')!.query
    expect(query.get('days')).toBe('90')
    expect(query.get('page')).toBe('2')
  })

  it('shows an asset’s lifecycle once an asset is chosen', async () => {
    const requests = reportApi((request) => (request.path === `/assets/${ASSET_ID}` ? success({ asset: { id: ASSET_ID, assetTag: 'LAP-2026-000004', name: 'Field laptop' } }) : undefined))
    renderReport('asset-lifecycle', ADMIN_SESSION, `?assetId=${ASSET_ID}`)
    const events = await screen.findByRole('list', { name: 'Lifecycle events' })
    expect(within(events).getByText('Registered')).toBeTruthy()
    expect(within(events).getByText('Assigned to Ama Mensah')).toBeTruthy()
    expect(requests.some((request) => request.path === `/reports/assets/${ASSET_ID}/lifecycle`)).toBe(true)
  })

  it('asks for an asset, and makes no lifecycle request without one', () => {
    const requests = reportApi()
    renderReport('asset-lifecycle')
    expect(screen.getByText('Choose an asset')).toBeTruthy()
    expect(requests.some((request) => request.path.includes('/lifecycle'))).toBe(false)
  })

  it('does not offer the asset picker without assets.view', () => {
    const requests = reportApi()
    renderReport('asset-lifecycle', REPORTS_VIEWER_SESSION, `?assetId=${ASSET_ID}`)
    expect(screen.getByText('Choosing an asset needs access to the asset register')).toBeTruthy()
    expect(requests.some((request) => request.path.includes('/lifecycle'))).toBe(false)
  })

  it('reports an unknown report address', () => {
    stubApi(() => undefined)
    renderReport('not-a-report')
    expect(screen.getByText('Report not found')).toBeTruthy()
  })
})

describe('report exports (mocked API)', () => {
  it('downloads a CSV with the page’s filters and the backend’s file name, then releases the file', async () => {
    const requests = reportApi((request) =>
      request.path === '/reports/exports/maintenance-records' ? fileResponse('id,status\n1,RESOLVED\n', 'maintenance-records-20261101-20261130.csv') : undefined,
    )
    const { user } = renderReport('maintenance-summary', ADMIN_SESSION, '?dateFrom=2026-11-01&dateTo=2026-11-30&status=RESOLVED')
    await screen.findByText('2 days')
    await user.click(screen.getByRole('button', { name: 'Download CSV' }))
    await waitFor(() => expect(HTMLAnchorElement.prototype.click).toHaveBeenCalledTimes(1))
    expect(clickedAnchor().download).toBe('maintenance-records-20261101-20261130.csv')
    const [request] = exportRequests(requests)
    expect(Object.fromEntries(request!.query)).toEqual({ format: 'csv', dateFrom: '2026-11-01', dateTo: '2026-11-30', status: 'RESOLVED' })
    await waitFor(() => expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:report-test'))
  })

  it('names the file itself when the backend sends no file name', async () => {
    reportApi((request) =>
      request.path === '/reports/exports/assets-by-category'
        ? fileResponse('PK', null, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
        : undefined,
    )
    const { user } = renderReport('assets-by-category', IT_STAFF_SESSION)
    await user.click(await screen.findByRole('button', { name: 'Download Excel (.xlsx)' }))
    await waitFor(() => expect(HTMLAnchorElement.prototype.click).toHaveBeenCalledTimes(1))
    expect(clickedAnchor().download).toBe('assets-by-category.xlsx')
  })

  it('sends only the format to an export that accepts no filters', async () => {
    const requests = reportApi((request) =>
      request.path === '/reports/exports/assets-by-category' ? fileResponse('a', 'assets-by-category-20261217.csv') : undefined,
    )
    const { user } = renderReport('assets-by-category', ADMIN_SESSION, '?dateFrom=2026-01-01&categoryId=x')
    await user.click(await screen.findByRole('button', { name: 'Download CSV' }))
    await waitFor(() => expect(exportRequests(requests)).toHaveLength(1))
    expect([...exportRequests(requests)[0]!.query.keys()]).toEqual(['format'])
  })

  it('sends one export at a time, showing that it is being prepared', async () => {
    reportApi()
    const pendingStub = vi.mocked(fetch)
    const reportFetch = pendingStub.getMockImplementation()!
    let release: (response: Response) => void = () => undefined
    const exportCalls: string[] = []
    pendingStub.mockImplementation(async (input, init) => {
      if (!String(input).includes('/reports/exports/')) return reportFetch(input, init)
      exportCalls.push(String(input))
      return new Promise<Response>((resolve) => {
        release = resolve
      })
    })
    const { user } = renderReport('purchases-summary')
    await user.dblClick(await screen.findByRole('button', { name: 'Download CSV' }))
    await user.click(screen.getByRole('button', { name: 'Download Excel (.xlsx)' }))
    expect(screen.getByRole('button', { name: /Preparing the file…/ })).toHaveProperty('disabled', true)
    expect(screen.getByRole('button', { name: 'Download Excel (.xlsx)' })).toHaveProperty('disabled', true)
    expect(exportCalls).toHaveLength(1)
    release(new Response('a', { status: 200, headers: { 'content-disposition': 'attachment; filename="purchases-summary-20261217.csv"' } }))
    await waitFor(() => expect(HTMLAnchorElement.prototype.click).toHaveBeenCalledTimes(1))
    expect(await screen.findByRole('button', { name: 'Download CSV' })).toHaveProperty('disabled', false)
    expect(exportCalls).toHaveLength(1)
  })

  it('explains an export refused for its size, and saves nothing', async () => {
    reportApi((request) =>
      request.path.startsWith('/reports/exports/')
        ? codedFailure(400, 'EXPORT_LIMIT_EXCEEDED', 'Export too large', { data: { rowCount: 25_000, limit: 20_000, format: 'xlsx', reportType: 'assets-inventory' } })
        : undefined,
    )
    const { user } = renderReport('asset-inventory')
    await user.click(screen.getByRole('button', { name: 'Download Excel (.xlsx)' }))
    expect(await screen.findByText('The export is too large')).toBeTruthy()
    expect(screen.getByText(/Export as CSV instead/)).toBeTruthy()
    expect(HTMLAnchorElement.prototype.click).not.toHaveBeenCalled()
    // The buttons are usable again; nothing is retried by itself.
    expect(screen.getByRole('button', { name: 'Download CSV' })).toHaveProperty('disabled', false)
  })

  it('explains a busy server without retrying by itself', async () => {
    const requests = reportApi((request) =>
      request.path.startsWith('/reports/exports/')
        ? codedFailure(503, 'EXPORT_CONCURRENCY_LIMIT', 'Too many exports', { headers: { 'retry-after': '10' } })
        : undefined,
    )
    const { user } = renderReport('stock-summary')
    await user.click(await screen.findByRole('button', { name: 'Download Excel (.xlsx)' }))
    expect(await screen.findByText(/Try again in about 10 seconds/)).toBeTruthy()
    expect(exportRequests(requests)).toHaveLength(1)
  })

  it('explains a refused permission', async () => {
    reportApi((request) => (request.path.startsWith('/reports/exports/') ? codedFailure(403, 'FORBIDDEN', 'Forbidden') : undefined))
    const { user } = renderReport('stock-summary')
    await user.click(await screen.findByRole('button', { name: 'Download CSV' }))
    expect(await screen.findByText('You cannot export reports')).toBeTruthy()
  })

  it('reports a server failure (500)', async () => {
    reportApi((request) => (request.path.startsWith('/reports/exports/') ? codedFailure(500, 'INTERNAL_ERROR', 'Export failed on the server.') : undefined))
    const { user } = renderReport('stock-summary')
    await user.click(await screen.findByRole('button', { name: 'Download CSV' }))
    expect(await screen.findByText('The export failed')).toBeTruthy()
  })

  it('does not offer filters whose options the user cannot list, nor send them from the URL', async () => {
    const requests = reportApi((request) =>
      request.path.startsWith('/reports/exports/') ? fileResponse('a', 'purchases-summary-20261217.csv') : undefined,
    )
    const { user } = renderReport('purchases-summary', REPORTS_EXPORTER_SESSION, `?vendorId=${VENDOR_ID}&status=CONFIRMED`)
    await screen.findByRole('list', { name: 'Purchase orders by status' })
    expect(screen.queryByRole('combobox', { name: /vendor/i })).toBeNull()
    expect(screen.getByRole('combobox', { name: 'Filter by purchase status' })).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Download CSV' }))
    await waitFor(() => expect(exportRequests(requests)).toHaveLength(1))
    const query = exportRequests(requests)[0]!.query
    expect(query.has('vendorId')).toBe(false)
    expect(query.get('status')).toBe('CONFIRMED')
  })
})
