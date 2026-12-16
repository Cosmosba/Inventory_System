import type { ReactNode } from 'react'
import { ErrorState } from '@/components/feedback/ErrorState'
import { EmptyState } from '@/components/feedback/EmptyState'
import { Button } from '@/components/ui/button'
import { getErrorMessage } from '@/lib/api/apiError'
import type { PaginatedResult } from '@/lib/api/apiResponse.types'
import { cn } from '@/lib/utilities/classNames'
import { DataTable, type DataTableColumn } from './DataTable'
import { TablePagination } from './TablePagination'

/** The parts of a TanStack Query result for a paginated list that the table reads. */
export interface PaginatedListQuery<TRow> {
  data: PaginatedResult<TRow> | undefined
  error: unknown
  isPending: boolean
  isError: boolean
  isFetching: boolean
  isPlaceholderData: boolean
  refetch: () => unknown
}

interface PaginatedDataTableProps<TRow> {
  query: PaginatedListQuery<TRow>
  columns: readonly DataTableColumn<TRow>[]
  getRowId: (row: TRow) => string
  caption: string
  /** Search box and filters above the table. */
  toolbar?: ReactNode
  /** Shown when the list (with the current search and filters) is empty. */
  emptyState: ReactNode
  onPageChange: (page: number) => void
  className?: string
}

/**
 * A server-paginated list in a panel: toolbar, table and pagination, with
 * loading, error and empty states. Rows, totals and page numbers come from
 * the backend's paginated response; nothing is paged on the client.
 */
export function PaginatedDataTable<TRow>({
  query,
  columns,
  getRowId,
  caption,
  toolbar,
  emptyState,
  onPageChange,
  className,
}: PaginatedDataTableProps<TRow>) {
  const { data } = query
  // A page number past the end (e.g. an old link after records were filtered).
  const isPastLastPage = data !== undefined && data.total > 0 && data.items.length === 0 && data.page > data.totalPages

  let body: ReactNode
  if (query.isError && !data) {
    body = (
      <ErrorState
        title="The list could not be loaded"
        message={getErrorMessage(query.error)}
        onRetry={() => void query.refetch()}
        isRetrying={query.isFetching}
      />
    )
  } else if (isPastLastPage) {
    body = (
      <EmptyState
        title="This page has no records"
        description={`The list has ${data.totalPages} ${data.totalPages === 1 ? 'page' : 'pages'}.`}
        action={
          <Button variant="outline" onClick={() => onPageChange(1)}>
            Go to the first page
          </Button>
        }
      />
    )
  } else {
    body = (
      <div
        className={cn('transition-opacity', query.isPlaceholderData && query.isFetching && 'opacity-60')}
        aria-busy={query.isFetching || undefined}
      >
        <DataTable
          columns={columns}
          rows={data?.items ?? []}
          getRowId={getRowId}
          caption={caption}
          isLoading={query.isPending}
          emptyState={emptyState}
        />
      </div>
    )
  }

  return (
    <section className={cn('overflow-hidden rounded-lg border bg-card shadow-card', className)} aria-label={caption}>
      {toolbar ? <div className="flex flex-col gap-3 border-b p-4 sm:flex-row sm:flex-wrap sm:items-center">{toolbar}</div> : null}
      {body}
      {data && !isPastLastPage ? (
        <TablePagination
          page={data.page}
          pageSize={data.pageSize}
          total={data.total}
          totalPages={data.totalPages}
          onPageChange={onPageChange}
          disabled={query.isFetching}
        />
      ) : null}
    </section>
  )
}
