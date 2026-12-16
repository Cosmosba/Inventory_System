import { queryOptions, useQuery } from '@tanstack/react-query'
import { fetchCurrentUserSession } from '../api/authApi'
import { authQueryKeys } from '../api/authQueryKeys'
import { getCachedSession, reconcileSessionChange } from '../state/sessionCache'

/**
 * The signed-in user's session, from GET /api/auth/me.
 * data: CurrentUserSession when signed in, null when signed out.
 *
 * Refetched when the window regains focus (once stale), so a session that
 * expired or was revoked elsewhere is noticed without waiting for the next
 * action.
 */
export const currentUserSessionQueryOptions = queryOptions({
  queryKey: authQueryKeys.currentUserSession,
  queryFn: async ({ signal, client }) => {
    const previous = getCachedSession(client)
    const session = await fetchCurrentUserSession(signal)
    reconcileSessionChange(client, previous, session)
    return session
  },
  staleTime: 60_000,
})

export function useCurrentUserSession() {
  return useQuery(currentUserSessionQueryOptions)
}
