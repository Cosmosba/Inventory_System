import { afterEach, describe, expect, it } from 'vitest'
import type { QueryClient } from '@tanstack/react-query'
import { createAppQueryClient } from '@/app/providers/appQueryClient'
import { authQueryKeys } from '@/features/auth/api/authQueryKeys'
import { EXPECTED_UNAUTHENTICATED_META } from '@/features/auth/api/authQueryKeys'
import { signOutReasonStore } from '@/features/auth/state/signOutReasonStore'
import type { CurrentUserSession } from '@/features/auth/types/auth.types'
import { ApiError } from '@/lib/api/apiError'

const SESSION: CurrentUserSession = {
  user: {
    id: 'u-1',
    username: 'test.user',
    email: 'test.user@example.org',
    isActive: true,
    mustChangePassword: false,
    employeeId: null,
  },
  roles: ['IT_STAFF'],
  permissions: ['assets.view'],
}

const unauthenticated = () => new ApiError({ status: 401, message: 'Authentication required' })

function signedInClient(): QueryClient {
  const client = createAppQueryClient()
  client.setQueryData(authQueryKeys.currentUserSession, SESSION)
  client.setQueryData(['assets', 'list'], { items: ['secret row'] })
  return client
}

afterEach(() => signOutReasonStore.clear())

describe('global session-expiry handling', () => {
  it('a 401 from any query signs the user out and drops cached data', async () => {
    const client = signedInClient()
    await client
      .fetchQuery({ queryKey: ['stock', 'list'], queryFn: () => Promise.reject(unauthenticated()), retry: false })
      .catch(() => undefined)

    expect(client.getQueryData(authQueryKeys.currentUserSession)).toBeNull()
    expect(client.getQueryData(['assets', 'list'])).toBeUndefined()
    expect(signOutReasonStore.get()).toBe('session-expired')
  })

  it('a 401 from an ordinary mutation signs the user out', async () => {
    const client = signedInClient()
    await client
      .getMutationCache()
      .build(client, { mutationFn: () => Promise.reject(unauthenticated()) })
      .execute(undefined)
      .catch(() => undefined)
    expect(client.getQueryData(authQueryKeys.currentUserSession)).toBeNull()
  })

  it('a 401 from sign-in (wrong credentials) is not treated as an expired session', async () => {
    const client = signedInClient()
    await client
      .getMutationCache()
      .build(client, { mutationFn: () => Promise.reject(unauthenticated()), meta: EXPECTED_UNAUTHENTICATED_META })
      .execute(undefined)
      .catch(() => undefined)
    expect(client.getQueryData(authQueryKeys.currentUserSession)).toEqual(SESSION)
    expect(signOutReasonStore.get()).toBeNull()
  })

  it('403 PASSWORD_CHANGE_REQUIRED reloads the session instead of signing out', async () => {
    const client = signedInClient()
    await client
      .fetchQuery({
        queryKey: ['assets', 'other'],
        queryFn: () =>
          Promise.reject(new ApiError({ status: 403, code: 'PASSWORD_CHANGE_REQUIRED', message: 'Change password' })),
        retry: false,
      })
      .catch(() => undefined)
    expect(client.getQueryData(authQueryKeys.currentUserSession)).toEqual(SESSION)
    expect(client.getQueryState(authQueryKeys.currentUserSession)?.isInvalidated).toBe(true)
  })

  it('a plain 403 changes nothing', async () => {
    const client = signedInClient()
    await client
      .fetchQuery({
        queryKey: ['users', 'list'],
        queryFn: () => Promise.reject(new ApiError({ status: 403, message: 'Forbidden' })),
        retry: false,
      })
      .catch(() => undefined)
    expect(client.getQueryData(authQueryKeys.currentUserSession)).toEqual(SESSION)
    expect(client.getQueryState(authQueryKeys.currentUserSession)?.isInvalidated).toBe(false)
  })
})

describe('retry policy', () => {
  it('does not retry 4xx', async () => {
    const client = createAppQueryClient()
    let calls = 0
    await client
      .fetchQuery({
        queryKey: ['x'],
        queryFn: () => {
          calls += 1
          return Promise.reject(new ApiError({ status: 404, message: 'Not found' }))
        },
      })
      .catch(() => undefined)
    expect(calls).toBe(1)
  })

  it('retries 5xx twice', async () => {
    const client = createAppQueryClient()
    client.setDefaultOptions({
      queries: { ...client.getDefaultOptions().queries, retryDelay: 0 },
    })
    let calls = 0
    await client
      .fetchQuery({
        queryKey: ['y'],
        queryFn: () => {
          calls += 1
          return Promise.reject(new ApiError({ status: 503, message: 'Busy' }))
        },
      })
      .catch(() => undefined)
    expect(calls).toBe(3)
  })
})
