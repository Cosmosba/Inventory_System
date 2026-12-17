// @vitest-environment jsdom
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { QueryClient } from '@tanstack/react-query'
import { EmployeeDetailsPage } from '@/features/employees'
import { NewUserAccountPage, UserAccountDetailsPage, UserAccountListPage } from '@/features/users'
import {
  codedFailure,
  failure,
  stubApi,
  success,
  type RecordedApiRequest,
  type StubbedApiResponse,
} from '../../support/apiFetchStub'
import { renderWithAppProviders } from '../../support/renderWithAppProviders'
import {
  ADMIN_SESSION,
  IT_STAFF_SESSION,
  USER_ACCOUNT_CREATOR_SESSION,
  USER_ACCOUNT_VIEWER_SESSION,
  USER_CREATOR_WITHOUT_EMPLOYEES_SESSION,
} from '../../support/sessionFixtures'
import {
  ACCOUNT_ID,
  accountDetails,
  accountListItem,
  createdAccountData,
  EMPLOYEE_ID,
  employeeDetails,
  FIXTURE_TEMPORARY_PASSWORD,
} from '../../support/userAccountFixtures'

/** Component tests with a MOCKED API (fetch stub), not the real backend. No account is created anywhere. */

const consoleSpies: ReturnType<typeof vi.spyOn>[] = []

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  for (const method of ['log', 'info', 'warn', 'error', 'debug'] as const) {
    consoleSpies.push(vi.spyOn(console, method))
  }
})

afterEach(() => {
  // The temporary password must never reach the console, whatever a test did.
  for (const spy of consoleSpies) {
    for (const call of spy.mock.calls) expect(JSON.stringify(call)).not.toContain(FIXTURE_TEMPORARY_PASSWORD)
    spy.mockRestore()
  }
  consoleSpies.length = 0
  vi.unstubAllGlobals()
})

/** Asserts that the password is nowhere it could persist or leak: storage, the URL, query data or the mutation cache. */
async function expectPasswordDiscarded(queryClient: QueryClient, router: { state: { location: { pathname: string; search: string; hash: string; state: unknown } } }) {
  expect(screen.queryByText(FIXTURE_TEMPORARY_PASSWORD)).toBeNull()
  expectPasswordNotStored(queryClient, router)
  await waitFor(() =>
    expect(JSON.stringify(queryClient.getMutationCache().getAll().map((mutation) => mutation.state.data ?? null))).not.toContain(
      FIXTURE_TEMPORARY_PASSWORD,
    ),
  )
}

function expectPasswordNotStored(queryClient: QueryClient, router: { state: { location: { pathname: string; search: string; hash: string; state: unknown } } }) {
  const { location } = router.state
  expect(`${location.pathname}${location.search}${location.hash}${JSON.stringify(location.state ?? null)}`).not.toContain(
    FIXTURE_TEMPORARY_PASSWORD,
  )
  for (const storage of [localStorage, sessionStorage]) {
    for (let index = 0; index < storage.length; index += 1) {
      expect(storage.getItem(storage.key(index)!)).not.toContain(FIXTURE_TEMPORARY_PASSWORD)
    }
  }
  expect(JSON.stringify(queryClient.getQueryCache().getAll().map((query) => query.state.data ?? null))).not.toContain(
    FIXTURE_TEMPORARY_PASSWORD,
  )
}

const listResponse = (users = [accountListItem()], total = users.length, page = 1) =>
  success({ users, total, page, pageSize: 20, totalPages: Math.max(1, Math.ceil(total / 20)) })

const requestsTo = (requests: RecordedApiRequest[], method: string, path: string) =>
  requests.filter((request) => request.method === method && request.path === path)

// ---------------------------------------------------------------------------

