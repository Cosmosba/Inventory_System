// @vitest-environment jsdom
import { screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { EmployeeDetailsPage } from '@/features/employees'
import { failure, stubApi, success } from '../../support/apiFetchStub'
import { renderWithAppProviders } from '../../support/renderWithAppProviders'
import { IT_STAFF_SESSION, ORGANISATION_VIEWER_SESSION } from '../../support/sessionFixtures'

/** Component tests with a MOCKED API (fetch stub), not the real backend. */

const EMPLOYEE = {
  id: 'emp-internal-9',
  employeeNumber: null,
  firstName: 'Esi',
  lastName: 'Appiah',
  email: 'esi.appiah@example.org',
  phone: '+233 20 000 0000',
  jobTitle: 'Accounts Officer',
  status: 'TRANSFERRED',
  departmentId: 'dept-2',
  locationId: null,
  department: { id: 'dept-2', name: 'Finance' },
  location: null,
  createdAt: '2026-01-01T09:00:00.000Z',
  updatedAt: '2026-03-01T09:00:00.000Z',
  departmentHistory: [
    {
      id: 'h-1',
      fromDepartmentId: 'dept-1',
      toDepartmentId: 'dept-2',
      effectiveDate: '2026-03-01T00:00:00.000Z',
      reason: 'Restructuring',
      createdAt: '2026-03-01T09:00:00.000Z',
      fromDepartment: { name: 'IT' },
      toDepartment: { name: 'Finance' },
    },
  ],
  user: null,
}

const renderDetails = (session = IT_STAFF_SESSION, id = EMPLOYEE.id) =>
  renderWithAppProviders(<EmployeeDetailsPage />, {
    session,
    path: '/employees/:employeeId',
    url: `/employees/${id}`,
  })

describe('employee details (mocked API)', () => {
  it('shows the record in groups, without the internal id', async () => {
    stubApi(() => success({ employee: EMPLOYEE }))
    renderDetails()
    expect(await screen.findByRole('heading', { level: 1, name: 'Esi Appiah' })).toBeTruthy()
    expect(screen.getByText('Not assigned')).toBeTruthy()
    expect(screen.getAllByText('Transferred').length).toBeGreaterThan(0)
    expect(screen.getByText('Restructuring')).toBeTruthy()
    expect(screen.getByText('No user account is linked to this employee.')).toBeTruthy()
    expect(screen.queryByText('emp-internal-9')).toBeNull()
  })

  it('offers edit, status change and transfer to IT staff', async () => {
    stubApi(() => success({ employee: EMPLOYEE }))
    renderDetails()
    for (const label of ['Edit details', 'Change status', 'Transfer department']) {
      expect(await screen.findByRole('button', { name: label })).toBeTruthy()
    }
  })

  it('offers no changes to a user who can only view', async () => {
    stubApi(() => success({ employee: EMPLOYEE }))
    renderDetails(ORGANISATION_VIEWER_SESSION)
    await screen.findByRole('heading', { level: 1, name: 'Esi Appiah' })
    for (const label of ['Edit details', 'Change status', 'Transfer department']) {
      expect(screen.queryByRole('button', { name: label })).toBeNull()
    }
  })

  it('explains a record that does not exist', async () => {
    stubApi(() => failure(404, 'Employee not found.'))
    renderDetails(IT_STAFF_SESSION, '00000000-0000-0000-0000-000000000000')
    expect(await screen.findByText('This employee was not found')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Back to employees' })).toBeTruthy()
  })
})
