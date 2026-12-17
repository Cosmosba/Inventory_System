import { apiClient } from '@/lib/api/apiClient'
import type { ApiMessageResponse, ApiSuccessResponse, PaginatedResult } from '@/lib/api/apiResponse.types'
import type {
  AccountStatusChangeResult,
  CreateUserAccountRequest,
  CreateUserAccountResult,
  ResetPasswordResult,
  UserAccountDetails,
  UserAccountListItem,
  UserAccountListParams,
} from '../types/userAccount.types'

/**
 * Calls to /api/users (server/src/routes/users.ts). The backend offers list,
 * details, create, password reset, activate and deactivate. There is no
 * endpoint to change an account's role, edit its username or email, delete it
 * or list the roles.
 *
 * Temporary passwords pass through these functions to the caller only: they
 * are never logged, cached as query data or written anywhere.
 */

function userPath(userId: string, suffix = ''): string {
  return `/users/${encodeURIComponent(userId)}${suffix}`
}

/** The list page as the backend sends it: the records are under `users`, not `items`. */
interface UserAccountListResponse {
  users: UserAccountListItem[]
  total: number
  page: number
  pageSize: number
  totalPages: number
}

/** GET /api/users — requires users.view. Filters: search (username, email, employee name) and isActive. */
export async function listUserAccounts(
  params: UserAccountListParams,
  signal?: AbortSignal,
): Promise<PaginatedResult<UserAccountListItem>> {
  const response = await apiClient.get<ApiSuccessResponse<UserAccountListResponse>>('/users', {
    query: {
      search: params.search.trim(),
      isActive: params.status === '' ? undefined : String(params.status === 'active'),
      page: params.page,
      pageSize: params.pageSize,
    },
    signal,
  })
  const { users, total, page, pageSize, totalPages } = response.data
  return { items: users, total, page, pageSize, totalPages }
}

/** GET /api/users/:userId — requires users.view. */
export async function getUserAccount(userId: string, signal?: AbortSignal): Promise<UserAccountDetails> {
  const response = await apiClient.get<ApiSuccessResponse<{ user: UserAccountDetails }>>(userPath(userId), { signal })
  return response.data.user
}

/** POST /api/users — requires users.create. The response carries the one-time temporary password. */
export async function createUserAccount(body: CreateUserAccountRequest): Promise<CreateUserAccountResult> {
  const response = await apiClient.post<ApiSuccessResponse<CreateUserAccountResult>>('/users', body)
  return response.data
}

/**
 * POST /api/users/:userId/reset-password — requires users.reset_password.
 * Issues a new temporary password, requires a password change at next sign-in
 * and signs the account out everywhere.
 */
export async function resetUserPassword(userId: string): Promise<ResetPasswordResult> {
  const response = await apiClient.post<ApiSuccessResponse<ResetPasswordResult>>(userPath(userId, '/reset-password'))
  return { temporaryPassword: response.data.temporaryPassword }
}

/** PATCH /api/users/:userId/activate — requires users.activate. Returns only a message. */
export async function activateUserAccount(userId: string): Promise<AccountStatusChangeResult> {
  const response = await apiClient.patch<ApiMessageResponse>(userPath(userId, '/activate'))
  return { message: response.message }
}

/**
 * PATCH /api/users/:userId/deactivate — requires users.deactivate. Signs the
 * account out everywhere. Refused (409) for the last active administrator.
 */
export async function deactivateUserAccount(userId: string): Promise<AccountStatusChangeResult> {
  const response = await apiClient.patch<ApiMessageResponse>(userPath(userId, '/deactivate'))
  return { message: response.message }
}
