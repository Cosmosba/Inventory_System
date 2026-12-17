import { QueryClient } from '@tanstack/react-query'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { invalidateOrganisationData } from '@/features/organisation-lookups'
import { userAccountQueryKeys } from '@/features/users/api/userAccountQueryKeys'
import {
  activateUserAccount,
  createUserAccount,
  deactivateUserAccount,
  getUserAccount,
  listUserAccounts,
  resetUserPassword,
} from '@/features/users/api/userAccountApi'
import { ApiError } from '@/lib/api/apiError'
import { codedFailure, failure, stubApi, success } from '../../support/apiFetchStub'
import { ACCOUNT_ID, accountDetails, accountListItem, createdAccountData, FIXTURE_TEMPORARY_PASSWORD } from '../../support/userAccountFixtures'

/** API functions against a MOCKED fetch, checked against the backend contract read from server/src/controllers/userController.ts. */

afterEach(() => vi.unstubAllGlobals())

describe('user account API (mocked fetch)', () => {
  it('lists accounts, mapping the backend `users` key to the shared page shape', async () => {
    const requests = stubApi(() =>
      success({ users: [accountListItem()], total: 21, page: 2, pageSize: 20, totalPages: 2 }),
    )
    const page = await listUserAccounts({ search: ' mensah ', status: 'inactive', page: 2, pageSize: 20 })
    expect(page).toEqual({ items: [accountListItem()], total: 21, page: 2, pageSize: 20, totalPages: 2 })
    const [request] = requests
    expect(request!.path).toBe('/users')
    expect(Object.fromEntries(request!.query)).toEqual({ search: 'mensah', isActive: 'false', page: '2', pageSize: '20' })
  })

  it('sends isActive=true for active accounts and leaves it out for all', async () => {
    const requests = stubApi(() => success({ users: [], total: 0, page: 1, pageSize: 20, totalPages: 0 }))
    await listUserAccounts({ search: '', status: 'active', page: 1, pageSize: 20 })
    await listUserAccounts({ search: '', status: '', page: 1, pageSize: 20 })
    expect(requests[0]!.query.get('isActive')).toBe('true')
    expect(requests[1]!.query.has('isActive')).toBe(false)
    expect(requests[1]!.query.has('search')).toBe(false)
  })

  it('reads one account', async () => {
    const requests = stubApi(() => success({ user: accountDetails() }))
    expect(await getUserAccount(ACCOUNT_ID)).toEqual(accountDetails())
    expect(requests[0]!.path).toBe(`/users/${ACCOUNT_ID}`)
  })

  it('creates an account with exactly the four accepted fields and returns the one-time password', async () => {
    const requests = stubApi(() => success(createdAccountData(), 201))
    const body = { employeeId: 'emp-1', username: 'kwame.boateng', email: 'kwame.boateng@example.org', role: 'IT_STAFF' }
    const result = await createUserAccount(body)
    expect(result.temporaryPassword).toBe(FIXTURE_TEMPORARY_PASSWORD)
    expect(requests[0]!.method).toBe('POST')
    expect(requests[0]!.path).toBe('/users')
    expect(requests[0]!.body).toEqual(body)
  })

  it('resets a password with an empty POST and returns only the temporary password', async () => {
    const requests = stubApi(() => success({ temporaryPassword: FIXTURE_TEMPORARY_PASSWORD }))
    expect(await resetUserPassword(ACCOUNT_ID)).toEqual({ temporaryPassword: FIXTURE_TEMPORARY_PASSWORD })
    expect(requests[0]!.method).toBe('POST')
    expect(requests[0]!.path).toBe(`/users/${ACCOUNT_ID}/reset-password`)
    expect(requests[0]!.body).toBeUndefined()
  })

  it('activates and deactivates with PATCH and returns the backend message', async () => {
    const requests = stubApi((request) =>
      request.path.endsWith('/activate')
        ? { status: 200, body: { success: true, message: 'Account activated successfully.' } }
        : { status: 200, body: { success: true, message: 'Account deactivated successfully.' } },
    )
    expect(await activateUserAccount(ACCOUNT_ID)).toEqual({ message: 'Account activated successfully.' })
    expect(await deactivateUserAccount(ACCOUNT_ID)).toEqual({ message: 'Account deactivated successfully.' })
    expect(requests.map((request) => `${request.method} ${request.path}`)).toEqual([
      `PATCH /users/${ACCOUNT_ID}/activate`,
      `PATCH /users/${ACCOUNT_ID}/deactivate`,
    ])
  })

  it('surfaces the last-administrator refusal and conflicts as ApiError', async () => {
    stubApi(() => codedFailure(409, 'LAST_ADMIN', 'Cannot deactivate the last active administrator account.'))
    await expect(deactivateUserAccount(ACCOUNT_ID)).rejects.toMatchObject({ status: 409, code: 'LAST_ADMIN' })
    stubApi(() => failure(409, 'Username is already taken.'))
    const error = await createUserAccount({ employeeId: 'e', username: 'u_1', email: 'a@b.org', role: 'IT_STAFF' }).catch((caught: unknown) => caught)
    expect(error).toBeInstanceOf(ApiError)
    expect((error as ApiError).message).toBe('Username is already taken.')
  })
})

describe('user account cache', () => {
  it('is refreshed with the organisation data, since accounts show employee details', async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } })
    const params = { search: '', status: '' as const, page: 1, pageSize: 20 }
    queryClient.setQueryData(userAccountQueryKeys.list(params), { items: [], total: 0, page: 1, pageSize: 20, totalPages: 0 })
    queryClient.setQueryData(userAccountQueryKeys.details(ACCOUNT_ID), accountDetails())
    await invalidateOrganisationData(queryClient)
    expect(queryClient.getQueryState(userAccountQueryKeys.list(params))!.isInvalidated).toBe(true)
    expect(queryClient.getQueryState(userAccountQueryKeys.details(ACCOUNT_ID))!.isInvalidated).toBe(true)
  })
})
