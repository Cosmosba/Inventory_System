import type { LookupOption } from '@/components/forms/LookupCombobox'
import { apiClient } from '@/lib/api/apiClient'
import type { ApiSuccessResponse } from '@/lib/api/apiResponse.types'
import type { MaintenanceUserOption } from '../types/maintenance.types'

/**
 * User options for a maintenance record's "assigned to" field, from
 * GET /api/users (requires users.view, which only administrators hold).
 * Unlike other lists, it returns its page under `users` rather than `items`.
 */

export const USER_LOOKUP_PAGE_SIZE = 25

interface UserListPage {
  users: MaintenanceUserOption[]
  total: number
}

export function toUserOption(user: Pick<MaintenanceUserOption, 'id' | 'username'> & Partial<MaintenanceUserOption>): LookupOption {
  const name = user.employee ? `${user.employee.firstName} ${user.employee.lastName}` : undefined
  return { value: user.id, label: user.username, description: name }
}

/** Active user accounts matching the search (username, email or employee name). */
export async function searchUserOptions(search: string, signal?: AbortSignal) {
  const response = await apiClient.get<ApiSuccessResponse<UserListPage>>('/users', {
    query: { search: search.trim() || undefined, isActive: 'true', page: 1, pageSize: USER_LOOKUP_PAGE_SIZE },
    signal,
  })
  return { options: response.data.users.map(toUserOption), total: response.data.total }
}
