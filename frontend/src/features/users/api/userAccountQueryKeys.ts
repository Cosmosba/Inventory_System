import { ORGANISATION_DEPENDENT_QUERY_ROOTS } from '@/features/organisation-lookups'
import type { UserAccountListParams } from '../types/userAccount.types'

/**
 * Root key of the user account queries. It is an organisation-dependent root
 * (accounts show employee details), so employee changes refresh it.
 * Temporary passwords are never stored under it.
 */
export const USER_ACCOUNTS_QUERY_ROOT = ORGANISATION_DEPENDENT_QUERY_ROOTS.userAccounts

export const userAccountQueryKeys = {
  all: USER_ACCOUNTS_QUERY_ROOT,
  lists: () => [...USER_ACCOUNTS_QUERY_ROOT, 'list'] as const,
  list: (params: UserAccountListParams) => [...USER_ACCOUNTS_QUERY_ROOT, 'list', params] as const,
  details: (userId: string) => [...USER_ACCOUNTS_QUERY_ROOT, 'details', userId] as const,
}
