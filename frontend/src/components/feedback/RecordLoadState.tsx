import { SearchX } from 'lucide-react'
import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import { getErrorMessage, isApiError } from '@/lib/api/apiError'
import { EmptyState } from './EmptyState'
import { ErrorState } from './ErrorState'
import { LoadingState } from './LoadingState'

interface RecordLoadStateProps {
  /** The record query while it has no data: pending or failed. */
  query: { isPending: boolean; error: unknown; isFetching: boolean; refetch: () => unknown }
  /** Lower-case name of the record type, e.g. "department". */
  recordLabel: string
  backPath: string
  backLabel: string
}

/** The page body while a single record loads, or when it does not exist or cannot be loaded. */
export function RecordLoadState({ query, recordLabel, backPath, backLabel }: RecordLoadStateProps) {
  if (query.isPending) return <LoadingState label={`Loading ${recordLabel}…`} />

  // 404: no such record. 400: the id in the URL is not a valid id.
  if (isApiError(query.error) && (query.error.status === 404 || query.error.status === 400)) {
    return (
      <EmptyState
        icon={SearchX}
        title={`This ${recordLabel} was not found`}
        description="It may have been mistyped in the address, or the link is out of date."
        action={
          <Button asChild variant="outline">
            <Link to={backPath}>{backLabel}</Link>
          </Button>
        }
      />
    )
  }

  return (
    <ErrorState
      title={`The ${recordLabel} could not be loaded`}
      message={getErrorMessage(query.error)}
      onRetry={() => void query.refetch()}
      isRetrying={query.isFetching}
    />
  )
}
