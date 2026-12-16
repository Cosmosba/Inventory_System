import { useMutation, useQueryClient } from '@tanstack/react-query'
import { login } from '../api/authApi'
import { EXPECTED_UNAUTHENTICATED_META } from '../api/authQueryKeys'
import { signOutReasonStore } from '../state/signOutReasonStore'
import type { CurrentUserSession, LoginCredentials } from '../types/auth.types'
import { currentUserSessionQueryOptions } from './useCurrentUserSession'

/**
 * Signs in, then loads the full session (roles and permissions come from
 * GET /api/auth/me, not from the login response). Resolves to the session.
 */
export function useLogin() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (credentials: LoginCredentials): Promise<CurrentUserSession> => {
      await login(credentials)
      const session = await queryClient.fetchQuery({ ...currentUserSessionQueryOptions, staleTime: 0 })
      if (!session) {
        // Cookie was not accepted (for example blocked by the browser).
        throw new Error('Signed in, but the session could not be established.')
      }
      return session
    },
    // Wrong credentials answer 401: that is not an expired session.
    meta: EXPECTED_UNAUTHENTICATED_META,
    onSuccess: () => {
      signOutReasonStore.clear()
    },
  })
}
