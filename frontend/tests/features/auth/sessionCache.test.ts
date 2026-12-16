import { afterEach, describe, expect, it, vi } from 'vitest'
import { QueryClient } from '@tanstack/react-query'
import { authQueryKeys } from '@/features/auth/api/authQueryKeys'
import { currentUserSessionQueryOptions } from '@/features/auth/hooks/useCurrentUserSession'
import { signOutReasonStore } from '@/features/auth/state/signOutReasonStore'
import type { CurrentUserSession } from '@/features/auth/types/auth.types'

function session(id: string): CurrentUserSession {
  return {
    user: { id, username: id, email: `${id}@example.org`, isActive: true, mustChangePassword: false, employeeId: null },
    roles: ['IT_STAFF'],
    permissions: ['assets.view'],
  }
}

function meResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

afterEach(() => {
  vi.unstubAllGlobals()
  signOutReasonStore.clear()
})

async function refetchSession(client: QueryClient, response: Response) {
  vi.stubGlobal('fetch', vi.fn(async () => response))
  return client.fetchQuery({ ...currentUserSessionQueryOptions, staleTime: 0 })
}

describe('session reconciliation on GET /api/auth/me', () => {
  it('a session that disappears is reported as ended and cached data is dropped', async () => {
    const client = new QueryClient()
    client.setQueryData(authQueryKeys.currentUserSession, session('u-1'))
    client.setQueryData(['assets', 'list'], ['row'])

    const result = await refetchSession(client, meResponse(401, { success: false, message: 'Authentication required' }))

    expect(result).toBeNull()
    expect(signOutReasonStore.get()).toBe('session-expired')
    expect(client.getQueryData(['assets', 'list'])).toBeUndefined()
  })

  it('first load without a session is just "signed out" (no expiry notice)', async () => {
    const client = new QueryClient()
    const result = await refetchSession(client, meResponse(401, { success: false, message: 'Authentication required' }))
    expect(result).toBeNull()
    expect(signOutReasonStore.get()).toBeNull()
  })

  it("a different user's session drops the previous user's cached data", async () => {
    const client = new QueryClient()
    client.setQueryData(authQueryKeys.currentUserSession, session('u-1'))
    client.setQueryData(['assets', 'list'], ['row of u-1'])

    const result = await refetchSession(client, meResponse(200, { success: true, data: session('u-2') }))

    expect(result?.user.id).toBe('u-2')
    expect(client.getQueryData(['assets', 'list'])).toBeUndefined()
    expect(signOutReasonStore.get()).toBeNull()
  })

  it('the same user keeps cached data', async () => {
    const client = new QueryClient()
    client.setQueryData(authQueryKeys.currentUserSession, session('u-1'))
    client.setQueryData(['assets', 'list'], ['row'])
    await refetchSession(client, meResponse(200, { success: true, data: session('u-1') }))
    expect(client.getQueryData(['assets', 'list'])).toEqual(['row'])
  })
})
