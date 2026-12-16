import type { QueryClient } from '@tanstack/react-query'
import { authQueryKeys } from '../api/authQueryKeys'
import type { CurrentUserSession, SignOutReason } from '../types/auth.types'
import { signOutReasonStore } from './signOutReasonStore'

/**
 * Session state lives in the TanStack Query cache under
 * authQueryKeys.currentUserSession: a CurrentUserSession when signed in,
 * null when signed out. These helpers are the only code that moves the cache
 * between the two states.
 */

export function getCachedSession(queryClient: QueryClient): CurrentUserSession | null | undefined {
  return queryClient.getQueryData<CurrentUserSession | null>(authQueryKeys.currentUserSession)
}

/** Removes every cached server response except the auth queries. */
export function removeCachedServerData(queryClient: QueryClient): void {
  queryClient.removeQueries({ predicate: (query) => query.queryKey[0] !== authQueryKeys.all[0] })
}

/**
 * Marks the user as signed out and removes every cached server response, so
 * data loaded for one user is never shown to the next person who signs in.
 */
export function clearSessionState(queryClient: QueryClient, reason: SignOutReason): void {
  signOutReasonStore.set(reason)
  removeCachedServerData(queryClient)
  queryClient.setQueryData<CurrentUserSession | null>(authQueryKeys.currentUserSession, null)
}

/**
 * Called when an authenticated request answers 401: the session expired,
 * was revoked (password reset, deactivation) or the cookie is gone. Ignored if
 * the user is already signed out.
 */
export function handleSessionExpired(queryClient: QueryClient): void {
  if (!getCachedSession(queryClient)) return
  clearSessionState(queryClient, 'session-expired')
}

/**
 * Reconciles a fresh GET /api/auth/me result with what was cached before it:
 * - a session that existed and is now gone has ended (expired or revoked);
 * - a different user's session (signed in elsewhere in the same browser)
 *   must not see the previous user's cached data.
 */
export function reconcileSessionChange(
  queryClient: QueryClient,
  previous: CurrentUserSession | null | undefined,
  next: CurrentUserSession | null,
): void {
  if (previous && !next) {
    signOutReasonStore.set('session-expired')
    removeCachedServerData(queryClient)
  } else if (previous && next && previous.user.id !== next.user.id) {
    removeCachedServerData(queryClient)
  }
}
