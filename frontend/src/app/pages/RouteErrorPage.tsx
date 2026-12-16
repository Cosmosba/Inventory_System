import { isRouteErrorResponse, useRouteError } from 'react-router'
import { ErrorState } from '@/components/feedback/ErrorState'
import { Button } from '@/components/ui/button'
import { ROUTE_PATHS } from '@/config/routePaths'

/**
 * Last-resort error screen for unexpected rendering errors. Shows no technical
 * details to the user; the error is logged to the browser console for
 * developers.
 */
export function RouteErrorPage() {
  const error = useRouteError()
  console.error(error)
  const message = isRouteErrorResponse(error)
    ? `The page could not be displayed (HTTP ${error.status}).`
    : 'An unexpected error occurred while displaying this page. Reloading usually helps.'

  return (
    <ErrorState
      size="page"
      title="Something went wrong"
      message={message}
      onRetry={() => window.location.reload()}
      actions={
        <Button asChild variant="ghost">
          <a href={ROUTE_PATHS.dashboard}>Go to the dashboard</a>
        </Button>
      }
    />
  )
}
