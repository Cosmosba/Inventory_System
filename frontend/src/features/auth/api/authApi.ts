import { apiClient } from '@/lib/api/apiClient'
import { isApiError } from '@/lib/api/apiError'
import type { ApiMessageResponse, ApiSuccessResponse } from '@/lib/api/apiResponse.types'
import type {
  ChangePasswordRequest,
  CurrentUserSession,
  LoginCredentials,
  LoginResponse,
} from '../types/auth.types'

/** Calls to /api/auth (docs/api-reference.md §2). */

/**
 * GET /api/auth/me. Resolves to null when there is no valid session (401),
 * so "signed out" is a normal state rather than an error.
 */
export async function fetchCurrentUserSession(signal?: AbortSignal): Promise<CurrentUserSession | null> {
  try {
    const response = await apiClient.get<ApiSuccessResponse<CurrentUserSession>>('/auth/me', { signal })
    return response.data
  } catch (error) {
    if (isApiError(error) && error.isUnauthenticated) return null
    throw error
  }
}

/** POST /api/auth/login. On success the server sets the HttpOnly session cookie. */
export function login(credentials: LoginCredentials): Promise<LoginResponse> {
  return apiClient.post<LoginResponse>('/auth/login', credentials)
}

/** POST /api/auth/logout. Idempotent: always succeeds and clears the cookie. */
export function logout(): Promise<ApiMessageResponse> {
  return apiClient.post<ApiMessageResponse>('/auth/logout')
}

/**
 * POST /api/auth/change-password. Clears mustChangePassword and signs out the
 * user's other sessions; the current session stays valid.
 */
export function changePassword(request: ChangePasswordRequest): Promise<ApiMessageResponse> {
  return apiClient.post<ApiMessageResponse>('/auth/change-password', request)
}
