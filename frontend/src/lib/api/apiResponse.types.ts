/**
 * Response envelopes shared by every backend endpoint
 * (docs/api-reference.md §1).
 */

export interface ApiSuccessResponse<TData> {
  success: true
  data: TData
  message?: string
}

/** Endpoints that return only a confirmation message (logout, change password). */
export interface ApiMessageResponse {
  success: true
  message: string
}

export interface ApiFailureResponse {
  success: false
  message: string
  code?: string
  errors?: Record<string, string[]>
  /** Extra detail some failures carry (see ApiError.data). */
  data?: unknown
}

/** `data` of every paginated list endpoint. */
export interface PaginatedResult<TItem> {
  items: TItem[]
  total: number
  page: number
  pageSize: number
  totalPages: number
}

/** Query parameters accepted by every list endpoint. The backend caps pageSize at 100. */
export interface PaginationParams {
  page?: number
  pageSize?: number
}

export const PAGE_SIZE_DEFAULT = 20
export const PAGE_SIZE_MAX = 100
