// @vitest-environment jsdom
import { screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { DepartmentListPage } from '@/features/departments'
import { failure, paginated, stubApi, success, type RecordedApiRequest } from '../../support/apiFetchStub'
import { renderWithAppProviders } from '../../support/renderWithAppProviders'
import { ADMIN_SESSION, IT_STAFF_SESSION, ORGANISATION_VIEWER_SESSION } from '../../support/sessionFixtures'

/** Component tests with a MOCKED API (fetch stub), not the real backend. */

const FINANCE = {
  id: 'dept-1',
  name: 'Finance',
  code: 'FIN',
  managerEmployeeId: null,
  manager: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-02-01T00:00:00.000Z',
}

function departmentsApi(extra?: (request: RecordedApiRequest) => ReturnType<typeof success> | undefined) {
  return stubApi((request) => {
    const handled = extra?.(request)
    if (handled) return handled
    if (request.method === 'GET' && request.path === '/departments') return paginated([FINANCE])
    return undefined
  })
}

describe('department list (mocked API)', () => {
  it('lists departments from the backend with code and manager', async () => {
    departmentsApi()
    renderWithAppProviders(<DepartmentListPage />, { session: ADMIN_SESSION, path: '/departments', url: '/departments' })
    const row = (await screen.findByRole('link', { name: 'Finance' })).closest('tr')!
    expect(within(row).getAllByText('FIN').length).toBeGreaterThan(0)
    expect(within(row).getByText('Not assigned')).toBeTruthy()
    expect(screen.getByText('Showing 1–1 of 1')).toBeTruthy()
  })

  it('offers adding and editing to IT staff, who hold departments.create and departments.update', async () => {
    departmentsApi()
    const { user } = renderWithAppProviders(<DepartmentListPage />, {
      session: IT_STAFF_SESSION,
      path: '/departments',
      url: '/departments',
    })
    expect(screen.getByRole('button', { name: 'Add department' })).toBeTruthy()
    await user.click(await screen.findByRole('button', { name: 'Actions for Finance' }))
    expect(await screen.findByRole('menuitem', { name: 'Edit' })).toBeTruthy()
  })

  it('hides adding and editing from a user who can only view', async () => {
    departmentsApi()
    const { user } = renderWithAppProviders(<DepartmentListPage />, {
      session: ORGANISATION_VIEWER_SESSION,
      path: '/departments',
      url: '/departments',
    })
    await user.click(await screen.findByRole('button', { name: 'Actions for Finance' }))
    expect(await screen.findByRole('menuitem', { name: 'View details' })).toBeTruthy()
    expect(screen.queryByRole('menuitem', { name: 'Edit' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Add department' })).toBeNull()
  })

  it('sends the search from the URL to the backend and explains an empty result', async () => {
    const requests = stubApi(() => paginated([]))
    renderWithAppProviders(<DepartmentListPage />, {
      session: ADMIN_SESSION,
      path: '/departments',
      url: '/departments?search=zzz&page=2',
    })
    expect(await screen.findByText('No departments match your search')).toBeTruthy()
    expect(Object.fromEntries(requests[0]!.query)).toEqual({ search: 'zzz', page: '2', pageSize: '20' })
  })

  it('creates a department and shows a duplicate-code conflict from the server on the form', async () => {
    const requests = departmentsApi((request) =>
      request.method === 'POST' ? failure(409, 'A department with this name or code already exists.') : undefined,
    )
    const { user } = renderWithAppProviders(<DepartmentListPage />, {
      session: ADMIN_SESSION,
      path: '/departments',
      url: '/departments',
    })
    await user.click(screen.getByRole('button', { name: 'Add department' }))
    const dialog = await screen.findByRole('dialog', { name: 'Add department' })
    await user.click(within(dialog).getByRole('button', { name: 'Create department' }))
    expect(within(dialog).getByText('Enter the department name.')).toBeTruthy()
    expect(requests.some((request) => request.method === 'POST')).toBe(false)

    await user.type(within(dialog).getByLabelText('Name'), 'Finance')
    await user.type(within(dialog).getByLabelText('Code'), 'fin')
    await user.click(within(dialog).getByRole('button', { name: 'Create department' }))
    expect(await within(dialog).findByText('A department with this name or code already exists.')).toBeTruthy()
    const post = requests.find((request) => request.method === 'POST')
    expect(post?.body).toEqual({ name: 'Finance', code: 'FIN' })
  })

  it('edits only the changed field', async () => {
    const requests = departmentsApi((request) =>
      request.method === 'PATCH'
        ? success({ department: { ...FINANCE, name: 'Finance & Accounts', _count: { employees: 0, locations: 0 } } })
        : undefined,
    )
    const { user } = renderWithAppProviders(<DepartmentListPage />, {
      session: ADMIN_SESSION,
      path: '/departments',
      url: '/departments',
    })
    await user.click(await screen.findByRole('button', { name: 'Actions for Finance' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Edit' }))
    const dialog = await screen.findByRole('dialog', { name: 'Edit department' })
    const save = within(dialog).getByRole('button', { name: 'Save changes' }) as HTMLButtonElement
    expect(save.disabled).toBe(true)
    await user.type(within(dialog).getByLabelText('Name'), ' & Accounts')
    await user.click(save)
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    const patch = requests.find((request) => request.method === 'PATCH')
    expect(patch?.path).toBe('/departments/dept-1')
    expect(patch?.body).toEqual({ name: 'Finance & Accounts' })
  })
})
