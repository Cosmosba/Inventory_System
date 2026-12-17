import { useMutation, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { MAINTENANCE_QUERY_ROOT, ORGANISATION_QUERY_ROOTS } from '@/features/organisation-lookups'
import {
  activateUserAccount,
  createUserAccount,
  deactivateUserAccount,
  resetUserPassword,
} from '../api/userAccountApi'
import { USER_ACCOUNTS_QUERY_ROOT } from '../api/userAccountQueryKeys'
import type { CreateUserAccountRequest } from '../types/userAccount.types'

/**
 * User account mutations.
 *
 * Create and reset return a temporary password. It lives only in the
 * mutation's in-memory result while the screen that shows it is open:
 * - `gcTime: 0` removes the mutation from TanStack Query's mutation cache as
 *   soon as no component observes it (the app has no persisted cache);
 * - the screens call `mutation.reset()` when the password is dismissed;
 * - it is never copied into query data, component state, a URL, browser
 *   storage or a log.
 * Mutations are never retried (the app's default); an uncertain result is
 * checked by the user instead of repeated.
 */

/**
 * Accounts are listed under the users root. An employee's page shows its
 * account, and maintenance offers active accounts as assignees, so those
 * roots are refreshed too (only queries on screen are refetched).
 */
function refreshAccountData(queryClient: QueryClient): Promise<void> {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: USER_ACCOUNTS_QUERY_ROOT }),
    queryClient.invalidateQueries({ queryKey: ORGANISATION_QUERY_ROOTS.employees }),
    queryClient.invalidateQueries({ queryKey: MAINTENANCE_QUERY_ROOT }),
  ]).then(() => undefined)
}

export function useCreateUserAccount() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (body: CreateUserAccountRequest) => createUserAccount(body),
    gcTime: 0,
    // The response (with the password) is deliberately not stored as query data.
    onSuccess: () => refreshAccountData(queryClient),
  })
}

export function useResetUserPassword(userId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => resetUserPassword(userId),
    gcTime: 0,
    onSuccess: () => refreshAccountData(queryClient),
  })
}

/** Activates or deactivates an account. The backend returns only a message, so the account is refetched. */
export function useChangeUserAccountStatus(userId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (activate: boolean) => (activate ? activateUserAccount(userId) : deactivateUserAccount(userId)),
    onSettled: () => refreshAccountData(queryClient),
  })
}
