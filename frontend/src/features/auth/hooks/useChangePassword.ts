import { useMutation, useQueryClient } from '@tanstack/react-query'
import { changePassword } from '../api/authApi'
import type { ChangePasswordRequest } from '../types/auth.types'
import { currentUserSessionQueryOptions } from './useCurrentUserSession'

/**
 * Changes the signed-in user's password, then reloads the session so
 * mustChangePassword is cleared before the user is sent onwards.
 */
export function useChangePassword() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (request: ChangePasswordRequest) => {
      await changePassword(request)
      await queryClient.fetchQuery({ ...currentUserSessionQueryOptions, staleTime: 0 })
    },
  })
}
