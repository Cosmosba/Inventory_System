// @vitest-environment jsdom
import { screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { EmployeeListPage } from '@/features/employees'
import { failure, paginated, stubApi, success } from '../../support/apiFetchStub'
import { renderWithAppProviders } from '../../support/renderWithAppProviders'
import { ADMIN_SESSION, ORGANISATION_VIEWER_SESSION } from '../../support/sessionFixtures'

/** Component tests with a MOCKED API (fetch stub), not the real backend. */

const NSS_PERSON = {
  id: 'emp-internal-1',
  employeeNumber: null,
  firstName: 'Abena',
  lastName: 'Darko',
  email: 'abena.darko@example.org',
  phone: null,
  jobTitle: 'National Service',
  status: 'ACTIVE',
  departmentId: 'dept-1',
  locationId: null,
  department: { id: 'dept-1', name: 'IT' },
  location: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
}
const FORMER_EMPLOYEE = {
  ...NSS_PERSON,
  id: 'emp-internal-2',
  employeeNumber: 'GH-0007',
  firstName: 'Kwame',
  lastName: 'Ofori',
  email: 'kwame.ofori@example.org',
  status: 'TERMINATED',
}

const employeesApi = () =>
  stubApi((request) =>
    request.method === 'GET' && request.path === '/employees' ? paginated([NSS_PERSON, FORMER_EMPLOYEE]) : undefined,
  )

const renderList = (session = ADMIN_SESSION, url = '/employees') =>
  renderWithAppProviders(<EmployeeListPage />, { session, path: '/employees', url })

describe('employee directory (mocked API)', () => {
  it('shows employees with status labels and without inventing missing employee numbers', async () => {
    employeesApi()
    renderList()
    const nssRow = (await screen.findByRole('link', { name: 'Darko, Abena' })).closest('tr')!
    expect(within(nssRow).getByText('Not assigned')).toBeTruthy()
    expect(within(nssRow).getByText('Active')).toBeTruthy()
    const formerRow = screen.getByRole('link', { name: 'Ofori, Kwame' }).closest('tr')!
    expect(within(formerRow).getByText('GH-0007')).toBeTruthy()
    expect(within(formerRow).getByText('Terminated')).toBeTruthy()
    // The internal id is used for the link, not displayed.
    expect(screen.getByRole('link', { name: 'Darko, Abena' }).getAttribute('href')).toBe('/employees/emp-internal-1')
    expect(screen.queryByText('emp-internal-1')).toBeNull()
  })

  it('sends the status filter to the backend and returns to page 1', async () => {
    const requests = employeesApi()
    const { user, router } = renderList(ADMIN_SESSION, '/employees?page=2')
    await screen.findByRole('link', { name: 'Darko, Abena' })
    await user.click(screen.getByRole('combobox', { name: 'Filter by status' }))
    await user.click(await screen.findByRole('option', { name: 'Terminated' }))
    await waitFor(() => expect(requests.at(-1)?.query.get('status')).toBe('TERMINATED'))
    expect(requests.at(-1)?.query.get('page')).toBe('1')
    expect(router.state.location.search).toBe('?status=TERMINATED')
  })

  it('ignores a status in the URL that the backend does not accept', async () => {
    const requests = employeesApi()
    renderList(ADMIN_SESSION, '/employees?status=RETIRED')
    await screen.findByRole('link', { name: 'Darko, Abena' })
    expect(requests[0]?.query.has('status')).toBe(false)
  })

  it('offers each action only with its permission', async () => {
    employeesApi()
    const { user } = renderList(ORGANISATION_VIEWER_SESSION)
    await user.click(await screen.findByRole('button', { name: 'Actions for Darko, Abena' }))
    expect(await screen.findByRole('menuitem', { name: 'View details' })).toBeTruthy()
    for (const label of ['Edit details', 'Change status', 'Transfer department']) {
      expect(screen.queryByRole('menuitem', { name: label })).toBeNull()
    }
    expect(screen.queryByRole('button', { name: 'Register employee' })).toBeNull()
  })

  it('shows every action to an administrator', async () => {
    employeesApi()
    const { user } = renderList()
    await user.click(await screen.findByRole('button', { name: 'Actions for Darko, Abena' }))
    for (const label of ['View details', 'Edit details', 'Change status', 'Transfer department']) {
      expect(await screen.findByRole('menuitem', { name: label })).toBeTruthy()
    }
  })

  it('changes a status through the status endpoint and reports a server conflict', async () => {
    const requests = stubApi((request) => {
      if (request.method === 'GET' && request.path === '/employees') return paginated([NSS_PERSON])
      if (request.method === 'PATCH') return failure(409, 'Employee status is already INACTIVE.')
      return undefined
    })
    const { user } = renderList()
    await user.click(await screen.findByRole('button', { name: 'Actions for Darko, Abena' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Change status' }))
    const dialog = await screen.findByRole('dialog', { name: 'Change employment status' })
    await user.click(within(dialog).getByRole('combobox', { name: /New status/ }))
    const options = await screen.findAllByRole('option')
    expect(options.map((option) => option.textContent)).toEqual(['Inactive', 'Transferred', 'Terminated'])
    await user.click(screen.getByRole('option', { name: 'Inactive' }))
    await user.click(within(dialog).getByRole('button', { name: 'Change status' }))
    expect(await within(dialog).findByText('Employee status is already INACTIVE.')).toBeTruthy()
    const patch = requests.find((request) => request.method === 'PATCH')
    expect(patch?.path).toBe('/employees/emp-internal-1/status')
    expect(patch?.body).toEqual({ status: 'INACTIVE' })
  })
})

describe('registering an employee (mocked API)', () => {
  it('registers without an employee number and leaves the field out of the request', async () => {
    const requests = stubApi((request) => {
      if (request.method === 'GET' && request.path === '/employees') return paginated([])
      if (request.method === 'POST' && request.path === '/employees') {
        return success({ employee: { ...NSS_PERSON, id: 'emp-new', departmentHistory: [], user: null } }, 201)
      }
      return undefined
    })
    const { user, router } = renderList()
    await user.click(await screen.findByRole('button', { name: 'Register employee' }))
    const dialog = await screen.findByRole('dialog', { name: 'Register employee' })
    const labelText = (label: RegExp) => within(dialog).getByText(label, { selector: 'label' }).textContent
    expect(labelText(/^Employee number/)).toContain('(optional)')
    expect(labelText(/^First name/)).not.toContain('(optional)')
    await user.type(within(dialog).getByLabelText('First name'), 'Abena')
    await user.type(within(dialog).getByLabelText('Last name'), 'Darko')
    await user.type(within(dialog).getByLabelText('Email address'), 'Abena.Darko@Example.org')
    await user.click(within(dialog).getByRole('button', { name: 'Register employee' }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/employees/emp-new'))
    const post = requests.find((request) => request.method === 'POST')
    expect(post?.body).toEqual({ firstName: 'Abena', lastName: 'Darko', email: 'abena.darko@example.org' })
    expect(post?.body).not.toHaveProperty('employeeNumber')
  })

  it('shows server validation errors on the matching fields', async () => {
    stubApi((request) => {
      if (request.method === 'GET') return paginated([])
      if (request.method === 'POST') {
        return failure(400, 'Validation failed', { employeeNumber: ['employeeNumber must not exceed 50 characters'] })
      }
      return undefined
    })
    const { user } = renderList()
    await user.click(await screen.findByRole('button', { name: 'Register employee' }))
    const dialog = await screen.findByRole('dialog', { name: 'Register employee' })
    await user.type(within(dialog).getByLabelText('First name'), 'Abena')
    await user.type(within(dialog).getByLabelText('Last name'), 'Darko')
    await user.type(within(dialog).getByLabelText('Email address'), 'abena@example.org')
    await user.type(within(dialog).getByLabelText(/Employee number/), 'GH-1')
    await user.click(within(dialog).getByRole('button', { name: 'Register employee' }))
    expect(await within(dialog).findByText('employeeNumber must not exceed 50 characters')).toBeTruthy()
    expect(within(dialog).getByLabelText(/Employee number/).getAttribute('aria-invalid')).toBe('true')
  })
})
