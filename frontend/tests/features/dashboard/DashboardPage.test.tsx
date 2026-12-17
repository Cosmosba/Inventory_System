// @vitest-environment jsdom
import { QueryClient } from '@tanstack/react-query'
import { screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { DashboardPage } from '@/features/dashboard'
import { dashboardQueryKeys } from '@/features/dashboard/api/dashboardQueryKeys'
import { refreshAfterAssetChange } from '@/features/assets/hooks/useAssetMutations'
import { refreshAfterAssignmentChange } from '@/features/assignments/hooks/useAssignmentMutations'
import { invalidateOrganisationData } from '@/features/organisation-lookups'
import { getTodayAsIsoDate } from '@/lib/formatting/dateFormatting'
import { failure, paginated, stubApi, success, type RecordedApiRequest, type StubbedApiResponse } from '../../support/apiFetchStub'
import { DASHBOARD_METRICS, EMPTY_DASHBOARD_METRICS } from '../../support/dashboardFixtures'
import { renderWithAppProviders } from '../../support/renderWithAppProviders'
import {
  ADMIN_SESSION,
  ASSET_VIEWER_SESSION,
  IT_STAFF_SESSION,
  REPORTS_VIEWER_SESSION,
} from '../../support/sessionFixtures'

/** Component tests with a MOCKED API (fetch stub), not the real backend. */

function dashboardApi(response: (request: RecordedApiRequest) => StubbedApiResponse | undefined = () => success(DASHBOARD_METRICS)) {
  return stubApi((request) => {
    if (request.method === 'GET' && request.path === '/reports/dashboard') return response(request)
    if (request.method === 'GET' && request.path === '/asset-categories') return paginated([])
    return undefined
  })
}

const dashboardRequests = (requests: RecordedApiRequest[]) => requests.filter((request) => request.path === '/reports/dashboard')

const renderDashboard = (session = ADMIN_SESSION, url = '/') =>
  renderWithAppProviders(<DashboardPage />, { session, path: '/', url })

async function kpi(label: string) {
  const tiles = await screen.findByRole('heading', { name: 'Key figures' })
  const tile = within(tiles.parentElement!).getByText(label).closest('li')!
  return tile
}

describe('dashboard figures (mocked API)', () => {
  it('shows the headline figures from the dashboard report, with links where a list exists', async () => {
    const requests = dashboardApi()
    renderDashboard()
    const assets = await kpi('Registered assets')
    expect(assets.textContent).toContain('412')
    expect(assets.textContent).toContain('Including 32 retired or disposed')
    expect(within(assets).getByRole('link').getAttribute('href')).toBe('/assets')
    const assignments = await kpi('Active assignments')
    expect(assignments.textContent).toContain('251')
    expect(within(assignments).getByRole('link').getAttribute('href')).toBe('/assignments?state=open')
    const warranties = await kpi('Warranties ending soon')
    expect(warranties.textContent).toContain('Ending within 30 days')
    // No list of expiring warranties exists in the app: not linked.
    expect(within(warranties).queryByRole('link')).toBeNull()
    const value = await kpi('Recorded purchase value')
    expect(value.textContent).toContain('230 of 412 assets; not the full inventory value')
    // One consolidated request, without dates for all time.
    expect(dashboardRequests(requests)).toHaveLength(1)
    expect([...dashboardRequests(requests)[0]!.query.keys()]).toEqual([])
  })

  it('breaks assets down by status, condition, category and department, linking to the filtered register', async () => {
    dashboardApi()
    renderDashboard()
    const status = await screen.findByRole('list', { name: 'Assets by status' })
    const statusRows = within(status).getAllByRole('listitem')
    expect(statusRows.map((row) => row.textContent)).toEqual([
      'Available120 (29%)',
      'Assigned251 (61%)',
      'Under maintenance9 (2%)',
      'Retired28 (7%)',
      'Disposed4 (1%)',
    ])
    expect(within(statusRows[0]!).getByRole('link', { name: 'Available' }).getAttribute('href')).toBe('/assets?status=AVAILABLE')
    // The register has no condition filter: condition rows are not linked.
    expect(within(screen.getByRole('list', { name: 'Assets by condition' })).queryAllByRole('link')).toHaveLength(0)
    const categories = within(screen.getByRole('list', { name: 'Assets by category' })).getAllByRole('listitem')
    expect(categories).toHaveLength(7)
    expect(categories[6]!.textContent).toContain('3 other categories')
    expect(categories[6]!.textContent).toContain('20') // 10 + 6 + 4
    expect(within(categories[0]!).getByRole('link', { name: 'Laptops' }).getAttribute('href')).toBe('/assets?categoryId=cat-laptops')
    const departments = within(screen.getByRole('list', { name: 'Assets by department' })).getAllByRole('listitem')
    expect(departments[1]!.textContent).toContain('No department')
    expect(within(departments[1]!).queryByRole('link')).toBeNull()
    expect(within(departments[2]!).getByRole('link', { name: 'Finance' }).getAttribute('href')).toBe('/assets?departmentId=dept-fin')
  })

  it('shows operations figures, links built modules and marks those not built yet', async () => {
    dashboardApi()
    renderDashboard()
    const operations = (await screen.findByRole('heading', { name: 'Operations' })).closest('section')!
    expect(within(operations).getByText('3 reported, 6 in progress')).toBeTruthy()
    expect(within(operations).getByText('3.5 days')).toBeTruthy()
    expect(within(operations).getByText('Kwame Ofori')).toBeTruthy()
    expect(within(operations).getByText('Unassigned')).toBeTruthy()
    expect(within(operations).getByText('On 5 order lines')).toBeTruthy()
    expect(within(operations).getByRole('table', { name: /Purchase orders dated all time/ })).toBeTruthy()
    expect(within(operations).queryByText(/The Stock module is not available/)).toBeNull()
    expect(within(operations).queryByText(/The Maintenance module is not available/)).toBeNull()
    expect(within(operations).getByRole('link', { name: /^Reported/ }).getAttribute('href')).toBe('/maintenance?status=REPORTED')
    expect(within(operations).getByRole('link', { name: /^In progress/ }).getAttribute('href')).toBe('/maintenance?status=IN_PROGRESS')
    expect(within(operations).getByRole('link', { name: /View maintenance/ }).getAttribute('href')).toBe('/maintenance')
    expect(within(operations).queryByText(/The Purchasing module is not available/)).toBeNull()
    expect(within(operations).getByRole('link', { name: /Low stock items/ }).getAttribute('href')).toBe('/stock?lowStock=true')
    expect(within(operations).getByRole('link', { name: /View stock/ }).getAttribute('href')).toBe('/stock')
    expect(within(operations).getByRole('link', { name: /Confirmed orders/ }).getAttribute('href')).toBe('/purchasing?status=CONFIRMED')
    expect(within(operations).getByRole('link', { name: /View purchases/ }).getAttribute('href')).toBe('/purchasing')
    expect(within(operations).getByRole('link', { name: /View assignments/ }).getAttribute('href')).toBe('/assignments')
  })

  it('requests the selected period for activity figures and keeps it in the URL', async () => {
    const requests = dashboardApi((request) =>
      success({ ...DASHBOARD_METRICS, assignments: { ...DASHBOARD_METRICS.assignments, assignmentsCreated: request.query.has('dateFrom') ? 12 : 640 } }),
    )
    const { user, router } = renderDashboard()
    await screen.findByRole('heading', { name: 'Operations' })
    await user.click(screen.getByRole('combobox', { name: 'Activity period' }))
    await user.click(await screen.findByRole('option', { name: 'Last 30 days' }))
    await waitFor(() => expect(router.state.location.search).toBe('?period=30d'))
    await waitFor(() => expect(dashboardRequests(requests).at(-1)!.query.get('dateTo')).toBe(getTodayAsIsoDate()))
    expect(dashboardRequests(requests).at(-1)!.query.get('dateFrom')).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    const assignmentsCard = screen.getByText('Assets assigned and returned (last 30 days).').closest('[data-slot="card"]') as HTMLElement
    await waitFor(() => expect(within(assignmentsCard).getByText('Assigned').nextSibling?.textContent).toBe('12'))
  })

  it('ignores an unknown period in the URL', async () => {
    const requests = dashboardApi()
    renderDashboard(ADMIN_SESSION, '/?period=forever')
    await screen.findByRole('heading', { name: 'Operations' })
    expect(dashboardRequests(requests)[0]!.query.has('dateFrom')).toBe(false)
    expect(screen.getByRole('combobox', { name: 'Activity period' }).textContent).toContain('All time')
  })

  it('shows a loading skeleton, then the figures', async () => {
    dashboardApi()
    renderDashboard()
    expect(screen.getByLabelText('Loading inventory figures')).toBeTruthy()
    await screen.findByRole('heading', { name: 'Key figures' })
    expect(screen.queryByLabelText('Loading inventory figures')).toBeNull()
  })

  it('shows a failed load as an error with retry, never as zeros', async () => {
    let fail = true
    const requests = dashboardApi(() => (fail ? failure(400, 'dateFrom must be YYYY-MM-DD') : success(DASHBOARD_METRICS)))
    const { user } = renderDashboard()
    expect(await screen.findByText('The inventory figures could not be loaded')).toBeTruthy()
    expect(screen.getByText('dateFrom must be YYYY-MM-DD')).toBeTruthy()
    expect(screen.queryByRole('heading', { name: 'Key figures' })).toBeNull()
    expect(screen.queryByText('0')).toBeNull()
    fail = false
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    await screen.findByRole('heading', { name: 'Key figures' })
    expect(dashboardRequests(requests)).toHaveLength(2)
  })

  it('explains a refused report without offering a retry', async () => {
    dashboardApi(() => failure(403, 'Forbidden'))
    renderDashboard()
    expect(await screen.findByText(/not allowed to view reports/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()
  })

  it('shows genuine zeros, and no breakdown for an empty inventory', async () => {
    dashboardApi(() => success(EMPTY_DASHBOARD_METRICS))
    renderDashboard()
    expect((await kpi('Registered assets')).textContent).toContain('0')
    expect((await kpi('Recorded purchase value')).textContent).toContain('No asset has a recorded purchase cost')
    expect(screen.getByText('No assets are registered yet, so there is no breakdown to show.')).toBeTruthy()
    expect(screen.queryByRole('list', { name: 'Assets by status' })).toBeNull()
  })

  it('refetches the figures with Refresh', async () => {
    const requests = dashboardApi()
    const { user } = renderDashboard()
    await screen.findByRole('heading', { name: 'Key figures' })
    await user.click(screen.getByRole('button', { name: 'Refresh' }))
    await waitFor(() => expect(dashboardRequests(requests)).toHaveLength(2))
  })
})

describe('dashboard permissions (mocked API)', () => {
  it('makes no report request without reports.view and shows the account and modules instead', async () => {
    const requests = dashboardApi()
    renderDashboard(ASSET_VIEWER_SESSION)
    expect(await screen.findByText(/Inventory figures are shown to users who may view reports/)).toBeTruthy()
    expect(screen.getByText('Your account')).toBeTruthy()
    expect(screen.getByRole('link', { name: /Assets/ })).toBeTruthy()
    expect(dashboardRequests(requests)).toHaveLength(0)
    // Only the shortcut the user can use.
    const actions = screen.getByRole('region', { name: 'Quick actions' })
    expect(within(actions).getAllByRole('link').map((link) => link.textContent)).toEqual(['Asset register'])
    expect(within(actions).queryByRole('button')).toBeNull()
  })

  it('shows figures without module links to a user who may view reports only, with links to the reports', async () => {
    dashboardApi()
    renderDashboard(REPORTS_VIEWER_SESSION)
    expect((await kpi('Registered assets')).querySelector('a')).toBeNull()
    expect(within(screen.getByRole('list', { name: 'Assets by status' })).queryAllByRole('link')).toHaveLength(0)
    expect(screen.queryByRole('link', { name: /View assignments/ })).toBeNull()
    // The dashboard needs reports.view, so the reports themselves are always reachable from it.
    const actions = screen.getByRole('region', { name: 'Quick actions' })
    expect(within(actions).getAllByRole('link').map((link) => link.textContent)).toEqual(['Reports'])
    expect(within(actions).queryByRole('button')).toBeNull()
    expect(screen.getByRole('link', { name: /Assignment report/ }).getAttribute('href')).toBe('/reports/assignments')
    expect(screen.getByRole('link', { name: /Asset summary report/ }).getAttribute('href')).toBe('/reports/asset-summary')
  })

  it('gives IT staff the same dashboard by permission (no role checks)', async () => {
    dashboardApi()
    renderDashboard(IT_STAFF_SESSION)
    const actions = await screen.findByRole('region', { name: 'Quick actions' })
    expect(within(actions).getAllByRole('button').map((button) => button.textContent)).toEqual([
      'Register asset',
      'Assign asset',
      'Add employee',
      'Report maintenance',
    ])
    expect(within(actions).getAllByRole('link').map((link) => link.textContent)).toEqual([
      'New import',
      'Asset register',
      'Active assignments',
      'Employees',
      'Stock',
      'Maintenance',
      'Purchasing',
      'Reports',
    ])
    expect(within(actions).getByRole('link', { name: 'New import' }).getAttribute('href')).toBe('/imports/new')
    await screen.findByRole('heading', { name: 'Key figures' })
  })

  it('opens the registration dialog from the quick action', async () => {
    dashboardApi()
    const { user } = renderDashboard()
    await user.click(await screen.findByRole('button', { name: 'Register asset' }))
    expect(await screen.findByRole('dialog', { name: 'Register asset' })).toBeTruthy()
  })
})

describe('dashboard refresh after changes', () => {
  it('marks the figures stale after asset, assignment and organisation changes', async () => {
    for (const change of [refreshAfterAssetChange, refreshAfterAssignmentChange, invalidateOrganisationData]) {
      const queryClient = new QueryClient()
      const key = dashboardQueryKeys.metrics({ dateFrom: '', dateTo: '' })
      queryClient.setQueryData(key, DASHBOARD_METRICS)
      await change(queryClient)
      expect(queryClient.getQueryState(key)?.isInvalidated).toBe(true)
    }
  })
})
