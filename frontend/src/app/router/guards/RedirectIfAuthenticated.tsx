import { Navigate, Outlet, useLocation } from 'react-router'
import { LoadingState } from '@/components/feedback/LoadingState'
import { ROUTE_PATHS } from '@/config/routePaths'
import { readReturnPath, useCurrentUserSession } from '@/features/auth'

/**
 * Guard for the sign-in page. A signed-in user is sent on: to the page they
 * originally requested, or the dashboard. (Users who must change their
 * password are then redirected again by RequireAuthenticatedSession.)
 *
 * If the session check fails (server unreachable) the sign-in page is still
 * shown; signing in will report the problem.
 */
export function RedirectIfAuthenticated() {
  const location = useLocation()
  const { data: session, isPending } = useCurrentUserSession()

  if (isPending) {
    return <LoadingState size="page" label="Loading…" />
  }

  if (session) {
    const destination = readReturnPath(location.state) ?? ROUTE_PATHS.dashboard
    return <Navigate to={destination} replace />
  }

  return <Outlet />
}
