import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { getUserAccount, listUserAccounts } from '../api/userAccountApi'
import { userAccountQueryKeys } from '../api/userAccountQueryKeys'
import type { UserAccountListParams } from '../types/userAccount.types'

/** One page of user accounts. The previous page stays visible while the next one loads. */
export function useUserAccountList(params: UserAccountListParams) {
  return useQuery({
    queryKey: userAccountQueryKeys.list(params),
    queryFn: ({ signal }) => listUserAccounts(params, signal),
    placeholderData: keepPreviousData,
  })
}

export function useUserAccountDetails(userId: string) {
  return useQuery({
    queryKey: userAccountQueryKeys.details(userId),
    queryFn: ({ signal }) => getUserAccount(userId, signal),
  })
}