describe('user account register (mocked API)', () => {
  const renderList = (session = ADMIN_SESSION, url = '/administration/users') =>
    renderWithAppProviders(<UserAccountListPage />, { session, path: '/administration/users', url })

  it('lists accounts with employee, role, status and a link to each account', async () => {
    stubApi((request) =>
      request.path === '/users'
        ? listResponse([
            accountListItem(),
            accountListItem({ id: 'acc-2', username: 'yaw.darko', isActive: false, mustChangePassword: true, lastLoginAt: null, employee: null }),
          ])
        : undefined,
    )
    renderList()
    const link = await screen.findByRole('link', { name: 'akosua.mensah' })
    expect(link.getAttribute('href')).toBe(`/administration/users/${ACCOUNT_ID}`)
    const row = link.closest('tr')!
    expect(within(row).getByText('Mensah, Akosua')).toBeTruthy()
    expect(within(row).getByText('IT Staff')).toBeTruthy()
    expect(within(row).getByText('Active')).toBeTruthy()
    const second = screen.getByRole('link', { name: 'yaw.darko' }).closest('tr')!
    expect(within(second).getByText('Deactivated')).toBeTruthy()
    expect(within(second).getByText('Temporary password')).toBeTruthy()
    expect(within(second).getByText('Never')).toBeTruthy()
    expect(screen.getAllByRole('link', { name: 'Create account' })[0]!.getAttribute('href')).toBe('/administration/users/new')
  })

  it('searches and filters by status through the URL and the backend query', async () => {
    const requests = stubApi((request) => (request.path === '/users' ? listResponse() : undefined))
    const { user, router } = renderList()
    await screen.findByRole('link', { name: 'akosua.mensah' })
    await user.click(screen.getByRole('combobox', { name: 'Filter by status' }))
    await user.click(await screen.findByRole('option', { name: 'Deactivated' }))
    await waitFor(() => expect(router.state.location.search).toContain('status=inactive'))
    await waitFor(() => expect(requests.at(-1)!.query.get('isActive')).toBe('false'))
    await user.type(screen.getByRole('searchbox', { name: 'Search accounts' }), 'mensah')
    await waitFor(() => expect(requests.at(-1)!.query.get('search')).toBe('mensah'))
  })

  it('requests the next page', async () => {
    const requests = stubApi((request) =>
      request.path === '/users' ? listResponse([accountListItem()], 45, Number(request.query.get('page') ?? 1)) : undefined,
    )
    const { user } = renderList()
    await screen.findByRole('link', { name: 'akosua.mensah' })
    await user.click(screen.getByRole('button', { name: 'Next page' }))
    await waitFor(() => expect(requests.at(-1)!.query.get('page')).toBe('2'))
  })

  it('shows an empty state with a way to clear filters', async () => {
    stubApi((request) => (request.path === '/users' ? listResponse([]) : undefined))
    renderList(ADMIN_SESSION, '/administration/users?status=active')
    expect(await screen.findByText('No accounts match')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Clear search and filters' })).toBeTruthy()
  })

  it('offers no create action without users.create', async () => {
    stubApi((request) => (request.path === '/users' ? listResponse() : undefined))
    renderList(USER_ACCOUNT_VIEWER_SESSION)
    await screen.findByRole('link', { name: 'akosua.mensah' })
    expect(screen.queryByRole('link', { name: 'Create account' })).toBeNull()
  })

  it('explains that creating also needs employees.view', async () => {
    stubApi((request) => (request.path === '/users' ? listResponse() : undefined))
    renderList(USER_CREATOR_WITHOUT_EMPLOYEES_SESSION)
    await screen.findByRole('link', { name: 'akosua.mensah' })
    expect(screen.queryByRole('link', { name: 'Create account' })).toBeNull()
    expect(screen.getByText(/also requires permission to view employees/)).toBeTruthy()
  })
})

// ---------------------------------------------------------------------------

function accountApi(
  account: ReturnType<typeof accountDetails>,
  handler?: (request: RecordedApiRequest) => StubbedApiResponse | undefined,
) {
  return stubApi((request) => {
    const custom = handler?.(request)
    if (custom) return custom
    if (request.method === 'GET' && request.path === `/users/${account.id}`) return success({ user: account })
    return undefined
  })
}

const renderDetails = (session = ADMIN_SESSION, id = ACCOUNT_ID) =>
  renderWithAppProviders(<UserAccountDetailsPage />, {
    session,
    path: '/administration/users/:userId',
    url: `/administration/users/${id}`,
  })

describe('user account details (mocked API)', () => {
  it('shows the account, its employee, role and activity, without a role-change control', async () => {
    accountApi(accountDetails({ mustChangePassword: true }))
    renderDetails()
    expect(await screen.findByRole('heading', { name: 'akosua.mensah' })).toBeTruthy()
    expect(screen.getByText('Temporary — must be changed at next sign-in')).toBeTruthy()
    expect(screen.getByText('Technician')).toBeTruthy()
    expect(screen.getByText(/Changing it afterwards is not supported yet/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: /role/i })).toBeNull()
    expect(screen.queryByRole('combobox')).toBeNull()
    expect(screen.queryByRole('button', { name: /delete/i })).toBeNull()
    expect(screen.getByText('Password reset')).toBeTruthy()
    expect(screen.getByText(/By you/)).toBeTruthy()
    expect(screen.getByText(/By another user · Role: IT Staff/)).toBeTruthy()
  })

  it('shows not found for an unknown account', async () => {
    stubApi(() => failure(404, 'User not found.'))
    renderDetails()
    expect(await screen.findByText(/could not be found|not found/i)).toBeTruthy()
  })

  it('offers no actions to a user with users.view only', async () => {
    accountApi(accountDetails())
    renderDetails(USER_ACCOUNT_VIEWER_SESSION)
    await screen.findByRole('heading', { name: 'akosua.mensah' })
    expect(screen.queryByRole('button', { name: 'Reset password' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Deactivate account' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Activate account' })).toBeNull()
  })

  it('does not offer reset or deactivation of your own account, and points to Change password', async () => {
    accountApi(accountDetails({ id: 'user-fixture' }))
    renderDetails(ADMIN_SESSION, 'user-fixture')
    await screen.findByRole('heading', { name: 'akosua.mensah' })
    expect(screen.queryByRole('button', { name: 'Reset password' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Deactivate account' })).toBeNull()
    expect(screen.getByRole('link', { name: 'Change password' }).getAttribute('href')).toBe('/change-password')
  })

  it('resets a password after confirmation, shows it once, and discards it on Done', async () => {
    const requests = accountApi(accountDetails(), (request) =>
      request.method === 'POST' && request.path === `/users/${ACCOUNT_ID}/reset-password`
        ? success({ temporaryPassword: FIXTURE_TEMPORARY_PASSWORD })
        : undefined,
    )
    const { user, queryClient, router } = renderDetails()
    await user.click(await screen.findByRole('button', { name: 'Reset password' }))
    const dialog = await screen.findByRole('alertdialog')
    expect(within(dialog).getByText(/signed out on every device/)).toBeTruthy()
    expect(requestsTo(requests, 'POST', `/users/${ACCOUNT_ID}/reset-password`)).toHaveLength(0)
    await user.click(within(dialog).getByRole('button', { name: 'Reset password' }))

    expect(await within(dialog).findByText(FIXTURE_TEMPORARY_PASSWORD)).toBeTruthy()
    expect(within(dialog).getByText('This password is shown only once')).toBeTruthy()
    expect(requestsTo(requests, 'POST', `/users/${ACCOUNT_ID}/reset-password`)).toHaveLength(1)
    expectPasswordNotStored(queryClient, router)

    // Escape does not dismiss the password by accident.
    await user.keyboard('{Escape}')
    expect(screen.getByText(FIXTURE_TEMPORARY_PASSWORD)).toBeTruthy()

    await user.click(within(dialog).getByRole('button', { name: 'Done' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
    await expectPasswordDiscarded(queryClient, router)
  })

  it('copies the temporary password to the clipboard', async () => {
    accountApi(accountDetails(), (request) =>
      request.method === 'POST' ? success({ temporaryPassword: FIXTURE_TEMPORARY_PASSWORD }) : undefined,
    )
    const { user } = renderDetails()
    await user.click(await screen.findByRole('button', { name: 'Reset password' }))
    const dialog = await screen.findByRole('alertdialog')
    await user.click(within(dialog).getByRole('button', { name: 'Reset password' }))
    await user.click(await within(dialog).findByRole('button', { name: 'Copy password' }))
    expect(await navigator.clipboard.readText()).toBe(FIXTURE_TEMPORARY_PASSWORD)
    expect(within(dialog).getByRole('button', { name: 'Copied' })).toBeTruthy()
    expect(within(dialog).getByText(/Clear the clipboard once you have shared it/)).toBeTruthy()
  })

  it('explains a failed copy instead of failing silently', async () => {
    accountApi(accountDetails(), (request) =>
      request.method === 'POST' ? success({ temporaryPassword: FIXTURE_TEMPORARY_PASSWORD }) : undefined,
    )
    const { user } = renderDetails()
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('denied'))
    await user.click(await screen.findByRole('button', { name: 'Reset password' }))
    const dialog = await screen.findByRole('alertdialog')
    await user.click(within(dialog).getByRole('button', { name: 'Reset password' }))
    await user.click(await within(dialog).findByRole('button', { name: 'Copy password' }))
    expect(await within(dialog).findByText(/could not be copied automatically/)).toBeTruthy()
  })

  it('does not repeat a reset whose result is unknown, and explains it', async () => {
    const requests = accountApi(accountDetails(), (request) => {
      if (request.method === 'POST') throw new TypeError('Failed to fetch')
      return undefined
    })
    const { user } = renderDetails()
    await user.click(await screen.findByRole('button', { name: 'Reset password' }))
    const dialog = await screen.findByRole('alertdialog')
    await user.click(within(dialog).getByRole('button', { name: 'Reset password' }))
    expect(await within(dialog).findByText('The result of the reset is unknown')).toBeTruthy()
    expect(within(dialog).getByRole('button', { name: 'Reset again' })).toBeTruthy()
    expect(requestsTo(requests, 'POST', `/users/${ACCOUNT_ID}/reset-password`)).toHaveLength(1)
  })

  it('asks before leaving while a reset password is shown', async () => {
    accountApi(accountDetails(), (request) =>
      request.method === 'POST' ? success({ temporaryPassword: FIXTURE_TEMPORARY_PASSWORD }) : undefined,
    )
    const { user, router } = renderDetails()
    await user.click(await screen.findByRole('button', { name: 'Reset password' }))
    const dialog = await screen.findByRole('alertdialog')
    await user.click(within(dialog).getByRole('button', { name: 'Reset password' }))
    await within(dialog).findByText(FIXTURE_TEMPORARY_PASSWORD)
    void router.navigate('/elsewhere')
    expect(await screen.findByText('Leave without the temporary password?')).toBeTruthy()
    expect(router.state.location.pathname).toBe(`/administration/users/${ACCOUNT_ID}`)
  })

  it('deactivates an account after confirmation and reloads it', async () => {
    let account = accountDetails()
    const requests = stubApi((request) => {
      if (request.method === 'GET' && request.path === `/users/${ACCOUNT_ID}`) return success({ user: account })
      if (request.method === 'PATCH' && request.path === `/users/${ACCOUNT_ID}/deactivate`) {
        account = accountDetails({ isActive: false })
        return { status: 200, body: { success: true, message: 'Account deactivated successfully.' } }
      }
      return undefined
    })
    const { user } = renderDetails()
    await user.click(await screen.findByRole('button', { name: 'Deactivate account' }))
    const dialog = await screen.findByRole('alertdialog')
    expect(within(dialog).getByText(/signed out on every device/)).toBeTruthy()
    await user.click(within(dialog).getByRole('button', { name: 'Deactivate account' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
    expect(requestsTo(requests, 'PATCH', `/users/${ACCOUNT_ID}/deactivate`)).toHaveLength(1)
    expect(await screen.findByRole('button', { name: 'Activate account' })).toBeTruthy()
  })

  it('shows the last-administrator refusal', async () => {
    accountApi(accountDetails({ roles: ['ADMIN'] }), (request) =>
      request.method === 'PATCH'
        ? codedFailure(409, 'LAST_ADMIN', 'Cannot deactivate the last active administrator account.')
        : undefined,
    )
    const { user } = renderDetails()
    await user.click(await screen.findByRole('button', { name: 'Deactivate account' }))
    const dialog = await screen.findByRole('alertdialog')
    await user.click(within(dialog).getByRole('button', { name: 'Deactivate account' }))
    expect(await within(dialog).findByText('Cannot deactivate the last active administrator account.')).toBeTruthy()
  })

  it('activates a deactivated account', async () => {
    const requests = accountApi(accountDetails({ isActive: false }), (request) =>
      request.method === 'PATCH' ? { status: 200, body: { success: true, message: 'Account activated successfully.' } } : undefined,
    )
    const { user } = renderDetails()
    await user.click(await screen.findByRole('button', { name: 'Activate account' }))
    const dialog = await screen.findByRole('alertdialog')
    await user.click(within(dialog).getByRole('button', { name: 'Activate account' }))
    await waitFor(() => expect(requestsTo(requests, 'PATCH', `/users/${ACCOUNT_ID}/activate`)).toHaveLength(1))
  })
})

// ---------------------------------------------------------------------------

interface CreateApiState {
  employee: ReturnType<typeof employeeDetails>
  create?: (request: RecordedApiRequest) => StubbedApiResponse
}

function createApi(state: CreateApiState) {
  return stubApi((request) => {
    if (request.method === 'GET' && request.path === `/employees/${EMPLOYEE_ID}`) return success({ employee: state.employee })
    if (request.method === 'GET' && request.path === '/employees') {
      return {
        status: 200,
        body: { success: true, data: { items: [state.employee], total: 1, page: 1, pageSize: 25, totalPages: 1 } },
      }
    }
    if (request.method === 'POST' && request.path === '/users') {
      return state.create ? state.create(request) : success(createdAccountData(), 201)
    }
    if (request.method === 'GET' && request.path.startsWith('/users/')) return success({ user: accountDetails() })
    return undefined
  })
}

const renderNew = (session = ADMIN_SESSION, url = `/administration/users/new?employeeId=${EMPLOYEE_ID}`) =>
  renderWithAppProviders(<NewUserAccountPage />, { session, path: '/administration/users/new', url })

async function fillAndSubmit(user: ReturnType<typeof renderNew>['user'], username = 'kwame.boateng') {
  await screen.findByText('Support Officer')
  await waitFor(() => expect((screen.getByLabelText('Email address') as HTMLInputElement).value).toBe('kwame.boateng@example.org'))
  await user.type(screen.getByLabelText('Username'), username)
  await user.click(screen.getByRole('button', { name: 'Create account' }))
}

describe('create user account (mocked API)', () => {
  it('chooses an active employee from the register and prefills the email', async () => {
    const requests = createApi({ employee: employeeDetails() })
    const { user } = renderNew(ADMIN_SESSION, '/administration/users/new')
    await user.click(screen.getByRole('combobox', { name: 'Employee' }))
    await user.click(await screen.findByRole('option', { name: /Boateng, Kwame/ }))
    expect(await screen.findByText('Support Officer')).toBeTruthy()
    await waitFor(() => expect((screen.getByLabelText('Email address') as HTMLInputElement).value).toBe('kwame.boateng@example.org'))
    const lookup = requests.find((request) => request.method === 'GET' && request.path === '/employees')!
    expect(lookup.query.get('status')).toBe('ACTIVE')
  })

  it('creates the account, shows the temporary password once, and discards it on Done', async () => {
    const requests = createApi({ employee: employeeDetails() })
    const { user, queryClient, router } = renderNew()
    await fillAndSubmit(user)

    expect(await screen.findByText(FIXTURE_TEMPORARY_PASSWORD)).toBeTruthy()
    expect(screen.getByText('Account created')).toBeTruthy()
    expect(screen.getByText('This password is shown only once')).toBeTruthy()
    expect(screen.getByText(/must choose a new password the first time/)).toBeTruthy()
    const posts = requestsTo(requests, 'POST', '/users')
    expect(posts).toHaveLength(1)
    expect(posts[0]!.body).toEqual({
      employeeId: EMPLOYEE_ID,
      username: 'kwame.boateng',
      email: 'kwame.boateng@example.org',
      role: 'IT_STAFF',
    })
    expectPasswordNotStored(queryClient, router)

    await user.click(screen.getByRole('button', { name: 'Done — open the account' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/administration/users/5c6d7e8f-0000-4000-8000-000000000003'))
    expect(router.state.historyAction).toBe('REPLACE')
    await expectPasswordDiscarded(queryClient, router)
  })

  it('asks before navigating away while the password is shown, and discards it when leaving', async () => {
    createApi({ employee: employeeDetails() })
    const { user, queryClient, router } = renderNew()
    await fillAndSubmit(user)
    await screen.findByText(FIXTURE_TEMPORARY_PASSWORD)

    void router.navigate('/elsewhere')
    expect(await screen.findByText('Leave without the temporary password?')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Stay on this page' }))
    expect(screen.getByText(FIXTURE_TEMPORARY_PASSWORD)).toBeTruthy()

    void router.navigate('/elsewhere')
    await user.click(await screen.findByRole('button', { name: 'Leave' }))
    expect(await screen.findByText('Navigated elsewhere')).toBeTruthy()
    await expectPasswordDiscarded(queryClient, router)
  })

  it('warns before the tab is closed while the password is shown', async () => {
    createApi({ employee: employeeDetails() })
    const { user } = renderNew()
    await fillAndSubmit(user)
    await screen.findByText(FIXTURE_TEMPORARY_PASSWORD)
    const event = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(true)
  })

  it('does not resend after an uncertain result, and checks whether the account exists', async () => {
    const state: CreateApiState = {
      employee: employeeDetails(),
      create: () => {
        // The backend created the account, but the answer never arrived.
        state.employee = employeeDetails({ user: { id: 'new-account', username: 'kwame.boateng', isActive: true } })
        throw new TypeError('Failed to fetch')
      },
    }
    const requests = createApi(state)
    const { user } = renderNew()
    await fillAndSubmit(user)

    expect(await screen.findByText('The result is unknown')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Create account' })).toBeNull()
    expect((screen.getByLabelText('Username') as HTMLInputElement).disabled).toBe(true)
    expect(requestsTo(requests, 'POST', '/users')).toHaveLength(1)

    await user.click(screen.getByRole('button', { name: 'Check whether the account was created' }))
    expect(await screen.findByText('The account was created')).toBeTruthy()
    expect(screen.getByText(/cannot be shown/)).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Open the account' }).getAttribute('href')).toBe('/administration/users/new-account')
    expect(requestsTo(requests, 'POST', '/users')).toHaveLength(1)
    expect(screen.queryByText(FIXTURE_TEMPORARY_PASSWORD)).toBeNull()
  })

  it('lets the user try again once the check shows no account was created', async () => {
    let attempts = 0
    const requests = createApi({
      employee: employeeDetails(),
      create: () => {
        attempts += 1
        if (attempts === 1) return { status: 502, body: undefined, rawBody: 'Bad gateway', headers: { 'content-type': 'text/html' } }
        return success(createdAccountData(), 201)
      },
    })
    const { user } = renderNew()
    await fillAndSubmit(user)
    await user.click(await screen.findByRole('button', { name: 'Check whether the account was created' }))
    expect(await screen.findByText('No account was created')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Create account' }))
    expect(await screen.findByText(FIXTURE_TEMPORARY_PASSWORD)).toBeTruthy()
    expect(requestsTo(requests, 'POST', '/users')).toHaveLength(2)
  })

  it('shows duplicate username and email conflicts on their fields', async () => {
    let message = 'Username is already taken.'
    createApi({ employee: employeeDetails(), create: () => failure(409, message) })
    const { user } = renderNew()
    await fillAndSubmit(user)
    const username = screen.getByLabelText('Username')
    expect(await screen.findByText('Username is already taken.')).toBeTruthy()
    await waitFor(() => expect(username.getAttribute('aria-invalid')).toBe('true'))

    message = 'An account with this email address already exists.'
    await user.clear(username)
    await user.type(username, 'kwame.b')
    await user.click(screen.getByRole('button', { name: 'Create account' }))
    expect(await screen.findByText('An account with this email address already exists.')).toBeTruthy()
    await waitFor(() => expect(screen.getByLabelText('Email address').getAttribute('aria-invalid')).toBe('true'))
  })

  it('shows the backend refusal of an inactive employee on the employee field', async () => {
    createApi({
      employee: employeeDetails(),
      create: () => ({
        status: 422,
        body: {
          success: false,
          code: 'EMPLOYEE_NOT_ACTIVE',
          message: 'Employee is not active.',
          errors: { employeeId: ['Employee is not active.'] },
        },
      }),
    })
    const { user } = renderNew()
    await fillAndSubmit(user)
    expect(await screen.findByText('Employee is not active.')).toBeTruthy()
  })

  it('blocks an employee who is not active', async () => {
    const requests = createApi({ employee: employeeDetails({ status: 'TERMINATED' }) })
    renderNew()
    expect(await screen.findByText('Boateng Kwame is not active'.replace('Boateng Kwame', 'Kwame Boateng'))).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Create account' }) as HTMLButtonElement).disabled).toBe(true)
    expect(requestsTo(requests, 'POST', '/users')).toHaveLength(0)
  })

  it('blocks an employee who already has an account and links to it', async () => {
    createApi({ employee: employeeDetails({ user: { id: 'existing', username: 'kboateng', isActive: false } }) })
    renderNew()
    expect(await screen.findByText('Kwame Boateng already has an account')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'kboateng' }).getAttribute('href')).toBe('/administration/users/existing')
    expect(screen.getByText(/\(deactivated\)/)).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Create account' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('validates the username before sending anything', async () => {
    const requests = createApi({ employee: employeeDetails() })
    const { user } = renderNew()
    await fillAndSubmit(user, 'kwame boateng')
    expect(await screen.findByText('Use only letters, digits and the characters _ . - (no spaces).')).toBeTruthy()
    expect(requestsTo(requests, 'POST', '/users')).toHaveLength(0)
  })

  it('offers only the assignable role', async () => {
    createApi({ employee: employeeDetails() })
    const { user } = renderNew()
    await screen.findByText('Support Officer')
    await user.click(screen.getByRole('combobox', { name: 'Role' }))
    const options = await screen.findAllByRole('option')
    expect(options.map((option) => option.textContent)).toEqual(['IT Staff'])
  })

  it('prevents a double submission while the request is pending', async () => {
    let release: (() => void) | undefined
    const requests = stubApi((request) => {
      if (request.method === 'GET' && request.path === `/employees/${EMPLOYEE_ID}`) return success({ employee: employeeDetails() })
      return undefined
    })
    const fetchStub = globalThis.fetch as ReturnType<typeof vi.fn>
    const baseImplementation = fetchStub.getMockImplementation() as (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
    fetchStub.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === 'POST') {
        requests.push({ method: 'POST', path: '/users', query: new URLSearchParams(), body: undefined })
        await new Promise<void>((resolve) => (release = resolve))
        return new Response(JSON.stringify({ success: true, data: createdAccountData() }), {
          status: 201,
          headers: { 'content-type': 'application/json' },
        })
      }
      return baseImplementation(input, init)
    })
    const { user } = renderNew()
    await fillAndSubmit(user)
    const button = screen.getByRole('button', { name: /Create account/ })
    await waitFor(() => expect((button as HTMLButtonElement).disabled).toBe(true))
    fireEvent.click(button)
    fireEvent.submit(button.closest('form')!)
    release!()
    expect(await screen.findByText(FIXTURE_TEMPORARY_PASSWORD)).toBeTruthy()
    expect(requestsTo(requests, 'POST', '/users')).toHaveLength(1)
  })

  it('is not offered without users.create, or without employees.view', async () => {
    createApi({ employee: employeeDetails() })
    renderNew(USER_ACCOUNT_VIEWER_SESSION)
    expect(screen.getByText('You cannot create user accounts')).toBeTruthy()
    expect(screen.queryByLabelText('Username')).toBeNull()
  })

  it('explains the missing employees.view permission', () => {
    createApi({ employee: employeeDetails() })
    renderNew(USER_CREATOR_WITHOUT_EMPLOYEES_SESSION)
    expect(screen.getByText(/also requires permission to view employees/)).toBeTruthy()
  })

  it('works for a user with users.create and employees.view but no other account permissions', async () => {
    createApi({ employee: employeeDetails() })
    const { user } = renderNew(USER_ACCOUNT_CREATOR_SESSION)
    await fillAndSubmit(user)
    expect(await screen.findByText(FIXTURE_TEMPORARY_PASSWORD)).toBeTruthy()
  })
})

// ---------------------------------------------------------------------------

describe('employee page links to user accounts (mocked API)', () => {
  const renderEmployee = (employee: ReturnType<typeof employeeDetails>, session = ADMIN_SESSION) => {
    stubApi((request) =>
      request.method === 'GET' && request.path === `/employees/${EMPLOYEE_ID}` ? success({ employee }) : undefined,
    )
    return renderWithAppProviders(<EmployeeDetailsPage />, {
      session,
      path: '/employees/:employeeId',
      url: `/employees/${EMPLOYEE_ID}`,
    })
  }

  it('offers to create an account for an active employee without one', async () => {
    renderEmployee(employeeDetails())
    const link = await screen.findByRole('link', { name: 'Create user account' })
    expect(link.getAttribute('href')).toBe(`/administration/users/new?employeeId=${EMPLOYEE_ID}`)
  })

  it('does not offer it without the account permissions, for an inactive employee, or when an account exists', async () => {
    const view = renderEmployee(employeeDetails(), IT_STAFF_SESSION)
    await screen.findByRole('heading', { name: 'Kwame Boateng' })
    expect(screen.queryByRole('link', { name: 'Create user account' })).toBeNull()
    view.unmount()

    const inactive = renderEmployee(employeeDetails({ status: 'INACTIVE' }))
    await screen.findByRole('heading', { name: 'Kwame Boateng' })
    expect(screen.queryByRole('link', { name: 'Create user account' })).toBeNull()
    inactive.unmount()

    renderEmployee(employeeDetails({ user: { id: ACCOUNT_ID, username: 'kboateng', isActive: true } }))
    await screen.findByRole('heading', { name: 'Kwame Boateng' })
    expect(screen.queryByRole('link', { name: 'Create user account' })).toBeNull()
  })

  it('links the linked account to its page only with users.view', async () => {
    const employee = employeeDetails({ user: { id: ACCOUNT_ID, username: 'kboateng', isActive: true } })
    const admin = renderEmployee(employee)
    expect((await screen.findByRole('link', { name: 'kboateng' })).getAttribute('href')).toBe(`/administration/users/${ACCOUNT_ID}`)
    admin.unmount()
    renderEmployee(employee, IT_STAFF_SESSION)
    expect(await screen.findByText('kboateng')).toBeTruthy()
    expect(screen.queryByRole('link', { name: 'kboateng' })).toBeNull()
  })
})
