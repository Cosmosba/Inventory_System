/**
 * Error raised for every failed API call.
 *
 * The backend's failure envelope is
 *   { success: false, message, code?, errors?: { field: [messages] } }
 * (see docs/api-reference.md §1). Network failures and non-JSON responses
 * (for example the dev proxy answering while the backend is down) are mapped
 * to the same shape so callers handle one error type.
 */
export type FieldErrors = Record<string, string[]>

/** Stable machine-readable codes sent by the backend that the UI branches on. */
export const API_ERROR_CODES = {
  passwordChangeRequired: 'PASSWORD_CHANGE_REQUIRED',
  invalidJson: 'INVALID_JSON',
  /** Client-side only: the request never reached the backend. */
  networkError: 'NETWORK_ERROR',
  /** Client-side only: the response was not the backend's JSON envelope. */
  unexpectedResponse: 'UNEXPECTED_RESPONSE',
} as const

export class ApiError extends Error {
  readonly status: number
  readonly code: string | undefined
  readonly fieldErrors: FieldErrors | undefined
  /**
   * The failure envelope's `data`, when the backend sends one with an error
   * (e.g. the validation preview of a 422 HEADER_ERROR, or the row count of an
   * over-limit export). Unvalidated: callers check its shape before use.
   */
  readonly data: unknown
  /** Seconds from a `Retry-After` header (e.g. a busy export, 503). */
  readonly retryAfterSeconds: number | undefined

  constructor(options: {
    status: number
    message: string
    code?: string
    fieldErrors?: FieldErrors
    data?: unknown
    retryAfterSeconds?: number
  }) {
    super(options.message)
    this.name = 'ApiError'
    this.status = options.status
    this.code = options.code
    this.fieldErrors = options.fieldErrors
    this.data = options.data
    this.retryAfterSeconds = options.retryAfterSeconds
  }

  get isUnauthenticated(): boolean {
    return this.status === 401
  }

  get isPasswordChangeRequired(): boolean {
    return this.status === 403 && this.code === API_ERROR_CODES.passwordChangeRequired
  }

  get isForbidden(): boolean {
    return this.status === 403 && !this.isPasswordChangeRequired
  }

  /** The backend could not be reached or answered with something other than its JSON envelope. */
  get isConnectivityProblem(): boolean {
    return this.code === API_ERROR_CODES.networkError || this.code === API_ERROR_CODES.unexpectedResponse
  }

  /** 5xx or connectivity: worth retrying. 4xx are deterministic and are not retried. */
  get isRetryable(): boolean {
    return this.isConnectivityProblem || this.status >= 500
  }
}

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError
}

/** A user-facing message for any thrown value. */
export function getErrorMessage(error: unknown, fallback = 'Something went wrong. Please try again.'): string {
  if (isApiError(error)) {
    if (error.isConnectivityProblem) {
      return 'The server could not be reached. Check your network connection and try again.'
    }
    if (error.status >= 500) {
      return 'The server encountered an error. Please try again in a moment.'
    }
    return error.message || fallback
  }
  return fallback
}
