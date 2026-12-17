/**
 * User accounts as returned by /api/users (server/src/services/userService.ts
 * and server/src/controllers/userController.ts). Timestamps are ISO-8601
 * strings.
 *
 * A user account is the sign-in identity of an existing employee. Roles are
 * reported by name; the frontend never decides access from a role name, only
 * from the permissions of the signed-in session.
 */

/** The employee an account belongs to, as the list shows it. null for an account without an employee record. */
export interface UserAccountEmployeeSummary {
  firstName: string
  lastName: string
}

/**
 * An item of GET /api/users. The backend does not return the employee's id or
 * employee number here, so the list cannot link to the employee record.
 */
export interface UserAccountListItem {
  id: string
  username: string
  email: string
  isActive: boolean
  /** True until the user replaces the temporary password at sign-in. */
  mustChangePassword: boolean
  createdAt: string
  /** null when the user has never signed in. */
  lastLoginAt: string | null
  employee: UserAccountEmployeeSummary | null
  /** Role names, e.g. "IT_STAFF". */
  roles: string[]
}

/** One audit entry of an account (latest 20, newest first). `newValues` is unvalidated JSON. */
export interface UserAccountAuditEntry {
  action: string
  /** The user who performed the action; null for system actions. */
  initiatorId: string | null
  createdAt: string
  newValues: unknown
}

/** GET /api/users/:userId. Like a list item, with more employee details and the account's audit history. */
export interface UserAccountDetails extends Omit<UserAccountListItem, 'employee'> {
  employee: { firstName: string; lastName: string; email: string; jobTitle: string | null } | null
  auditHistory: UserAccountAuditEntry[]
}

/** The `isActive` filter of GET /api/users. */
export type UserAccountStatusFilterValue = 'active' | 'inactive' | ''

export function isUserAccountStatusFilterValue(value: string): value is UserAccountStatusFilterValue {
  return value === 'active' || value === 'inactive' || value === ''
}

/** Query parameters of GET /api/users. The list is always ordered newest first; no sorting is offered. */
export interface UserAccountListParams {
  search: string
  status: UserAccountStatusFilterValue
  page: number
  pageSize: number
}

/** POST /api/users body. Unknown fields are rejected by the backend. */
export interface CreateUserAccountRequest {
  employeeId: string
  username: string
  email: string
  /** A role name the backend allows to be assigned (see ASSIGNABLE_ROLES). */
  role: string
}

/** The account as POST /api/users returns it. */
export interface CreatedUserAccount {
  id: string
  username: string
  email: string
  employeeId: string | null
  isActive: boolean
  mustChangePassword: boolean
  createdAt: string
  role: string
}

/**
 * The result of a successful create. The temporary password is shown to the
 * administrator once and never stored: see TemporaryPasswordPanel.
 */
export interface CreateUserAccountResult {
  user: CreatedUserAccount
  temporaryPassword: string
}

/** The result of a successful password reset; shown once, never stored. */
export interface ResetPasswordResult {
  temporaryPassword: string
}

/** The message of an activate or deactivate call (the backend returns no account). */
export interface AccountStatusChangeResult {
  message: string
}
