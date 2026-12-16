import { useMutation, useQueryClient } from '@tanstack/react-query'
import { logout } from '../api/authApi'
import { clearSessionState } from '../state/sessionCache'

/**
 * Signs out on the server (revokes the session and clears the cookie), then
 * clears all cached data. If the server cannot be reached the session is still
 * valid, so the local state is kept and the error is reported to the caller.
 */
export function useLogout() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: logout,
    onSuccess: () => {
      clearSessionState(queryClient, 'signed-out')
    },
  })
}
