import { isApiError } from '@/lib/api/apiError'

/**
 * The roles an administrator can give a new account, by the name the backend
 * expects. This mirrors ASSIGNABLE_ROLE_NAMES in
 * server/src/config/rbacDefinitions.ts: the backend offers no endpoint that
 * lists roles, and refuses any other name (400 ROLE_NOT_ASSIGNABLE). It is a
 * list of choices for the form only; access in the frontend is always decided
 * by permissions, never by role names.
 */
export const ASSIGNABLE_ROLES = [{ value: 'IT_STAFF', label: 'IT Staff' }] as const

/** Field limits of POST /api/users (server/src/controllers/userController.ts). */
export const USERNAME_MIN_LENGTH = 3
export const USERNAME_MAX_LENGTH = 100
export const USERNAME_PATTERN = /^[a-zA-Z0-9_.-]+$/
export const ACCOUNT_EMAIL_MAX_LENGTH = 255
/** GET /api/users rejects longer searches. */
export const USER_SEARCH_MAX_LENGTH = 200

/** Backend error codes the account screens branch on. */
export const USER_ACCOUNT_ERROR_CODES = {
  employeeNotActive: 'EMPLOYEE_NOT_ACTIVE',
  roleNotAssignable: 'ROLE_NOT_ASSIGNABLE',
  lastAdmin: 'LAST_ADMIN',
  concurrentModification: 'CONCURRENT_MODIFICATION',
} as const

/**
 * True when a failed create or reset may nevertheless have been carried out
 * by the backend: the request never got a definite answer (connection lost,
 * a gateway or proxy error instead of the backend's reply) or the backend
 * failed unexpectedly (5xx without a known code). Such a request must not be
 * repeated blindly: a second create could fail confusingly or, for a reset,
 * replace a password that was already issued. A definite 4xx answer, or a 5xx
 * whose code says nothing was changed, is not uncertain.
 */
export function isUncertainWriteResult(error: unknown): boolean {
  if (!isApiError(error)) return true
  if (error.isConnectivityProblem) return true
  return error.status >= 500 && error.code === undefined
}

/** Role names in a readable form: "IT_STAFF" → "IT Staff", "ADMIN" → "Admin". */
export function formatRoleName(roleName: string): string {
  const known = ASSIGNABLE_ROLES.find((role) => role.value === roleName)
  if (known) return known.label
  return roleName
    .split(/[_\s]+/)
    .filter(Boolean)
    .map((word) => (word.length <= 2 ? word.toUpperCase() : word.charAt(0).toUpperCase() + word.slice(1).toLowerCase()))
    .join(' ')
}

/** The roles of an account as one readable string; '' when it has none. */
export function formatRoleNames(roleNames: readonly string[]): string {
  return roleNames.map(formatRoleName).join(', ')
}

/**
 * Actions the signed-in user may not take on their own account from this
 * module, even with the permission: resetting your own password here signs you
 * out and replaces a password you know (use Change password instead), and
 * deactivating your own account locks you out. The backend itself does not
 * refuse either (see the backlog).
 */
export function isOwnAccount(accountId: string, currentUserId: string | undefined): boolean {
  return currentUserId !== undefined && accountId === currentUserId
}
