/**
 * Authentication contracts, matching server/src/controllers/authController.ts
 * and docs/api-reference.md §2.
 */

/** `data.user` of GET /api/auth/me (req.user on the backend). */
export interface AuthenticatedUser {
  id: string
  username: string
  email: string
  isActive: boolean
  mustChangePassword: boolean
  /** Internal employee ID (UUID) of the linked employee record, if any. */
  employeeId: string | null
}

/** `data` of GET /api/auth/me. */
export interface CurrentUserSession {
  user: AuthenticatedUser
  /** Backend role names, e.g. "ADMIN", "IT_STAFF". Informational only. */
  roles: string[]
  /** Effective permission names: the basis for every UI access decision. */
  permissions: string[]
}

/** Body of POST /api/auth/login. `identifier` is a username or an email address. */
export interface LoginCredentials {
  identifier: string
  password: string
}

/** Response of POST /api/auth/login (the session cookie is set by the server). */
export interface LoginResponse {
  success: true
  message: string
  mustChangePassword: boolean
  data: { user: AuthenticatedUser & { createdAt: string } }
}

/** Body of POST /api/auth/change-password. */
export interface ChangePasswordRequest {
  currentPassword: string
  newPassword: string
  confirmPassword: string
}

/** Why the user was returned to the sign-in page; drives the notice shown there. */
export type SignOutReason = 'signed-out' | 'session-expired'
