import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { getPaginationRange, getVisibleRowBounds } from './paginationRange'

interface TablePaginationProps {
  /** Values from the backend's PaginatedResult. */
  page: number
  pageSize: number
  total: number
  totalPages: number
  onPageChange: (page: number) => void
  disabled?: boolean
}

const numberFormat = new Intl.NumberFormat()

/** Page navigation for paginated lists, matching the backend's page/pageSize contract. */
export function TablePagination({ page, pageSize, total, totalPages, onPageChange, disabled = false }: TablePaginationProps) {
  const { first, last } = getVisibleRowBounds(page, pageSize, total)
  const range = getPaginationRange(page, totalPages)

  return (
    <div className="flex flex-col items-center justify-between gap-3 border-t px-4 py-3 sm:flex-row">
      <p className="text-sm text-muted-foreground" aria-live="polite">
        {total === 0
          ? 'No results'
          : `Showing ${numberFormat.format(first)}–${numberFormat.format(last)} of ${numberFormat.format(total)}`}
      </p>
      {totalPages > 1 ? (
        <nav aria-label="Pagination" className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => onPageChange(page - 1)}
            disabled={disabled || page <= 1}
            aria-label="Previous page"
          >
            <ChevronLeft aria-hidden />
            <span className="hidden sm:inline">Previous</span>
          </Button>
          {range.map((item, index) =>
            item === 'ellipsis' ? (
              <span key={`ellipsis-${index}`} className="px-1.5 text-muted-foreground" aria-hidden>
                …
              </span>
            ) : (
              <Button
                key={item}
                variant={item === page ? 'outline' : 'ghost'}
                size="icon-sm"
                onClick={() => onPageChange(item)}
                disabled={disabled}
                aria-label={`Page ${item}`}
                aria-current={item === page ? 'page' : undefined}
                className="hidden sm:inline-flex"
              >
                {item}
              </Button>
            ),
          )}
          <span className="px-2 text-sm text-muted-foreground sm:hidden">
            Page {page} of {totalPages}
          </span>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => onPageChange(page + 1)}
            disabled={disabled || page >= totalPages}
            aria-label="Next page"
          >
            <span className="hidden sm:inline">Next</span>
            <ChevronRight aria-hidden />
          </Button>
        </nav>
      ) : null}
    </div>
  )
}
