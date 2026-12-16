// @vitest-environment jsdom
import { screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { LocationListPage } from '@/features/locations'
import { paginated, stubApi, success } from '../../support/apiFetchStub'
import { renderWithAppProviders } from '../../support/renderWithAppProviders'
import { ADMIN_SESSION, ORGANISATION_VIEWER_SESSION } from '../../support/sessionFixtures'

/** Component tests with a MOCKED API (fetch stub), not the real backend. */

const STORE = {
  id: 'loc-1',
  name: 'Main Store',
  building: 'Block A',
  room: null,
  departmentId: 'dept-1',
  department: { id: 'dept-1', name: 'IT' },
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
}

describe('location list (mocked API)', () => {
  it('labels a department filter that arrives in the URL and sends it to the backend', async () => {
    const requests = stubApi((request) => {
      if (request.path === '/locations') return paginated([STORE])
      if (request.path === '/departments/dept-1') return success({ department: { id: 'dept-1', name: 'IT', code: 'IT' } })
      return undefined
    })
    renderWithAppProviders(<LocationListPage />, {
      session: ADMIN_SESSION,
      path: '/locations',
      url: '/locations?departmentId=dept-1',
    })
    const row = (await screen.findByRole('link', { name: 'Main Store' })).closest('tr')!
    expect(within(row).getAllByText('Block A').length).toBeGreaterThan(0)
    const filter = screen.getByRole('combobox', { name: 'Filter by department' })
    await waitFor(() => expect(filter.textContent).toContain('IT'))
    const listRequest = requests.find((request) => request.path === '/locations')
    expect(listRequest?.query.get('departmentId')).toBe('dept-1')
  })

  it('creates a location without sending empty optional fields', async () => {
    const requests = stubApi((request) => {
      if (request.method === 'GET' && request.path === '/locations') return paginated([])
      if (request.method === 'POST') {
        return success({ location: { ...STORE, id: 'loc-new', _count: { employees: 0, assets: 0 } } }, 201)
      }
      return undefined
    })
    const { user, router } = renderWithAppProviders(<LocationListPage />, {
      session: ADMIN_SESSION,
      path: '/locations',
      url: '/locations',
    })
    await user.click(await screen.findByRole('button', { name: 'Add location' }))
    const dialog = await screen.findByRole('dialog', { name: 'Add location' })
    await user.type(within(dialog).getByLabelText('Name'), 'Main Store')
    await user.type(within(dialog).getByLabelText(/Building/), '   ')
    await user.click(within(dialog).getByRole('button', { name: 'Create location' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/locations/loc-new'))
    expect(requests.find((request) => request.method === 'POST')?.body).toEqual({ name: 'Main Store' })
  })

  it('hides the add action and the department filter without the permissions', async () => {
    stubApi(() => paginated([STORE]))
    renderWithAppProviders(<LocationListPage />, {
      session: { ...ORGANISATION_VIEWER_SESSION, permissions: ['locations.view'] },
      path: '/locations',
      url: '/locations',
    })
    await screen.findByRole('link', { name: 'Main Store' })
    expect(screen.queryByRole('button', { name: 'Add location' })).toBeNull()
    expect(screen.queryByRole('combobox', { name: 'Filter by department' })).toBeNull()
  })
})
