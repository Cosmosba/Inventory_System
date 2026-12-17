import { describe, expect, it } from 'vitest'
import { getAuditActionLabel } from '@/features/users/formatting/userAccountPresentation'
import {
  ASSIGNABLE_ROLES,
  formatRoleName,
  formatRoleNames,
  isOwnAccount,
  isUncertainWriteResult,
} from '@/features/users/rules/userAccountRules'
import {
  createUserAccountSchema,
  getCreateUserAccountDefaults,
  toCreateUserAccountRequest,
} from '@/features/users/schemas/createUserAccountSchema'
import { API_ERROR_CODES, ApiError } from '@/lib/api/apiError'

/** Pure rules of the user accounts feature (no API, no rendering). */

describe('isUncertainWriteResult', () => {
  it('treats a lost connection and a non-envelope response as uncertain', () => {
    expect(isUncertainWriteResult(new ApiError({ status: 0, code: API_ERROR_CODES.networkError, message: 'x' }))).toBe(true)
    expect(isUncertainWriteResult(new ApiError({ status: 502, code: API_ERROR_CODES.unexpectedResponse, message: 'x' }))).toBe(true)
    expect(isUncertainWriteResult(new ApiError({ status: 504, code: API_ERROR_CODES.unexpectedResponse, message: 'x' }))).toBe(true)
  })

  it('treats an unexpected server failure without a code as uncertain', () => {
    expect(isUncertainWriteResult(new ApiError({ status: 500, message: 'Internal server error' }))).toBe(true)
    expect(isUncertainWriteResult(new Error('boom'))).toBe(true)
  })

  it('treats definite answers as certain: 4xx, and 5xx whose code says nothing was done', () => {
    expect(isUncertainWriteResult(new ApiError({ status: 409, message: 'Username is already taken.' }))).toBe(false)
    expect(isUncertainWriteResult(new ApiError({ status: 422, code: 'EMPLOYEE_NOT_ACTIVE', message: 'x' }))).toBe(false)
    expect(isUncertainWriteResult(new ApiError({ status: 401, message: 'x' }))).toBe(false)
    expect(isUncertainWriteResult(new ApiError({ status: 403, message: 'x' }))).toBe(false)
    expect(isUncertainWriteResult(new ApiError({ status: 500, code: 'ROLE_NOT_CONFIGURED', message: 'x' }))).toBe(false)
  })
})

describe('role names', () => {
  it('offers only the role the backend can assign (ASSIGNABLE_ROLE_NAMES)', () => {
    expect(ASSIGNABLE_ROLES.map((role) => role.value)).toEqual(['IT_STAFF'])
  })

  it('formats role names for display without changing what is sent', () => {
    expect(formatRoleName('IT_STAFF')).toBe('IT Staff')
    expect(formatRoleName('ADMIN')).toBe('Admin')
    expect(formatRoleName('STORE_MANAGER')).toBe('Store Manager')
    expect(formatRoleNames(['ADMIN', 'IT_STAFF'])).toBe('Admin, IT Staff')
    expect(formatRoleNames([])).toBe('')
  })
})

describe('isOwnAccount', () => {
  it('compares the account with the signed-in user', () => {
    expect(isOwnAccount('a', 'a')).toBe(true)
    expect(isOwnAccount('a', 'b')).toBe(false)
    expect(isOwnAccount('a', undefined)).toBe(false)
  })
})

describe('getAuditActionLabel', () => {
  it('labels the recorded account actions and falls back to sentence case', () => {
    expect(getAuditActionLabel('CREATE_USER')).toBe('Account created')
    expect(getAuditActionLabel('RESET_PASSWORD')).toBe('Password reset')
    expect(getAuditActionLabel('ACTIVATE_USER')).toBe('Account activated')
    expect(getAuditActionLabel('DEACTIVATE_USER')).toBe('Account deactivated')
    expect(getAuditActionLabel('BOOTSTRAP_ADMIN')).toBe('Initial administrator created')
    expect(getAuditActionLabel('SOMETHING_NEW')).toBe('Something new')
  })
})

describe('createUserAccountSchema', () => {
  const valid = { employeeId: 'emp-1', username: 'kwame.boateng', email: 'kwame@example.org', role: 'IT_STAFF' }

  it('accepts a valid account and trims text', () => {
    const parsed = createUserAccountSchema.parse({ ...valid, username: '  kwame.boateng ', email: ' kwame@example.org ' })
    expect(toCreateUserAccountRequest(parsed)).toEqual(valid)
  })

  it('preselects the only assignable role and the given employee', () => {
    expect(getCreateUserAccountDefaults('emp-9')).toEqual({ employeeId: 'emp-9', username: '', email: '', role: 'IT_STAFF' })
  })

  it.each([
    [{ employeeId: '' }, 'employeeId'],
    [{ username: 'ab' }, 'username'],
    [{ username: 'a'.repeat(101) }, 'username'],
    [{ username: 'kwame boateng' }, 'username'],
    [{ username: 'kwame@home' }, 'username'],
    [{ email: '' }, 'email'],
    [{ email: 'not-an-email' }, 'email'],
    [{ email: `${'a'.repeat(250)}@example.org` }, 'email'],
    [{ role: 'ADMIN' }, 'role'],
    [{ role: '' }, 'role'],
  ])('rejects %o', (override, field) => {
    const result = createUserAccountSchema.safeParse({ ...valid, ...override })
    expect(result.success).toBe(false)
    expect(result.error!.issues.map((issue) => issue.path[0])).toContain(field)
  })
})
