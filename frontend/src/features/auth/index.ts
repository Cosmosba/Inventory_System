/**
 * Public entry point of the auth feature. Other parts of the app import from
 * here, not from the feature's internal files.
 */
export { LoginPage } from './pages/LoginPage'
export { ChangePasswordPage } from './pages/ChangePasswordPage'
export { UserAccountMenu } from './components/UserAccountMenu'

export { useCurrentUserSession } from './hooks/useCurrentUserSession'
export { usePermissions } from './hooks/usePermissions'

export { handleSessionExpired } from './state/sessionCache'
export { createReturnPathState, readReturnPath } from './state/returnPath'
export { authQueryKeys, isExpectedUnauthenticated } from './api/authQueryKeys'

export type { AuthenticatedUser, CurrentUserSession } from './types/auth.types'
