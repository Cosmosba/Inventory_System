// @vitest-environment jsdom
import { screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { AssignmentListPage } from '@/features/assignments'
import { failure, paginated, stubApi, success, type RecordedApiRequest, type StubbedApiResponse } from '../../support/apiFetchStub'
import { LEGACY_LAPTOP } from '../../support/assetFixtures'
import {
  ACTIVE_EMPLOYEE_RECORD,
  OPEN_ASSIGNMENT,
  OVERDUE_ASSIGNMENT,
  RETURNED_ASSIGNMENT,
} from '../../support/assignmentFixtures'
import { renderWithAppProviders } from '../../support/renderWithAppProviders'
import { ADMIN_SESSION, ASSIGNMENT_RETURNER_SESSION, ASSIGNMENT_VIEWER_SESSION } from '../../support/sessionFixtures'

/** Component tests with a MOCKED API (fetch stub), not the real backend. */

function assignmentsApi(handler?: (request: RecordedApiRequest) => StubbedApiResponse | undefined) {
  return stubApi((request) => {
    const custom = handler?.(request)
    if (custom) return custom
    if (request.method === 'GET' && request.path === '/assignments') {
      return paginated([OVERDUE_ASSIGNMENT, OPEN_ASSIGNMENT, RETURNED_ASSIGNMENT])
    }
    if (request.method === 'GET' && request.path === '/employees') return paginated([ACTIVE_EMPLOYEE_RECORD])
    if (request.method === 'GET' && request.path === '/assets') return paginated([LEGACY_LAPTOP])
    if (request.method === 'GET' && request.path === '/locations') return paginated([])
    return undefined
  })
}

const listRequests = (requests: RecordedApiRequest[]) =>
  requests.filter((request) => request.method === 'GET' && request.path === '/assignments')

/** The table's data rows, once loaded (the overdue laptop, the open server, the returned server). */
async function dataRows() {
  await screen.findByRole('link', { name: 'LAP-2024-0001 assignment' })
  const [, overdue, open, returned] = screen.getAllByRole('row')
  return [overdue!, open!, returned!]
}

const renderList = (session = ADMIN_SESSION, url = '/assignments') =>
  renderWithAppProviders(<AssignmentListPage />, { session, path: '/assignments', url })

describe('assignment list (mocked API)', () => {
  it('shows asset, employee recipient with department, and active, overdue and returned states', async () => {
    assignmentsApi()
    renderList()
    const rows = await dataRows()
    expect(rows).toHaveLength(3)
    const openRow = within(rows[1]!).getByRole('link', { name: 'SVR-2025-0003 assignment' })
    expect(within(rows[0]!).getByText('Overdue')).toBeTruthy()
    expect(within(rows[1]!).getByText('Active')).toBeTruthy()
    expect(within(rows[1]!).getByRole('link', { name: 'Ama Mensah (No. GH-0042)' }).getAttribute('href')).toBe('/employees/emp-1')
    expect(within(rows[1]!).getByText('Department at assignment:', { exact: false })).toBeTruthy()
    expect(within(rows[2]!).getByText('Returned')).toBeTruthy()
    expect(within(rows[2]!).getByText('(Terminated)')).toBeTruthy()
    expect(within(rows[2]!).getByText('Finance')).toBeTruthy()
    expect(openRow.getAttribute('href')).toBe('/assignments/asg-open-1')
  })

  it('filters by status on the backend and returns to page 1', async () => {
    const requests = assignmentsApi()
    const { user } = renderList(ADMIN_SESSION, '/assignments?page=2')
    await screen.findAllByRole('link', { name: 'SVR-2025-0003 assignment' })
    await user.click(screen.getByRole('combobox', { name: 'Filter by status' }))
    await user.click(await screen.findByRole('option', { name: 'Returned' }))
    await waitFor(() => expect(listRequests(requests).at(-1)!.query.get('open')).toBe('false'))
    expect(listRequests(requests).at(-1)!.query.get('page')).toBe('1')
  })

  it('reads filters, dates and sort order from the URL and ignores invalid ones', async () => {
    const requests = assignmentsApi()
    renderList(ADMIN_SESSION, '/assignments?state=open&employeeId=emp-1&dateFrom=2026-01-01&dateTo=2026-02-30&sortBy=assignedAt&sortOrder=asc')
    await screen.findAllByRole('link', { name: 'SVR-2025-0003 assignment' })
    const query = listRequests(requests)[0]!.query
    expect(query.get('open')).toBe('true')
    expect(query.get('employeeId')).toBe('emp-1')
    expect(query.get('dateFrom')).toBe('2026-01-01')
    expect(query.has('dateTo')).toBe(false)
    expect(query.get('sortOrder')).toBe('asc')
    expect(query.has('sortBy')).toBe(false)
  })

  it('treats an unknown status in the URL as all assignments', async () => {
    const requests = assignmentsApi()
    renderList(ADMIN_SESSION, '/assignments?state=lost')
    await screen.findAllByRole('link', { name: 'SVR-2025-0003 assignment' })
    expect(listRequests(requests)[0]!.query.has('open')).toBe(false)
  })

  it('pages through results using the backend’s totals', async () => {
    const requests = assignmentsApi((request) =>
      request.method === 'GET' && request.path === '/assignments'
        ? paginated([OPEN_ASSIGNMENT], Number(request.query.get('page')), 20, 45)
        : undefined,
    )
    const { user } = renderList()
    await screen.findByRole('link', { name: 'SVR-2025-0003 assignment' })
    await user.click(screen.getByRole('button', { name: /next page/i }))
    await waitFor(() => expect(listRequests(requests).at(-1)!.query.get('page')).toBe('2'))
  })

  it('distinguishes an empty register from no matches', async () => {
    assignmentsApi((request) => (request.path === '/assignments' ? paginated([]) : undefined))
    renderList()
    expect(await screen.findByText('No assignments yet')).toBeTruthy()
  })

  it('offers to clear filters when nothing matches', async () => {
    assignmentsApi((request) => (request.path === '/assignments' ? paginated([]) : undefined))
    const { user, router } = renderList(ADMIN_SESSION, '/assignments?state=returned')
    expect(await screen.findByText('No assignments match')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Clear filters' }))
    await waitFor(() => expect(router.state.location.search).toBe(''))
  })

  it('shows a load error with retry', async () => {
    assignmentsApi((request) => (request.path === '/assignments' ? failure(400, 'Invalid query parameters') : undefined))
    renderList()
    expect(await screen.findByText('The list could not be loaded')).toBeTruthy()
    expect(screen.getByText('Invalid query parameters')).toBeTruthy()
  })

  it('hides assign, return and lookups from a view-only user', async () => {
    assignmentsApi()
    const { user } = renderList(ASSIGNMENT_VIEWER_SESSION)
    const rows = await dataRows()
    expect(screen.queryByRole('button', { name: 'Assign asset' })).toBeNull()
    expect(screen.queryByRole('combobox', { name: 'Filter by employee' })).toBeNull()
    expect(screen.queryByRole('combobox', { name: 'Filter by asset' })).toBeNull()
    // The employee is named but not linked without employees.view.
    expect(within(rows[1]!).queryByRole('link', { name: /Ama Mensah/ })).toBeNull()
    await user.click(within(rows[1]!).getByRole('button', { name: /Actions for/ }))
    expect(await screen.findByRole('menuitem', { name: 'View assignment' })).toBeTruthy()
    expect(screen.queryByRole('menuitem', { name: 'Return asset' })).toBeNull()
    expect(screen.queryByRole('menuitem', { name: 'View asset' })).toBeNull()
  })

  it('offers return only on open assignments', async () => {
    assignmentsApi()
    const { user } = renderList(ASSIGNMENT_RETURNER_SESSION)
    const rows = await dataRows()
    await user.click(within(rows[2]!).getByRole('button', { name: /Actions for/ }))
    expect(await screen.findByRole('menuitem', { name: 'View asset' })).toBeTruthy()
    expect(screen.queryByRole('menuitem', { name: 'Return asset' })).toBeNull()
    await user.keyboard('{Escape}')
    await user.click(within(rows[1]!).getByRole('button', { name: /Actions for/ }))
    expect(await screen.findByRole('menuitem', { name: 'Return asset' })).toBeTruthy()
  })

  it('assigns an available asset to an active employee and opens the new assignment', async () => {
    const requests = assignmentsApi((request) =>
      request.method === 'POST' && request.path === '/assignments'
        ? success({ assignment: { ...OPEN_ASSIGNMENT, id: 'asg-new' } }, 201)
        : undefined,
    )
    const { user, router } = renderList()
    await user.click(await screen.findByRole('button', { name: 'Assign asset' }))
    const dialog = await screen.findByRole('dialog', { name: 'Assign asset' })
    await user.click(within(dialog).getByRole('combobox', { name: 'Asset' }))
    await user.click(await screen.findByRole('option', { name: /LAP-2024-0001/ }))
    await user.click(within(dialog).getByRole('combobox', { name: 'Employee' }))
    await user.click(await screen.findByRole('option', { name: /Owusu, Esi/ }))
    await user.click(within(dialog).getByRole('button', { name: 'Assign asset' }))
    await waitFor(() => expect(requests.some((request) => request.method === 'POST')).toBe(true))
    expect(requests.find((request) => request.method === 'POST')!.body).toEqual({
      assetId: 'asset-internal-1',
      employeeId: 'emp-3',
    })
    // Only available assets and active employees are offered.
    expect(requests.find((request) => request.path === '/assets')!.query.get('status')).toBe('AVAILABLE')
    expect(requests.find((request) => request.path === '/employees')!.query.get('status')).toBe('ACTIVE')
    await waitFor(() => expect(router.state.location.pathname).toBe('/assignments/asg-new'))
  })

  it('validates the form before sending anything', async () => {
    const requests = assignmentsApi()
    const { user } = renderList()
    await user.click(await screen.findByRole('button', { name: 'Assign asset' }))
    const dialog = await screen.findByRole('dialog', { name: 'Assign asset' })
    await user.click(within(dialog).getByRole('button', { name: 'Assign asset' }))
    expect(await within(dialog).findByText('Select the asset to assign.')).toBeTruthy()
    expect(within(dialog).getByText('Select the employee who receives the asset.')).toBeTruthy()
    expect(requests.some((request) => request.method === 'POST')).toBe(false)
  })

  it('shows an unavailable asset on the asset field and an inactive employee on the employee field', async () => {
    let response = failure(409, 'Asset is already assigned')
    const requests = assignmentsApi((request) => (request.method === 'POST' ? response : undefined))
    const { user } = renderList()
    await user.click(await screen.findByRole('button', { name: 'Assign asset' }))
    const dialog = await screen.findByRole('dialog', { name: 'Assign asset' })
    await user.click(within(dialog).getByRole('combobox', { name: 'Asset' }))
    await user.click(await screen.findByRole('option', { name: /LAP-2024-0001/ }))
    await user.click(within(dialog).getByRole('combobox', { name: 'Employee' }))
    await user.click(await screen.findByRole('option', { name: /Owusu, Esi/ }))
    await user.click(within(dialog).getByRole('button', { name: 'Assign asset' }))
    expect(await within(dialog).findByText(/Asset is already assigned.*Choose another asset/)).toBeTruthy()
    // The lists (and the asset picker) are refreshed, as the asset's state has changed.
    await waitFor(() => expect(listRequests(requests).length).toBeGreaterThan(1))

    response = failure(422, 'Cannot assign an asset to an employee who is not active')
    await user.click(within(dialog).getByRole('button', { name: 'Assign asset' }))
    expect(await within(dialog).findByText('Cannot assign an asset to an employee who is not active')).toBeTruthy()
    expect(dialog.textContent).toContain('Cannot assign an asset to an employee who is not active')
  })
})
