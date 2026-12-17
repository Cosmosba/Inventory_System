import type { EmployeeDetails } from '@/features/employees'
import type { UserAccountDetails, UserAccountListItem } from '@/features/users/types/userAccount.types'

/**
 * User account and employee records shaped like the backend's responses.
 * Fixtures only: no real accounts or people. The temporary passwords are
 * made-up test strings, never real credentials.
 */

export const ACCOUNT_ID = '7a3b5c1d-0000-4000-8000-000000000001'
export const EMPLOYEE_ID = '9e1f2a3b-0000-4000-8000-000000000002'
export const FIXTURE_TEMPORARY_PASSWORD = 'Fixture-Temp-Pass-7Q9!'

export function accountListItem(overrides: Partial<UserAccountListItem> = {}): UserAccountListItem {
  return {
    id: ACCOUNT_ID,
    username: 'akosua.mensah',
    email: 'akosua.mensah@example.org',
    isActive: true,
    mustChangePassword: false,
    createdAt: '2026-11-02T09:15:00.000Z',
    lastLoginAt: '2026-12-15T08:00:00.000Z',
    employee: { firstName: 'Akosua', lastName: 'Mensah' },
    roles: ['IT_STAFF'],
    ...overrides,
  }
}

export function accountDetails(overrides: Partial<UserAccountDetails> = {}): UserAccountDetails {
  return {
    id: ACCOUNT_ID,
    username: 'akosua.mensah',
    email: 'akosua.mensah@example.org',
    isActive: true,
    mustChangePassword: false,
    createdAt: '2026-11-02T09:15:00.000Z',
    lastLoginAt: '2026-12-15T08:00:00.000Z',
    employee: { firstName: 'Akosua', lastName: 'Mensah', email: 'akosua.mensah@example.org', jobTitle: 'Technician' },
    roles: ['IT_STAFF'],
    auditHistory: [
      { action: 'RESET_PASSWORD', initiatorId: 'user-fixture', createdAt: '2026-12-01T10:00:00.000Z', newValues: { mustChangePassword: true } },
      { action: 'CREATE_USER', initiatorId: 'another-admin', createdAt: '2026-11-02T09:15:00.000Z', newValues: { username: 'akosua.mensah', role: 'IT_STAFF' } },
    ],
    ...overrides,
  }
}

export function employeeDetails(overrides: Partial<EmployeeDetails> = {}): EmployeeDetails {
  return {
    id: EMPLOYEE_ID,
    employeeNumber: 'EMP-0042',
    firstName: 'Kwame',
    lastName: 'Boateng',
    email: 'kwame.boateng@example.org',
    phone: null,
    jobTitle: 'Support Officer',
    status: 'ACTIVE',
    departmentId: null,
    locationId: null,
    department: { id: 'dep-1', name: 'IT Services' },
    location: null,
    createdAt: '2026-10-01T09:00:00.000Z',
    updatedAt: '2026-10-01T09:00:00.000Z',
    departmentHistory: [],
    user: null,
    ...overrides,
  }
}

/** POST /api/users 201 data, as userController.createUser sends it. */
export function createdAccountData(username = 'kwame.boateng', email = 'kwame.boateng@example.org') {
  return {
    user: {
      id: '5c6d7e8f-0000-4000-8000-000000000003',
      username,
      email,
      employeeId: EMPLOYEE_ID,
      isActive: true,
      mustChangePassword: true,
      createdAt: '2026-12-17T10:00:00.000Z',
      role: 'IT_STAFF',
    },
    temporaryPassword: FIXTURE_TEMPORARY_PASSWORD,
  }
}
