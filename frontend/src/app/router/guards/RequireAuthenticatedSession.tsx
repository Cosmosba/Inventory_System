import { Navigate, Outlet, useLocation } from 'react-router'
import { ErrorState } from '@/components/feedback/ErrorState'
import { LoadingState } from '@/components/feedback/LoadingState'
import { ROUTE_PATHS } from '@/config/routePaths'
import { createReturnPathState, useCurrentUserSession } from '@/features/auth'
import { getErrorMessage } from '@/lib/api/apiError'

interface RequireAuthenticatedSessionProps {
  /**
   * Allow users who must still change their temporary password. Only the
   * change-password route sets this; every other route sends them there.
   */
  allowPendingPasswordChange?: boolean
}

/**
 * Route guard for everything behind sign-in. While the session is being
 * restored (page load or refresh) it shows a loader, never the protected page.
 */
export function RequireAuthenticatedSession({ allowPendingPasswordChange = false }: RequireAuthenticatedSessionProps) {
  const location = useLocation()
  const { data: session, isPending, isError, error, refetch, isRefetching } = useCurrentUserSession()

  if (isPending) {
    return <LoadingState size="page" label="Loading your session…" />
  }

  // The session check itself failed (server unreachable, 5xx) and there is no
  // previously known session to fall back on.
  if (isError && session === undefined) {
    return (
      <ErrorState
        size="page"
        title="Cannot reach the server"
        message={getErrorMessage(error)}
        onRetry={() => void refetch()}
        isRetrying={isRefetching}
      />
    )
  }

  if (!session) {
    return <Navigate to={ROUTE_PATHS.login} replace state={createReturnPathState(location)} />
  }

  if (session.user.mustChangePassword && !allowPendingPasswordChange) {
    return <Navigate to={ROUTE_PATHS.changePassword} replace state={createReturnPathState(location)} />
  }

  return <Outlet />
}
