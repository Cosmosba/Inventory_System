import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query'
import { authQueryKeys, handleSessionExpired, isExpectedUnauthenticated } from '@/features/auth'
import { isApiError } from '@/lib/api/apiError'

/**
 * The application's TanStack Query client and its cross-cutting rules:
 *
 * - Any authenticated request answering 401 means the session is gone
 *   (expired, revoked by a password reset, account deactivated): the cache is
 *   cleared and the route guard sends the user to sign in.
 * - 403 PASSWORD_CHANGE_REQUIRED reloads the session, so the guard sends the
 *   user to the password change.
 * - 4xx responses are never retried (they will not change); network failures
 *   and 5xx are retried twice for queries. Mutations are never retried.
 */
export function createAppQueryClient(): QueryClient {
  const queryClient: QueryClient = new QueryClient({
    queryCache: new QueryCache({
      onError: (error) => handleAuthenticationError(error),
    }),
    mutationCache: new MutationCache({
      onError: (error, _variables, _context, mutation) => {
        if (isExpectedUnauthenticated(mutation.meta)) return
        handleAuthenticationError(error)
      },
    }),
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        retry: (failureCount, error) => (isApiError(error) && !error.isRetryable ? false : failureCount < 2),
      },
      mutations: {
        retry: false,
      },
    },
  })

  function handleAuthenticationError(error: unknown): void {
    if (!isApiError(error)) return
    if (error.isUnauthenticated) {
      handleSessionExpired(queryClient)
    } else if (error.isPasswordChangeRequired) {
      void queryClient.invalidateQueries({ queryKey: authQueryKeys.currentUserSession })
    }
  }

  return queryClient
}
